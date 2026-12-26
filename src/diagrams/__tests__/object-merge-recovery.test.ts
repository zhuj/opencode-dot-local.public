import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { defineConfig } from "../../lib/config.ts";
import { FileStore } from "../../lib/filesystem.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import { coreDefinitions } from "../../registry.ts";
import { DomainError, type PreparedChangeReceipt } from "../contracts.js";
import { createDocument } from "../domain.js";
import { newStorageConfig, sourceText } from "../dot-local/config.js";
import { runDiagramRecovery } from "../dot-local/recover-cli.js";
import { hashSource, type SourceChange, SourceFiles } from "../dot-local/source-files.js";
import { ownsProjectModelSource } from "../dot-local/source-ownership.js";
import { projectMergeOwnership } from "../object-merge/native-ownership.js";
import { preparedRequestHash } from "../prepared-changes.js";
import { ProfileRegistry } from "../profiles.js";

const absent = async (path: string) =>
  assert.rejects(
    () => lstat(path),
    (error) => (error as NodeJS.ErrnoException).code === "ENOENT",
  );
const code = (value: string) => (error: unknown) =>
  !!error && typeof error === "object" && Reflect.get(error, "code") === value;

async function fixture(options: { localConfig?: boolean; native?: boolean } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "project-merge-recovery-"));
  const owner = join(directory, ".local"),
    primary = join(owner, "models", "primary");
  const child = join(owner, "models", "child"),
    nativeRoot = join(directory, "objects");
  await mkdir(primary, { recursive: true });
  await mkdir(child, { recursive: true });
  const profiles = new ProfileRegistry(),
    document = createDocument({ id: "primary", name: "Primary" }, profiles.get("universal"));
  const childDocument = { ...document, id: "child", name: "Child" };
  await writeFile(
    join(primary, "model.yaml"),
    sourceText(newStorageConfig(primary, document), "model.yaml"),
  );
  await writeFile(
    join(child, "model.yaml"),
    sourceText(
      newStorageConfig(child, childDocument, {
        version: 1,
        kind: "project",
        primaryModelId: document.id,
      }),
      "model.yaml",
    ),
  );
  const input = {
    root: "objects",
    sqlite: {
      path: ".local/.cache/native-index.sqlite",
      driver: "bun" as const,
      lockPath: ".local/.cache/explicit-native-lock.sqlite",
    },
    embeddings: { provider: "disabled" as const },
    sync: { watch: false, rescanIntervalMs: 0, lockTimeoutMs: 50 },
  };
  const config = defineConfig(input, directory),
    configFile = join(directory, "native-config.json");
  if (options.localConfig !== false)
    await writeFile(join(owner, ".config.yaml"), sourceText(input, ".config.yaml"));
  await writeFile(configFile, JSON.stringify(input));
  const primaryPath = ".local/models/primary/views/main.yaml",
    childPath = ".local/models/child/views/main.yaml";
  const nativePath = "objects/projects/project.md";
  const before = sourceText({ ...document.views.main!, name: "Before" }, "view.yaml");
  const after = sourceText({ ...document.views.main!, name: "After recovery" }, "view.yaml");
  for (const path of [primaryPath, childPath]) {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), before);
  }
  const nativeBefore =
    "---\nid: project\nname: project\ntitle: Before\n---\n\nOriginal Markdown.\n";
  const nativeAfter = "---\nid: project\nname: project\ntitle: After\n---\n\nReviewed Markdown.\n";
  if (options.native !== false) {
    await mkdir(dirname(join(directory, nativePath)), { recursive: true });
    await writeFile(join(directory, nativePath), nativeBefore);
  }
  const ownership = projectMergeOwnership(directory, owner, nativeRoot, coreDefinitions);
  const files = new SourceFiles(directory, {
    existing: true,
    ownsSource: ownership.owns,
    onPhase: async (phase, index) => {
      if (phase === "published" && index === 0) throw new Error("Interrupted project merge");
    },
  });
  const changes: SourceChange[] = [
    { path: primaryPath, expectedChecksum: hashSource(before), contents: after },
    { path: nativePath, expectedChecksum: hashSource(nativeBefore), contents: nativeAfter },
    { path: childPath, expectedChecksum: hashSource(before), contents: after },
  ];
  const changeSetId = randomUUID();
  const receipt: PreparedChangeReceipt = {
    requestId: randomUUID(),
    changeSetId,
    workspaceId: files.workspaceId,
    modelId: document.id,
    payloadHash: preparedRequestHash(files.workspaceId, document.id, changeSetId),
    operationsDigest: hashSource(JSON.stringify(changes)),
    validationDigest: hashSource("registry"),
    baseRevision: 0,
    revision: 1,
    baseChecksum: hashSource(before),
    checksum: hashSource(after),
    recordedAt: new Date().toISOString(),
    source: "committed",
  };
  const interrupt = () =>
    assert.rejects(
      () => files.withLock(() => files.commit(changes, receipt)),
      /Interrupted project merge/,
    );
  return {
    directory,
    owner,
    primary,
    child,
    nativeRoot,
    config,
    configFile,
    before,
    after,
    nativeBefore,
    nativeAfter,
    primaryPath,
    childPath,
    nativePath,
    files,
    changes,
    receipt,
    interrupt,
    async close() {
      await rm(directory, { recursive: true, force: true });
    },
  };
}

for (const maxCount of [1, 10]) {
  test(`transaction retention by ${maxCount === 1 ? "count" : "age"} preserves live and invalid records`, async () => {
    const f = await fixture();
    try {
      const files = new SourceFiles(f.directory, {
        journalRetention: { enabled: true, maxAgeDays: 1, maxCount },
      });
      const directory = join(f.directory, ".transactions");
      const receipt = (id: string) => join(directory, `receipt-${hashSource(id)}.json`);
      const previous = {
        ...f.receipt,
        requestId: "previous",
        recordedAt: new Date(Date.now() - (maxCount === 1 ? 60_000 : 172_800_000)).toISOString(),
      };
      await files.withLock(async () => {
        await writeFile(receipt("previous"), JSON.stringify(previous));
        await writeFile(receipt("invalid"), "{");
        await writeFile(receipt("mismatch"), JSON.stringify(previous));
        await writeFile(join(directory, "preview-other.json"), "untouched");
        await files.commit(f.changes, f.receipt);
        await absent(receipt("previous"));
        assert.deepEqual(await files.readChangeReceipt(f.receipt.requestId), f.receipt);
        assert.equal(await readFile(receipt("invalid"), "utf8"), "{");
        assert.equal(await readFile(receipt("mismatch"), "utf8"), JSON.stringify(previous));
        assert.equal(await readFile(join(directory, "preview-other.json"), "utf8"), "untouched");
        assert((await lstat(join(directory, "write.lock"))).isFile());
      });
    } finally {
      await f.close();
    }
  });
}

for (const selector of ["primary", "child", "owner"] as const)
  test(`explicit ${selector} recovery completes a sibling native vault and all project view files`, async () => {
    const f = await fixture();
    try {
      await f.interrupt();
      assert.equal(await f.files.hasPendingTransaction(), true);
      assert.equal(await readFile(join(f.directory, f.nativePath), "utf8"), f.nativeBefore);
      await runDiagramRecovery(["--storage", f[selector]]);
      assert.equal(await f.files.hasPendingTransaction(), false);
      assert.equal(await readFile(join(f.directory, f.primaryPath), "utf8"), f.after);
      assert.equal(await readFile(join(f.directory, f.childPath), "utf8"), f.after);
      assert.equal(await readFile(join(f.directory, f.nativePath), "utf8"), f.nativeAfter);
      assert.deepEqual(
        await f.files.withLock(() => f.files.readChangeReceipt(f.receipt.requestId)),
        f.receipt,
      );
    } finally {
      await f.close();
    }
  });

test("an injected sibling native configuration requires its explicit config and retains an unadmitted journal", async () => {
  const f = await fixture({ localConfig: false });
  try {
    await f.interrupt();
    const journal = await readFile(join(f.directory, ".transactions", "prepared.json"));
    await assert.rejects(
      () => runDiagramRecovery(["--storage", f.primary]),
      (error) => {
        assert(error instanceof DomainError);
        assert.equal(error.code, "SOURCE_RECOVERY_CORRUPT");
        assert.match(error.message, /--config/);
        return true;
      },
    );
    assert.deepEqual(await readFile(join(f.directory, ".transactions", "prepared.json")), journal);
    assert.equal(await readFile(join(f.directory, f.nativePath), "utf8"), f.nativeBefore);
    await absent(join(f.owner, "objects"));
    await runDiagramRecovery(["--storage", f.primary, "--config", f.configFile]);
    assert.equal(await f.files.hasPendingTransaction(), false);
    assert.equal(await readFile(join(f.directory, f.nativePath), "utf8"), f.nativeAfter);
  } finally {
    await f.close();
  }
});

test("project recovery takes the configured native process lease before publishing any remaining journal entry", async () => {
  const f = await fixture(),
    store = new FileStore(new ObjectRegistry(coreDefinitions), f.config);
  try {
    await store.initialize();
    await f.interrupt();
    await store.withProcessLock(async () => {
      await assert.rejects(() => runDiagramRecovery(["--storage", f.child]), code("LOCK_TIMEOUT"));
      assert.equal(await f.files.hasPendingTransaction(), true);
      assert.equal(await readFile(join(f.directory, f.nativePath), "utf8"), f.nativeBefore);
      assert.equal(await readFile(join(f.directory, f.childPath), "utf8"), f.before);
    });
    await runDiagramRecovery(["--storage", f.child]);
    assert.equal(await f.files.hasPendingTransaction(), false);
    assert.equal(await readFile(join(f.directory, f.nativePath), "utf8"), f.nativeAfter);
  } finally {
    await store.close();
    await f.close();
  }
});

test("project recovery refuses unrelated Markdown and runtime configuration before opening native storage", async () => {
  const f = await fixture();
  try {
    const unsafe = new SourceFiles(f.directory, {
      existing: true,
      onPhase: async (phase) => {
        if (phase === "prepared") throw new Error("Unowned intent");
      },
    });
    const configChecksum = hashSource(await readFile(join(f.owner, ".config.yaml"), "utf8"));
    await assert.rejects(
      () =>
        unsafe.withLock(() =>
          unsafe.commit([
            f.changes[0]!,
            {
              path: "objects/unregistered/private.md",
              expectedChecksum: null,
              contents: "Must stay absent",
            },
            {
              path: ".local/.config.yaml",
              expectedChecksum: configChecksum,
              contents: "root: elsewhere\n",
            },
          ]),
        ),
      /Unowned intent/,
    );
    const journal = await readFile(join(f.directory, ".transactions", "prepared.json"));
    await assert.rejects(
      () => runDiagramRecovery(["--storage", f.owner]),
      code("SOURCE_RECOVERY_CORRUPT"),
    );
    assert.deepEqual(await readFile(join(f.directory, ".transactions", "prepared.json")), journal);
    assert.equal(await readFile(join(f.directory, f.primaryPath), "utf8"), f.before);
    await absent(join(f.directory, "objects", "unregistered"));
    await absent(f.config.sqlite.lockPath!);
  } finally {
    await f.close();
  }
});

test("pure owner journals still recover without initializing the configured sibling native vault", async () => {
  const f = await fixture({ native: false });
  try {
    const owner = new SourceFiles(f.owner, {
      existing: true,
      ownsSource: ownsProjectModelSource,
      onPhase: async (phase, index) => {
        if (phase === "published" && index === 0) throw new Error("Interrupted legacy owner");
      },
    });
    await assert.rejects(
      () =>
        owner.withLock(() =>
          owner.commit([
            {
              path: "models/primary/views/main.yaml",
              expectedChecksum: hashSource(f.before),
              contents: f.after,
            },
            {
              path: "models/child/views/main.yaml",
              expectedChecksum: hashSource(f.before),
              contents: f.after,
            },
          ]),
        ),
      /Interrupted legacy owner/,
    );
    await runDiagramRecovery(["--storage", f.primary]);
    assert.equal(await owner.hasPendingTransaction(), false);
    assert.equal(await readFile(join(f.directory, f.childPath), "utf8"), f.after);
    await absent(f.nativeRoot);
    await absent(f.config.sqlite.lockPath!);
  } finally {
    await f.close();
  }
});
