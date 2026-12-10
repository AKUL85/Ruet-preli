// RL §2 pp. 9–11. Each key has a precise spoken subject. Aliases also
// cover shorter forms where the subject identifies exactly one keyword.
export const fieldNames = {
  "event.type": ["event type", "type of this event"],
  "event.amount": ["amount", "amount in whole taka", "payment amount"],
  "event.account_id": ["customer's own account", "customer's account number", "account id"],
  "event.customer.id": ["customer", "customer id"],
  "event.customer.segment": ["customer's segment", "customer segment"],
  "event.customer.age_band": ["customer's age band", "customer age band"],
  "event.customer.account_age_days": ["days since the customer's account was opened", "account age in days"],
  "event.customer.last_active_days": ["days since the customer was last active before tonight"],
  "event.customer.avg_monthly_out": ["customer's average monthly outgoing amount in taka", "average monthly outgoing amount"],
  "event.customer.home_geo": ["customer's usual city or district", "customer's home city"],
  "event.geo": ["place where this event was made", "location of this event"],
  "event.device_id": ["device used", "device used for this event"],
  "event.rail": ["transfer rail", "rail"],
  "event.memo": ["memo", "payment memo"],
  "event.counterparty.account_id": ["payee's account", "payee account"],
  "event.counterparty.bank": ["payee's bank"],
  "event.counterparty.name": ["payee's name"],
  "event.counterparty.first_seen": ["date this customer first paid this payee"],
  "event.agent_id": ["mfs agent who paid the cash out", "agent id"],
  "event.card_id": ["card used", "card id"],
  "event.merchant.id": ["merchant", "merchant id"],
  "event.merchant.category": ["merchant's category", "merchant category", "what the merchant sells"],
  "event.merchant.country": ["merchant's country", "merchant country"],
  "event.entry_mode": ["how the card was used", "card entry mode"],
  "event.biller_category": ["kind of bill", "biller category"],
  "event.source": ["who paid the salary", "salary payer"],
  "event.source_country": ["where the remittance came from", "remittance source country"],
  "event.success": ["whether the login worked", "login success"],
  "event.old_device_id": ["device before the change"],
  "event.new_device_id": ["device after the change"],
  "event.method": ["how the password was reset", "password reset method"],
  "event.beneficiary.account_id": ["account saved as a payee", "saved payee's account"],
  "event.beneficiary.bank": ["saved payee's bank"],
  "event.beneficiary.name": ["saved payee's name"],
  "event.ref_seq": ["sequence of the earlier event the verdict is about"],
  "event.verdict": ["analyst's verdict", "verdict"],
  "account.balance": ["available balance", "what the customer could still spend just before this event"],
  "txn.hour": ["dhaka clock hour", "hour a clock in dhaka showed when the event happened"],
  "txn.geo_is_home": ["whether the location matches the customer's home", "whether this payment was made in the customer's home city"],
  "txn.amount_pct_of_monthly_avg": ["amount as a percentage of the customer's average monthly outgoing amount"],
  "counterparty.is_new": ["whether the payee is new", "whether this is a transfer to a payee this customer has never paid before"],
  "counterparty.first_seen_days": ["days since the customer first paid this payee"],
  "counterparty.confirmed_fraud": ["whether the analysts have confirmed this payee as a fraudster"],
  "counterparty.mins_since_beneficiary_add": ["full minutes since this customer last added this payee as a beneficiary"],
} as const;

export const spokenTypes = {
  "login": "LOGIN", "device change": "DEVICE_CHANGE", "sim swap": "SIM_SWAP",
  "password reset": "PASSWORD_RESET", "beneficiary add": "BENEFICIARY_ADD", "transfer": "TRANSFER",
  "mfs cash-out": "MFS_CASHOUT", "card payment": "CARD_TXN", "bill payment": "BILL_PAY",
  "salary credit": "SALARY_CREDIT", "incoming remittance": "REMITTANCE_IN", "analyst verdict": "ANALYST_VERDICT",
} as const;

const enumWords: Record<string, Record<string, string>> = {
  "event.type": spokenTypes,
  "event.rail": { npsb: "NPSB", beftn: "BEFTN", rtgs: "RTGS", internal: "INTERNAL" },
  "event.customer.segment": { student: "STUDENT", salaried: "SALARIED", business: "BUSINESS", elderly: "ELDERLY",
    "expat family": "EXPAT_FAMILY", general: "GENERAL" },
  "event.customer.age_band": Object.fromEntries(["18-25","26-35","36-45","46-59","60+"].map(v => [v,v])
    .concat([["60 or more", "60+"], ["aged 60 or more", "60+"]])),
  "event.entry_mode": { online: "ONLINE", pos: "POS", "point of sale": "POS" },
  "event.verdict": { fraud: "FRAUD", legit: "LEGIT" },
};
export function enumValue(fact: string, words: string): string | undefined {
  const choices = enumWords[fact];
  return choices && Object.hasOwn(choices, words) ? choices[words] : undefined;
}
