import { randomUUID } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { hostname } from "node:os";
import { dirname } from "node:path";
import {
  type AgentAdmissionStatus,
  type AgentAttachmentDeletion,
  type AgentAttention,
  type AgentChildSessionEntry,
  type AgentDiagramAttachment,
  AgentError,
  type AgentEvent,
  type AgentMessage,
  type AgentProposal,
  type AgentRun,
  type AgentSession,
  type AgentSessionDeletion,
  type AgentToolInvocation,
} from "./contracts.js";

export interface JournalRecords {
  session: AgentSession;
  run: AgentRun;
  message: AgentMessage;
  attention: AgentAttention;
  tool: AgentToolInvocation;
  proposal: AgentProposal;
  attachment: AgentDiagramAttachment;
  deletion: AgentSessionDeletion;
  attachmentDeletion: AgentAttachmentDeletion;
}
export type AgentRecordKind = keyof JournalRecords;
type Kind = AgentRecordKind;
const tables: Record<Kind, string> = {
  session: "agent_sessions",
  run: "agent_runs",
  message: "agent_messages",
  attention: "agent_attention",
  tool: "agent_tools",
  proposal: "agent_proposals",
  attachment: "agent_attachments",
  deletion: "agent_session_deletions",
  attachmentDeletion: "agent_attachment_deletions",
};
export type AgentHistoryKind = "run" | "message" | "attention" | "tool" | "proposal";
export interface AgentHistoryKey {
  createdAt: string;
  kind: AgentHistoryKind;
  id: string;
}
export interface AgentHistoryRecord extends AgentHistoryKey {
  record: JournalRecords[AgentHistoryKind];
}
type JsonRow = { body: string };
export interface AgentSqlStatement {
  run(...values: Array<string | number | null>): { lastInsertRowid: number | bigint };
  get(...values: Array<string | number | null>): unknown;
  all(...values: Array<string | number | null>): unknown[];
}
export interface AgentSqlDatabase {
  exec(sql: string): unknown;
  query(sql: string): AgentSqlStatement;
  transaction<T>(work: () => T): { immediate(): T };
  close(): unknown;
}

/**
 * Operator reclaim for an ambiguous abandoned owner (DIA-02): deletes the
 * owner row only when the caller supplies the exact owner_id read from the
 * journal, its heartbeat is stale, its hostname is this host, and its
 * PID is no longer alive. A live same-host dispatcher is therefore
 * never reclaimable. Foreign-host owners (a journal moved between
 * machines) are never reclaimed by code, because this host cannot prove
 * that PID is dead; operators must verify the original host is offline
 * and remove the owner row manually (e.g. with sqlite3) for moved
 * journals. Returns whether one row was reclaimed.
 */
export function reclaimAgentJournalOwner(
  path: string,
  expectedOwnerId: string,
  options: {
    databaseFactory?: (path: string) => AgentSqlDatabase;
    now?: number;
    staleAfterMs?: number;
  } = {},
): boolean {
  let database: AgentSqlDatabase;
  if (options.databaseFactory) database = options.databaseFactory(path);
  else {
    const { Database } = createRequire(import.meta.url)(
      "bun:sqlite",
    ) as typeof import("bun:sqlite");
    database = new Database(path, { strict: true }) as unknown as AgentSqlDatabase;
  }
  try {
    const owner = database
      .query("SELECT owner_id, pid, hostname, heartbeat_at FROM agent_owner WHERE id=1")
      .get() as { owner_id: string; pid: number; hostname: string; heartbeat_at: number } | null;
    const now = options.now ?? Date.now(),
      staleAfterMs = options.staleAfterMs ?? 5 * 60_000;
    if (!owner || owner.owner_id !== expectedOwnerId || owner.heartbeat_at > now - staleAfterMs)
      return false;
    if (owner.hostname !== hostname()) return false;
    {
      let alive = false;
      try {
        process.kill(owner.pid, 0);
        alive = true;
      } catch (error) {
        alive = (error as NodeJS.ErrnoException).code !== "ESRCH";
      }
      if (alive) return false;
    }
    const result = database
      .query("DELETE FROM agent_owner WHERE id=1 AND owner_id=? AND heartbeat_at<?")
      .run(expectedOwnerId, now - staleAfterMs) as { changes?: number };
    return Number(result.changes ?? 0) === 1;
  } finally {
    database.close();
  }
}

/** Private durable journal. Source storage and model indexes are deliberately separate. */
export class AgentJournal {
  private readonly db: AgentSqlDatabase;
  private readonly ownerId = randomUUID();
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private closed = false;
  private ownershipLost = false;

  constructor(
    readonly path: string,
    readonly workspaceId: string,
    databaseFactory?: (path: string) => AgentSqlDatabase,
  ) {
    if (path !== ":memory:") {
      // DIA-06: validate and tighten the owned directory and any existing
      // journal files before SQLite creates or writes anything, and fail
      // closed on validation or chmod errors other than absence.
      const directory = dirname(path);
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const dirInfo = lstatSync(directory);
      if (!dirInfo.isDirectory() || dirInfo.isSymbolicLink())
        throw new AgentError(
          "JOURNAL_PATH",
          "The agent journal directory must be a real directory.",
          409,
        );
      try {
        chmodSync(directory, 0o700);
      } catch (error) {
        throw new AgentError(
          "JOURNAL_PATH",
          `The agent journal directory ${directory} could not be made private: ${error instanceof Error ? error.message : String(error)}`,
          409,
        );
      }
      for (const file of [path, `${path}-wal`, `${path}-shm`]) {
        let info: ReturnType<typeof lstatSync>;
        try {
          info = lstatSync(file);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
          throw error;
        }
        if (!info.isFile() || info.isSymbolicLink())
          throw new AgentError(
            "JOURNAL_PATH",
            "The agent journal path must be a regular file.",
            409,
          );
        try {
          chmodSync(file, 0o600);
        } catch (error) {
          throw new AgentError(
            "JOURNAL_PATH",
            `The agent journal file ${file} could not be made private: ${error instanceof Error ? error.message : String(error)}`,
            409,
          );
        }
      }
    }
    if (databaseFactory) this.db = databaseFactory(path);
    else {
      const { Database } = createRequire(import.meta.url)(
        "bun:sqlite",
      ) as typeof import("bun:sqlite");
      this.db = new Database(path, { create: true, strict: true }) as unknown as AgentSqlDatabase;
    }
    try {
      this.db.exec(
        "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;",
      );
      const version = this.db.query("PRAGMA user_version").get() as { user_version: number };
      if (version.user_version > 3)
        throw new AgentError("JOURNAL_VERSION", "This agent journal requires a newer editor.", 409);
      this.db
        .transaction(() => {
          this.db.exec(`
          CREATE TABLE IF NOT EXISTS agent_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS agent_owner (id INTEGER PRIMARY KEY CHECK(id=1), owner_id TEXT NOT NULL, pid INTEGER NOT NULL, hostname TEXT NOT NULL, heartbeat_at INTEGER NOT NULL);
          CREATE TABLE IF NOT EXISTS agent_sessions (id TEXT PRIMARY KEY, version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS agent_runs (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES agent_sessions(id), turn INTEGER NOT NULL, state TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, body TEXT NOT NULL, UNIQUE(session_id,turn));
          CREATE INDEX IF NOT EXISTS agent_runs_queue ON agent_runs(state,created_at);
          CREATE INDEX IF NOT EXISTS agent_runs_session ON agent_runs(session_id,turn);
          CREATE TABLE IF NOT EXISTS agent_messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES agent_sessions(id), run_id TEXT NOT NULL REFERENCES agent_runs(id), created_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS agent_messages_session ON agent_messages(session_id,created_at);
          CREATE INDEX IF NOT EXISTS agent_messages_run ON agent_messages(run_id);
          CREATE TABLE IF NOT EXISTS agent_attention (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES agent_sessions(id), run_id TEXT NOT NULL REFERENCES agent_runs(id), state TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS agent_attention_state ON agent_attention(state,created_at);
          CREATE TABLE IF NOT EXISTS agent_tools (id TEXT PRIMARY KEY, session_id TEXT REFERENCES agent_sessions(id), state TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS agent_tools_state ON agent_tools(state,created_at);
          CREATE TABLE IF NOT EXISTS agent_admissions (operation TEXT NOT NULL, request_id TEXT NOT NULL, digest TEXT NOT NULL, record_id TEXT NOT NULL, PRIMARY KEY(operation,request_id));
          CREATE INDEX IF NOT EXISTS agent_admissions_record ON agent_admissions(record_id);
          CREATE TABLE IF NOT EXISTS agent_retired_admissions (operation TEXT NOT NULL, request_id TEXT NOT NULL, session_id TEXT NOT NULL, deleted_at TEXT NOT NULL, PRIMARY KEY(operation,request_id), FOREIGN KEY(operation,request_id) REFERENCES agent_admissions(operation,request_id));
          CREATE TABLE IF NOT EXISTS agent_session_deletions (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS agent_attachments (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS agent_attachment_deletions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS agent_proposals (id TEXT PRIMARY KEY, session_id TEXT, state TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, body TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS agent_proposals_state ON agent_proposals(state,created_at);
          CREATE INDEX IF NOT EXISTS agent_proposals_session ON agent_proposals(session_id,created_at);
          CREATE TABLE IF NOT EXISTS agent_events (sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, type TEXT NOT NULL, created_at TEXT NOT NULL, session_id TEXT, run_id TEXT, data TEXT NOT NULL);
          PRAGMA user_version=3;
        `);
          const identity = this.db
            .query("SELECT value FROM agent_meta WHERE key=?")
            .get("workspace") as { value: string } | null;
          if (identity && identity.value !== workspaceId)
            throw new AgentError(
              "JOURNAL_WORKSPACE",
              "This journal belongs to a different workspace.",
              409,
            );
          this.db
            .query("INSERT OR IGNORE INTO agent_meta(key,value) VALUES(?,?)")
            .run("workspace", workspaceId);
          this.acquireOwner();
        })
        .immediate();
      if (path !== ":memory:")
        for (const file of [path, `${path}-wal`, `${path}-shm`]) {
          try {
            chmodSync(file, 0o600);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          }
        }
      this.heartbeat = setInterval(() => {
        this.refreshHeartbeat();
      }, 15_000);
      this.heartbeat.unref?.();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private acquireOwner(): void {
    const owner = this.db.query("SELECT * FROM agent_owner WHERE id=1").get() as {
      owner_id: string;
      pid: number;
      hostname: string;
    } | null;
    if (owner) {
      let alive = owner.hostname !== hostname();
      if (!alive) {
        try {
          process.kill(owner.pid, 0);
          alive = true;
        } catch (error) {
          alive = (error as NodeJS.ErrnoException).code !== "ESRCH";
        }
      }
      if (alive)
        throw new AgentError(
          "AGENT_HOST_RUNNING",
          "Another editor agent host owns this workspace journal.",
          409,
        );
    }
    this.db
      .query(
        "INSERT INTO agent_owner(id,owner_id,pid,hostname,heartbeat_at) VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET owner_id=excluded.owner_id,pid=excluded.pid,hostname=excluded.hostname,heartbeat_at=excluded.heartbeat_at",
      )
      .run(this.ownerId, process.pid, hostname(), Date.now());
  }

  /**
   * Refresh the owner heartbeat. Returns false when ownership is gone
   * (zero-row update): this owner has been displaced and fences itself
   * off from further writes via assertOwnership.
   */
  refreshHeartbeat(): boolean {
    if (this.closed || this.ownershipLost) return false;
    try {
      const result = this.db
        .query("UPDATE agent_owner SET heartbeat_at=? WHERE id=1 AND owner_id=?")
        .run(Date.now(), this.ownerId) as { changes?: number };
      if (Number(result.changes ?? 0) !== 1) {
        this.ownershipLost = true;
        if (this.heartbeat) clearInterval(this.heartbeat);
        return false;
      }
      return true;
    } catch {
      /* A failed heartbeat never grants another process permission to dispatch. */ return false;
    }
  }

  assertOwnership(): void {
    if (this.ownershipLost)
      throw new AgentError(
        "AGENT_OWNER_LOST",
        "This agent journal owner was displaced; restart the agent host.",
        409,
      );
    const owner = this.db.query("SELECT owner_id FROM agent_owner WHERE id=1").get() as {
      owner_id: string;
    } | null;
    if (!owner || owner.owner_id !== this.ownerId) {
      this.ownershipLost = true;
      if (this.heartbeat) clearInterval(this.heartbeat);
      throw new AgentError(
        "AGENT_OWNER_LOST",
        "This agent journal owner was displaced; restart the agent host.",
        409,
      );
    }
  }

  atomic<T>(work: () => T): T {
    // Ownership is verified inside the immediate transaction, so a
    // reclaim on another connection cannot interleave between the check
    // and the protected writes (the reclaim DELETE blocks on this
    // transaction's writer lock until commit).
    return this.db
      .transaction(() => {
        this.assertOwnership();
        return work();
      })
      .immediate();
  }

  get<K extends Kind>(kind: K, id: string): JournalRecords[K] | undefined {
    const row = this.db
      .query(`SELECT body FROM ${tables[kind]} WHERE id=?`)
      .get(id) as JsonRow | null;
    return row ? (JSON.parse(row.body) as JournalRecords[K]) : undefined;
  }

  list<K extends Kind>(
    kind: K,
    options: { sessionId?: string; states?: string[]; limit?: number; newest?: boolean } = {},
  ): JournalRecords[K][] {
    const clauses: string[] = [];
    const args: Array<string | number> = [];
    if (options.sessionId) {
      clauses.push(kind === "session" ? "id=?" : "session_id=?");
      args.push(options.sessionId);
    }
    if (options.states?.length) {
      clauses.push(`state IN (${options.states.map(() => "?").join(",")})`);
      args.push(...options.states);
    }
    const limit = Math.max(1, Math.min(options.limit ?? 10_000, 10_000));
    args.push(limit);
    const rows = this.db
      .query(
        `SELECT body FROM ${tables[kind]}${clauses.length ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY created_at ${options.newest ? "DESC" : "ASC"}, rowid ${options.newest ? "DESC" : "ASC"} LIMIT ?`,
      )
      .all(...args) as JsonRow[];
    return rows.map((row) => JSON.parse(row.body) as JournalRecords[K]);
  }

  count(kind: Kind, states?: string[], sessionId?: string): number {
    const clauses: string[] = [];
    const args: string[] = [];
    if (states?.length) {
      clauses.push(`state IN (${states.map(() => "?").join(",")})`);
      args.push(...states);
    }
    if (sessionId) {
      clauses.push(kind === "session" ? "id=?" : "session_id=?");
      args.push(sessionId);
    }
    return (
      this.db
        .query(
          `SELECT count(*) AS n FROM ${tables[kind]}${clauses.length ? ` WHERE ${clauses.join(" AND ")}` : ""}`,
        )
        .get(...args) as { n: number }
    ).n;
  }

  all<K extends "run" | "message" | "attention" | "tool" | "proposal">(
    kind: K,
    sessionId: string,
  ): JournalRecords[K][] {
    const rows = this.db
      .query(
        `SELECT body FROM ${tables[kind]} WHERE session_id=? ORDER BY created_at ASC,rowid ASC`,
      )
      .all(sessionId) as JsonRow[];
    return rows.map((row) => JSON.parse(row.body) as JournalRecords[K]);
  }
  incompleteAssistantMessages(runId: string): AgentMessage[] {
    const rows = this.db
      .query(`SELECT body FROM agent_messages
      WHERE run_id=? AND json_extract(body,'$.role')='assistant' AND json_extract(body,'$.complete')=0
      ORDER BY created_at ASC,rowid ASC`)
      .all(runId) as JsonRow[];
    return rows.map((row) => JSON.parse(row.body) as AgentMessage);
  }
  latestRuns(): AgentRun[] {
    return (
      this.db
        .query(
          "SELECT r.body FROM agent_runs r JOIN (SELECT session_id,max(turn) AS turn FROM agent_runs GROUP BY session_id) latest ON r.session_id=latest.session_id AND r.turn=latest.turn",
        )
        .all() as JsonRow[]
    ).map((row) => JSON.parse(row.body) as AgentRun);
  }

  childSessions(
    parentSessionId: string,
    before: Pick<AgentChildSessionEntry, "createdAt" | "childSessionId"> | undefined,
    limit: number,
  ): AgentChildSessionEntry[] {
    const boundary = before ? "AND (s.created_at,s.id) < (?,?)" : "";
    const values = before
      ? [parentSessionId, before.createdAt, before.childSessionId, limit]
      : [parentSessionId, limit];
    const rows = this.db
      .query(
        `SELECT s.id AS childSessionId,r.id AS runId,s.created_at AS createdAt,r.state,
         json_extract(s.body,'$.title') AS title,json_extract(s.body,'$.archived') AS archived
         FROM agent_sessions s JOIN agent_runs r
         ON r.id=json_extract(s.body,'$.initialRunId') AND r.session_id=s.id AND r.turn=1
         WHERE json_extract(s.body,'$.parentSessionId')=? ${boundary}
         ORDER BY s.created_at DESC,s.id DESC LIMIT ?`,
      )
      .all(...values) as Array<Omit<AgentChildSessionEntry, "archived"> & { archived: number }>;
    return rows.map(({ archived, ...entry }) => ({ ...entry, archived: archived === 1 }));
  }

  history(
    sessionId: string,
    before: AgentHistoryKey | undefined,
    limit: number,
  ): AgentHistoryRecord[] {
    const kinds: AgentHistoryKind[] = ["run", "message", "attention", "tool", "proposal"];
    const union = kinds
      .map(
        (kind) =>
          `SELECT '${kind}' AS kind,id,created_at,body FROM ${tables[kind]} WHERE session_id=?`,
      )
      .join(" UNION ALL ");
    const values: Array<string | number> = kinds.map(() => sessionId);
    let boundary = "";
    if (before) {
      boundary =
        "WHERE created_at<? OR (created_at=? AND kind<?) OR (created_at=? AND kind=? AND id<?)";
      values.push(
        before.createdAt,
        before.createdAt,
        before.kind,
        before.createdAt,
        before.kind,
        before.id,
      );
    }
    values.push(limit);
    const rows = this.db
      .query(
        `SELECT * FROM (${union}) ${boundary} ORDER BY created_at DESC,kind DESC,id DESC LIMIT ?`,
      )
      .all(...values) as Array<
      JsonRow & { id: string; kind: AgentHistoryKind; created_at: string }
    >;
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      createdAt: row.created_at,
      record: JSON.parse(row.body),
    }));
  }

  put<K extends Kind>(kind: K, record: JournalRecords[K]): void {
    this.assertOwnership();
    const body = JSON.stringify(record);
    if (kind === "session") {
      const r = record as AgentSession;
      this.db
        .query(
          "INSERT INTO agent_sessions(id,version,created_at,updated_at,body) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,updated_at=excluded.updated_at,body=excluded.body",
        )
        .run(r.id, r.version, r.createdAt, r.updatedAt, body);
    } else if (kind === "run") {
      const r = record as AgentRun;
      this.db
        .query(
          "INSERT INTO agent_runs(id,session_id,turn,state,version,created_at,body) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,version=excluded.version,body=excluded.body",
        )
        .run(r.id, r.sessionId, r.turn, r.state, r.version, r.createdAt, body);
    } else if (kind === "message") {
      const r = record as AgentMessage;
      this.db
        .query(
          "INSERT INTO agent_messages(id,session_id,run_id,created_at,body) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
        )
        .run(r.id, r.sessionId, r.runId, r.createdAt, body);
    } else if (kind === "attention") {
      const r = record as AgentAttention;
      this.db
        .query(
          "INSERT INTO agent_attention(id,session_id,run_id,state,version,created_at,body) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,version=excluded.version,body=excluded.body",
        )
        .run(r.id, r.sessionId, r.runId, r.status, r.version, r.createdAt, body);
    } else if (kind === "tool") {
      const r = record as AgentToolInvocation;
      this.db
        .query(
          "INSERT INTO agent_tools(id,session_id,state,version,created_at,body) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET session_id=excluded.session_id,state=excluded.state,version=excluded.version,body=excluded.body",
        )
        .run(r.id, r.sessionId ?? null, r.state, r.version, r.createdAt, body);
    } else if (kind === "proposal") {
      const r = record as AgentProposal;
      this.db
        .query(
          "INSERT INTO agent_proposals(id,session_id,state,version,created_at,body) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,version=excluded.version,body=excluded.body",
        )
        .run(r.id, r.sessionId ?? null, r.state, r.version, r.createdAt, body);
    } else if (kind === "attachment") {
      const r = record as AgentDiagramAttachment;
      this.db
        .query("INSERT INTO agent_attachments(id,created_at,body) VALUES(?,?,?)")
        .run(r.id, r.createdAt, body);
    } else if (kind === "deletion") {
      const r = record as AgentSessionDeletion;
      this.db
        .query(
          "INSERT INTO agent_session_deletions(id,session_id,version,created_at,body) VALUES(?,?,?,?,?)",
        )
        .run(r.id, r.sessionId, r.version, r.deletedAt, body);
    } else if (kind === "attachmentDeletion") {
      const r = record as AgentAttachmentDeletion;
      this.db
        .query("INSERT INTO agent_attachment_deletions(id,created_at,body) VALUES(?,?,?)")
        .run(r.id, r.deletedAt, body);
    }
  }

  admission(operation: string, requestId: string, digest: string): string | undefined {
    const row = this.db
      .query("SELECT digest,record_id FROM agent_admissions WHERE operation=? AND request_id=?")
      .get(operation, requestId) as { digest: string; record_id: string } | null;
    if (row && row.digest !== digest)
      throw new AgentError(
        "ADMISSION_CONFLICT",
        "This request ID already belongs to different input.",
        409,
      );
    if (
      row &&
      this.db
        .query("SELECT deleted_at FROM agent_retired_admissions WHERE operation=? AND request_id=?")
        .get(operation, requestId)
    )
      throw new AgentError(
        "ADMISSION_RETIRED",
        "This request was accepted previously and its retained record was removed. It will not be dispatched or captured again.",
        410,
      );
    return row?.record_id;
  }
  admissionRecord(operation: string, requestId: string): string | undefined {
    return (
      this.db
        .query("SELECT record_id FROM agent_admissions WHERE operation=? AND request_id=?")
        .get(operation, requestId) as { record_id: string } | null
    )?.record_id;
  }
  remember(operation: string, requestId: string, digest: string, recordId: string): void {
    this.assertOwnership();
    this.db
      .query("INSERT INTO agent_admissions(operation,request_id,digest,record_id) VALUES(?,?,?,?)")
      .run(operation, requestId, digest, recordId);
  }
  admissionStatus(operation: string, requestId: string): AgentAdmissionStatus {
    const row = this.db
      .query(
        "SELECT a.record_id,r.deleted_at FROM agent_admissions a LEFT JOIN agent_retired_admissions r USING(operation,request_id) WHERE a.operation=? AND a.request_id=?",
      )
      .get(operation, requestId) as { record_id: string; deleted_at: string | null } | null;
    return {
      admitted: !!row,
      operation,
      ...(row ? { recordId: row.record_id } : {}),
      ...(row?.deleted_at ? { retired: true, deletedAt: row.deleted_at } : {}),
    };
  }
  sessionAdmissions(
    sessionId: string,
  ): Array<{ operation: string; requestId: string; digest: string; recordId: string }> {
    return (
      this.db
        .query(`SELECT operation,request_id,digest,record_id FROM agent_admissions WHERE record_id=? OR record_id IN (
      SELECT id FROM agent_runs WHERE session_id=? UNION SELECT id FROM agent_attention WHERE session_id=? UNION SELECT id FROM agent_tools WHERE session_id=? UNION SELECT id FROM agent_proposals WHERE session_id=?
      UNION SELECT json_extract(j.value,'$.id') FROM agent_runs r,json_each(r.body,'$.attachments') j WHERE r.session_id=?)
      ORDER BY operation,request_id`)
        .all(sessionId, sessionId, sessionId, sessionId, sessionId, sessionId) as Array<{
        operation: string;
        request_id: string;
        digest: string;
        record_id: string;
      }>
    ).map((row) => ({
      operation: row.operation,
      requestId: row.request_id,
      digest: row.digest,
      recordId: row.record_id,
    }));
  }
  /** Caller holds the same immediate transaction as run admission. All accepted runs retain their captures. */
  removeAbandonedAttachment(id: string, deletedAt: string): void {
    const referenced = this.db
      .query(
        "SELECT 1 AS present FROM agent_runs r,json_each(r.body,'$.attachments') j WHERE json_extract(j.value,'$.id')=? LIMIT 1",
      )
      .get(id);
    if (referenced)
      throw new AgentError(
        "ATTACHMENT_IN_USE",
        "This capture belongs to an accepted prompt and is retained with its history.",
        409,
      );
    // Empty session_id denotes a standalone capture; the retirement table has no session foreign key.
    this.db
      .query(`INSERT OR IGNORE INTO agent_retired_admissions(operation,request_id,session_id,deleted_at)
      SELECT operation,request_id,'',? FROM agent_admissions WHERE operation='attachment' AND record_id=?`)
      .run(deletedAt, id);
    this.db.query("DELETE FROM agent_attachments WHERE id=?").run(id);
  }
  /** Caller holds the transaction and has verified no queued, active or attention work. */
  removeSessionHistory(sessionId: string, deletedAt: string): number {
    const captures = this.db
      .query(
        "SELECT DISTINCT json_extract(j.value,'$.id') AS id FROM agent_runs r,json_each(r.body,'$.attachments') j WHERE r.session_id=?",
      )
      .all(sessionId) as Array<{ id: string }>;
    this.db
      .query(`INSERT OR IGNORE INTO agent_retired_admissions(operation,request_id,session_id,deleted_at)
      SELECT operation,request_id,?,? FROM agent_admissions WHERE operation IN ('session','run','answer','session_update','session_models','child_session') AND (
        record_id=? OR record_id IN (SELECT id FROM agent_runs WHERE session_id=? UNION SELECT id FROM agent_attention WHERE session_id=?))`)
      .run(sessionId, deletedAt, sessionId, sessionId, sessionId);
    for (const call of this.all("tool", sessionId)) {
      delete call.sessionId;
      call.retiredSessionId = sessionId;
      call.version++;
      call.updatedAt = deletedAt;
      this.put("tool", call);
    }
    for (const proposal of this.all("proposal", sessionId)) {
      // Preserve native receipt identity while reclaiming source labels/geometry. An explicit
      // unavailable capture also prevents lazy review from reconstructing deleted history.
      proposal.overlay = {
        version: 1,
        status: "unavailable",
        capturedAt: proposal.overlay?.capturedAt ?? deletedAt,
        baseRevision: proposal.prepared.expectedRevision,
        baseChecksum: proposal.prepared.expectedChecksum,
        proposedRevision: proposal.prepared.proposedRevision,
        proposedChecksum: proposal.prepared.proposedChecksum,
        operationsDigest: proposal.prepared.operationsDigest,
        views: [],
        totalAffectedViews: 0,
        omittedViews: 0,
        notices: [],
        error: {
          code: "OVERLAY_HISTORY_REMOVED",
          message: "The captured proposal diagram was removed with this conversation history.",
        },
      };
      proposal.version++;
      proposal.updatedAt = deletedAt;
      this.put("proposal", proposal);
    }
    for (const kind of ["message", "attention", "run"] as const)
      this.db.query(`DELETE FROM ${tables[kind]} WHERE session_id=?`).run(sessionId);
    this.db.query("DELETE FROM agent_sessions WHERE id=?").run(sessionId);
    this.db.query("DELETE FROM agent_events WHERE session_id=?").run(sessionId);
    const retained = new Set(
      (
        this.db
          .query(
            "SELECT DISTINCT json_extract(j.value,'$.id') AS id FROM agent_runs r,json_each(r.body,'$.attachments') j",
          )
          .all() as Array<{ id: string }>
      ).map((row) => row.id),
    );
    let removed = 0;
    for (const capture of captures)
      if (!retained.has(capture.id) && this.get("attachment", capture.id)) {
        this.db
          .query(`INSERT OR IGNORE INTO agent_retired_admissions(operation,request_id,session_id,deleted_at)
        SELECT operation,request_id,?,? FROM agent_admissions WHERE operation='attachment' AND record_id=?`)
          .run(sessionId, deletedAt, capture.id);
        this.db.query("DELETE FROM agent_attachments WHERE id=?").run(capture.id);
        removed++;
      }
    return removed;
  }
  get sequence(): number {
    return (
      this.db.query("SELECT COALESCE(max(sequence),0) AS n FROM agent_events").get() as {
        n: number;
      }
    ).n;
  }
  append(type: string, data: unknown, sessionId?: string, runId?: string): AgentEvent {
    this.assertOwnership();
    // Events signal durable record changes. Full histories/results remain in their
    // records; repeated queued edits must not multiply large bodies in the log.
    let payload = JSON.stringify(data) ?? "null";
    if (Buffer.byteLength(payload) > 8192) {
      const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
      data = {
        summary: true,
        refresh: true,
        ...(typeof record.id === "string" ? { id: record.id.slice(0, 512) } : {}),
        ...(typeof record.version === "number" ? { version: record.version } : {}),
      };
      payload = JSON.stringify(data);
    }
    const event = {
      id: randomUUID(),
      type,
      createdAt: new Date().toISOString(),
      data,
      ...(sessionId ? { sessionId } : {}),
      ...(runId ? { runId } : {}),
    };
    const result = this.db
      .query(
        "INSERT INTO agent_events(id,type,created_at,session_id,run_id,data) VALUES(?,?,?,?,?,?)",
      )
      .run(event.id, type, event.createdAt, sessionId ?? null, runId ?? null, payload);
    return { ...event, sequence: Number(result.lastInsertRowid) };
  }
  replay(after: number, limit = 1000): { events: AgentEvent[]; reset: boolean; sequence: number } {
    const first = (
      this.db.query("SELECT min(sequence) AS n FROM agent_events").get() as { n: number | null }
    ).n;
    const rows = this.db
      .query("SELECT * FROM agent_events WHERE sequence>? ORDER BY sequence LIMIT ?")
      .all(after, Math.min(limit, 5000)) as Array<{
      sequence: number;
      id: string;
      type: string;
      created_at: string;
      session_id: string | null;
      run_id: string | null;
      data: string;
    }>;
    return {
      reset: after > this.sequence || (after > 0 && first !== null && after < first - 1),
      sequence: this.sequence,
      events: rows.map((row) => ({
        sequence: row.sequence,
        id: row.id,
        type: row.type,
        createdAt: row.created_at,
        data: JSON.parse(row.data),
        ...(row.session_id ? { sessionId: row.session_id } : {}),
        ...(row.run_id ? { runId: row.run_id } : {}),
      })),
    };
  }
  pruneEvents(keep = 2000): void {
    this.assertOwnership();
    this.db
      .query(
        "DELETE FROM agent_events WHERE sequence < (SELECT sequence FROM agent_events ORDER BY sequence DESC LIMIT 1 OFFSET ?)",
      )
      .run(keep - 1);
  }
  get storedBytes(): number {
    const records = Object.values(tables).reduce(
      (total, table) =>
        total +
        (
          this.db
            .query(`SELECT COALESCE(sum(length(CAST(body AS BLOB))),0) AS n FROM ${table}`)
            .get() as { n: number }
        ).n,
      0,
    );
    const admissions = (
      this.db
        .query(
          "SELECT COALESCE(sum(length(operation)+length(request_id)+length(digest)+length(record_id)),0) AS n FROM agent_admissions",
        )
        .get() as { n: number }
    ).n;
    const retired = (
      this.db
        .query(
          "SELECT COALESCE(sum(length(operation)+length(request_id)+length(session_id)+length(deleted_at)),0) AS n FROM agent_retired_admissions",
        )
        .get() as { n: number }
    ).n;
    return records + admissions + retired;
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.heartbeat) clearInterval(this.heartbeat);
    try {
      this.db.query("DELETE FROM agent_owner WHERE id=1 AND owner_id=?").run(this.ownerId);
    } finally {
      this.db.close();
    }
  }
}
