import type { Fixture } from "./fixture";
import { object } from "./json";
import type { Observation } from "./run";

export type Truth = "FRAUD" | "LEGIT";
export interface Payment { key: string; amount: bigint; stopped: boolean }
const outgoing = new Set(["TRANSFER","MFS_CASHOUT","BILL_PAY","CARD_TXN"]);
export function paymentKey(session: string, seq: number) { return JSON.stringify([session,seq]); }

function payments(fixture: Fixture, observations?: readonly Observation[]): Payment[] {
  const unique = new Map<string,Payment>();
  const byIndex = new Map(observations?.map(r => [r.index,r]));
  for (const [i,d] of fixture.deliveries.entries()) {
    if (d.status !== 200 || !outgoing.has(d.event.type)) continue;
    const reply = observations ? byIndex.get(i) : d;
    if (!reply || reply.status !== 200 || !object(reply.body)) continue;
    if ("completedMs" in reply && reply.completedMs-reply.startedMs > 8000) continue;
    const decision = reply.body.decision;
    if (decision !== "HOLD" && decision !== "APPROVE" && decision !== "DECLINE") continue;
    const key = paymentKey(d.event.session_id,d.event.seq);
    if (!unique.has(key)) unique.set(key,{key,amount:BigInt(String(d.event.amount)),stopped:decision !== "APPROVE"});
  }
  return [...unique.values()];
}
export function saved(payments: readonly Payment[], labels: ReadonlyMap<string,Truth>) {
  let fraud = 0n, legit = 0n;
  const missing: string[] = [];
  for (const p of payments) {
    if (!p.stopped) continue;
    const label = labels.get(p.key);
    if (label === "FRAUD") fraud += p.amount;
    else if (label === "LEGIT") legit += p.amount;
    else missing.push(p.key);
  }
  return {fraud,legit,missing,twiceSaved: missing.length ? null : 2n*fraud-3n*legit};
}
export function halfTaka(twice: bigint) {
  const abs = twice < 0n ? -twice : twice;
  return (twice < 0n ? "-" : "") + (abs/2n).toString() + (abs%2n ? ".5" : "");
}
export function normalize(twice: bigint, reference: bigint, eligible: boolean): number | null {
  if (!eligible || reference === 0n) return null;
  return Math.max(0,Math.min(1,Number(twice)/Number(reference)));
}

export function takaReport(fixture: Fixture, observed: Observation[], supplied: ReadonlyMap<string,Truth> = new Map()) {
  const expected = payments(fixture);
  const actual = payments(fixture,observed);
  const labels = new Map(supplied);
  const reference = BigInt(fixture.saved_reference*2);
  const known = saved(expected,labels);
  const unknown = expected.filter(p => p.stopped && !labels.has(p.key));
  const unknownAmount = unknown.reduce((a,p) => a+p.amount,0n);
  const remainder = reference - (2n*known.fraud-3n*known.legit);
  // At either extremum every positive-principal unknown has the same label.
  // Otherwise the aggregate alone cannot identify per-payment ground truth.
  let inferred: Truth | null = null;
  if (unknown.length && remainder === -3n*unknownAmount) inferred = "LEGIT";
  if (unknown.length && remainder === 2n*unknownAmount) inferred = "FRAUD";
  if (inferred) for (const p of unknown) labels.set(p.key,inferred);
  const score = saved(actual,labels);
  const twice = score.twiceSaved;
  const normalized = twice === null ? null : normalize(twice, reference, fixture.night_taka !== null);
  return {
    saved_reference:fixture.saved_reference,saved_if_answered:fixture.saved_if_answered,night_taka:fixture.night_taka,
    labelEvidence: inferred ? "The published reference is the "+(inferred === "LEGIT" ? "all-legitimate minimum" : "all-fraud maximum")+
      " for the reference-stopped payments. Their labels are inferred from that aggregate." :
      "Only independently supplied labels were used. Unlabeled stopped payments leave Saved unresolved.",
    referenceStoppedPrincipal:expected.filter(p=>p.stopped).reduce((sum,p)=>sum+p.amount,0n).toString(),
    inferredKeys:inferred ? unknown.map(p => p.key) : [], unresolvedKeys:score.missing,
    fraudStopped:score.fraud.toString(), legitimateStopped:score.legit.toString(),
    saved:twice === null ? null : halfTaka(twice), normalized,
    matchesReference:twice === null ? null : twice === reference,
    matchesIfAnswered:twice === null ? null : twice === BigInt(fixture.saved_if_answered*2),
    matchesNormalization:fixture.night_taka === null ? null : normalized === fixture.night_taka,
  };
}
