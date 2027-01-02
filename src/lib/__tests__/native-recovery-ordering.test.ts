import { expect, spyOn, test } from "bun:test";
import * as fs from "node:fs/promises";
import path from "node:path";
import { noteDefinition } from "../../../examples/notes-library.ts";
import { withTmpDir } from "../../../test/helpers/write-receipt-fixture.ts";
import { defineConfig } from "../config.ts";
import { FileStore } from "../filesystem.ts";
import { createFramework, createOwnerBoundFramework } from "../framework.ts";
import { JournalRetention } from "../journal-retention.ts";
import {
  executeMutation,
  MUTATION_JOURNAL_DIRECTORY,
  mutationFingerprint,
  pruneMutationJournal,
  readMutationReceipt,
  recoverPendingMutations,
} from "../mutations.ts";
import { ObjectRegistry } from "../registry.ts";
import { ConfinedDirectory } from "../vault/confined-directory.ts";
import { enrollFreshVault } from "../vault/owner-enrollment.ts";
import { OWNER_BOUND_STORAGE } from "../vault/owner-storage.ts";

const note = {
  id: "ordering",
  name: "ordering",
  title: "Before",
  description: "Fixture",
  createdAt: "2026-10-19T00:00:00.000Z",
  updatedAt: "2026-10-19T00:00:00.000Z",
  retiredAt: null,
  tags: {},
  metadata: {},
  topic: "fixture",
  pinned: false,
};
const setup = async (dir: string, portable = false) => {
  const vault = path.join(await fs.realpath(dir), "vault");
  if (!portable) await enrollFreshVault({ vaultPath: vault, driver: "bun" });
  const config = defineConfig({
    root: vault,
    sqlite: { driver: "bun", path: ":memory:" },
    embeddings: { provider: "disabled" },
    journalRetention: { maxCount: 1 },
    sync: { watch: false, rescanIntervalMs: 0, confinement: portable ? "portable" : "descriptor" },
  });
  const store = new FileStore(
    new ObjectRegistry([noteDefinition]),
    config,
    portable ? {} : { [OWNER_BOUND_STORAGE]: true },
  );
  try {
    await store.initialize();
    const original = await store.create("note", note, "original");
    const request = {
      type: "note",
      id: note.id,
      requestId: "ordering-change",
      expectedChecksum: original.checksum,
      payload: { edit: "ordering" },
      change: async () => ({ object: { ...note, title: "After" }, body: "published" }),
    };
    const journal = path.join(vault, MUTATION_JOURNAL_DIRECTORY);
    const pending = path.join(journal, "pending");
    const pointer = path.join(pending, `${mutationFingerprint([request.type, request.id])}.md`);
    const requests = path.join(journal, "requests");
    const receipt = path.join(requests, `${mutationFingerprint(request.requestId)}.json`);
    const target = path.join(vault, original.path);
    const run = () => store.withProcessLock(() => executeMutation(store, request));
    const recover = () => store.withProcessLock(() => recoverPendingMutations(store));
    const stopAfter = (at: "prepared" | "published") =>
      store.withProcessLock(() =>
        executeMutation(store, request, undefined, async (phase) => {
          if (phase === at) throw new Error("fixture interruption");
        }),
      );
    return {
      store,
      config,
      request,
      journal,
      pending,
      pointer,
      requests,
      receipt,
      target,
      run,
      recover,
      stopAfter,
    };
  } catch (error) {
    await store.close();
    throw error;
  }
};

function faultDirectory(directory: string, when: () => Promise<boolean> = async () => true) {
  const io = Object.assign(new Error("fixture directory sync failed"), { code: "EIO" });
  const sync = ConfinedDirectory.prototype.sync;
  const spy = spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
    this: ConfinedDirectory,
  ) {
    if (this.absolute === directory && (await when())) throw io;
    return sync.call(this);
  });
  return { io, spy };
}

const missing = (filename: string) =>
  fs.lstat(filename).then(
    () => false,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return true;
      throw error;
    },
  );

const revision = async (filename: string) => {
  const { ino, mode, ctimeNs } = await fs.lstat(filename, { bigint: true });
  return { ino, mode, ctimeNs, bytes: await fs.readFile(filename) };
};

test("visible pending intent cannot replay until request, pointer and shared ancestor are durable", async () => {
  await withTmpDir("native-intent-order-", async (dir) => {
    const f = await setup(dir);
    try {
      const source = await revision(f.target);
      const first = faultDirectory(f.pending);
      try {
        await expect(f.run()).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
          cause: first.io,
        });
        expect(await fs.readFile(f.pointer, "utf8")).toBe(f.request.requestId);
      } finally {
        first.spy.mockRestore();
      }
      const evidence = [await revision(f.receipt), await revision(f.pointer), source];
      for (const directory of [f.requests, f.pending, f.journal, f.config.root]) {
        const fault = faultDirectory(directory);
        try {
          await expect(f.recover()).rejects.toMatchObject({
            code: "PUBLISH_UNCONFIRMED",
            cause: fault.io,
          });
          expect([
            await revision(f.receipt),
            await revision(f.pointer),
            await revision(f.target),
          ]).toEqual(evidence);
          expect(await readMutationReceipt(f.store, f.request)).toBeNull();
        } finally {
          fault.spy.mockRestore();
        }
      }
      await f.recover();
      expect(await fs.readFile(f.target, "utf8")).toContain("published");
      expect(await missing(f.pointer)).toBe(true);
    } finally {
      await f.store.close();
    }
  });
});

test("prepared request alone cannot replay on reopen; identical retry must revalidate source and guards", async () => {
  await withTmpDir("native-request-alone-", async (dir) => {
    const f = await setup(dir);
    const link = fs.link;
    const denied = Object.assign(new Error("fixture pointer not installed"), { code: "EIO" });
    const fault = spyOn(fs, "link").mockImplementation(async (oldName, newName) => {
      if (typeof newName === "string" && path.basename(newName) === path.basename(f.pointer))
        throw denied;
      return link(oldName, newName);
    });
    try {
      await expect(f.run()).rejects.toBe(denied);
    } finally {
      fault.mockRestore();
      await f.store.close();
    }
    const prepared = await revision(f.receipt);
    const reopened = await createOwnerBoundFramework({
      definitions: [noteDefinition],
      config: f.config,
    });
    try {
      expect(await missing(f.pointer)).toBe(true);
      expect((await reopened.get("note", note.id)).body).toBe("original");
      await expect(
        reopened.mutate({
          ...f.request,
          async change() {
            throw new Error("fixture guard rejected retry");
          },
        }),
      ).rejects.toThrow("fixture guard rejected retry");
      expect(await missing(f.pointer)).toBe(true);
      expect(await revision(f.receipt)).toEqual(prepared);
      const original = await fs.readFile(f.target);
      const orphan: { after: unknown } = JSON.parse(prepared.bytes.toString("utf8"));
      if (typeof orphan.after !== "string")
        throw new Error("Missing prepared fixture after-image.");
      await fs.writeFile(f.target, orphan.after);
      await expect(reopened.mutate(f.request)).rejects.toMatchObject({ code: "RECOVERY_CONFLICT" });
      expect(await missing(f.pointer)).toBe(true);
      expect(await revision(f.receipt)).toEqual(prepared);
      await fs.writeFile(f.target, original);
      const stored = await reopened.mutate(f.request);
      expect(stored.receipt.requestId).toBe(f.request.requestId);
      expect(await missing(f.pointer)).toBe(true);
    } finally {
      await reopened.close();
    }
  });
});

test("committed receipt is hidden while pointer remains; cleanup must sync before another write or prune", async () => {
  await withTmpDir("native-receipt-order-", async (dir) => {
    const f = await setup(dir);
    const committed = async () => {
      const raw = await fs.readFile(f.receipt, "utf8");
      return raw.includes('"state":"committed"');
    };
    try {
      const receiptFailure = faultDirectory(f.requests, committed);
      let source: Awaited<ReturnType<typeof revision>>;
      try {
        await expect(f.run()).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
          cause: receiptFailure.io,
        });
        source = await revision(f.target);
        expect(await committed()).toBe(true);
        expect(await fs.readFile(f.pointer, "utf8")).toBe(f.request.requestId);
        expect(await readMutationReceipt(f.store, f.request)).toBeNull();
        await expect(f.run()).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
          cause: receiptFailure.io,
        });
        expect(await revision(f.target)).toEqual(source);
      } finally {
        receiptFailure.spy.mockRestore();
      }
      await fs.writeFile(f.pointer, "foreign-request");
      await expect(f.run()).rejects.toMatchObject({
        code: "RECOVERY_REQUIRED",
        details: { receiptCommitted: true, cleanupConfirmed: false },
      });
      expect(await fs.readFile(f.pointer, "utf8")).toBe("foreign-request");
      await fs.writeFile(f.pointer, f.request.requestId);
      const cleanup = faultDirectory(f.pending, () => missing(f.pointer));
      try {
        await expect(f.run()).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
          cause: cleanup.io,
        });
        expect(await missing(f.pointer)).toBe(true);
        await expect(f.run()).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
          cause: cleanup.io,
        });
        await expect(f.store.create("note", { ...note, id: "dependent" })).rejects.toMatchObject({
          code: "RECOVERY_REQUIRED",
          cause: cleanup.io,
        });
        await expect(
          f.store.withProcessLock(() => pruneMutationJournal(f.store, new JournalRetention())),
        ).rejects.toMatchObject({ code: "RECOVERY_REQUIRED", cause: cleanup.io });
        expect(await revision(f.target)).toEqual(source);
      } finally {
        cleanup.spy.mockRestore();
      }
      const result = await f.run();
      expect(result.receipt.requestId).toBe(f.request.requestId);
      expect(await readMutationReceipt(f.store, f.request)).toMatchObject({
        requestId: result.receipt.requestId,
        checksum: result.receipt.checksum,
        recordedAt: result.receipt.recordedAt,
      });
      expect(await revision(f.target)).toEqual(source);
    } finally {
      await f.store.close();
    }
  });
});

test("portable legacy reopen confirms an already-visible source without rewriting it", async () => {
  await withTmpDir("native-portable-restart-", async (dir) => {
    const f = await setup(dir, true);
    try {
      await expect(f.stopAfter("published")).rejects.toThrow("fixture interruption");
    } finally {
      await f.store.close();
    }
    const visible = await revision(f.target);
    const reopened = await createFramework({ definitions: [noteDefinition], config: f.config });
    try {
      expect((await reopened.get("note", note.id)).body).toBe("published");
      expect(await missing(f.pointer)).toBe(true);
      expect(await revision(f.target)).toEqual(visible);
      expect((await reopened.mutate(f.request)).receipt.requestId).toBe(f.request.requestId);
    } finally {
      await reopened.close();
    }
  });
});

test("startup refuses malformed pending inventory instead of treating it as empty", async () => {
  await withTmpDir("native-malformed-pending-", async (dir) => {
    const f = await setup(dir);
    try {
      await fs.mkdir(path.join(f.pending, "unexpected-directory"), {
        recursive: true,
        mode: 0o700,
      });
      await expect(f.recover()).rejects.toMatchObject({ code: "RECOVERY_REQUIRED" });
      expect(await fs.readdir(f.pending)).toEqual(["unexpected-directory"]);
    } finally {
      await f.store.close();
    }
  });
});

test.each(["native after-image file", "legacy portable parent"] as const)(
  "failed %s fsync retains the visible source and journal across retry",
  async (fault) => {
    await withTmpDir("native-file-sync-", async (dir) => {
      const portable = fault === "legacy portable parent";
      const f = await setup(dir, portable);
      try {
        await expect(f.stopAfter("published")).rejects.toThrow("fixture interruption");
        const snapshot = await revision(f.target);
        const original = await revision(f.receipt);
        const pointer = await revision(f.pointer);
        const filename = portable ? path.dirname(f.target) : f.target;
        const io = Object.assign(new Error("fixture fsync failed"), {
          code: portable ? "EINVAL" : "EIO",
        });
        const open = fs.open;
        const spy = spyOn(fs, "open").mockImplementation(async (candidate, ...options) => {
          const handle = await open(candidate, ...options);
          if (
            typeof candidate === "string" &&
            path.basename(candidate) === path.basename(filename) &&
            (await fs.realpath(path.dirname(candidate))) === path.dirname(filename)
          ) {
            handle.sync = async () => {
              throw io;
            };
          }
          return handle;
        });
        try {
          await expect(f.recover()).rejects.toMatchObject({
            code: "PUBLISH_UNCONFIRMED",
            cause: io,
          });
          expect(await revision(f.target)).toEqual(snapshot);
          expect(await revision(f.receipt)).toEqual(original);
          expect(await revision(f.pointer)).toEqual(pointer);
          expect(await readMutationReceipt(f.store, f.request)).toBeNull();
        } finally {
          spy.mockRestore();
        }
        await f.recover();
        expect(await revision(f.target)).toEqual(snapshot);
        expect(await missing(f.pointer)).toBe(true);
      } finally {
        await f.store.close();
      }
    });
  },
);

test.each(["foreign pointer", "unknown hard link"] as const)(
  "native recovery refuses %s without altering source or evidence",
  async (kind) => {
    await withTmpDir("native-foreign-evidence-", async (dir) => {
      const f = await setup(dir);
      try {
        await expect(f.stopAfter("prepared")).rejects.toThrow("fixture interruption");
        if (kind === "foreign pointer") await fs.writeFile(f.pointer, "foreign-request");
        else await fs.link(f.receipt, path.join(f.requests, "unrecognized-alias"));
        const evidence = [
          await revision(f.receipt),
          await revision(f.pointer),
          await revision(f.target),
        ];
        await expect(f.recover()).rejects.toMatchObject({
          code: kind === "foreign pointer" ? "RECOVERY_REQUIRED" : "RECOVERY_CONFLICT",
        });
        await expect(f.run()).rejects.toMatchObject({
          code: kind === "foreign pointer" ? "RECOVERY_REQUIRED" : "RECOVERY_CONFLICT",
        });
        expect([
          await revision(f.receipt),
          await revision(f.pointer),
          await revision(f.target),
        ]).toEqual(evidence);
        if (kind === "unknown hard link")
          expect(await missing(path.join(f.requests, "unrecognized-alias"))).toBe(false);
      } finally {
        await f.store.close();
      }
    });
  },
);

test.each([
  ["owner-bound", "prepared", "valid successor"],
  ["portable", "prepared", "valid successor"],
  ["owner-bound", "receipted", "valid successor"],
  ["portable", "receipted", "valid successor"],
  ["owner-bound", "receipt sync", "valid successor"],
  ["owner-bound", "prepared", "malformed record"],
  ["owner-bound", "receipted", "malformed record"],
  ["owner-bound", "prepared", "unknown request"],
  ["owner-bound", "receipted", "unknown request"],
  ["owner-bound", "prepared", "different target"],
  ["owner-bound", "receipted", "different target"],
  ["owner-bound", "prepared", "unverifiable record"],
  ["owner-bound", "receipted", "unverifiable record"],
] as const)("historical replay through %s mutate at %s with a %s", async (mode, boundary, kind) => {
  await withTmpDir("native-historical-replay-", async (dir) => {
    const { config, store, request, receipt, pointer, target, requests, pending } = await setup(
      dir,
      mode === "portable",
    );
    await store.close();
    let interruptSuccessor = false;
    const open = mode === "portable" ? createFramework : createOwnerBoundFramework;
    const framework = await open({
      definitions: [noteDefinition],
      config: { ...config, sync: { ...config.sync, debounceMs: 60_000 } },
      mutationObserver: async (phase) => {
        if (interruptSuccessor && phase === boundary) throw new Error("fixture stops successor");
      },
    });
    try {
      const first = await framework.mutate(request);
      expect(first.receipt.requestId).toBe(request.requestId);
      expect(await missing(pointer)).toBe(true);
      const sibling =
        kind === "different target"
          ? await framework.create("note", { ...note, id: "another-note" }, "sibling before")
          : undefined;
      const secondId = sibling?.object.id ?? request.id;
      let successorChanges = 0;
      const second = {
        ...request,
        id: secondId,
        requestId: "ordering-successor",
        expectedChecksum: sibling?.checksum ?? first.receipt.checksum,
        payload: { edit: "successor" },
        change: async () => {
          successorChanges++;
          return {
            object: { ...note, id: secondId, title: "Successor" },
            body: "successor body",
          };
        },
      };
      const secondPointer = path.join(
        pending,
        `${mutationFingerprint([second.type, second.id])}.md`,
      );
      const secondRecord = path.join(requests, `${mutationFingerprint(second.requestId)}.json`);
      // Flush A's ordinary maintenance. No watcher or periodic tick runs in this fixture.
      await framework.resync();
      expect(framework.status().dirty).toBe(false);
      if (boundary === "receipt sync") {
        const fault = faultDirectory(requests, async () =>
          (await fs.readFile(secondRecord, "utf8")).includes('"state":"committed"'),
        );
        try {
          await expect(framework.mutate(second)).rejects.toMatchObject({
            code: "PUBLISH_UNCONFIRMED",
            cause: fault.io,
          });
        } finally {
          fault.spy.mockRestore();
        }
      } else {
        interruptSuccessor = true;
        await expect(framework.mutate(second)).rejects.toThrow("fixture stops successor");
        interruptSuccessor = false;
      }
      expect(JSON.parse(await fs.readFile(secondRecord, "utf8"))).toMatchObject({
        state: boundary === "prepared" ? "prepared" : "committed",
        receipt: { requestId: second.requestId, type: second.type, id: second.id },
      });
      expect(await fs.readFile(secondPointer, "utf8")).toBe(second.requestId);
      expect((await framework.get(second.type, second.id)).body).toBe(
        boundary === "prepared" ? (sibling?.body ?? "published") : "successor body",
      );
      if (kind === "malformed record") await fs.writeFile(secondRecord, "{");
      if (kind === "unknown request") await fs.writeFile(pointer, "unknown-successor");
      if (kind === "different target") {
        await fs.writeFile(pointer, second.requestId, { flag: "wx", mode: 0o600 });
      }
      const unprovedLink = path.join(requests, "unproved-successor-alias");
      if (kind === "unverifiable record") await fs.link(secondRecord, unprovedLink);
      const evidencePaths = [pointer, target];
      if (sibling) evidencePaths.push(secondPointer, path.join(config.root, sibling.path));
      if (kind === "unverifiable record") evidencePaths.push(unprovedLink);
      const captureEvidence = async () => ({
        firstReceipt: await revision(receipt),
        secondReceipt: await revision(secondRecord),
        entries: await Promise.all(evidencePaths.map(revision)),
      });
      const evidence = await captureEvidence();
      if (mode === "owner-bound") {
        const readReceipt = framework.getWriteReceipt;
        if (!readReceipt) throw new Error("Expected the owner-bound receipt reader.");
        const receiptStatus = await readReceipt(request);
        if (kind === "valid successor") {
          expect(receiptStatus).toMatchObject({
            requestId: first.receipt.requestId,
            checksum: first.receipt.checksum,
            recordedAt: first.receipt.recordedAt,
          });
        } else expect(receiptStatus).toBeNull();
        expect(await readReceipt(second)).toBeNull();
      }
      const events: unknown[] = [];
      const unsubscribe = framework.onEvent((event) => events.push(event));
      const change = () => {
        throw new Error("historical change must not run");
      };
      try {
        if (kind === "valid successor") {
          const open = fs.open;
          const successorNames = new Set(
            [secondRecord, secondPointer, target].map((file) => path.basename(file)),
          );
          const syncProbe = spyOn(fs, "open").mockImplementation(async (candidate, ...options) => {
            const handle = await open(candidate, ...options);
            if (typeof candidate === "string" && successorNames.has(path.basename(candidate))) {
              handle.sync = async () => {
                throw new Error("historical replay must not sync successor evidence");
              };
            }
            return handle;
          });
          try {
            const replay = await framework.mutate({ ...request, change });
            expect(replay).toEqual(first);
          } finally {
            syncProbe.mockRestore();
          }
        } else {
          await expect(framework.mutate({ ...request, change })).rejects.toMatchObject({
            code: "RECOVERY_REQUIRED",
            details: {
              requestId: request.requestId,
              receiptCommitted: true,
              cleanupConfirmed: false,
            },
          });
        }
        expect(await captureEvidence()).toEqual(evidence);
        expect(successorChanges).toBe(1);
        expect(framework.status().dirty).toBe(false);
        expect(events).toEqual([]);
      } finally {
        unsubscribe();
      }
      if (kind === "valid successor") {
        await framework.resync();
        expect((await framework.get(second.type, second.id)).body).toBe("successor body");
        expect(await missing(secondPointer)).toBe(true);
        expect(successorChanges).toBe(1);
        if (boundary !== "prepared") {
          expect(await revision(secondRecord)).toEqual(evidence.secondReceipt);
        }
      }
    } finally {
      await framework.close();
    }
  });
});
