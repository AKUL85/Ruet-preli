import { indexEvent } from "../../src/storage/feature-history";
import type { DomainEvent } from "../../src/schemas/events";
import { openSession } from "./sqlite-session";

export function withIndexedHistory<T>(events: readonly DomainEvent[], inspect: (sql: SqlStorage) => T): T {
  const { db, sql } = openSession(":memory:", () => {});
  try {
    for (const event of events) {
      sql.exec(`INSERT INTO events (seq,type,ts,payload_json,http_status,response_json)
        VALUES (?, ?, ?, ?, 200, '{}')`, event.seq, event.type, event.ts, JSON.stringify(event));
      indexEvent(sql, event);
    }
    return inspect(sql);
  } finally { db.close(); }
}
