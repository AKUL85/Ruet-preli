import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { EventEnvelope } from "../../../src/types/events";
import { sample } from "../../fixtures/events";
import { openSession, restoreV4Layout } from "../../fixtures/sqlite-session";

it("backfills multiple journal batches and payee verdicts while preserving replay across two reopens", () => {
  const dir = mkdtempSync(join(tmpdir(),"nw-feature-migration-"));
  const open = () => openSession(join(dir,"night.sqlite"), () => {});
  let runtime = open();
  function send(input: EventEnvelope) {
    const ts = new Date(Date.UTC(2026,11,10,23,0,input.seq)).toISOString().slice(0,19) + "+06:00";
    const response = runtime.coordinator.submit({...input,ts,received_at:ts},undefined,0);
    if ("reply" in response) throw Error("Expected a contiguous sequence");
    expect(response.status).toBe(200);
    return response;
  }
  try {
    send(sample("SESSION_START"));
    const first = {...sample("TRANSFER"),rail:"BEFTN",
      counterparty:{...sample("TRANSFER").counterparty, account_id:"X-evidence"},memo:"old memo"};
    const original = send(first);
    send({...sample("ANALYST_VERDICT","sample",3),ref_seq:2});
    for (let seq=4; seq<=71; seq++) send({...sample("LOGIN","sample",seq),success:false});
    expect(send(first)).toEqual(original);

    restoreV4Layout(runtime.db);
    runtime.db.exec(`DROP TABLE feature_history;
      DROP TABLE fraud_payees;
      CREATE TABLE fraud_payees (account_id TEXT PRIMARY KEY);
      INSERT INTO fraud_payees VALUES ('X-evidence');
      UPDATE schema_version SET version=3`);
    runtime.db.close();
    runtime = open();
    expect(send(first)).toEqual(original);
    expect(runtime.db.prepare("SELECT count(*) AS n FROM feature_history").get()?.n).toBe(69);
    const subjects = [
      "number of earlier failed logins of the same customer in the 45 minutes before this event",
      "whether the analysts have confirmed this payee as a fraudster",
      "memo of the latest earlier transfer of the same account",
      "number of outgoing payments (transfers, MFS cash-outs, card payments or bill payments) from the same account in the 10 minutes before this one",
    ];
    const update = sample("RULES_UPDATE","sample",72);
    send({...update,rules:{...update.rules,rules:subjects.map((subject,i) => ({
      id:"r"+i, priority:i, enabled:true,
      text:"If the "+subject+" is missing or null, hold it as card testing and keep checking the rest.",
    }))}});
    const next = {...first, seq:73, amount:25};
    const response = send(next);
    expect(JSON.parse(response.body).facts).toEqual({"f.failed_logins_45m":68, "counterparty.confirmed_fraud":true,
      "f.last_memo":"old memo", "f.out_count_10m":1});
    runtime.db.close();
    runtime = open();
    expect(send(next)).toEqual(response);
    expect(runtime.db.prepare("SELECT count(*) AS n FROM feature_history").get()?.n).toBe(70);
    expect(runtime.db.prepare("SELECT count(*) AS n FROM fraud_payees").get()?.n).toBe(1);
  } finally {
    runtime.db.close();
    rmSync(dir,{recursive:true,force:true});
  }
});
