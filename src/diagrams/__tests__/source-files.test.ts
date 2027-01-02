import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { renameSync, symlinkSync } from "node:fs";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { DomainError } from "../contracts.js";
import {
  hashSource,
  SOURCE_FILE_MAX_BYTES,
  SOURCE_JOURNAL_MAX_BYTES,
  SOURCE_TRANSACTION_MAX_BYTES,
  type SourceChange,
  SourceFiles,
} from "../dot-local/source-files.js";

async function fixture(task: (directory: string, storage: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "modeler-source-files-"));
  try {
    await task(directory, join(directory, ".local"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const entity = "diagram/entities/e1.yaml";
const view = "diagram/views/v1.json";
const pair: SourceChange[] = [
  { path: entity, expectedChecksum: null, contents: "id: e1\n" },
  { path: view, expectedChecksum: null, contents: '{"id":"v1"}\n' },
];

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function withDeadline<T>(
  pending: Promise<T>,
  milliseconds: number,
  message: string,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function scanFiles(storage: string, count: number) {
  const directory = join(storage, "diagram", "entities");
  await mkdir(directory, { recursive: true });
  const paths = Array.from({ length: count }, (_, index) => `diagram/entities/n${index}.json`);
  await Promise.all(paths.map((path, index) => writeFile(join(storage, path), `file-${index}\n`)));
  return paths;
}

test("a bound writer will not acquire a lease in a replacement directory", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage);
    await rename(storage, `${storage}-prior`);
    await mkdir(storage);
    await assert.rejects(() => files.withLock(() => files.commit(pair)), {
      code: "INVALID_SOURCE_PATH",
    });
    assert.deepEqual(await readdir(storage), []);
  });
});

test("recovery refuses an out-of-scope journal before publishing any entry", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage, { ownsSource: (path) => path === entity });
    const transaction = join(storage, ".transactions");
    await mkdir(transaction);
    const journal = join(transaction, "prepared.json");
    const after = { contents: "id: fixture\n", checksum: hashSource("id: fixture\n") };
    const payload = JSON.stringify({
      version: 1,
      id: randomUUID(),
      changes: [
        { path: entity, before: null, after },
        { path: "unowned/fixture.yaml", before: null, after },
      ],
    });
    await writeFile(journal, payload);
    await assert.rejects(() => files.withLock(async () => {}), { code: "SOURCE_RECOVERY_CORRUPT" });
    assert.equal(await files.read(entity), undefined);
    assert.equal(await readFile(journal, "utf8"), payload);
  });
});

test("publication and cleanup never use a journal directory that replaced the held lease", async () => {
  await fixture(async (_directory, storage) => {
    const active = join(storage, ".transactions");
    const detached = join(storage, ".prior-transactions");
    let prepared: string | undefined;
    const files = new SourceFiles(storage, {
      async onPhase(phase) {
        if (phase !== "prepared") return;
        prepared = await readFile(join(active, "prepared.json"), "utf8");
        await rename(active, detached);
        await mkdir(active);
        await writeFile(join(active, "marker"), "replacement");
      },
    });
    await assert.rejects(() => files.withLock(() => files.commit(pair)), {
      code: "SOURCE_RECOVERY_CONFLICT",
    });
    assert.equal(await files.read(entity), undefined);
    assert.equal(await files.read(view), undefined);
    assert.deepEqual(await readdir(active), ["marker"]);
    assert.deepEqual(await readdir(detached), ["prepared.json"]);
    assert.equal(await readFile(join(active, "marker"), "utf8"), "replacement");
    assert.equal(await readFile(join(detached, "prepared.json"), "utf8"), prepared);
  });
});

test("source files commit a node and view, scan in stable order, and leave read sources untouched", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage);
    assert.equal(await files.read(entity), undefined);
    await assert.rejects(() => files.commit(pair), { code: "SOURCE_LOCK_REQUIRED" });
    await files.withLock(() => files.commit(pair));
    const created = await lstat(join(storage, entity), { bigint: true });
    const scanned = await files.withLock(() => files.scan("diagram", ["yaml", ".json"]));
    assert.deepEqual(scanned, [
      { path: entity, contents: "id: e1\n", checksum: hashSource("id: e1\n") },
      { path: view, contents: '{"id":"v1"}\n', checksum: hashSource('{"id":"v1"}\n') },
    ]);
    assert.equal((await lstat(join(storage, entity), { bigint: true })).mtimeNs, created.mtimeNs);
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
    await files.withLock(() =>
      files.commit([
        { path: entity, expectedChecksum: scanned[0].checksum, contents: "updated: true\n" },
        { path: view, expectedChecksum: scanned[1].checksum, contents: null },
      ]),
    );
    assert.equal(await files.read(entity), "updated: true\n");
    assert.equal(await files.read(view), undefined);
  });
});

test("source scanning bounds active and buffered reads while returning sorted exact bytes", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage);
    const paths = await scanFiles(storage, 9);
    const read = files.read.bind(files);
    const first = gate(),
      initial = gate(),
      buffered = gate();
    const started: string[] = [];
    let active = 0,
      maximum = 0,
      earlyFinished = 0;
    files.read = async (path) => {
      const ordinal = started.length;
      started.push(path);
      active++;
      maximum = Math.max(maximum, active);
      if (started.length === 4) initial.resolve();
      try {
        if (!ordinal) await first.promise;
        return await read(path);
      } finally {
        active--;
        if (ordinal > 0 && ordinal < 4 && ++earlyFinished === 3) buffered.resolve();
      }
    };
    const scanning = files.scan("diagram/entities");
    try {
      await withDeadline(initial.promise, 3000, "The bounded read window did not start");
      await withDeadline(buffered.promise, 3000, "Later reads did not complete independently");
      assert.equal(
        started.length,
        4,
        "Completed results count toward the window while its oldest read is pending.",
      );
      assert.equal(active, 1);
      first.resolve();
      const entries = await scanning;
      assert.equal(maximum, 4);
      assert.equal(started.length, paths.length);
      assert.deepEqual(
        entries.map((entry) => entry.path),
        [...paths].sort(),
      );
      for (const entry of entries) {
        assert.equal(entry.contents, await read(entry.path));
        assert.equal(entry.checksum, hashSource(entry.contents));
      }
    } finally {
      first.resolve();
      await scanning.catch(() => undefined);
      files.read = read;
    }
  });
});

test("source scanning drains outstanding reads and preserves traversal failure precedence", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage);
    await scanFiles(storage, 8);
    const read = files.read.bind(files);
    const first = gate(),
      tail = gate(),
      initial = gate();
    const earliest = new DomainError("EARLIEST_READ", "First file failed");
    const later = new DomainError("LATER_READ", "Later file failed sooner");
    let started = 0,
      settled = false;
    files.read = async (path) => {
      const ordinal = started++;
      if (started === 4) initial.resolve();
      if (!ordinal) {
        await first.promise;
        throw earliest;
      }
      if (ordinal === 1) throw later;
      if (ordinal === 2) await tail.promise;
      return read(path);
    };
    const scanning = files.scan("diagram/entities");
    void scanning.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    try {
      await withDeadline(initial.promise, 3000, "The bounded read window did not start");
      first.resolve();
      await delay(0);
      assert.equal(settled, false, "A reported failure must wait for already-started reads.");
      assert.equal(started, 4, "Do not schedule more files after consuming a failed read.");
      tail.resolve();
      await assert.rejects(scanning, (error) => error === earliest);
    } finally {
      first.resolve();
      tail.resolve();
      await scanning.catch(() => undefined);
      files.read = read;
    }
  });
});

test("queued read failures precede later discovery errors without suppressing symlink checks", async () => {
  await fixture(async (directory, storage) => {
    const files = new SourceFiles(storage);
    for (const child of ["one", "two"]) {
      await mkdir(join(storage, "diagram", child), { recursive: true });
      await writeFile(join(storage, "diagram", child, "entry.json"), "contents\n");
    }
    const read = files.read.bind(files);
    const started = gate(),
      release = gate();
    const earliest = new DomainError("EARLIEST_READ", "Read failed before the symlink entry");
    files.read = async (path) => {
      // Whichever directory is discovered first, replace the other before the
      // walk reaches it. This avoids depending on filesystem enumeration order.
      const other = join(storage, "diagram", path.startsWith("diagram/one/") ? "two" : "one");
      renameSync(other, `${other}-original`);
      symlinkSync(join(directory, "outside"), other);
      started.resolve();
      await release.promise;
      throw earliest;
    };
    const scanning = files.scan("diagram");
    try {
      await withDeadline(started.promise, 3000, "Expected the first file to be observed");
      release.resolve();
      await assert.rejects(scanning, (error) => error === earliest);
      files.read = read;
      await assert.rejects(() => files.scan("diagram"), { code: "INVALID_SOURCE_PATH" });
    } finally {
      release.resolve();
      await scanning.catch(() => undefined);
      files.read = read;
    }
  });
});

test("parallel reads preserve the cumulative scan byte limit before later failures", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage);
    await scanFiles(storage, 70);
    const read = files.read.bind(files);
    const contents = "x".repeat(SOURCE_FILE_MAX_BYTES);
    let started = 0;
    files.read = async () => {
      if (++started === 70) throw new DomainError("LATER_READ", "Failure after the byte limit");
      return contents;
    };
    try {
      await assert.rejects(() => files.scan("diagram/entities"), { code: "SOURCE_SCAN_LIMIT" });
      assert.ok(started < 70, `byte limit must fire before the later failure (started=${started})`);
    } finally {
      files.read = read;
    }
  });
});

test("a single source file above the former 8 MiB cap is staged and readable", async () => {
  await fixture(async (_directory, storage) => {
    assert.equal(SOURCE_FILE_MAX_BYTES, 64 * 1024 * 1024);
    assert.equal(SOURCE_TRANSACTION_MAX_BYTES, 128 * 1024 * 1024);
    assert.equal(SOURCE_JOURNAL_MAX_BYTES, 256 * 1024 * 1024);
    const contents = "x".repeat(8 * 1024 * 1024 + 1);
    const files = new SourceFiles(storage);
    await files.withLock(() => files.commit([{ path: entity, expectedChecksum: null, contents }]));
    assert.equal(await files.read(entity), contents);
  });
});

test("optimistic preflight checks every change before writing any source or journal", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage);
    await files.withLock(() => files.commit(pair));
    await assert.rejects(
      () =>
        files.withLock(() =>
          files.commit([
            { path: entity, expectedChecksum: hashSource("id: e1\n"), contents: "id: changed\n" },
            {
              path: view,
              expectedChecksum: hashSource("outdated bytes"),
              contents: '{"id":"changed"}\n',
            },
          ]),
        ),
      { code: "CONFLICT" },
    );
    assert.equal(await files.read(entity), "id: e1\n");
    assert.equal(await files.read(view), '{"id":"v1"}\n');
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
  });
});

test("source paths reject traversal, metadata and symlink ancestors or targets", async () => {
  await fixture(async (directory, storage) => {
    const files = new SourceFiles(storage);
    const external = join(directory, "external");
    await mkdir(external);
    await writeFile(join(external, "private.yaml"), "secret\n");
    await symlink(external, join(storage, "outside"));
    await symlink(join(external, "private.yaml"), join(storage, "reference.yaml"));
    for (const path of [
      "/private.yaml",
      "../external/private.yaml",
      "a/../outside/private.yaml",
      "a\\outside",
      "a\0.yaml",
      ".cache/private.yaml",
      "a/.transactions/private.yaml",
      "outside/private.yaml",
      "reference.yaml",
    ]) {
      await assert.rejects(() => files.read(path), { code: "INVALID_SOURCE_PATH" });
    }
    await assert.rejects(() => files.scan("outside"), { code: "INVALID_SOURCE_PATH" });
    await assert.rejects(
      () =>
        files.withLock(() =>
          files.commit([
            { path: "outside/new.yaml", expectedChecksum: null, contents: "blocked\n" },
          ]),
        ),
      { code: "INVALID_SOURCE_PATH" },
    );
    assert.deepEqual(await readdir(external), ["private.yaml"]);
  });
});

test("the next lock rolls an interrupted transaction forward before releasing cooperative readers", async () => {
  await fixture(async (_directory, storage) => {
    const interruption = new Error("interrupted after the first publication");
    const writer = new SourceFiles(storage, {
      async onPhase(phase, index) {
        if (phase === "published" && index === 0) throw interruption;
      },
    });
    await assert.rejects(() => writer.withLock(() => writer.commit(pair)), interruption);
    assert.equal(await readFile(join(storage, entity), "utf8"), "id: e1\n");
    assert.equal(await writer.read(view), undefined);
    assert.match(
      await readFile(join(storage, ".transactions", "prepared.json"), "utf8"),
      /diagram\/views\/v1\.json/,
    );
    const recovered = new SourceFiles(storage);
    await recovered.withLock(async () => {
      assert.equal(await recovered.read(entity), "id: e1\n");
      assert.equal(await recovered.read(view), '{"id":"v1"}\n');
    });
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
  });
});

test("an observation refuses interrupted source bytes without consuming the recovery journal", async () => {
  await fixture(async (_directory, storage) => {
    const writer = new SourceFiles(storage, {
      async onPhase(phase, index) {
        if (phase === "published" && index === 0) throw new Error("Interrupted source publication");
      },
    });
    await assert.rejects(
      () => writer.withLock(() => writer.commit(pair)),
      /Interrupted source publication/,
    );
    const journalPath = join(storage, ".transactions", "prepared.json");
    const journal = await readFile(journalPath, "utf8");
    const observer = new SourceFiles(storage);
    await assert.rejects(
      () =>
        observer.withLock(
          async () => {
            assert.fail("An observer must not see any file from a prepared transaction");
          },
          { recover: false },
        ),
      { code: "SOURCE_RECOVERY_REQUIRED" },
    );
    assert.equal(await readFile(journalPath, "utf8"), journal);
    assert.equal(await observer.read(view), undefined);
    await assert.rejects(() => observer.withLock(() => observer.commit(pair), { recover: false }), {
      code: "SOURCE_RECOVERY_REQUIRED",
    });
    assert.equal(await readFile(journalPath, "utf8"), journal);
    await observer.withLock(async () => {});
    assert.equal(
      await observer.read(view),
      '{"id":"v1"}\n',
      "An explicit writable lock still completes recovery.",
    );
  });
});

test("foreign changes block recovery before further writes and preserve the original preimage", async () => {
  await fixture(async (_directory, storage) => {
    const existing = new SourceFiles(storage);
    await existing.withLock(() => existing.commit(pair));
    const writer = new SourceFiles(storage, {
      async onPhase(phase, index) {
        if (phase === "published" && index === 0) throw new Error("injected interruption");
      },
    });
    await assert.rejects(
      () =>
        writer.withLock(() =>
          writer.commit([
            { path: entity, expectedChecksum: hashSource("id: e1\n"), contents: "id: e2\n" },
            {
              path: view,
              expectedChecksum: hashSource('{"id":"v1"}\n'),
              contents: '{"id":"v2"}\n',
            },
          ]),
        ),
      /injected interruption/,
    );
    await writeFile(join(storage, entity), "outside edit\n");
    const journalPath = join(storage, ".transactions", "prepared.json");
    const journal = await readFile(journalPath, "utf8");
    let entered = false;
    await assert.rejects(
      () =>
        existing.withLock(async () => {
          entered = true;
        }),
      {
        code: "SOURCE_RECOVERY_CONFLICT",
      },
    );
    assert.equal(entered, false);
    assert.equal(await existing.read(entity), "outside edit\n");
    assert.equal(await existing.read(view), '{"id":"v1"}\n');
    assert.equal(await readFile(journalPath, "utf8"), journal);
    assert.equal(JSON.parse(journal).changes[0].before.contents, "id: e1\n");
  });
});

test("independent instances serialize callbacks and a proven dead writer lock is reaped", async () => {
  await fixture(async (_directory, storage) => {
    const first = new SourceFiles(storage);
    const second = new SourceFiles(storage);
    const callOrder: string[] = [];
    let closeFirst!: () => void;
    const release = new Promise<void>((resolve) => {
      closeFirst = resolve;
    });
    let started!: () => void;
    const opened = new Promise<void>((resolve) => {
      started = resolve;
    });
    const task1 = first.withLock(async () => {
      callOrder.push("first starts");
      started();
      await release;
      await first.commit(pair);
      callOrder.push("first ends");
    });
    await opened;
    const task2 = second.withLock(async () => {
      callOrder.push("second starts");
      assert.equal(await second.read(entity), "id: e1\n");
    });
    try {
      await assert.rejects(() => first.commit([]), { code: "SOURCE_LOCK_REQUIRED" });
      await delay(55);
      assert.deepEqual(callOrder, ["first starts"]);
    } finally {
      closeFirst();
      await Promise.all([task1, task2]);
    }
    assert.deepEqual(callOrder, ["first starts", "first ends", "second starts"]);

    const dead = spawnSync(process.execPath, ["-e", "0"]);
    assert.equal(dead.status, 0);
    await writeFile(
      join(storage, ".transactions", "write.lock"),
      JSON.stringify({
        host: hostname(),
        pid: dead.pid,
        nonce: randomUUID(),
      }),
    );
    await second.withLock(async () => assert.equal(await second.read(view), '{"id":"v1"}\n'));
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
  });
});

test("unreadable recovery journals remain available for inspection", async () => {
  await fixture(async (_directory, storage) => {
    const files = new SourceFiles(storage);
    await files.withLock(async () => {});
    const journal = join(storage, ".transactions", "prepared.json");
    await writeFile(journal, "contains private broken JSON $");
    await assert.rejects(
      () => files.withLock(async () => assert.fail("Unsafe callback")),
      (error: unknown) => {
        assert.match((error as Error).message, /journal is invalid/);
        assert.doesNotMatch((error as Error).message, /private/);
        return true;
      },
    );
    assert.equal(await readFile(journal, "utf8"), "contains private broken JSON $");
  });
});
