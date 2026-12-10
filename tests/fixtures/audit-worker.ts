// Exclusive to Miniflare tests. Production Wrangler bundles src/index.ts.
import gateway, { BankingSession as ProductionSession } from "../../src/index";

declare const auditBuild: string;

export default gateway;
export class BankingSession extends ProductionSession {
  private calls = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    const execute = sql.exec.bind(sql);
    sql.exec = (query, ...parameters) => {
      this.calls++;
      return execute(query, ...parameters);
    };
  }
  auditSnapshot() { return { build: auditBuild, sqlCalls: this.calls, databaseBytes: this.ctx.storage.sql.databaseSize }; }
}
