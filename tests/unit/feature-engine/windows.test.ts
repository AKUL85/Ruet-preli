import { expect, it } from "vitest";
import { factReader } from "../../../src/rule-engine/facts";
import { validateFields, type DomainEvent } from "../../../src/schemas/events";
import { withIndexedHistory } from "../../fixtures/feature-history";
import { customer, sample } from "../../fixtures/events";

type Key = "account" | "customer" | "device" | "card" | "payee";
type Source = "MFS_CASHOUT" | "BILL_PAY" | "CARD_TXN" | "TRANSFER" | "LOGIN";
type Reading = number | null;
interface Case {
  name: string;
  minutes: number;
  source: Source;
  key: Key;
  empty: Reading;
  atBoundary: number;
}

// RL §2 pp. 11–15. These cases do not consult the production descriptors.
// A qualifying earlier payment is 10000 Taka, a small card payment 100,
// and the current payment 17. Each candidate has a distinct agent/sender.
const cases: Case[] = [];
function add(name: string, minutes: number, source: Source, key: Key, empty: Reading, atBoundary: number) {
  cases.push({ name, minutes, source, key, empty, atBoundary });
}
add("agents_90m",90,"MFS_CASHOUT","account",1,2);
add("bills_20m",20,"BILL_PAY","account",0,1);
add("card_30m",30,"CARD_TXN","card",0,1);
add("card_cnt_5m",5,"CARD_TXN","card",0,1);
add("card_count_10m",10,"CARD_TXN","card",0,1);
add("card_txn_15m",15,"CARD_TXN","card",0,1);
add("card_max_120m",120,"CARD_TXN","card",17,10000);
add("card_max_30m",30,"CARD_TXN","card",null,10000);
add("cash_count_60m",60,"MFS_CASHOUT","customer",0,1);
add("cash_max_45m",45,"MFS_CASHOUT","account",null,10000);
add("cashouts_10m",10,"MFS_CASHOUT","account",0,1);
add("cp_senders_30m",30,"TRANSFER","payee",1,2);
add("cust_amt_60m",60,"TRANSFER","customer",0,10000);
add("dev_big_60m",60,"TRANSFER","device",0,1);
add("dev_fail_30m",30,"LOGIN","device",0,1);
add("dev_people_60m",60,"LOGIN","device",0,1);
add("devices_60m",60,"LOGIN","customer",0,1);
add("failed_25m",25,"LOGIN","customer",0,1);
for (const minutes of [20,30,45,60]) add("failed_logins_"+minutes+"m",minutes,"LOGIN","customer",0,1);
add("out_cnt_60m",60,"BILL_PAY","account",0,1);
for (const minutes of [10,15,20,25,30]) add("out_count_"+minutes+"m",minutes,"BILL_PAY","account",0,1);
add("out_new_sum_90m",90,"TRANSFER","account",0,10000);
add("out_sum_30m_inc",30,"BILL_PAY","account",17,10017);
for (const minutes of [15,30,60,90]) add("out_sum_"+minutes+"m",minutes,"BILL_PAY","account",0,10000);
add("payers_60m",60,"TRANSFER","payee",0,1);
add("senders_15m",15,"TRANSFER","payee",1,2);
add("senders_to_cp_60m",60,"TRANSFER","payee",1,2);
add("small_card_10m",10,"CARD_TXN","card",0,1);
add("tr_max_60m",60,"TRANSFER","account",null,10000);

const noon = Date.UTC(2026,11,11,12);
function record(test: Case, seq: number, offsetSeconds: number): DomainEvent {
  const now = seq === 5;
  const ts = new Date(noon + offsetSeconds * 1000).toISOString().slice(0,19) + "+06:00";
  const type = now && test.source === "LOGIN" ? "TRANSFER" : test.source;
  const group = (key: Key) => key === test.key && seq !== 4 ? "same" : String(seq);
  const amount = now ? 17 : test.name === "small_card_10m" ? 100 : seq === 3 ? 10000 : 50000;
  const event = {
    ...sample(type,"windows",seq), ts, received_at:ts, amount, customer:{...customer,id:"C-"+group("customer")},
    account_id:"A-"+group("account"), device_id:"D-"+group("device"), card_id:"card-"+group("card"),
    rail:"NPSB", counterparty:{...sample("TRANSFER").counterparty, account_id:"X-"+group("payee"), first_seen:null},
    success:false, agent_id:"agent-"+seq,
  };
  const parsed = validateFields(event);
  if ("error" in parsed) throw Error(parsed.error);
  return parsed.event;
}

it.each(cases)("checks the cutoff, grouping key and current-event convention for f.$name", test => {
  const now = record(test,5,0);
  const outside = record(test,2,-test.minutes*60-1);
  const edge = record(test,3,-test.minutes*60);
  const wrongKey = record(test,4,-1);
  function read(rows: DomainEvent[]) {
    return withIndexedHistory([...rows,now],sql => factReader(sql,now,1000)("f."+test.name));
  }
  expect(read([])).toBe(test.empty);
  expect(read([edge])).toBe(test.atBoundary);
  expect(read([outside,wrongKey])).toBe(test.empty);
  expect(read([outside,edge,wrongKey])).toBe(test.atBoundary);
});
