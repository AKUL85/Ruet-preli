import { CompilationError, type CompiledRule, type Condition, type Reason } from "./types";
import { parseLeaf } from "./leaves";
import { tokenize } from "./lexer";

const counts: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const reasons: Record<string, Reason> = {
  "with no fraud reason": "NONE", "as an account takeover": "ACCOUNT_TAKEOVER", "as mule activity": "MULE_ACTIVITY",
  "as a social engineering scam": "SOCIAL_ENGINEERING_SCAM", "as card testing": "CARD_TESTING",
  "as a dormant reactivation": "DORMANT_REACTIVATION",
};

// A ruleset shares one deterministic work budget across all enabled rules.
// Charge substring scans by length and boundary searches per candidate.
export class ParseBudget {
  private remaining = 8_000_000;
  spend(cost: number) {
    this.remaining -= cost;
    if (this.remaining < 0) throw new CompilationError("Ruleset exceeds compiler work budget");
  }
}

function condition(source: string, strings: string[], budget: ParseBudget): Condition {
  const memo = new Map<string, Condition | undefined>();
  function parse(s: string, implicit: boolean, depth: number): Condition | undefined {
    budget.spend(s.length + 256);
    if (!s || depth > 5) return undefined;
    const key = depth + "/" + implicit + "/" + s;
    if (memo.has(key)) return memo.get(key);
    const result = parseGroup(s, implicit, depth);
    memo.set(key, result);
    return result;
  }
  function parseGroup(s: string, implicit: boolean, depth: number, implicitOr = false): Condition | undefined {
    const atomic = parseLeaf(s, strings);
    if (atomic) return atomic;
    if (/^all of an empty list of conditions are met , which is always true$/.test(s)) return { all: [] };
    if (/^(?:any|any one) of an empty list of conditions (?:is|are) met , which is never true$/.test(s)) return { any: [] };
    if (s.startsWith("it is not the case that ")) {
      const child = parse(s.slice("it is not the case that ".length), false, depth + 1);
      if (child) return { not: child };
    }
    const marker = /^(both|either|all of these :|any one of these :|(?:two|three|four|five|six|seven|eight|nine|ten|[1-9]\d*) things(?: come together)? :) /.exec(s);
    if (!marker && !implicit) return undefined;
    const name = marker?.[1] ?? "";
    const any = implicitOr || name === "either" || name.startsWith("any");
    const countWord = name.split(" ")[0]!;
    const arity = name === "both" || name === "either" ? 2 :
      name.includes(" things") ? counts[countWord] ?? Number(countWord) : undefined;
    const body = marker ? s.slice(marker[0].length) : s;
    const separators = any ? / , (?:or )?| or /g : / , (?:and )?| and /g;
    const cuts = Array.from(body.matchAll(separators));
    const partitions = new Map<string, Condition[] | undefined>();
    function partition(start: number, left: number | undefined): Condition[] | undefined {
      const partKey = start + "/" + left;
      if (partitions.has(partKey)) return partitions.get(partKey);
      let result: Condition[] | undefined;
      if (left === undefined || left === 1) {
        // At the root an unmarked single item would recurse into itself.
        if (start || marker) {
          const tail = parse(body.slice(start), false, depth + 1);
          if (tail) result = [tail];
        }
      }
      if (left === undefined || left > 1) {
        for (const cut of cuts) {
          budget.spend(32);
          if (cut.index <= start) continue;
          const head = parse(body.slice(start, cut.index), false, depth + 1);
          if (!head) continue;
          const rest = partition(cut.index + cut[0].length, left === undefined ? undefined : left - 1);
          if (rest) {
            if (result) throw new CompilationError("Ambiguous boundaries in spoken group");
            result = [head, ...rest];
          }
        }
      }
      partitions.set(partKey, result);
      return result;
    }
    const children = partition(0, arity);
    if (children) return any ? { any: children } : { all: children };
    if (implicit && !marker && !implicitOr && s.includes(" or ")) return parseGroup(s, true, depth, true);
    return undefined;
  }
  const normalized = source.replace(/and on top of both of those /g, "and ");
  const tree = parse(normalized, true, 1);
  if (!tree) throw new CompilationError("Unresolved condition");
  return tree;
}

export function parseRule(id: string, text: string, budget = new ParseBudget()): CompiledRule {
  budget.spend(text.length);
  const tokens = tokenize(text);
  let sentence = tokens.text.replace(/ \.$/, "");
  // Outcome-first texts can put the stop instruction before the condition.
  if (/^(?:approve|hold|decline) it /.test(sentence)) {
    const frame = /^(.*?)( (?:, (?:and )?|and )(?:don't check any further rules|do not check any further rules|keep checking the rest))(?: ,| \.(?: (?:do this|do that|apply this rule))?)? (?:when|if) (.+)$/.exec(sentence);
    if (frame) sentence = frame[1] + " when " + frame[3] + frame[2];
  }
  const ending = /(?: \. (?:once that matches , |then )?| , (?:and )?| and )(don't check any further rules|do not check any further rules|keep checking the rest)$/.exec(sentence);
  if (!ending) throw new CompilationError("Missing or unrecognized stop instruction");
  const main = sentence.slice(0, ending.index);
  let when: string, outcome: string;
  if (/^(if|when) /.test(main)) {
    const split = / (?:[,.] (?:then )?|then )?(?=(?:approve|hold|decline) it\b)/.exec(main);
    if (!split) throw new CompilationError("Missing outcome");
    when = main.slice(0, split.index).replace(/^(if|when) /, "");
    outcome = main.slice(split.index + split[0].length);
  } else {
    const split = / (?:, )?(?:when|if) /.exec(main);
    if (!split) throw new CompilationError("Missing condition");
    when = main.slice(split.index + split[0].length);
    outcome = main.slice(0, split.index);
  }
  const action = /^(approve|hold|decline) it( for the analysts)? ((?:as|with) [a-z ]+?)( (?:, (?:and )?|and )freeze the account)?$/.exec(outcome);
  if (!action || !Object.hasOwn(reasons, action[3]!) || (action[2] && action[1] !== "hold")
    || (action[4] && action[1] !== "decline")) throw new CompilationError("Invalid outcome");
  const decision = action[1] === "approve" ? "APPROVE" : action[1] === "hold" ? "HOLD" : "DECLINE";
  return { id, when: condition(when, tokens.strings, budget), then: { decision, reason: reasons[action[3]!]!, freeze: !!action[4] },
    stop: ending[1] !== "keep checking the rest" };
}
