import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AgentJournal, reclaimAgentJournalOwner } from "./journal.js";
import { nodeTestDatabase } from "./test-database.js";

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "dot-local-agent-journal-"));
  return { directory, path: join(directory, "state/agent.sqlite") };
}

// A PID far above any plausible pid_max: guaranteed not alive.
const DEAD_PID = 999_999_999;

test("DIA-02: stale owner is reclaimable only by exact id, dead same-host PID, and stale heartbeat; displaced owner is fenced", () => {
  const f = fixture();
  const journal = new AgentJournal(f.path, "workspace", nodeTestDatabase);
  try {
    const probe = nodeTestDatabase(f.path);
    const owner = probe.query("SELECT owner_id FROM agent_owner WHERE id=1").get() as {
      owner_id: string;
    };
    const stale = Date.now() - 60 * 60_000;
    const setOwner = (sql: string) => probe.exec(sql);
    // Ambiguous ownership: this host, a live PID, stale heartbeat.
    setOwner(
      `UPDATE agent_owner SET hostname='${hostname()}', pid=${process.pid}, heartbeat_at=${stale} WHERE id=1`,
    );
    probe.close();
    // Live same-host PID is never reclaimable, even stale with the right id.
    assert.equal(
      reclaimAgentJournalOwner(f.path, owner.owner_id, { databaseFactory: nodeTestDatabase }),
      false,
    );
    // Dead PID but wrong id: no.
    const probe2 = nodeTestDatabase(f.path);
    probe2.exec(`UPDATE agent_owner SET pid=${DEAD_PID} WHERE id=1`);
    probe2.close();
    assert.equal(
      reclaimAgentJournalOwner(f.path, "not-the-owner", { databaseFactory: nodeTestDatabase }),
      false,
    );
    // Dead PID, right id, fresh heartbeat: no.
    const probe3 = nodeTestDatabase(f.path);
    probe3.exec(`UPDATE agent_owner SET heartbeat_at=${Date.now()} WHERE id=1`);
    probe3.close();
    assert.equal(
      reclaimAgentJournalOwner(f.path, owner.owner_id, { databaseFactory: nodeTestDatabase }),
      false,
    );
    // Foreign-host owner: never reclaimed by code, even stale with a
    // dead-looking PID, because this host cannot prove it is dead.
    const probeForeign = nodeTestDatabase(f.path);
    probeForeign.exec(
      `UPDATE agent_owner SET hostname='elsewhere', heartbeat_at=${stale} WHERE id=1`,
    );
    probeForeign.close();
    assert.equal(
      reclaimAgentJournalOwner(f.path, owner.owner_id, { databaseFactory: nodeTestDatabase }),
      false,
    );
    const probeBack = nodeTestDatabase(f.path);
    probeBack.exec(`UPDATE agent_owner SET hostname='${hostname()}' WHERE id=1`);
    probeBack.close();
    // Dead PID, right id, stale heartbeat: reclaim exactly once.
    const probe4 = nodeTestDatabase(f.path);
    probe4.exec(`UPDATE agent_owner SET heartbeat_at=${stale} WHERE id=1`);
    probe4.close();
    assert.equal(
      reclaimAgentJournalOwner(f.path, owner.owner_id, { databaseFactory: nodeTestDatabase }),
      true,
    );
    assert.equal(
      reclaimAgentJournalOwner(f.path, owner.owner_id, { databaseFactory: nodeTestDatabase }),
      false,
    );
    // The displaced owner detects the zero-row heartbeat and is fenced
    // from further writes, so two usable dispatchers cannot result.
    assert.equal(journal.refreshHeartbeat(), false);
    assert.throws(() => journal.atomic(() => 1), /displaced/);
  } finally {
    journal.close();
    rmSync(f.directory, { recursive: true, force: true });
  }
});

test("DIA-06: a fresh journal file and directory are created private", () => {
  const f = fixture();
  const journal = new AgentJournal(f.path, "workspace", nodeTestDatabase);
  try {
    assert.equal(statSync(f.path).mode & 0o777, 0o600);
    assert.equal(statSync(join(f.directory, "state")).mode & 0o777, 0o700);
  } finally {
    journal.close();
    rmSync(f.directory, { recursive: true, force: true });
  }
});

test("DIA-06: pre-existing permissive directory and file are tightened before writes", () => {
  const f = fixture();
  const directory = join(f.directory, "state");
  mkdirSync(directory, { recursive: true });
  chmodSync(directory, 0o755);
  writeFileSync(f.path, "");
  chmodSync(f.path, 0o644);
  const journal = new AgentJournal(f.path, "workspace", nodeTestDatabase);
  try {
    assert.equal(statSync(directory).mode & 0o777, 0o700);
    assert.equal(statSync(f.path).mode & 0o777, 0o600);
  } finally {
    journal.close();
    rmSync(f.directory, { recursive: true, force: true });
  }
});

test("DIA-06: a symlinked journal path fails closed before opening", () => {
  const f = fixture();
  mkdirSync(join(f.directory, "state"), { recursive: true });
  const target = join(f.directory, "elsewhere.sqlite");
  writeFileSync(target, "");
  symlinkSync(target, f.path);
  assert.throws(() => new AgentJournal(f.path, "workspace", nodeTestDatabase), /regular file/);
  rmSync(f.directory, { recursive: true, force: true });
});
