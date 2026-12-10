import { readFileSync } from "node:fs";
import type { CompiledRule, WireRuleset } from "../../../src/rule-compiler/types";

const fixture = JSON.parse(readFileSync(new URL("../../../Night_Watch_Night_0.json", import.meta.url), "utf8"));
export const first: WireRuleset = fixture.deliveries[0].event.config.rules;
export const replacement: WireRuleset = fixture.deliveries[4].event.rules;

// Transcribed from the printed trees on RL p. 8. RL p. 4 specifies
// freeze=false when omitted in the HOLD example.
export const takeover: CompiledRule = {
  id: "R-ATO-02", when: { all: [
    { fact: "f.mins_since_sim_swap", op: "lte", value: 60 },
    { fact: "counterparty.is_new", op: "eq", value: true },
    { any: [{ fact: "event.amount", op: "gte", value: 50000 }, { fact: "f.out_count_10m", op: "gte", value: 1 }] },
  ] }, then: { decision: "DECLINE", reason: "ACCOUNT_TAKEOVER", freeze: true }, stop: true,
};
export const review: CompiledRule = {
  id: "R-ATO-03", when: { all: [
    { fact: "f.failed_logins_45m", op: "gte", value: 2 },
    { fact: "f.mins_since_sim_swap", op: "lte", value: 60 },
  ] }, then: { decision: "HOLD", reason: "ACCOUNT_TAKEOVER", freeze: false }, stop: false,
};
