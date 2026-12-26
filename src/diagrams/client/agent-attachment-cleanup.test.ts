import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import {
  AGENT_ATTACHMENT_CLEANUP_LIMIT,
  AgentAttachmentCleanupQueue,
  AgentAttachmentReferenceReservations,
  readProtectedAgentAttachmentIds,
} from "./agent-attachment-cleanup.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

const key = "model-studio.agent-drafts.v1:cleanup-fixture";
const digest = "a".repeat(64);
const capture = (id: string) => ({ id, digest });
class MemoryStorage {
  readonly values = new Map<string, string>();
  failWrites = false;
  getItem(name: string): string | null {
    return this.values.get(name) ?? null;
  }
  setItem(name: string, value: string) {
    if (this.failWrites) throw new Error("Storage unavailable");
    this.values.set(name, value);
  }
  removeItem(name: string) {
    this.values.delete(name);
  }
  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }
  get length(): number {
    return this.values.size;
  }
}
type Call = { path: string; body?: unknown; method?: string };
function fixture(reservedIds?: () => ReadonlySet<string>) {
  const storage = new MemoryStorage(),
    live = new Set<string>(),
    calls: Call[] = [],
    reports: string[] = [],
    notices: string[] = [];
  let reply: (call: Call) => unknown | Promise<unknown> = (call) => ({
    id: call.path.split("/").at(-1),
    requestId: (call.body as { requestId: string }).requestId,
    removed: true,
    deletedAt: new Date().toISOString(),
  });
  const options = {
    storage,
    storageKey: () => key,
    referencedIds: () => live,
    reservedIds,
    request: async <T>(path: string, body?: unknown, method?: string): Promise<T> => {
      const call = { path, body, method };
      calls.push(call);
      return (await reply(call)) as T;
    },
    report(error: unknown) {
      reports.push(error instanceof Error ? error.message : String(error));
    },
    announce(value: string) {
      notices.push(value);
    },
  };
  return {
    storage,
    live,
    calls,
    reports,
    notices,
    queue: new AgentAttachmentCleanupQueue(options),
    reload: () => new AgentAttachmentCleanupQueue(options),
    reply(value: typeof reply) {
      reply = value;
    },
    drafts(value: unknown[]) {
      storage.setItem(key, JSON.stringify({ version: 1, drafts: value }));
    },
  };
}

describe("explicit abandoned excerpt cleanup", () => {
  it("preserves another tab reservation when the shared draft envelope is overwritten", async () => {
    let protectedByTabs = () => new Set<string>() as ReadonlySet<string>;
    const f = fixture(() => protectedByTabs()),
      otherLive = new Set(["shared-excerpt"]);
    const local = new AgentAttachmentReferenceReservations({
      storage: f.storage,
      storageKey: key,
      tabId: "tab-a",
      ownerId: "page-a",
      referencedIds: () => f.live,
    });
    const other = new AgentAttachmentReferenceReservations({
      storage: f.storage,
      storageKey: key,
      tabId: "tab-b",
      ownerId: "page-b",
      referencedIds: () => otherLive,
    });
    f.live.add("shared-excerpt");
    local.sync();
    other.sync();
    protectedByTabs = () => local.protectedIds();
    f.queue.remember(capture("shared-excerpt"));
    f.live.clear();
    f.drafts([]);
    local.sync();
    const protectedResult = await f.queue.cleanup();
    assert.equal(protectedResult.protected, 1);
    assert.equal(f.calls.length, 0);
    assert.deepEqual(other.protectedIds(), new Set(["shared-excerpt"]));
    other.release();
    assert.equal((await f.queue.cleanup()).removed, 1);
    assert.equal(f.calls.length, 1);
  });

  it("keeps stale reservations indefinitely and permits ownership-checked reclamation after a tab is restored", () => {
    const storage = new MemoryStorage();
    const before = new AgentAttachmentReferenceReservations({
      storage,
      storageKey: key,
      tabId: "restored-tab",
      ownerId: "old-page",
      referencedIds: () => new Set(["historical-excerpt"]),
    });
    before.sync();
    const other = new AgentAttachmentReferenceReservations({
      storage,
      storageKey: key,
      tabId: "other-tab",
      ownerId: "other-page",
      referencedIds: () => new Set(),
    });
    assert.equal(other.protectedIds().has("historical-excerpt"), true);
    const conflicting = new AgentAttachmentReferenceReservations({
      storage,
      storageKey: key,
      tabId: "restored-tab",
      ownerId: "duplicate-page",
      referencedIds: () => new Set(),
    });
    assert.throws(() => conflicting.sync(), /Another live page/);
    // Browser integration permits reclaim only while holding this tab ID's exclusive Web Lock.
    const restored = new AgentAttachmentReferenceReservations({
      storage,
      storageKey: key,
      tabId: "restored-tab",
      ownerId: "restored-page",
      referencedIds: () => new Set(),
      reclaim: true,
    });
    restored.sync();
    before.release();
    assert.equal(
      storage.getItem(`${key}:attachment-references:restored-tab`)?.includes("restored-page"),
      true,
    );
    assert.equal(other.protectedIds().has("historical-excerpt"), false);
  });

  it("blocks cleanup if any tab reservation is unreadable or cannot be persisted", async () => {
    const f = fixture();
    const reservation = new AgentAttachmentReferenceReservations({
      storage: f.storage,
      storageKey: key,
      tabId: "tab",
      ownerId: "page",
      referencedIds: () => new Set(),
    });
    reservation.sync();
    f.storage.setItem(`${key}:attachment-references:other`, "{corrupted");
    assert.throws(() => reservation.protectedIds());
    f.storage.removeItem(`${key}:attachment-references:other`);
    f.storage.failWrites = true;
    const newTab = new AgentAttachmentReferenceReservations({
      storage: f.storage,
      storageKey: key,
      tabId: "new-tab",
      ownerId: "new-page",
      referencedIds: () => new Set(["capture"]),
    });
    assert.throws(() => newTab.sync(), /Storage unavailable/);
    f.storage.failWrites = false;
    for (let index = 0; index < 32; index++) {
      const value = { version: 1, tabId: `extra-${index}`, ownerId: "page", ids: [] };
      f.storage.setItem(`${key}:attachment-references:${value.tabId}`, JSON.stringify(value));
    }
    assert.throws(() => reservation.protectedIds(), /Too many tab/);
  });

  it("retains one deletion identity across lost responses and reload without dispatching automatically", async () => {
    const f = fixture();
    f.queue.remember(capture("excerpt-a"));
    const candidate = f.queue.entries()[0];
    assert.equal(f.calls.length, 0);
    f.reply(() => {
      throw new AgentHttpError("Connection lost after dispatch", 502);
    });
    const failed = await f.queue.cleanup();
    assert.equal(failed.failed, 1);
    assert.equal(failed.retained, 1);
    assert.equal(f.queue.entries()[0].attempted, true);
    const reloaded = f.reload();
    assert.equal(f.calls.length, 1, "restoring metadata does not retry a deletion");
    assert.equal(reloaded.entries()[0].requestId, candidate.requestId);
    f.reply((call) => ({
      id: "excerpt-a",
      requestId: (call.body as { requestId: string }).requestId,
      removed: true,
      deletedAt: "2026-12-03T00:00:00Z",
    }));
    const done = await reloaded.cleanup();
    assert.equal(done.removed, 1);
    assert.equal(done.retained, 0);
    assert.deepEqual(f.calls[0], f.calls[1]);
    assert.deepEqual(f.calls[0].body, { requestId: candidate.requestId, expectedDigest: digest });
    assert.equal(f.calls[0].method, "DELETE");
    await reloaded.cleanup();
    assert.equal(f.calls.length, 2);
  });

  it("durably queues discarded IDs before lookup and resolves their digest only before an explicit deletion", async () => {
    const f = fixture();
    let failLookup!: () => void;
    f.reply(
      () =>
        new Promise((_resolve, reject) => {
          failLookup = () => reject(new Error("Offline"));
        }),
    );
    const remembering = f.queue.rememberIds(["discarded-offline"]);
    const original = f.queue.entries()[0];
    assert.equal(original.id, "discarded-offline");
    assert.equal(original.digest, undefined);
    assert.equal(original.attempted, false);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].method, undefined);
    failLookup();
    await remembering;
    assert.match(f.reports[0], /remains queued/);
    const reloaded = f.reload();
    assert.equal(reloaded.entries()[0].requestId, original.requestId);
    assert.equal(f.calls.length, 1, "reload and inspect never retry the lookup or deletion");
    assert.equal(reloaded.inspect().available, 1);
    f.reply((call) => {
      if (call.method !== "DELETE") return { ...capture("discarded-offline"), kind: "subdiagram" };
      const persisted = reloaded.entries()[0];
      assert.equal(persisted.digest, digest);
      assert.equal(persisted.attempted, true);
      assert.deepEqual(call.body, { requestId: original.requestId, expectedDigest: digest });
      return { id: "discarded-offline", requestId: original.requestId, removed: true };
    });
    assert.equal((await reloaded.cleanup()).removed, 1);
    assert.deepEqual(
      f.calls.map((call) => call.method),
      [undefined, undefined, "DELETE"],
    );
  });

  it("rechecks draft protection after resolving a previously unavailable capture", async () => {
    const f = fixture();
    f.reply(() => {
      throw new Error("Offline");
    });
    await f.queue.rememberIds(["later-protected"]);
    f.reply(() => {
      f.live.add("later-protected");
      return { ...capture("later-protected"), kind: "subdiagram" };
    });
    const result = await f.queue.cleanup();
    assert.equal(result.protected, 1);
    assert.equal(result.removed, 0);
    assert.ok(f.calls.every((call) => call.method !== "DELETE"));
    assert.equal(f.queue.entries()[0].digest, digest);
  });

  it("protects all live and freshly persisted draft references, including pending historical attachments", async () => {
    const f = fixture();
    for (const id of ["live", "saved", "pending-old", "pending-new", "unused"])
      f.queue.remember(capture(id));
    f.live.add("live");
    f.drafts([
      { attachmentIds: ["saved"] },
      {
        pending: {
          attachments: [
            "pending-old",
            { id: "pending-new", policy: "historical", expectedDigest: digest },
          ],
        },
      },
    ]);
    assert.deepEqual(f.queue.inspect(), { count: 5, available: 1, protected: 4 });
    const result = await f.queue.cleanup();
    assert.equal(result.removed, 1);
    assert.equal(result.protected, 4);
    assert.deepEqual(
      f.calls.map((call) => call.path),
      ["/attachments/unused"],
    );
    f.live.clear();
    f.drafts([]);
    const next = await f.queue.cleanup();
    assert.equal(next.removed, 4);
    assert.equal(next.retained, 0);
  });

  it("rechecks other-tab drafts before every deletion and leaves newly queued candidates for another click", async () => {
    const f = fixture();
    f.queue.remember(capture("first"));
    f.queue.remember(capture("protected-later"));
    f.reply((call) => {
      f.drafts([{ attachmentIds: ["protected-later"] }]);
      f.reload().remember(capture("queued-later"));
      return {
        id: "first",
        requestId: (call.body as { requestId: string }).requestId,
        removed: true,
      };
    });
    const result = await f.queue.cleanup();
    assert.equal(result.removed, 1);
    assert.equal(result.protected, 1);
    assert.equal(f.calls.length, 1);
    assert.deepEqual(
      f.queue.entries().map((value) => value.id),
      ["protected-later", "queued-later"],
    );
  });

  it("retires host-protected and already-removed candidates but retains digest conflicts and unknown responses", async () => {
    const f = fixture();
    for (const id of ["accepted-run", "already-gone", "digest-conflict"])
      f.queue.remember(capture(id));
    const original = f.queue.entries().find((value) => value.id === "digest-conflict");
    f.reply((call) => {
      if (call.path.endsWith("accepted-run"))
        throw new AgentHttpError("Used by a completed run", 409, "ATTACHMENT_IN_USE");
      if (call.path.endsWith("already-gone"))
        throw new AgentHttpError("Capture unavailable", 410, "ATTACHMENT_UNAVAILABLE");
      throw new AgentHttpError("Digest changed", 409, "ATTACHMENT_DIGEST_CHANGED");
    });
    const result = await f.queue.cleanup();
    assert.equal(result.inUse, 1);
    assert.equal(result.alreadyRemoved, 1);
    assert.equal(result.failed, 1);
    assert.deepEqual(
      f.queue.entries().map((value) => value.id),
      ["digest-conflict"],
    );
    assert.equal(f.queue.entries()[0].requestId, original?.requestId);
    f.reply(() => ({ id: "a-different-capture", requestId: original?.requestId, removed: true }));
    const unknown = await f.queue.cleanup();
    assert.equal(unknown.failed, 1);
    assert.equal(unknown.retained, 1);
    assert.equal(f.queue.entries()[0].requestId, original?.requestId);
  });

  it("fails closed when draft protection or retry-identity persistence is unavailable", async () => {
    const f = fixture();
    f.queue.remember(capture("keep"));
    f.storage.setItem(key, "{broken");
    assert.match(f.queue.inspect().error ?? "", /draft references/);
    assert.equal((await f.queue.cleanup()).failed, 1);
    assert.equal(f.calls.length, 0);
    f.drafts([]);
    f.storage.failWrites = true;
    assert.equal((await f.queue.cleanup()).failed, 1);
    assert.equal(f.calls.length, 0);
    assert.equal(f.queue.entries()[0].attempted, false);
    assert.throws(
      () =>
        readProtectedAgentAttachmentIds(
          JSON.stringify({ version: 1, drafts: [{ pending: { attachments: [null] } }] }),
        ),
      /paused/,
    );
    assert.throws(() => readProtectedAgentAttachmentIds("x".repeat(400_001)), /paused/);
  });

  it("bounds metadata, preserves immutable digests and uncertain IDs, and never stores capture payloads", () => {
    const f = fixture();
    for (let index = 0; index < AGENT_ATTACHMENT_CLEANUP_LIMIT; index++)
      assert.equal(f.queue.remember(capture(`excerpt-${index}`)), true);
    const first = f.queue.entries()[0];
    assert.equal(
      f.queue.remember({
        ...capture("excerpt-0"),
        snapshot: { secret: "must not persist" },
      } as never),
      true,
    );
    assert.equal(f.queue.remember({ ...capture("excerpt-0"), digest: "b".repeat(64) }), false);
    assert.equal(f.queue.remember(capture("overflow")), false);
    assert.equal(f.queue.entries().length, AGENT_ATTACHMENT_CLEANUP_LIMIT);
    assert.equal(f.queue.entries()[0].requestId, first.requestId);
    const raw = f.storage.getItem(`${key}:attachment-cleanup`)!;
    assert.ok(raw.length <= 64 * 1024);
    assert.ok(!raw.includes("snapshot") && !raw.includes("secret"));
    assert.equal(f.calls.length, 0);
  });

  it("retains bounded queue metadata and explicitly reports discarded captures that cannot be queued", async () => {
    const f = fixture();
    for (let index = 0; index < AGENT_ATTACHMENT_CLEANUP_LIMIT; index++)
      f.queue.remember(capture(`excerpt-${index}`));
    const before = f.storage.getItem(`${key}:attachment-cleanup`);
    await f.queue.rememberIds(["untracked-discard"]);
    assert.equal(f.storage.getItem(`${key}:attachment-cleanup`), before);
    assert.equal(f.calls.length, 0);
    assert.match(f.reports.at(-1) ?? "", /untracked-discard remains retained on the host/);
    assert.match(f.reports.at(-1) ?? "", /list is full/);
  });

  it("resolves discarded-draft IDs from the host before remembering metadata and respects disposal", async () => {
    const f = fixture();
    f.reply((call) => ({
      ...capture(call.path.split("/").at(-1)!),
      kind: "subdiagram",
      snapshot: { private: "not stored" },
    }));
    await f.queue.rememberIds(["draft-excerpt", "draft-excerpt"]);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].method, undefined);
    assert.deepEqual(
      f.queue.entries().map((value) => value.id),
      ["draft-excerpt"],
    );
    assert.ok(!f.storage.getItem(`${key}:attachment-cleanup`)!.includes("private"));
    await f.queue.rememberIds(["../arbitrary-source"]);
    assert.equal(f.calls.length, 1);
    f.queue.dispose();
    assert.equal(f.queue.remember(capture("new")), false);
    await f.queue.cleanup();
    assert.equal(f.calls.length, 1);
  });
});
