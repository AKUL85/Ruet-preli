import { DatabaseSync, type SQLOutputValue, type SQLInputValue } from "node:sqlite";
import { SequenceCoordinator } from "../../src/sequencing/coordinator";
import { migrate } from "../../src/storage/schema";
import { SessionStore } from "../../src/storage/session-store";

// Only adapt the native SQLite cursor and transaction interfaces used by the
// repository. Queries, constraints, writes, rollbacks and file recovery are real.
export function openSession(path: string, arm: (time: number) => void, clock?: () => number) {
  const db = new DatabaseSync(path);
  const storage = {
    sql: {
      exec(statement: string, ...bindings: SQLInputValue[]) {
        let rows: Record<string, SQLOutputValue>[] = [];
        if (!bindings.length && /^\s*(?:CREATE|ALTER|DROP)\b/i.test(statement)) {
          // Node prepares only the first statement of a migration batch.
          db.exec(statement);
        } else {
          rows = db.prepare(statement).all(...bindings);
        }
        return {
          [Symbol.iterator]: () => rows[Symbol.iterator](),
          toArray: () => rows,
          one() {
            if (rows.length !== 1) throw Error("Expected one SQLite result");
            return rows[0];
          },
        };
      },
    },
    transactionSync<T>(operation: () => T): T {
      db.exec("BEGIN");
      try {
        const value = operation();
        db.exec("COMMIT");
        return value;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as DurableObjectStorage;
  migrate(storage);
  const store = new SessionStore(storage);
  return { db, sql: storage.sql, coordinator: new SequenceCoordinator(store, arm, clock) };
}

// Reconstruct the v4 layout in a disposable session to exercise upgrades
// with real committed responses, resolutions and balances.
export function restoreV4Layout(db: DatabaseSync): void {
  db.exec(`
    ALTER TABLE accounts ADD COLUMN available INTEGER NOT NULL DEFAULT 0
      CHECK (available BETWEEN -9007199254740991 AND 9007199254740991);
    ALTER TABLE accounts ADD COLUMN reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved BETWEEN 0 AND 9007199254740991);
    UPDATE accounts SET (available,reserved) = (SELECT available,reserved FROM account_ledger l WHERE l.account_id=accounts.account_id);
    DROP TABLE ledger_entries;
    DROP TABLE account_ledger;
    DROP TABLE hold_hours;
    DROP INDEX holds_by_resolution;
    ALTER TABLE holds DROP COLUMN dhaka_hour;
    ALTER TABLE holds DROP COLUMN counterparty_key;
    ALTER TABLE holds DROP COLUMN state;
    UPDATE schema_version SET version=4;
  `);
}
