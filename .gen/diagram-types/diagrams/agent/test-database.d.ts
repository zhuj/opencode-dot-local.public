import type { AgentSqlDatabase } from "./journal.js";
/** Test-only adapter: production never falls back from Bun to another SQLite implementation. */
export declare function nodeTestDatabase(path: string): AgentSqlDatabase;
