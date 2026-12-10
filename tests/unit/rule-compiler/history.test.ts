import { expect, it } from "vitest";
import { withIndexedHistory } from "../../fixtures/feature-history";
import { factReader } from "../../../src/rule-engine/facts";
import { validateFields, type DomainEvent } from "../../../src/schemas/events";
import type { EventType } from "../../../src/types/events";
import { sample, customer } from "../../fixtures/events";

function event(type: EventType, seq: number, fields: Record<string,unknown> = {}): DomainEvent {
  const result = validateFields({ ...sample(type,"features",seq), ...fields });
  if ("error" in result) throw Error(result.error);
  return result.event;
}
const party = { ...sample("TRANSFER").counterparty, first_seen: null };
const history = [
  event("LOGIN",2,{success:false}),event("LOGIN",3),
  event("SIM_SWAP",4),event("PASSWORD_RESET",5,{method:"SMS_OTP"}),event("DEVICE_CHANGE",6),
  event("TRANSFER",7,{amount:10000,counterparty:party,memo:""}),
  event("TRANSFER",8,{amount:10,account_id:"A-2",customer:{...customer,id:"C-2"}}),
  event("MFS_CASHOUT",9,{amount:77,memo:null}),event("CARD_TXN",10,{amount:100}),
  event("BILL_PAY",11,{amount:40}),event("LOGIN",12,{success:false,device_id:"OTHER"}),
];
const at = "2026-12-10T23:04:30+06:00";
const current = (type: EventType) => event(type,13,{ts:at,amount:3000,agent_id:"different-agent"});
const expected: Record<string, number | string | null> = {
  agents_90m:2, bills_20m:1, card_30m:1, card_cnt_5m:1, card_count_10m:1,
  card_max_120m:3000, card_max_30m:100, card_txn_15m:1, cash_count_60m:1, cash_max_45m:77,
  cashouts_10m:1, cp_senders_30m:2, cust_amt_60m:10000, dev_big_60m:1, dev_fail_30m:1,
  dev_people_60m:2, devices_60m:2, failed_25m:2, failed_logins_20m:2, failed_logins_30m:2,
  failed_logins_45m:2, failed_logins_60m:2, last_memo:"", last_out_memo:null, last_reset_method:"SMS_OTP",
  mins_since_device_change:4, mins_since_fail:4, mins_since_login:4, mins_since_out:4, mins_since_reset:4,
  mins_since_sim_swap:4, new_device:"D-2", out_cnt_60m:4, out_count_10m:4, out_count_15m:4,
  out_count_20m:4, out_count_25m:4, out_count_30m:4, out_new_sum_90m:10000, out_sum_30m_inc:13217,
  out_sum_15m:10217, out_sum_30m:10217, out_sum_60m:10217, out_sum_90m:10217,
  payers_60m:2, senders_15m:2, senders_to_cp_60m:2, small_card_10m:1, tr_max_60m:10000,
};
function read(key: string, now: DomainEvent, prior: DomainEvent[]) {
  const indexed = [...prior.filter(event => event.seq !== now.seq), now];
  return withIndexedHistory(indexed, sql => factReader(sql, now, 0)("f." + key));
}
it.each(Object.entries(expected))("computes %s from a mixed account, customer and device history", (key, value) => {
  const type = key.startsWith("card_") || key === "small_card_10m" ? "CARD_TXN" : key === "agents_90m" ? "MFS_CASHOUT" : "TRANSFER";
  expect(read(key,current(type),history)).toBe(value);
});
it("includes the lower time boundary and excludes earlier, future and current sequences", () => {
  const now = current("CARD_TXN");
  const log = ["22:59:29","22:59:30","23:04:30","23:04:31"].map((s,i) =>
    event("CARD_TXN",2+i,{ts:"2026-12-10T"+s+"+06:00"}));
  expect(read("card_cnt_5m",now,[...log,now])).toBe(2);
  expect(read("card_max_30m",current("TRANSFER"),log)).toBeNull();
  expect(read("card_max_30m",now,[])).toBeNull();
  expect(read("out_sum_30m",now,[])).toBe(0);
});
it("distinguishes current-inclusive sender counts and preserves large sums", () => {
  const now = event("TRANSFER",13,{ts:at,account_id:"A-3",customer:{...customer,id:"C-3"}});
  expect(read("payers_60m",now,history)).toBe(2);
  expect(read("senders_to_cp_60m",now,history)).toBe(3);
  const past = [event("TRANSFER",2,{amount:Number.MAX_SAFE_INTEGER}),event("BILL_PAY",3,{amount:2})];
  expect(read("out_sum_30m",current("TRANSFER"),past)).toBe(9007199254740993n);
});
