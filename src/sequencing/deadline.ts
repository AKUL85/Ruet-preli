import { errorReply } from "../api/responses";

// Measured from Worker ingress. Leave time for the DO response and HTTP transport.
export const requestBudgetMs = 8_000;
export const decisionBudgetMs = requestBudgetMs - 500;
export const gatewayBudgetMs = requestBudgetMs - 200;
export const timeoutReply = () => errorReply(504, "GATEWAY_TIMEOUT");
