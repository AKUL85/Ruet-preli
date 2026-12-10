import type { DomainEvent } from "../schemas/events";
import { canonicalPayload } from "../sessions/payload";

export interface AccountDirectory {
  owner(accountId: string): string | undefined;
  profile(customerId: string): { profile_json: string | null } | undefined;
}

export function sessionFieldError(event: DomainEvent, directory: AccountDirectory) {
  if (!("customer" in event)) return;
  if ("account_id" in event) {
    const owner = directory.owner(event.account_id);
    if (owner === undefined) return "UNKNOWN_ACCOUNT";
    if (event.type === "TRANSFER" && event.rail === "INTERNAL") {
      if (directory.owner(event.counterparty.account_id) === undefined) return "UNKNOWN_ACCOUNT";
      if (event.account_id === event.counterparty.account_id) return "INVALID_FIELD";
    }
    if (owner !== event.customer.id) return "INVALID_FIELD";
  }
  const customer = directory.profile(event.customer.id);
  if (!customer) return "INVALID_FIELD";
  if (customer.profile_json !== null && customer.profile_json !== canonicalPayload(event.customer)) {
    return "INVALID_FIELD";
  }
}
