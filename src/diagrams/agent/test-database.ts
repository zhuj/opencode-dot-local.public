import { createRequire } from "node:module";
import type { AgentSqlDatabase } from "./journal.js";

/** Test-only adapter: production never falls back from Bun to another SQLite implementation. */
export function nodeTestDatabase(path: string): AgentSqlDatabase {
  const require = createRequire(import.meta.url);
  if (typeof Bun !== "undefined") {
    const { Database } = require("bun:sqlite") as typeof import("bun:sqlite");
    return new Database(path, { create: true, strict: true }) as unknown as AgentSqlDatabase;
  }
  const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
  const database = new DatabaseSync(path);
  return {
    exec(sql) {
      return database.exec(sql);
    },
    query(sql) {
      return database.prepare(sql) as unknown as ReturnType<AgentSqlDatabase["query"]>;
    },
    transaction<T>(work: () => T) {
      return {
        immediate(): T {
          database.exec("BEGIN IMMEDIATE");
          try {
            const result = work();
            database.exec("COMMIT");
            return result;
          } catch (error) {
            database.exec("ROLLBACK");
            throw error;
          }
        },
      };
    },
    close() {
      database.close();
    },
  };
}
