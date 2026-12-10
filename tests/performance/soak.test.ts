import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { auditRuntime } from "../fixtures/audit-runtime";
import { sample } from "../fixtures/events";

function seconds(name: string, fallback: number) {
  const n = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(n) || n < 1 || n > 604800) throw Error("Invalid duration in " + name);
  return n * 1000;
}
const duration = seconds("NW_SOAK_SECONDS", 2);
const interval = seconds("NW_PROBE_SECONDS", duration > 60000 ? 60 : 1);

it("probes health, a new ledger operation and its exact duplicate throughout the observation window", async () => {
  const base = process.env.NW_SOAK_URL;
  const local = base ? undefined : await auditRuntime();
  const health = () => local ? local.health(AbortSignal.timeout(8000)) : fetch(new URL("/health",base),{signal:AbortSignal.timeout(8000)});
  const post = (e: unknown) => local ? local.post(e,AbortSignal.timeout(8000)) : fetch(new URL("/decide",base),{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(e),signal:AbortSignal.timeout(8000),
  });
  const id = "soak-" + randomUUID();
  let seq = 2, failed = 0, missed = 0, probes = 0, initialized = false;
  const begin = performance.now();
  let due = begin;
  try {
    do {
      await delay(Math.max(0,due-performance.now()));
      probes++;
      try {
        const h=await health();
        expect(h.status).toBe(200);
        expect(await h.json()).toEqual({status:"ok"});
        if (!initialized) {
          const r=await post(sample("SESSION_START",id));
          expect(r.status).toBe(200);
          expect(await r.json()).toMatchObject({decision:"ACK"});
          initialized=true;
        }
        // One second of simulated night per successful probe, independent of receipt time.
        const ts=new Date(Date.UTC(2026,11,10,23,0,seq)).toISOString().slice(0,19)+"+06:00";
        const e={...sample("SALARY_CREDIT",id,seq),amount:1,ts,received_at:ts};
        const r=await post(e);
        const bytes=await r.text();
        expect(r.status).toBe(200);
        expect(JSON.parse(bytes)).toMatchObject({decision:"APPROVE",balance_after:1000+seq-1});
        const duplicate=await post(e);
        expect(duplicate.status).toBe(200);
        expect(await duplicate.text()).toBe(bytes);
        seq++;
      } catch {
        failed++;
        console.error({message:"soak_probe_failed",probe:probes,at:new Date().toISOString()});
      }
      due+=interval;
      while(due<performance.now() && due<=begin+duration) { missed++; due+=interval; }
    } while(due<=begin+duration);
    await delay(Math.max(0,begin+duration-performance.now()));
    console.log({message:"soak_summary",elapsed_ms:Math.round(performance.now()-begin),probes,failed,missed});
    expect({failed,missed}).toEqual({failed:0,missed:0});
  } finally { await local?.close(); }
},duration+90_000);
