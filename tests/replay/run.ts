import { setTimeout as sleep } from "node:timers/promises";
import { compare } from "./compare";
import { schedule, type Delivery, type Fixture } from "./fixture";
import { parseJson, type Difference, type Json } from "./json";

export interface Clock { now(): number; delay(ms: number): Promise<void> }
const wallClock: Clock = {now:() => performance.now(),delay:ms => sleep(ms)};
export interface Observation {
  index: number; dispatch: number; startedMs: number; completedMs: number;
  status: number | null; body: Json; diffs: Difference[];
}
export type Transport = (wire: string, signal: AbortSignal) => Promise<Pick<Response,"status"|"text">>;

export async function replay(fixture: Fixture, post: Transport, clock: Clock = wallClock) {
  const plan = schedule(fixture);
  const origin = clock.now();
  const elapsed = () => clock.now()-origin;
  const observations: Observation[] = [];
  async function deliver(d: Delivery, index: number, dispatch: number) {
    const startedMs = elapsed();
    let status: number | null = null;
    let body: Json = null;
    let wire: string | undefined;
    let diffs: Difference[] = [];
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_,reject) => {
        timer = setTimeout(() => { controller.abort(); reject(Error("8-second deadline expired")); },8000);
      });
      wire = await Promise.race([post(JSON.stringify(d.event),controller.signal).then(async response => {
        status = response.status;
        return response.text();
      }), deadline]);
    } catch (error) { diffs = [{path:"/transport",issue:String(error),expected:d.status,actual:status}]; }
    finally { clearTimeout(timer); }
    const completedMs = elapsed();
    if (wire !== undefined && status !== null) {
      try { body = parseJson(wire); }
      catch (error) {
        body = wire;
        diffs.push({path:"/body",issue:"invalid JSON: "+String(error),actual:wire});
        if (status !== d.status) diffs.unshift({path:"/status",issue:"different status",expected:d.status,actual:status});
      }
      if (!diffs.length) diffs = compare(d,status,body);
    }
    if (completedMs-startedMs > 8000) diffs.push({path:"/latency",issue:"exceeded 8000 ms",actual:completedMs-startedMs});
    return {index,dispatch,startedMs,completedMs,status,body,diffs};
  }
  const seen = new Set<string>();
  const identity = (d: Delivery) => JSON.stringify([d.event.session_id,d.event.seq]);
  for (const group of plan) {
    const pending: Promise<Observation>[] = [];
    for (const index of group) {
      if (pending.length) await clock.delay(20);
      pending.push(deliver(fixture.deliveries[index]!,index,observations.length+pending.length+1));
    }
    const groupResults = await Promise.all(pending);
    for (let i=1; i<groupResults.length; i++) {
      const r = groupResults[i]!;
      const stagger = r.startedMs-groupResults[i-1]!.startedMs;
      if (stagger > 100) r.diffs.push({path:"/dispatch",issue:"out-of-order wave stagger exceeded 100 ms",actual:stagger});
    }
    // A fresh successful higher turn cannot complete before its still-unsent
    // lower turn. Two identical ACK bodies alone cannot expose early replies.
    for (const [i,higher] of groupResults.entries()) {
      const high = fixture.deliveries[higher.index]!;
      if (seen.has(identity(high)) || high.status !== 200) continue;
      seen.add(identity(high));
      const missing = groupResults.slice(i+1).find(lower => {
        const low = fixture.deliveries[lower.index]!;
        return low.status === 200 && low.event.session_id === high.event.session_id && low.event.seq < high.event.seq
          && !seen.has(identity(low)) && higher.completedMs < lower.startedMs;
      });
      if (missing) higher.diffs.push({path:"/dispatch",issue:"higher sequence answered before a required lower sequence was sent",
        actual:high.event.seq,expected:fixture.deliveries[missing.index]!.event.seq});
    }
    observations.push(...groupResults);
  }
  return observations;
}
