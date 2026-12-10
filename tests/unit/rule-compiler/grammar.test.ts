import { expect, it } from "vitest";
import { compileRuleset } from "../../../src/rule-compiler/compiler";
import { parseRule } from "../../../src/rule-compiler/parser";
import { CompilationError, missingFact, type FactValue, type WireRuleset } from "../../../src/rule-compiler/types";
import { evaluate, matches } from "../../../src/rule-engine/evaluate";
import { fields, historySubjects } from "../../fixtures/rules/keywords";

const outcome = "hold it as card testing and keep checking the rest";
const sentence = (condition: string, action = outcome) => "If " + condition + ", " + action + ".";
const tree = (condition: string) => parseRule("rule", sentence(condition)).when;
const wire = (rules: WireRuleset["rules"]): WireRuleset => ({ version: "v", default: { decision: "APPROVE", reason: "NONE" }, rules });
const rule = (id: string, cond: string, action = outcome, priority = 10) =>
  ({ id, priority, enabled: true, text: sentence(cond, action) });
const allSubjects = [...fields, ...historySubjects.map(([id,noun]) => ["f."+id, noun] as const)];

it("covers exactly 36 event fields, eight built-ins and 49 expanded history keywords", () => {
  expect(new Set(fields.filter(([key]) => key.startsWith("event.")).map(([k]) => k)).size).toBe(36);
  expect(new Set(fields.map(([k]) => k)).size).toBe(44);
  expect(new Set(historySubjects.map(([k]) => k)).size).toBe(49);
});
it.each(allSubjects)("resolves and discovers %s", (keyword, subject) => {
  const program = compileRuleset(wire([rule("r","the "+subject+" is missing or null")]));
  expect(program.rules[0]?.when).toEqual({fact: keyword, op: "is_missing", value: null});
  expect(program.requiredFacts).toEqual(keyword.startsWith("event.") ? [] : [keyword]);
  expect(evaluate(program, () => null).decision).toBe("HOLD");
});

it.each(Object.entries({
  "login": "LOGIN", "device change":"DEVICE_CHANGE", "SIM swap":"SIM_SWAP", "password reset":"PASSWORD_RESET",
  "beneficiary add":"BENEFICIARY_ADD", "transfer":"TRANSFER", "MFS cash-out":"MFS_CASHOUT", "card payment":"CARD_TXN",
  "bill payment":"BILL_PAY", "salary credit":"SALARY_CREDIT", "incoming remittance":"REMITTANCE_IN", "analyst verdict":"ANALYST_VERDICT",
}))("resolves event type %s", (words, value) => {
  expect(tree("the event type is "+words)).toEqual({fact:"event.type",op:"eq",value});
});

it.each([
  ["is at least -5","gte",-5], ["is 60 minutes or less","lte",60], ["is no more than 17","lte",17],
  ["is 120 Taka or more","gte",120], ["is more than 4294967296","gt",4294967296], ["is less than 5","lt",5],
  ["equals the number 1","eq",1], ['is something other than the string "7000"',"neq","7000"],
  ['is not equal to "Cash"',"neq","Cash"], ["is missing or null","is_missing",null],
  ['is one of these: "A", "", or 7',"in",["A","",7]], ['is none of these: "BD"',"not_in",["BD"]],
  ['contains any of these, ignoring case: " নগদ ", "or", "Keep checking the rest"',"contains_any",[" নগদ ","or","Keep checking the rest"]],
  ["is one of an empty list of values, which is never true","in",[]],
  ["is none of an empty list of values, which is always true","not_in",[]],
  ["contains any of these, ignoring case: an empty list of strings, which is never true","contains_any",[]],
  ["is at least 9007199254740993","gte",{integer:"9007199254740993"}],
] as const)("preserves the boundary and typed value for %s", (words,op,value) => {
  expect(tree("the amount "+words)).toEqual({fact:"event.amount",op,value});
});

it.each([
  ["all of an empty list of conditions are met, which is always true",true],
  ["any of an empty list of conditions are met, which is never true",false],
  ["both the amount is more than 1 and either the memo is missing or null or the rail is RTGS",true],
  ["it is not the case that both the amount is less than 5 and the memo is missing or null",false],
  ["all of these: the amount is 2, the memo is missing or null, and the rail is missing or null",true],
  ["any one of these: the amount is 1, the amount is 3, or the amount is 4",false],
  ["the customer's risk score is missing or null",true],
  ["it is not the case that the number of earlier failed logins of the same customer in the 17 minutes before this event is at least 1",true],
] as const)("evaluates grouping or unknown features: %s", (words, result) => {
  expect(matches(tree(words), k => k === "event.amount" ? 2 : null)).toBe(result);
});
it.each([
  ["the memo is not equal to \"x\"",null,false],["the memo is none of these: \"x\"",null,false],
  ["the memo is none of an empty list of values, which is always true","",true],
  ["whether the payee is new equals the number 1",true,false],["the memo is not equal to the number 1","1",false],
  ["the memo is missing or null","",false],['the memo contains any of these, ignoring case: "É"',"e\u0301",true],
  ['the memo contains any of these, ignoring case: ""',"",true],['the memo contains any of these, ignoring case: ""',7,false],
  ['the memo equals " Cash "',"Cash",false],["the amount is at least 9007199254740993",9007199254740992n,false],
] as const)("evaluates %s with %s", (words, value, expected) => {
  expect(matches(tree(words), () => value)).toBe(expected);
});
it.each([
  ["sent by RTGS","event.rail","RTGS"], ["elderly customers","event.customer.segment","ELDERLY"],
  ["aged 60 or more","event.customer.age_band","60+"],["the card entry mode is point of sale","event.entry_mode","POS"],
  ["the verdict is legit","event.verdict","LEGIT"],["the amount equals null","event.amount",null],
  ['the memo equals "A AND B, নগদ."',"event.memo","A AND B, নগদ."],
])("preserves spoken enum or scalar %s", (words,fact,value) => {
  expect(tree(String(words))).toEqual({fact,op:"eq",value});
});

it.each([
  ["approve it with no fraud reason","APPROVE","NONE"],
  ["hold it for the analysts as an account takeover","HOLD","ACCOUNT_TAKEOVER"],
  ["decline it as mule activity","DECLINE","MULE_ACTIVITY"],
  ["decline it as a social engineering scam","DECLINE","SOCIAL_ENGINEERING_SCAM"],
  ["hold it as card testing","HOLD","CARD_TESTING"],
  ["approve it as a dormant reactivation","APPROVE","DORMANT_REACTIVATION"],
])("compiles outcome %s", (words, decision, reason) => {
  const result = parseRule("x",sentence("the amount is 1", words+" and don't check any further rules"));
  expect(result.then).toEqual({ decision, reason, freeze:false }); expect(result.stop).toBe(true);
});

it.each([
  "Flag it.", sentence("the amount is over 40"), sentence("the amount is more than the string \"50\""),
  sentence('the memo contains any of these, ignoring case: 2'), sentence('the memo equals "a"b"'),
  sentence("the amount is 1 and the amount is 2 or the amount is 3"), sentence("trust the vibes"),
  sentence("the amount is 1","hold it as card testing"), sentence("the amount is 1",
    "hold it as card testing and freeze the account and keep checking the rest"),
])("rejects unresolved or invalid English %s", words => {
  expect(() => parseRule("x",words)).toThrow(CompilationError);
});

it("sorts by priority and Unicode code point, ignores disabled text, and projects all enabled reads before stop", () => {
  const input = wire([
    rule("😀","the Dhaka clock hour is 2"),rule("a","the amount is 5",outcome,1),
    rule("\ue000","the available balance is 10","hold it as mule activity and don't check any further rules"),
    {...rule("off","the memo is missing or null"),enabled:false,text:"unparseable"},
  ]);
  const p = compileRuleset(input);
  expect(p.rules.map(x => x.id)).toEqual(["a","\ue000","😀"]);
  const data: Record<string,FactValue> = {"event.amount":5,"account.balance":10,"txn.hour":2};
  expect(evaluate(p,k => data[k] ?? null)).toEqual({decision:"HOLD",reason_codes:["CARD_TESTING","MULE_ACTIVITY"],
    matched_rules:["a","\ue000"],freeze:false,facts:{"txn.hour":2,"account.balance":10}});
  expect(evaluate(p,() => null)).toMatchObject({decision:"APPROVE",reason_codes:["NONE"],matched_rules:[]});
  expect(tree("the risk score is missing or null")).toMatchObject({fact:missingFact});
});
it("installs translatable continuing rules and preserves priority when their outcomes disagree", () => {
  const second = rule("b","the amount is 1","decline it as card testing and keep checking the rest");
  const program = compileRuleset(wire([rule("a","the amount is 1"),second]));
  expect(evaluate(program, () => 1)).toMatchObject({decision:"HOLD", matched_rules:["a","b"]});
  expect(compileRuleset(wire([rule("a","the amount is 2"),second])).rules).toHaveLength(2);
  expect(compileRuleset(wire([rule("a","the amount is 1","hold it as card testing and don't check any further rules"),second])).rules).toHaveLength(2);
});

it.each([
  "When the amount is 2. Then hold it as card testing and keep checking the rest.",
  "Hold it as card testing and keep checking the rest when the amount is 2.",
  "Hold it as card testing when the amount is 2. Once that matches, keep checking the rest.",
])("keeps outcome order independent of sentence placement", words => {
  expect(parseRule("x",words)).toEqual(parseRule("x",sentence("the amount is 2")));
});
it("parses an unambiguous disjunction and a quantified historical subject", () => {
  expect(tree("the amount is 1 or the amount is 2")).toHaveProperty("any");
  expect(tree("there were 3 or more earlier failed logins of the same customer in the 45 minutes before this event"))
    .toEqual({fact:"f.failed_logins_45m",op:"gte",value:3});
});

it("evaluates disjoint ranges and alternatives with different decisions", () => {
  const p = compileRuleset(wire([rule("a","the amount is less than 100"),rule("b",
    "either the amount is at least 100 or the amount equals 987654321",
    "decline it as mule activity and keep checking the rest")]));
  expect(evaluate(p,() => 99).decision).toBe("HOLD");
  expect(evaluate(p,() => 100).decision).toBe("DECLINE");
});

it("supports five nested levels and preserves scope when negating a missing leaf", () => {
  const a = "the memo is missing or null";
  const nested = "either both either both " + a + " and the amount is 1 or the amount is 2 and the amount is 3 or the amount is 4";
  expect(matches(tree(nested),() => 4)).toBe(true);
  expect(matches(tree("it is not the case that the merchant's country is not equal to \"BD\""),() => null)).toBe(true);
});

it("reads legacy disabled-only snapshots with their original default", async () => {
  const {readProgram} = await import("../../../src/sessions/start");
  const old = wire([{...rule("old","unknown text"),enabled:false}]);
  const p = readProgram(JSON.stringify(old));
  expect(p).toMatchObject({format:1,default:old.default,rules:[],requiredFacts:[],readsByRule:{}});
});

it("fails a group with two possible scopes and keeps unknown concepts missing for any fact provider", () => {
  expect(() => tree("all of these: any one of these: the amount is 1, the amount is 2, the amount is 3"))
    .toThrow(CompilationError);
  expect(matches(tree("the risk score is missing or null"), () => 800)).toBe(true);
});
