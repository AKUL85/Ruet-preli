import { isDeepStrictEqual } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { expect, it } from "vitest";
import { auditRuntime } from "../fixtures/audit-runtime";
import { customer, sample } from "../fixtures/events";
import { writeReport } from "../replay/write-report";
import { processMeter } from "./process-meter";

const initial = 100_000;
const thirty = Array.from({ length: 30 }, (_, i) => i);
type Kind = "SALARY_CREDIT" | "BILL_PAY";
function money(id: string, seq: number, kind: Kind = "BILL_PAY", account = 1) {
  const ts = new Date(Date.UTC(2026, 11, 10, 23, 0, seq)).toISOString().slice(0, 19) + "+06:00";
  return { ...sample(kind, id, seq), ts, received_at: ts, amount: 1,
    account_id: "A-" + account, customer: { ...customer, id: "C-" + account } };
}
function start(id: string, accounts = 1, decline = false) {
  const e = sample("SESSION_START", id);
  return { ...e, config: { ...e.config, gap_timeout_ms: 1500, accounts: Array.from({ length: accounts }, (_, i) =>
    ({ account_id: "A-" + (i+1), customer_id: "C-" + (i+1), balance: initial })),
    rules: { version: "start", rules: [], default: { decision: decline ? "DECLINE" : "APPROVE", reason: "NONE" } } } };
}
function expectedMoney(balance: number, decision = "APPROVE", facts: Record<string, number> | undefined = {}) {
  return { decision, balance_after: balance, matched_rules: [], actions: [], reason_codes: ["NONE"], facts };
}
function credit(balance: number) {
  const { facts: _facts, ...expected } = expectedMoney(balance);
  return expected;
}
const ack = { decision: "ACK", matched_rules: [], actions: [], reason_codes: ["NONE"] };
interface Delivery {
  event: { session_id: string; seq: number };
  expected: Record<string, unknown>;
  delayMs?: number;
}
interface Observation { ms: number; wrong: boolean; timeout: boolean }
interface Row { name: string; times: Observation[]; calls: number; cpu?: number; rss?: number }
const percentage = (n: number, d: number) => (100 * n / d).toFixed(1) + "%";
function stats(times: number[]) {
  const ordered = [...times].sort((a,b) => a-b);
  const rank = (p: number) => ordered[Math.ceil(ordered.length*p)-1]!;
  return [times.reduce((a,b) => a+b,0)/times.length, rank(.5), rank(.95), rank(.99), rank(1)];
}

it("measures local HTTP bursts, checks each reply and enforces the ingress deadline", async () => {
  const boot = performance.now();
  const runtime = await auditRuntime();
  const rows: Row[] = [];
  const problems: string[] = [];
  try {
    const health = await runtime.health();
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({status:"ok"});
    const ready = performance.now() - boot;
    const readProcess = processMeter();
    async function seed(e: ReturnType<typeof start>) {
      const response = await runtime.post(e);
      expect(await response.json()).toEqual(ack);
    }
    async function measure(name: string, deliveries: Delivery[]) {
      const sessions = [...new Set(deliveries.map(d => d.event.session_id))];
      const calls = async () => (await Promise.all(sessions.map(id => runtime.snapshot(id))))
        .reduce((n, m) => n + m.sqlCalls, 0);
      const beforeSql = await calls();
      const before = readProcess?.();
      let rss = before?.rss ?? 0;
      const sampler = readProcess && setInterval(() => { rss = Math.max(rss, readProcess().rss); }, 10);
      let times: Observation[];
      try {
        times = await Promise.all(deliveries.map(async d => {
          if (d.delayMs) await sleep(d.delayMs);
          const begin = performance.now();
          let status = 0, wrong = true;
          let detail = "";
          try {
            const response = await runtime.post(d.event, AbortSignal.timeout(8000));
            status = response.status;
            const actual = await response.json() as Record<string, unknown>;
            if ("balance_after" in d.expected) {
              if (typeof actual.explanation === "string" && actual.explanation.trim()) delete actual.explanation;
            }
            wrong = status !== 200 || !isDeepStrictEqual(actual, d.expected);
            if (wrong) detail = JSON.stringify(actual);
          } catch (error) { detail = error instanceof Error ? error.name : "transport"; }
          const ms = performance.now() - begin;
          if (wrong) problems.push(`${name} seq ${d.event.seq} HTTP ${status} ${detail}`);
          return { ms, wrong, timeout: ms >= 8000 || status === 504 || detail === "TimeoutError" };
        }));
      } finally { clearInterval(sampler); }
      const end = readProcess?.();
      rows.push({ name, times, calls: await calls() - beforeSql,
        ...(end && before ? {cpu:end.cpuMs-before.cpuMs, rss:Math.max(rss,end.rss)} : {}) });
    }

    const ids = thirty.map(i => "perf-night-" + i);
    await Promise.all(ids.map(id => seed(start(id))));
    await measure("30 independent nights", ids.map(id => ({ event:money(id,2), expected:expectedMoney(initial-1) })));
    const accounts = "perf-accounts";
    await seed(start(accounts,30));
    await measure("One night, 30 accounts", thirty.map(i => ({event:money(accounts,i+2,"BILL_PAY",i+1),expected:expectedMoney(initial-1)})));
    for (const id of ["debits","mixed","reverse","copies","update","history","gap"]) await seed(start(id));
    await measure("One account, 30 debits", thirty.map(i => ({event:money("debits",i+2), expected:expectedMoney(initial-i-1)})));
    await measure("Alternating credit and debit", thirty.map(i => i%2 === 0
      ? {event:money("mixed",i+2,"SALARY_CREDIT"),expected:credit(initial+1)}
      : {event:money("mixed",i+2),expected:expectedMoney(initial)}));
    await measure("Reverse wave, first slot delayed", thirty.toReversed().map(i => ({
      event:money("reverse",i+2), expected:expectedMoney(initial-i-1), delayMs: i===0 ? 60 : 0,
    })));
    await measure("30 copies of one debit", thirty.map(() => ({event:money("copies",2),expected:expectedMoney(initial-1)})));
    const change = { ...sample("RULES_UPDATE","update",17),
      rules: { version:"decline",rules:[],default:{decision:"DECLINE",reason:"NONE"} } };
    await measure("Replacement during debits", thirty.toReversed().map(i => i===15 ? {event:change,expected:ack}
      : {event:money("update",i+2),expected:expectedMoney(initial-Math.min(i+1,15),i<15 ? "APPROVE":"DECLINE")}));

    const count = 2048;
    const emptySize = (await runtime.snapshot("history")).databaseBytes;
    for (let base=0; base<count; base+=30) {
      await Promise.all(thirty.filter(i=>base+i<count).map(async i=>{
        const r = await runtime.post(money("history",base+i+2));
        expect(await r.json()).toMatchObject({decision:"APPROVE",balance_after:initial-base-i-1});
      }));
    }
    const seededSize = (await runtime.snapshot("history")).databaseBytes;
    const update = {...sample("RULES_UPDATE","history",count+2), ts:money("history",count+2).ts,
      received_at:money("history",count+2).ts, rules:{version:"history",default:{decision:"APPROVE",reason:"NONE"},
        rules:[{id:"window",priority:1,enabled:true,text:"If the number of earlier bill payments of the same account in the 20 minutes before this one is less than 0, hold it as card testing and keep checking the rest."}]}};
    expect(await (await runtime.post(update)).json()).toEqual(ack);
    await measure("Indexed history after 2,048 debits", thirty.map(i=>({event:money("history",count+i+3),
      expected:expectedMoney(initial-count-i-1,"APPROVE",{"f.bills_20m":1199})})));
    const left="permit", right="refuse";
    await Promise.all([seed(start(left)), seed(start(right,1,true))]);
    await measure("Two conflicting live rulesets", thirty.map(i=>{
      const n=Math.floor(i/2), decline=i%2===1;
      return {event:money(decline?right:left,n+2),expected:expectedMoney(decline?initial:initial-n-1,decline?"DECLINE":"APPROVE")};
    }));
    await measure("Permanent gap, 1,500 ms", [{event:money("gap",3),expected:expectedMoney(initial-1)}]);

    const all = rows.flatMap(r=>r.times);
    const lines = ["# NIGHT WATCH local performance results","",
      `Measured ${new Date().toISOString()} on ${process.platform}/${process.arch}, Node ${process.version}. Cold startup through the first HTTP 200 health body took **${ready.toFixed(1)} ms**.`,
      "", "| Workload | Requests | Mean ms | p50 | p95 | p99 | Max | workerd CPU ms | Sampled RSS MiB | SQL calls | Wrong or failed | Timeouts |",
      "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
      ...rows.map(r => `| ${r.name} | ${r.times.length} | ${stats(r.times.map(t=>t.ms)).map(x=>x.toFixed(1)).join(" | ")} | ${r.cpu?.toFixed(1)??"n/a"} | ${r.rss?.toFixed(1)??"n/a"} | ${r.calls} | ${percentage(r.times.filter(t=>t.wrong).length,r.times.length)} | ${percentage(r.times.filter(t=>t.timeout).length,r.times.length)} |`),
      "",`Overall **${all.length} requests**, ${all.filter(t=>t.wrong).length} wrong or failed, ${all.filter(t=>t.timeout).length} timeouts. Mean / p50 / p95 / p99 / max in ms: ${stats(all.map(t=>t.ms)).map(x=>x.toFixed(1)).join(" / ")}.`,
      "", `The history database grew from ${emptySize.toLocaleString("en-US")} bytes after setup to ${seededSize.toLocaleString("en-US")} bytes after 2,048 synthetic debits (${Math.round((seededSize-emptySize)/count)} additional bytes per debit in this workload). Different payloads, decisions and indexes change this figure.`,
      "", "Each burst dispatches 30 HTTP requests to loopback workerd. The separate permanent-gap probe waits for abandonment. Setup, seeding and snapshots are outside timed windows. Timings cover submission through JSON body consumption and comparison. The oracle checks status and each field, including balances, facts, ordered arrays and explanation presence. A timeout includes a client abort at 8 s, a gateway 504 or a measured duration of at least 8 s.",
      "", "Percentiles use nearest rank. With 30 observations the p99 is the maximum. CPU is the aggregate Linux user plus system CPU delta for this run’s workerd processes, rounded to kernel ticks. RSS is their combined resident size sampled every 10 ms and at both endpoints. SQL calls count native SqlStorage.exec invocations on the participating objects, including sequencing. Billing counts rows and index writes. CPU per production isolate, edge transit time and hosted uptime require deployment measurements.",
      "", ...problems.slice(0,10), ""];
    writeReport("performance-results.md",lines.join("\n"));
    expect(ready).toBeLessThan(90_000);
    expect(problems).toEqual([]);
    expect(all.some(t=>t.timeout)).toBe(false);
  } finally { await runtime.close(); }
},120_000);
