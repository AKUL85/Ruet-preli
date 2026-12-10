import type { EventType } from "../types/events";

type Measure = "count" | "distinct" | "sum" | "max" | "since" | "latest";
export type HistoryKey = "account_id" | "customer.id" | "device_id" | "card_id" | "counterparty.account_id";
type Filter = "failed" | "successful" | "big" | "small" | "newPayee";
export type HistoryField = "agent_id" | "account_id" | "customer.id" | "device_id" | "memo" | "method" | "new_device_id";
export interface Feature {
  keyword: `f.${string}`;
  subject: string;
  types: readonly EventType[];
  key: HistoryKey;
  measure: Measure;
  minutes?: number;
  current?: boolean;
  field?: HistoryField;
  filter?: Filter;
}
const out: readonly EventType[] = ["TRANSFER","MFS_CASHOUT","CARD_TXN","BILL_PAY"];
export const outgoingWords = "outgoing payments (transfers, mfs cash-outs, card payments or bill payments)";
const login = ["LOGIN"] as const, card = ["CARD_TXN"] as const, cash = ["MFS_CASHOUT"] as const;
const transfer = ["TRANSFER"] as const, reset = ["PASSWORD_RESET"] as const, device = ["DEVICE_CHANGE"] as const;

const keyWords: Record<HistoryKey, string> = {
  account_id: "account", "customer.id": "customer", device_id: "device",
  card_id: "card", "counterparty.account_id": "payee account",
};
function windowed(name: string, windows: number[], measure: Measure, noun: string, types: readonly EventType[],
  key: HistoryKey, options: Pick<Feature, "current" | "field" | "filter"> = {}): Feature[] {
  return windows.map(minutes => ({
    keyword: `f.${name.replace("{n}", String(minutes))}`, types, key, measure, minutes, ...options,
    subject: noun + " of the same " + keyWords[key] + " in the " + minutes + " minutes before this event" +
      (options.current ? ", including this event if it qualifies" : ""),
  }));
}
function latest(name: string, subject: string, types: readonly EventType[], key: HistoryKey,
  field?: HistoryField, filter?: Filter): Feature {
  return { keyword: `f.${name}`, subject, types, key, measure: field ? "latest" : "since",
    ...(field ? { field } : {}), ...(filter ? { filter } : {}) };
}
// RL §2 pp. 11–15. The key, filters, lookback and inclusion belong to the
// keyword, independently of how a phrase referring to it was worded.
export const features: readonly Feature[] = [
  ...windowed("agents_90m",[90],"distinct","number of different agents among mfs cash-outs",cash,"account_id",{ current:true, field:"agent_id" }),
  ...windowed("bills_20m",[20],"count","number of earlier bill payments",["BILL_PAY"],"account_id"),
  ...([["card_30m",30],["card_cnt_5m",5],["card_count_10m",10],["card_txn_15m",15]] as const).flatMap(([name,n]) =>
    windowed(name,[n],"count","number of earlier card payments",card,"card_id")),
  ...windowed("card_max_120m",[120],"max","largest amount among card payments",card,"card_id",{current:true}),
  ...windowed("card_max_30m",[30],"max","largest amount among earlier card payments",card,"card_id"),
  ...windowed("cash_count_60m",[60],"count","number of earlier mfs cash-outs",cash,"customer.id"),
  ...windowed("cash_max_45m",[45],"max","largest amount among earlier mfs cash-outs",cash,"account_id"),
  ...windowed("cashouts_10m",[10],"count","number of earlier mfs cash-outs",cash,"account_id"),
  ...windowed("cp_senders_30m",[30],"distinct","number of different sending accounts among transfers",transfer,"counterparty.account_id",{current:true,field:"account_id"}),
  ...windowed("cust_amt_60m",[60],"sum","sum of amounts among earlier transfers or logins",["TRANSFER","LOGIN"],"customer.id"),
  ...windowed("dev_big_60m",[60],"count","number of earlier transfers or mfs cash-outs of at least 10000 taka",["TRANSFER","MFS_CASHOUT"],"device_id",{filter:"big"}),
  ...windowed("dev_fail_30m",[30],"count","number of earlier failed logins",login,"device_id",{filter:"failed"}),
  ...windowed("dev_people_60m",[60],"distinct","number of different customers among earlier logins or transfers",["LOGIN","TRANSFER"],"device_id",{field:"customer.id"}),
  ...windowed("devices_60m",[60],"distinct","number of different devices among earlier logins",login,"customer.id",{field:"device_id"}),
  ...windowed("failed_25m",[25],"count","number of earlier failed logins",login,"customer.id",{filter:"failed"}),
  ...windowed("failed_logins_{n}m",[20,30,45,60],"count","number of earlier failed logins",login,"customer.id",{filter:"failed"}),
  latest("last_memo","memo of the latest earlier transfer of the same account",transfer,"account_id","memo"),
  latest("last_out_memo","memo of the latest earlier transfer or mfs cash-out of the same account",["TRANSFER","MFS_CASHOUT"],"account_id","memo"),
  latest("last_reset_method","method of the latest earlier password reset of the same customer",reset,"customer.id","method"),
  latest("mins_since_device_change","minutes since the customer's latest device change",device,"customer.id"),
  latest("mins_since_fail","minutes since the customer's latest failed login",login,"customer.id",undefined,"failed"),
  latest("mins_since_login","minutes since the customer's latest successful login",login,"customer.id",undefined,"successful"),
  latest("mins_since_out","minutes since the same account's latest payment among " + outgoingWords,out,"account_id"),
  latest("mins_since_reset","minutes since the customer's latest password reset",reset,"customer.id"),
  latest("mins_since_sim_swap","minutes since the customer's latest sim swap",["SIM_SWAP"],"customer.id"),
  latest("new_device","new device of the latest earlier device change of the same customer",device,"customer.id","new_device_id"),
  ...windowed("out_cnt_60m",[60],"count","number of earlier " + outgoingWords,out,"account_id"),
  ...windowed("out_count_{n}m",[10,15,20,25,30],"count","number of earlier " + outgoingWords,out,"account_id"),
  ...windowed("out_new_sum_90m",[90],"sum","sum of amounts among earlier transfers to never-paid payees",transfer,"account_id",{filter:"newPayee"}),
  ...windowed("out_sum_30m_inc",[30],"sum","sum of amounts among " + outgoingWords,out,"account_id",{current:true}),
  ...windowed("out_sum_{n}m",[15,30,60,90],"sum","sum of amounts among earlier " + outgoingWords,out,"account_id"),
  ...windowed("payers_60m",[60],"distinct","number of different sending accounts among earlier transfers",transfer,"counterparty.account_id",{field:"account_id"}),
  ...windowed("senders_15m",[15],"distinct","number of different sending accounts among transfers",transfer,"counterparty.account_id",{field:"account_id",current:true}),
  ...windowed("senders_to_cp_60m",[60],"distinct","number of different sending accounts among transfers",transfer,"counterparty.account_id",{field:"account_id",current:true}),
  ...windowed("small_card_10m",[10],"count","number of earlier card payments of at most 100 taka",card,"card_id",{filter:"small"}),
  ...windowed("tr_max_60m",[60],"max","largest amount among earlier transfers",transfer,"account_id"),
];
