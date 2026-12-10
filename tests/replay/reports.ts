import type { Fixture } from "./fixture";
import type { Observation } from "./run";
import { mechanic } from "./compare";
import { takaReport } from "./taka";

export function nightReport(fixture: Fixture, observations: Observation[], sha256: string, state: (index:number) => unknown) {
  const deliveries = observations.map(r => {
    const d = fixture.deliveries[r.index]!;
    const earlier = observations.filter(o => o.diffs.length && fixture.deliveries[o.index]!.event.session_id === d.event.session_id
      && fixture.deliveries[o.index]!.event.seq < d.event.seq).sort((a,b) => fixture.deliveries[a.index]!.event.seq-fixture.deliveries[b.index]!.event.seq)[0];
    return {fixtureIndex:r.index,dispatch:r.dispatch,session:d.event.session_id,seq:d.event.seq,type:d.event.type,
      wave:d.wave,block:d.block ?? null,startMs:Math.round(r.startedMs),endMs:Math.round(r.completedMs),
      expected:{status:d.status,body:d.body},actual:{status:r.status,body:r.body},
      passed:!r.diffs.length,firstMismatch:r.diffs[0] ?? null,differences:r.diffs,
      ...(r.diffs.length ? {precedingState:state(r.index), firstEarlierFailingSeq:earlier ? fixture.deliveries[earlier.index]!.event.seq : null,
        mechanics:[...new Set(r.diffs.map(diff => mechanic(diff.path,d)))]} : {})};
  });
  const failed = deliveries.filter(d => !d.passed);
  const taka = takaReport(fixture,observations);
  const report = {night:fixture.night,path:fixture.path,fixtureSha256:sha256,waves:fixture.waves,total:deliveries.length,
    passed:deliveries.length-failed.length,failed:failed.length,firstFailingDispatch:failed[0]?.dispatch ?? null,
    firstFailingSeq:failed[0]?.seq ?? null,lowestFailingSeq:failed.length ? Math.min(...failed.map(d=>d.seq)) : null,taka,deliveries};
  const md = ["# Night 0 replay","",`Night **${report.night}** on path **${report.path}**. Local Worker HTTP replay. **${report.passed}/${report.total} deliveries passed**, ${report.failed} failed.`,"",
    "| Dispatch | Fixture index | Session | Seq | Type | Wave | Expected / actual HTTP | Result |","|---:|---:|---|---:|---|---|---|---|",
    ...deliveries.map(d => `| ${d.dispatch} | ${d.fixtureIndex} | ${d.session} | ${d.seq} | ${d.type} | ${d.wave}${d.block === null ? "" : " "+d.block} | ${d.expected.status} / ${d.actual.status ?? "unanswered"} | ${d.passed ? "Pass" : "Fail"} |`),
    "","## Differences","",...(failed.length ? failed.flatMap(d=>[
      `### Dispatch ${d.dispatch}, seq ${d.seq}`,"",`First mismatch at \`${d.firstMismatch?.path}\`.`,"",
      ...d.differences.map(e=>"- "+JSON.stringify(e)),"",...(d.mechanics ?? []),"",
      "The JSON report contains preceding committed events, balances, holds, postings, the active rules and the recorded sequence slot.","",
    ]) : ["No field differences or timing failures."]), "","## Saved Taka","",
    "| Component | Taka |","|---|---:|",
    `| Fraudulent principal held or declined | ${taka.fraudStopped} |`,
    `| Legitimate principal held or declined | ${taka.legitimateStopped} |`,
    `| Computed Saved | **${taka.saved ?? "unresolved"}** |`,
    `| Published saved_reference | ${taka.saved_reference} |`,
    `| Published saved_if_answered | ${taka.saved_if_answered} |`,
    "",`The fixture's night_taka is \`${taka.night_taka}\`. ${taka.normalized !== null ? "The normalized result is "+taka.normalized+"." :
      fixture.night_taka === null ? "Normalization does not apply to this fixture." : "The normalized result is undefined."}`,
    "",taka.labelEvidence,"","The explanation was checked for a nonempty string on money responses. Its wording is unscored. Hidden-night and host qualification require separate evidence.",
    "","[Field-level results and diagnostic state](night0-results.json)",""].join("\n");
  return {report,md};
}
