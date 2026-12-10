import { expect, it } from "vitest";
import { features } from "../../../src/rule-compiler/features";
import { factReader } from "../../../src/rule-engine/facts";
import { validateFields, type DomainEvent } from "../../../src/schemas/events";
import type { EventType } from "../../../src/types/events";
import { withIndexedHistory } from "../../fixtures/feature-history";
import { customer, sample } from "../../fixtures/events";

const noon = Date.parse("2026-12-11T12:00:00+06:00");
function event(type: EventType, seq: number, offset: number, fields: Record<string, unknown> = {}): DomainEvent {
  const ts = new Date(noon + offset * 1000 + 6 * 3_600_000).toISOString().slice(0, 19) + "+06:00";
  const parsed = validateFields({ ...sample(type,"history",seq), ts, received_at:ts, ...fields });
  if ("error" in parsed) throw Error(type + ": " + parsed.error);
  return parsed.event;
}
const party = { ...sample("TRANSFER").counterparty, first_seen: null };

// RL §2. The first transfer has an account, customer, device and payee, and
// no card. The only payment is this 137-Taka transfer.
const firstTransfer: Record<string, number | null> = {
  agents_90m:0, bills_20m:0, card_30m:null, card_cnt_5m:null, card_count_10m:null,
  card_max_120m:null, card_max_30m:null, card_txn_15m:null, cash_count_60m:0, cash_max_45m:null,
  cashouts_10m:0, cp_senders_30m:1, cust_amt_60m:0, dev_big_60m:0, dev_fail_30m:0,
  dev_people_60m:0, devices_60m:0, failed_25m:0, failed_logins_20m:0, failed_logins_30m:0,
  failed_logins_45m:0, failed_logins_60m:0, last_memo:null, last_out_memo:null, last_reset_method:null,
  mins_since_device_change:null, mins_since_fail:null, mins_since_login:null, mins_since_out:null,
  mins_since_reset:null, mins_since_sim_swap:null, new_device:null, out_cnt_60m:0, out_count_10m:0,
  out_count_15m:0, out_count_20m:0, out_count_25m:0, out_count_30m:0, out_new_sum_90m:0,
  out_sum_30m_inc:137, out_sum_15m:0, out_sum_30m:0, out_sum_60m:0, out_sum_90m:0,
  payers_60m:0, senders_15m:1, senders_to_cp_60m:1, small_card_10m:null, tr_max_60m:null,
};
it("computes all 49 history features and all eight built-ins on the first eligible payment", () => {
  const now = event("TRANSFER",2,0,{amount:137,counterparty:party});
  withIndexedHistory([now],sql => {
    const read = factReader(sql,now,999);
    const expected = Object.fromEntries(Object.entries(firstTransfer).map(([key,val]) => ["f."+key,val]));
    expect(features.map(f => f.keyword).sort()).toEqual(Object.keys(expected).sort());
    for (const [key, value] of Object.entries(expected)) expect(read(key),key).toBe(value);
    const builtins = { "account.balance":999, "txn.hour":12, "txn.geo_is_home":true,
      "txn.amount_pct_of_monthly_avg":13700, "counterparty.is_new":true, "counterparty.first_seen_days":null,
      "counterparty.confirmed_fraud":false, "counterparty.mins_since_beneficiary_add":null };
    for (const [key, value] of Object.entries(builtins)) expect(read(key),key).toBe(value);
  });
});

it.each(["STUDENT","SALARIED","BUSINESS","ELDERLY","EXPAT_FAMILY","GENERAL"])(
  "reads the actual %s customer profile and preserves exact location and integer arithmetic", segment => {
    const profile = { ...customer, segment, avg_monthly_out:300, home_geo:"DHAKA" };
    const now = event("TRANSFER",2,0,{customer:profile,amount:100,geo:"Dhaka"});
    withIndexedHistory([now],sql => {
      const read = factReader(sql,now,1000);
      expect([read("event.customer.segment"),read("event.customer.home_geo"),read("txn.geo_is_home"),
        read("txn.amount_pct_of_monthly_avg")]).toEqual([segment,"DHAKA",false,33]);
      for (const key of ["event.received_at","event.risk_score","f.out_count_11m"]) expect(read(key)).toBeNull();
    });
  });

it("uses the latest add for this customer and payee and floors minutes across a Dhaka date change", () => {
  const add = sample("BENEFICIARY_ADD").beneficiary;
  const prior = [
    event("BENEFICIARY_ADD",2,-43_500),
    event("BENEFICIARY_ADD",3,-43_290),
    event("BENEFICIARY_ADD",4,-43_240,{customer:{...customer,id:"C-other"}}),
    event("BENEFICIARY_ADD",5,-43_220,{beneficiary:{...add,account_id:"X-other"}}),
  ];
  const now = event("TRANSFER",6,-43_171,{counterparty:{...party,first_seen:"2026-12-10"}});
  withIndexedHistory([...prior,now],sql => {
    const read = factReader(sql,now,1000);
    expect(read("counterparty.mins_since_beneficiary_add")).toBe(1); // 119 seconds
    expect(read("counterparty.first_seen_days")).toBe(1);
    expect(read("txn.hour")).toBe(0);
  });
});

it("keeps the latest null memo, empty value and absent key distinct from no counted events", () => {
  const prior = [
    event("TRANSFER",2,-150,{memo:"first"}),
    event("TRANSFER",3,-65,{memo:""}),
    event("MFS_CASHOUT",4,-59,{memo:null,device_id:"D-1",amount:20000}),
    event("LOGIN",5,-1,{success:false,amount:123456,device_id:"other"}),
  ];
  const transfer = event("TRANSFER",6,0,{amount:100,counterparty:party});
  const card = event("CARD_TXN",7,1);
  withIndexedHistory([...prior,transfer,card],sql => {
    const read = factReader(sql,transfer,1000);
    expect(read("f.last_memo")).toBe("");
    expect(read("f.last_out_memo")).toBeNull();
    expect(read("f.dev_big_60m")).toBe(0); // cash-out has no declared device
    expect(read("f.cust_amt_60m")).toBe(300); // LOGIN has no declared amount
    expect(read("f.dev_fail_30m")).toBe(0); // existing device, no qualifying failure
    const readCard = factReader(sql,card,1000);
    for (const key of ["f.dev_fail_30m","txn.geo_is_home","counterparty.is_new","f.payers_60m"]) {
      expect(readCard(key),key).toBeNull();
    }
  });
});

it("distinguishes exact identifier strings, including empty and canonically equivalent Unicode", () => {
  const prior = ["","é","e\u0301","é","D\u0000-1"].map((device_id,i) => event("LOGIN",2+i,-10+i,{device_id,success:false}));
  const now = event("TRANSFER",7,0,{device_id:""});
  withIndexedHistory([...prior,now],sql => {
    const read = factReader(sql,now,1000);
    expect(read("f.devices_60m")).toBe(4);
    expect(read("f.dev_fail_30m")).toBe(1);
  });
});

it("sums exactly beyond both Number.MAX_SAFE_INTEGER and SQLite's signed 64-bit range", () => {
  const count = 1025;
  const prior = Array.from({length:count},(_,i) => event("BILL_PAY",1024+i,i-count,{amount:Number.MAX_SAFE_INTEGER}));
  const now = event("TRANSFER",2049,0,{amount:17});
  withIndexedHistory([...prior,now],sql => {
    const read = factReader(sql,now,1000);
    const priorTotal = 1025n * 9007199254740991n;
    expect(read("f.out_sum_30m")).toBe(priorTotal);
    expect(read("f.out_sum_30m_inc")).toBe(priorTotal + 17n);
  });
});

it("uses indexed searches for all historical keys, the latest login and the beneficiary pair", () => {
  const now = event("TRANSFER",2,0);
  const card = event("CARD_TXN",3,1);
  withIndexedHistory([now,card],sql => {
    const observed = new Set<string>();
    const traced: Pick<SqlStorage,"exec"> = {
      exec<T extends Record<string, SqlStorageValue>>(query: string, ...args: SqlStorageValue[]) {
        const plan = sql.exec<{detail:string}>("EXPLAIN QUERY PLAN "+query,...args).toArray().map(row => row.detail).join("\n");
        expect(plan).toMatch(/SEARCH feature_history USING (?:COVERING )?INDEX history_/);
        expect(plan).not.toMatch(/SCAN feature_history/);
        observed.add(plan.match(/INDEX (history_\w+)/)![1]!);
        return sql.exec<T>(query,...args);
      },
    };
    const read = factReader(traced,now,1000);
    for (const key of ["f.out_sum_30m","f.failed_logins_45m","f.mins_since_login","f.mins_since_sim_swap",
      "f.dev_people_60m","f.payers_60m","counterparty.mins_since_beneficiary_add"]) read(key);
    factReader(traced,card,1000)("f.card_max_120m");
    expect(observed).toEqual(new Set(["history_account","history_customer","history_login","history_device",
      "history_payee","history_beneficiary","history_card"]));
  });
});

it("confirms the exact payee for every sender from the first qualifying FRAUD verdict onward", () => {
  const transfer = (seq: number, payee: string, sender = "1") => event("TRANSFER",seq,seq,{
    rail:"NPSB", account_id:"A-"+sender, customer:{...customer,id:"C-"+sender},
    counterparty:{...party, account_id:payee},
  });
  const payee = "X-\ud800";
  const before = transfer(2,payee);
  const after = transfer(8,payee,"2");
  const different = transfer(9,"X-\ufffd","2");
  const rows = [
    before, event("ANALYST_VERDICT",3,3,{ref_seq:2,verdict:"LEGIT"}),
    event("ANALYST_VERDICT",4,4,{ref_seq:2,verdict:"FRAUD"}),
    event("ANALYST_VERDICT",5,5,{ref_seq:2,verdict:"FRAUD"}),
    event("ANALYST_VERDICT",6,6,{ref_seq:9,verdict:"FRAUD"}),
    event("ANALYST_VERDICT",7,7,{ref_seq:2,verdict:"LEGIT"}), after, different,
  ];
  withIndexedHistory(rows,sql => {
    const confirmed = (e: DomainEvent) => factReader(sql,e,999)("counterparty.confirmed_fraud");
    expect([confirmed(before),confirmed(after),confirmed(different)]).toEqual([false,true,false]);
    expect(sql.exec("SELECT confirmed_at_seq FROM fraud_payees").toArray()).toEqual([{confirmed_at_seq:4}]);
  });
});
