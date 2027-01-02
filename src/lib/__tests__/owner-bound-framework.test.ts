import { expect, spyOn, test } from "bun:test";
import * as fs from "node:fs/promises";
import { lstat, mkdir, readdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { noteDefinition } from "../../../examples/notes-library.ts";
import { withTmpDir } from "../../../test/helpers/write-receipt-fixture.ts";
import { defineConfig } from "../config.ts";
import { FileStore } from "../filesystem.ts";
import { createOwnerBoundFramework } from "../framework.ts";
import {
  executeMutation,
  MUTATION_JOURNAL_DIRECTORY,
  mutationFingerprint,
  readMutationReceipt,
  recoverPendingMutation,
} from "../mutations.ts";
import { ObjectRegistry } from "../registry.ts";
import { ConfinedDirectory } from "../vault/confined-directory.ts";
import { VAULT_OWNER_FILENAME, VaultOwnerBinding } from "../vault/owner-binding.ts";
import { enrollFreshVault } from "../vault/owner-enrollment.ts";
import { OWNER_BOUND_STORAGE } from "../vault/owner-storage.ts";

const definitions = [noteDefinition];
const note = {
  id: "shared-note",
  name: "shared-note",
  title: "Original",
  description: "Shared source fixture",
  createdAt: "2026-10-19T00:00:00.000Z",
  updatedAt: "2026-10-19T00:00:00.000Z",
  retiredAt: null,
  tags: {},
  metadata: {},
  topic: "fixture",
  pinned: false,
};

async function fixture(dir: string) {
  const root = await realpath(dir);
  const vault = path.join(root, "vault");
  const lock = path.join(root, "shared.sqlite");
  await enrollFreshVault({ vaultPath: vault, assertedCoordinatorPath: lock, driver: "bun" });
  return { root, vault, lock, owner: path.join(vault, VAULT_OWNER_FILENAME) };
}

function options(vault: string, cache: string, lockTimeoutMs = 1000) {
  return {
    root: vault,
    sqlite: { driver: "bun", path: cache },
    embeddings: { provider: "disabled" },
    writes: { checksumGuard: true },
    sync: { watch: false, rescanIntervalMs: 0, lockTimeoutMs },
  } as const;
}

test("writers with different caches serialize one preimage through the owner lock", async () => {
  await withTmpDir("owner-framework-contention-", async (dir) => {
    const { root, vault, lock, owner } = await fixture(dir);
    const originalOwner = await readFile(owner);
    const originalLock = await readFile(lock);
    const first = await createOwnerBoundFramework({
      definitions,
      config: options(vault, ":memory:"),
    });
    try {
      const second = await createOwnerBoundFramework({
        definitions,
        config: options(vault, path.join(root, "other-cache.sqlite"), 1),
      });
      try {
        const original = await first.create("note", note, "initial");
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        let consumed = 0;
        const firstMutation = first.mutate({
          requestId: "first",
          type: "note",
          id: note.id,
          expectedChecksum: original.checksum,
          payload: { title: "First" },
          async change(current) {
            if (!current) throw new Error("Missing preimage");
            consumed++;
            entered.resolve();
            await release.promise;
            return { object: { ...current.object, title: "First" }, body: "changed" };
          },
        });
        const secondRequest = {
          requestId: "second",
          type: "note",
          id: note.id,
          expectedChecksum: original.checksum,
          payload: { title: "Second" },
          async change() {
            consumed++;
            return { object: { ...note, title: "Second" }, body: "changed again" };
          },
        };
        try {
          await Promise.race([entered.promise, firstMutation]);
          await expect(second.mutate(secondRequest)).rejects.toMatchObject({
            code: "LOCK_TIMEOUT",
          });
          expect(consumed).toBe(1);
        } finally {
          release.resolve();
          await firstMutation;
        }
        await expect(second.mutate(secondRequest)).rejects.toMatchObject({
          code: "CHECKSUM_CONFLICT",
        });
        expect(consumed).toBe(1);
        expect((await second.get("note", note.id)).object.title).toBe("First");
        expect(await readFile(owner)).toEqual(originalOwner);
        expect(await readFile(lock)).toEqual(originalLock);
      } finally {
        await second.close();
      }
    } finally {
      await first.close();
    }
  });
});

test("direct CRUD is guarded and raw work cannot mint or retain a lease", async () => {
  await withTmpDir("owner-store-raw-", async (dir) => {
    const { root, vault, lock, owner } = await fixture(dir);
    const otherRoot = path.join(root, "other");
    await enrollFreshVault({ vaultPath: otherRoot, driver: "bun" });
    const registry = new ObjectRegistry(definitions);
    const first = new FileStore(registry, defineConfig(options(vault, ":memory:")), {
      [OWNER_BOUND_STORAGE]: true,
    });
    const second = new FileStore(registry, defineConfig(options(otherRoot, ":memory:")), {
      [OWNER_BOUND_STORAGE]: true,
    });
    const oldOwner = await readFile(owner);
    const oldLock = await readFile(lock);
    try {
      await first.initialize();
      await second.initialize();
      const created = await first.create("note", note, "initial");
      const updated = await first.update(
        "note",
        note.id,
        { ...note, title: "Updated" },
        "body",
        created.checksum,
      );
      await first.delete("note", note.id, updated.checksum);
      const refused = { code: "VAULT_PUBLICATION_REFUSED" };
      await expect(first.files.stage("outside-lease/no.md", "no")).rejects.toMatchObject(refused);
      await expect(first.files.ensureDirectory("outside-lease")).rejects.toMatchObject(refused);
      await expect(lstat(path.join(vault, "outside-lease"))).rejects.toMatchObject({
        code: "ENOENT",
      });
      await first.withProcessLock(async () => {
        await expect(second.files.stage("wrong-lease.md", "no")).rejects.toMatchObject(refused);
        await expect(first.withProcessLock(async () => undefined)).rejects.toMatchObject({
          code: "LOCK_REENTRY",
        });
        await expect(second.withProcessLock(async () => undefined)).rejects.toMatchObject({
          code: "LOCK_REENTRY",
        });
        await first.files.write("old.md", "old", { expectedChecksum: null });
        const checksum = await first.files.hash("old.md");
        if (!checksum) throw new Error("Missing raw preimage");
        await expect(
          first.files.renameBasename("old.md", VAULT_OWNER_FILENAME, checksum),
        ).rejects.toMatchObject(refused);
        expect(await first.files.renameBasename("old.md", "renamed.md", checksum)).toBe("renamed");
        await first.files.delete("renamed.md", checksum);
      });
      const expired = await first.withProcessLock(() => first.files.stage("expired.md", "no"));
      try {
        await expect(expired.publish(true)).rejects.toThrow();
      } finally {
        await expired.cleanup();
      }
      const nested = path.join(vault, "nested");
      await enrollFreshVault({ vaultPath: nested, driver: "bun" });
      await expect(
        first.withProcessLock(() =>
          first.files.write("nested/no.md", "no", { expectedChecksum: null }),
        ),
      ).rejects.toMatchObject(refused);
      await expect(lstat(path.join(nested, "no.md"))).rejects.toMatchObject({ code: "ENOENT" });
      expect((await readdir(vault)).some((name) => name.startsWith(".vault-stage-"))).toBe(false);
      expect(await readFile(owner)).toEqual(oldOwner);
      expect(await readFile(lock)).toEqual(oldLock);
    } finally {
      await first.close();
      await second.close();
    }
  });
});

test("missing or conflicting authority refuses before any cache or collection effects", async () => {
  await withTmpDir("owner-framework-refusal-", async (dir) => {
    const { root, vault, lock, owner } = await fixture(dir);
    const cacheParent = path.join(root, "untouched-cache");
    const config = options(vault, path.join(cacheParent, "index.sqlite"));
    const alternate = path.join(root, "different.sqlite");
    await writeFile(alternate, "other application's database");
    await expect(
      createOwnerBoundFramework({
        definitions,
        config: { ...config, sqlite: { ...config.sqlite, lockPath: alternate } },
      }),
    ).rejects.toMatchObject({ code: "VAULT_COORDINATOR_CONFLICT" });
    await expect(
      createOwnerBoundFramework({ definitions, config: options(vault, lock) }),
    ).rejects.toMatchObject({ code: "CONFIG" });
    const existing = path.join(root, "empty-existing");
    await mkdir(existing);
    await expect(
      createOwnerBoundFramework({ definitions, config: { ...config, root: existing } }),
    ).rejects.toMatchObject({ code: "VAULT_OWNER_UNVERIFIABLE" });
    await expect(lstat(cacheParent)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readdir(vault)).toEqual([path.basename(owner)]);
    expect(await readdir(existing)).toEqual([]);
    expect(await readFile(alternate, "utf8")).toBe("other application's database");
  });
});

test("bound startup replays a prepared journal and prunes old receipts under the owner lease", async () => {
  await withTmpDir("owner-framework-recovery-", async (dir) => {
    const { vault } = await fixture(dir);
    const config = { ...options(vault, ":memory:"), journalRetention: { maxCount: 1 } };
    const first = await createOwnerBoundFramework({
      definitions,
      config,
      mutationObserver: async (phase) => {
        if (phase === "prepared") throw new Error("fixture stops after preparing");
      },
    });
    const request = {
      requestId: "prepared",
      type: "note",
      id: note.id,
      payload: { title: "Replayed" },
      async change() {
        return { object: { ...note, title: "Replayed" }, body: "replayed body" };
      },
    };
    try {
      await first.create("note", note);
      await expect(first.mutate(request)).rejects.toThrow("fixture stops after preparing");
      expect((await first.get("note", note.id)).object.title).toBe("Original");
    } finally {
      await first.close();
    }
    const second = await createOwnerBoundFramework({ definitions, config });
    try {
      expect((await second.get("note", note.id)).object.title).toBe("Replayed");
      const recovered = await second.mutate({
        ...request,
        change: async () => {
          throw new Error("replay must not run change");
        },
      });
      expect(recovered.receipt.requestId).toBe("prepared");
      const journal = path.join(vault, MUTATION_JOURNAL_DIRECTORY);
      expect(await readdir(path.join(journal, "pending"))).toEqual([]);
      await second.mutate({
        ...request,
        requestId: "next",
        payload: { title: "Next" },
        change: async () => ({
          object: { ...note, title: "Next" },
          body: "next body",
        }),
      });
      expect(await readdir(path.join(journal, "requests"))).toEqual([
        `${mutationFingerprint("next")}.json`,
      ]);
    } finally {
      await second.close();
    }
  });
});

test("a detached producer cannot publish after its scope returns or release its lock early", async () => {
  await withTmpDir("owner-store-detached-", async (dir) => {
    const { vault } = await fixture(dir);
    const registry = new ObjectRegistry(definitions);
    const first = new FileStore(registry, defineConfig(options(vault, ":memory:")), {
      [OWNER_BOUND_STORAGE]: true,
    });
    const peer = new FileStore(registry, defineConfig(options(vault, ":memory:", 1)), {
      [OWNER_BOUND_STORAGE]: true,
    });
    await first.initialize();
    await peer.initialize();
    const began = Promise.withResolvers<void>();
    const returned = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const verify = VaultOwnerBinding.prototype.verifyPublicationTarget;
    const spy = spyOn(VaultOwnerBinding.prototype, "verifyPublicationTarget").mockImplementation(
      async function (this: VaultOwnerBinding, target) {
        if (target.name === "detached.md") {
          began.resolve();
          await release.promise;
        }
        await verify.call(this, target);
      },
    );
    let detached: Promise<unknown> | undefined;
    const held = first
      .withProcessLock(async () => {
        detached = first.files
          .write("detached.md", "do not publish", { expectedChecksum: null })
          .catch((error: unknown) => error);
        await began.promise;
        returned.resolve();
      })
      .catch((error: unknown) => error);
    try {
      await Promise.race([returned.promise, held]);
      await expect(peer.withProcessLock(async () => "overlap")).rejects.toMatchObject({
        code: "LOCK_TIMEOUT",
      });
      release.resolve();
      expect(await held).toMatchObject({ code: "PUBLISH_UNCONFIRMED" });
      expect(await detached).toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
      await expect(lstat(path.join(vault, "detached.md"))).rejects.toMatchObject({
        code: "ENOENT",
      });
      expect((await readdir(vault)).some((name) => name.startsWith(".vault-stage-"))).toBe(false);
    } finally {
      release.resolve();
      await held;
      await detached;
      spy.mockRestore();
      await first.close();
      await peer.close();
    }
  });
});

test.each([false, true])(
  "post-publication verification preserves a possible-commit outcome (follow-up write: %s)",
  async (followUp) => {
    await withTmpDir("owner-store-post-publication-", async (dir) => {
      const { vault, owner } = await fixture(dir);
      const store = new FileStore(
        new ObjectRegistry(definitions),
        defineConfig(options(vault, ":memory:")),
        {
          [OWNER_BOUND_STORAGE]: true,
        },
      );
      try {
        await store.initialize();
        await expect(
          store.withProcessLock(async () => {
            await store.files.write("committed.md", "already published", {
              expectedChecksum: null,
            });
            const bytes = await readFile(owner);
            await writeFile(owner, Buffer.concat([bytes, Buffer.from(" ")]));
            if (followUp)
              await store.files.write("blocked.md", "never published", { expectedChecksum: null });
          }),
        ).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
          details: { mayHavePublished: true },
        });
        expect(await readFile(path.join(vault, "committed.md"), "utf8")).toBe("already published");
        await expect(lstat(path.join(vault, "blocked.md"))).rejects.toMatchObject({
          code: "ENOENT",
        });
      } finally {
        await store.close();
      }
    });
  },
);

test("authorized in-vault link entry mutations keep their target and cannot target authority", async () => {
  await withTmpDir("owner-store-links-", async (dir) => {
    const { root, vault, owner } = await fixture(dir);
    const config = {
      ...options(vault, ":memory:"),
      sync: { ...options(vault, ":memory:").sync, allowedSymlinkRoots: [root] },
    };
    const store = new FileStore(new ObjectRegistry(definitions), defineConfig(config), {
      [OWNER_BOUND_STORAGE]: true,
    });
    try {
      await store.initialize();
      await store.withProcessLock(async () => {
        await store.files.write("target.md", "same bytes", { expectedChecksum: null });
        await symlink("target.md", path.join(vault, "original-link.md"));
        await symlink(VAULT_OWNER_FILENAME, path.join(vault, "owner-link.md"));
        const checksum = await store.files.hash("original-link.md");
        const authority = await store.files.hash("owner-link.md");
        if (!checksum || !authority) throw new Error("Missing link fixture");
        expect(
          await store.files.renameBasename("original-link.md", "renamed-link.md", checksum),
        ).toBe("renamed");
        await store.files.delete("renamed-link.md", checksum);
        await expect(store.files.delete("owner-link.md", authority)).rejects.toMatchObject({
          code: "VAULT_PUBLICATION_REFUSED",
        });
      });
      expect(await readFile(path.join(vault, "target.md"), "utf8")).toBe("same bytes");
      expect((await lstat(owner)).isFile()).toBe(true);
      expect((await lstat(path.join(vault, "owner-link.md"))).isSymbolicLink()).toBe(true);
    } finally {
      await store.close();
    }
  });
});

test.each(["write", "delete"] as const)(
  "visible %s recovery retains intent until the existing after-image is synced",
  async (kind) => {
    await withTmpDir("owner-visible-recovery-", async (dir) => {
      const { vault } = await fixture(dir);
      const store = new FileStore(
        new ObjectRegistry(definitions),
        defineConfig(options(vault, ":memory:")),
        {
          [OWNER_BOUND_STORAGE]: true,
        },
      );
      try {
        await store.initialize();
        const original = await store.create("note", note, "before");
        const request = {
          requestId: `visible-${kind}`,
          type: "note",
          id: note.id,
          expectedChecksum: original.checksum,
          payload: { kind },
          change: async () =>
            kind === "delete"
              ? { delete: true as const }
              : { object: { ...note, title: "After" }, body: "after" },
        };
        await expect(
          store.withProcessLock(() =>
            executeMutation(store, request, undefined, async (phase) => {
              if (phase === "published") throw new Error("fixture stopped before the receipt");
            }),
          ),
        ).rejects.toThrow("fixture stopped before the receipt");
        const target = path.join(vault, original.path);
        const watchFile = async () =>
          kind === "delete"
            ? lstat(target).then(
                () => "unexpected file",
                (error: NodeJS.ErrnoException) => error.code,
              )
            : {
                revision: await lstat(target, { bigint: true }).then(
                  ({ ino, mode, mtimeNs, ctimeNs }) => ({ ino, mode, mtimeNs, ctimeNs }),
                ),
                bytes: await readFile(target),
              };
        const after = await watchFile();
        if (kind === "delete") expect(after).toBe("ENOENT");
        const journal = path.join(vault, MUTATION_JOURNAL_DIRECTORY);
        const receipt = path.join(
          journal,
          "requests",
          `${mutationFingerprint(request.requestId)}.json`,
        );
        const prepared = await readFile(receipt, "utf8");
        const pointer = path.join(
          journal,
          "pending",
          `${mutationFingerprint([request.type, request.id])}.md`,
        );
        const io = Object.assign(new Error("fixture directory fsync failure"), { code: "EIO" });
        const sync = ConfinedDirectory.prototype.sync;
        const fault = spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(async function (
          this: ConfinedDirectory,
        ) {
          if (this.absolute === path.dirname(target)) throw io;
          await sync.call(this);
        });
        const recover = () =>
          store.withProcessLock(() => recoverPendingMutation(store, request.type, request.id));
        try {
          await expect(recover()).rejects.toMatchObject({ code: "PUBLISH_UNCONFIRMED", cause: io });
          expect(await watchFile()).toEqual(after);
          expect(await readFile(receipt, "utf8")).toBe(prepared);
          expect(await readMutationReceipt(store, request)).toBeNull();
          expect(await readFile(pointer, "utf8")).toBe(request.requestId);
        } finally {
          fault.mockRestore();
        }
        await recover();
        const committed = await readMutationReceipt(store, request);
        expect(committed?.requestId).toBe(request.requestId);
        await expect(lstat(pointer)).rejects.toMatchObject({ code: "ENOENT" });
        const receiptInode = (await lstat(receipt)).ino;
        await recover();
        expect((await lstat(receipt)).ino).toBe(receiptInode);
        expect(await watchFile()).toEqual(after);
      } finally {
        await store.close();
      }
    });
  },
);

test("bound direct delete distinguishes failed unlink from failed sync after unlink", async () => {
  await withTmpDir("owner-direct-delete-sync-", async (dir) => {
    const { vault } = await fixture(dir);
    const store = new FileStore(
      new ObjectRegistry(definitions),
      defineConfig(options(vault, ":memory:")),
      {
        [OWNER_BOUND_STORAGE]: true,
      },
    );
    try {
      await store.initialize();
      const created = await store.create("note", note, "before");
      const target = path.join(vault, created.path);
      const before = await readFile(target);
      const inode = (await lstat(target)).ino;
      const denied = Object.assign(new Error("fixture unlink refusal"), { code: "EACCES" });
      const unlink = fs.unlink;
      const unlinkFault = spyOn(fs, "unlink").mockImplementation(async (filename) => {
        if (
          typeof filename === "string" &&
          path.basename(filename) === path.basename(target) &&
          (await realpath(path.dirname(filename))) === path.dirname(target)
        )
          throw denied;
        return unlink(filename);
      });
      try {
        await expect(store.delete("note", note.id, created.checksum)).rejects.toBe(denied);
        expect(await readFile(target)).toEqual(before);
        expect((await lstat(target)).ino).toBe(inode);
      } finally {
        unlinkFault.mockRestore();
      }
      const io = Object.assign(new Error("fixture unlink directory fsync failure"), {
        code: "EIO",
      });
      const sync = ConfinedDirectory.prototype.sync;
      const syncFault = spyOn(ConfinedDirectory.prototype, "sync").mockImplementation(
        async function (this: ConfinedDirectory) {
          if (this.absolute === path.dirname(target)) throw io;
          return sync.call(this);
        },
      );
      try {
        await expect(store.delete("note", note.id, created.checksum)).rejects.toMatchObject({
          code: "PUBLISH_UNCONFIRMED",
          details: { path: created.path, checksum: null, published: true, durable: false },
          cause: io,
        });
        await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
      } finally {
        syncFault.mockRestore();
      }
      await expect(store.delete("note", note.id, created.checksum)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await expect(lstat(target)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await store.close();
    }
  });
});

test("recovery confirmation requires a held owner scope and the exact leaf state", async () => {
  await withTmpDir("owner-recovery-confirmation-", async (dir) => {
    const { vault } = await fixture(dir);
    const store = new FileStore(
      new ObjectRegistry(definitions),
      defineConfig(options(vault, ":memory:")),
      {
        [OWNER_BOUND_STORAGE]: true,
      },
    );
    try {
      await store.initialize();
      const original = await store.create("note", note, "before");
      const target = path.join(vault, original.path);
      const bytes = await readFile(target);
      await expect(
        store.files.confirmRecoveryDurability(original.path, original.checksum),
      ).rejects.toMatchObject({ code: "VAULT_PUBLICATION_REFUSED" });
      await store.withProcessLock(async () => {
        await expect(
          store.files.confirmRecoveryDurability(original.path, "0".repeat(64)),
        ).rejects.toMatchObject({ code: "RECOVERY_CONFLICT" });
        await expect(
          store.files.confirmRecoveryDurability(original.path, null),
        ).rejects.toMatchObject({ code: "RECOVERY_CONFLICT" });
        await expect(
          store.files.confirmRecoveryDurability("not-created/missing.md", null),
        ).rejects.toMatchObject({ code: "ENOENT" });
      });
      await expect(lstat(path.join(vault, "not-created"))).rejects.toMatchObject({
        code: "ENOENT",
      });
      expect(await readFile(target)).toEqual(bytes);
    } finally {
      await store.close();
    }
  });
});

test("new legacy portable no-op mutations retain their ordinary receipt path", async () => {
  await withTmpDir("legacy-portable-noop-", async (dir) => {
    const vault = path.join(await realpath(dir), "vault");
    const base = options(vault, ":memory:");
    const config = defineConfig({ ...base, sync: { ...base.sync, confinement: "portable" } });
    const store = new FileStore(new ObjectRegistry(definitions), config);
    try {
      await store.initialize();
      const original = await store.create("note", note, "unchanged");
      const result = await store.withProcessLock(() =>
        executeMutation(store, {
          requestId: "ordinary-noop",
          type: "note",
          id: note.id,
          expectedChecksum: original.checksum,
          payload: {},
          change: async () => ({ object: original.object, body: original.body }),
        }),
      );
      expect(result.receipt.checksum).toBe(original.checksum);
    } finally {
      await store.close();
    }
  });
});
