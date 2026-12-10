import { handleRequest } from "./router/gateway";

export { BankingSession } from "./durable-objects/banking-session";
export default { fetch: handleRequest } satisfies ExportedHandler<Env>;
