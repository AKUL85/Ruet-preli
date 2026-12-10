import { ackBody, errorReply, type StoredReply } from "../api/responses";
import { compileRuleset } from "../rule-compiler/compiler";
import { CompilationError, type Program, type WireRuleset } from "../rule-compiler/types";

export function prepareRuleset(input: WireRuleset): { activeRules: Program; reply: StoredReply } {
  try {
    return { activeRules: compileRuleset(input), reply: { status: 200, body: ackBody } };
  } catch (error) {
    if (!(error instanceof CompilationError)) throw error;
    return { activeRules: { format: 1, version: input.version, default: input.default, rules: [], readsByRule: {}, requiredFacts: [] },
      reply: errorReply(422, "COMPILATION_FAILED") };
  }
}

// Previous releases installed only empty or fully disabled rules. Their
// snapshots keep their default, including after a failed start and restart.
export function readProgram(json: string): Program {
  const snapshot: WireRuleset | Program = JSON.parse(json);
  if ("format" in snapshot) {
    if (snapshot.format !== 1) throw Error("Unsupported compiled ruleset version");
    return snapshot;
  }
  if (snapshot.rules.some(rule => rule.enabled)) throw Error("Unexpected active legacy rule");
  return { format: 1, version: snapshot.version, default: snapshot.default, rules: [], readsByRule: {}, requiredFacts: [] };
}
