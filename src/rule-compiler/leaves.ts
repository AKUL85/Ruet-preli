import { features, outgoingWords } from "./features";
import { tokenize } from "./lexer";
import { enumValue, fieldNames, spokenTypes } from "./vocabulary";
import { CompilationError, missingFact, type FactName, type Condition, type Literal, type Op } from "./types";

const alias = new Map<string, FactName>();
const windowTemplates = new Set<string>();
const windowPattern = /in the \d+ minutes before/;
for (const [keyword, subjects] of Object.entries(fieldNames) as [keyof typeof fieldNames, readonly string[]][]) {
  for (const subject of subjects) alias.set(tokenize(subject).text, keyword);
}
for (const feature of features) {
  const subject = tokenize(feature.subject).text;
  alias.set(subject, feature.keyword);
  if (feature.minutes) windowTemplates.add(subject.replace(windowPattern, "in the # minutes before"));
}

// Operates on lexer tokens. Quoted strings are opaque references at this point.
function normalizeWindow(words: string): string {
  return words.replace(/\b(?:during|in) the (?:last|past|preceding) (\d+) minutes(?: before this (?:one|event))?\b/,
    "in the $1 minutes before this event").replace(/\bbefore this one\b/, "before this event");
}

function resolve(subject: string): FactName | undefined {
  const bare = subject.replace(/^the /, "");
  const direct = alias.get(bare);
  if (direct) return direct;
  const owned = /^(.+) of (?:the|this) (customer|merchant|payee|saved payee|analyst)$/.exec(bare);
  if (owned) {
    const field = alias.get(owned[2] + "'s " + owned[1]);
    if (field) return field;
  }
  // Normalize components, then require the entire subject to identify one published
  // keyword. In particular, receiving transfers and sending them are different roles.
  const key = normalizeWindow(bare)
    .replace(/^count of /, "number of ").replace(/^number of distinct /, "number of different ")
    .replace(/^highest amount among /, "largest amount among ").replace(/^total amount of /, "sum of amounts among ")
    .replace(/\bmost recent\b/, "latest").replace(/\b(?:previous|prior)\b/, "earlier")
    .replace(/^number of outgoing payments\b/, "number of earlier outgoing payments")
    .replace(/\bfor this (payee account|account|customer|device|card)\b/, "of the same $1")
    .replace(/\bfrom (?:the same|this) account\b/, "of the same account").replace(/\bby this customer\b/, "of the same customer")
    .replace(/\bon this (card|device)\b/, "of the same $1").replace(/\bto this payee account\b/, "of the same payee account")
    .replace(/ , counting the current event if it qualifies$/, " , including this event if it qualifies")
    .replace(/\b(in the \d+ minutes before this event) (of the same (?:payee account|account|customer|device|card))(?= , including this event if it qualifies$|$)/, "$2 $1");
  const known = alias.get(key);
  if (known) return known;
  if (/^(?:(?:customer's|account's|transaction's) )?(?:risk|credit|fraud) score$/.test(key)
    || windowTemplates.has(key.replace(windowPattern, "in the # minutes before"))) return missingFact;
  return undefined;
}

function literal(words: string, fact: string, strings: string[]): Literal | undefined {
  const value = words.replace(/^(?:the )?(?:number|string|boolean) /, "");
  let result: Literal | undefined;
  if (/^§\d+$/.test(value)) result = strings[Number(value.slice(1))];
  else if (value === "true" || value === "false") result = value === "true";
  else if (value === "null") result = null;
  else if (/^-?\d+(?: (?:taka|minutes|days))?$/.test(value)) {
    const integer = BigInt(value.split(" ")[0]!);
    result = Number.isSafeInteger(Number(integer)) ? Number(integer) : { integer: String(integer) };
  } else result = enumValue(fact, value);
  if (/^(?:the )?string /.test(words) && !/^§\d+$/.test(value)) return undefined;
  if (/^(?:the )?number /.test(words) && typeof result !== "number" && (result === null || typeof result !== "object")) return undefined;
  if (/^(?:the )?boolean /.test(words) && typeof result !== "boolean") return undefined;
  return result;
}

function valueList(words: string, fact: string, strings: string[], op: Op): Literal[] | undefined {
  words = words.replace(/^(?:these )?: /, "").replace(/^these /, "");
  const empty = (op === "not_in" ? "true" : "false");
  if (new RegExp("^an empty list(?: of (?:values|strings|words))? , which is " +
    (empty === "true" ? "always true" : "never true") + "$").test(words)) return [];
  const parts = words.split(/ , (?:and |or )?| and | or /);
  const result: Literal[] = [];
  for (const part of parts) {
    const item = literal(part, fact, strings);
    if (item === undefined || (op === "contains_any" && typeof item !== "string")) return undefined;
    result.push(item);
  }
  return result;
}

function leaf(fact: FactName, op: Op, value: Literal | Literal[]): Condition {
  switch (op) {
    case "is_missing": return { fact, op, value: null };
    case "in": case "not_in":
      if (Array.isArray(value)) return { fact, op, value };
      break;
    case "contains_any":
      if (Array.isArray(value) && value.every(v => typeof v === "string")) return { fact, op, value };
      break;
    case "gt": case "gte": case "lt": case "lte":
      if (typeof value === "number" || (value && typeof value === "object" && "integer" in value)) return { fact, op, value };
      break;
    case "eq": case "neq":
      if (!Array.isArray(value)) return { fact, op, value };
  }
  throw new CompilationError("Invalid operand for comparison");
}

function numeric(fact: FactName, phrase: string): Condition | undefined {
  const match = /^(?:(at least|no more than|more than|less than) )?(?:the number )?(-?\d+)(?: (?:taka|minutes|days))?(?: ago)?(?: (or more|or less))?$/.exec(phrase);
  if (!match || (match[1] && match[3])) return undefined;
  const operators: Record<string, Op> = { "at least": "gte", "no more than": "lte", "more than": "gt",
    "less than": "lt", "or more": "gte", "or less": "lte" };
  return leaf(fact, operators[match[1] ?? match[3] ?? ""] ?? "eq", literal(match[2]!, fact, [])!);
}

const enumeratedOut = tokenize(outgoingWords).text;
function spokenPredicate(s: string): Condition | undefined {
  s = normalizeWindow(s);
  if (/^(?:it's|it is|this is) a transfer to a payee (?:they have|this customer has) never paid before$/.test(s)) {
    return leaf("counterparty.is_new", "eq", true);
  }
  const elapsed = /^(?:(?:the |this )?customer's (?:latest )?sim swap was|(?:(?:the |this )?customer's|their) sim was swapped) (.+)$/.exec(s);
  if (elapsed) return numeric("f.mins_since_sim_swap", elapsed[1]!);
  const since = /^(?:the |this )?(?:customer's |their )?(password was reset|device was changed|latest failed login was|latest successful login was) (.+)$/.exec(s);
  if (since) {
    const kinds: Record<string,string> = { "password was reset":"reset", "device was changed":"device_change",
      "latest failed login was":"fail", "latest successful login was":"login" };
    return numeric(`f.mins_since_${kinds[since[1]!]}`, since[2]!);
  }
  const quantified = /^there (?:were|have been|was|has been) ((?:(?:at least|less than|more than|no more than) )?-?\d+(?: or more| or less)?) (.+)$/.exec(s);
  if (quantified) {
    const fact = resolve("number of " + quantified[2]) ?? resolve("number of earlier " + quantified[2]);
    if (fact) return numeric(fact, quantified[1]!);
  }
  const had = /^(?:this|the) (customer|account|device|card) (?:had|has had) ((?:(?:at least|less than|more than|no more than) )?-?\d+(?: or more| or less)?) (.+?) (in the \d+ minutes before this event)$/.exec(s);
  if (had) {
    const [, key, threshold, events, window] = had;
    const noun = events!.replace(/^(?:previous|prior|earlier) /, "");
    const fact = resolve("number of earlier " + noun + " of the same " + key + " " + window);
    if (fact) return numeric(fact, threshold!);
  }
  const failed = /^(?:the |this )?customer has failed to log in (.+) times? in the (\d+) minutes before this (?:one|event)$/.exec(s);
  if (failed) return numeric(resolve("number of earlier failed logins of the same customer in the " + failed[2] + " minutes before this event")!, failed[1]!);
  const count = /^(?:the|this) account (?:has already sent|already made) (.+?) (outgoing payments? \( .+? \)) in the (\d+) minutes before this (?:one|event)$/.exec(s);
  if (count) {
    const list = count[2]!.replace("outgoing payment (", "outgoing payments (")
      .replace("( a transfer , mfs cash-out , card payment or bill payment )", "( transfers , mfs cash-outs , card payments or bill payments )");
    if (list !== enumeratedOut) return undefined;
    return numeric(resolve("number of earlier " + list + " of the same account in the " + count[3] + " minutes before this event")!, count[1]!);
  }
  const type = /^(?:it's|it is|this is|the event is) (?:an? )?(.+)$/.exec(s);
  if (type && Object.hasOwn(spokenTypes, type[1]!)) return leaf("event.type", "eq", enumValue("event.type", type[1]!)!);
  const rail = /^(?:(?:it is|it's|the transfer is) )?sent by (.+)$/.exec(s);
  if (rail && enumValue("event.rail", rail[1]!)) return leaf("event.rail", "eq", enumValue("event.rail", rail[1]!)!);
  const segment = /^(?:the customer is (?:an? )?(.+?)(?: customer)?|(.+) customers)$/.exec(s);
  const segmentValue = segment && enumValue("event.customer.segment", segment[1] ?? segment[2]!);
  if (segmentValue) return leaf("event.customer.segment", "eq", segmentValue);
  const aged = /^(?:(?:the customer is|customers) )?aged (.+)$/.exec(s);
  if (aged && enumValue("event.customer.age_band", aged[1]!)) return leaf("event.customer.age_band", "eq", enumValue("event.customer.age_band", aged[1]!)!);
  return undefined;
}

export function parseLeaf(words: string, strings: string[]): Condition | undefined {
  const direct = spokenPredicate(words);
  if (direct) return direct;
  // Split only where the entire prefix is a registered subject. A feature's
  // description can contain its own comparator, e.g. a filter at 10000 Taka.
  for (const match of words.matchAll(/ (is|equals|contains|was|are) /g)) {
    const fact = resolve(words.slice(0, match.index));
    if (!fact) continue;
    const remaining = words.slice(match.index + 1);
    if (remaining === "is missing or null") return leaf(fact, "is_missing", null);
    const list = /^(?:is (one of|none of)|contains (any of these) , ignoring case) (.+)$/.exec(remaining);
    if (list) {
      const op = list[2] ? "contains_any" : list[1] === "one of" ? "in" : "not_in";
      const values = valueList(list[3]!, fact, strings, op);
      return values && leaf(fact, op, values);
    }
    const equality = /^(is not equal to|is something other than|is equal to|equals|is|was|are) (.+)$/.exec(remaining);
    if (!equality) continue;
    const neq = equality[1] === "is not equal to" || equality[1] === "is something other than";
    const value = literal(equality[2]!, fact, strings);
    if (value !== undefined) return leaf(fact, neq ? "neq" : "eq", value);
    if (!neq && /^(?:is|was|are)$/.test(equality[1]!)) return numeric(fact, equality[2]!);
  }
  return undefined;
}
