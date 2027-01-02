import { afterEach, expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ConfinedFilesystem } from "../confined-filesystem.ts";

const roots: string[] = [];
const opened: ConfinedFilesystem[] = [];
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

async function fixture(names: readonly string[], raw = "source") {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "vault-concurrent-scan-"));
  roots.push(root);
  for (const name of names) {
    await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await fs.writeFile(path.join(root, name), raw);
  }
  return root;
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((files) => files.close()));
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

test("concurrent walks share one bounded read pool and retain deterministic results", async () => {
  const names = ["a", "b"].flatMap((directory) =>
    Array.from({ length: 8 }, (_, index) => `${directory}/${index}.md`),
  );
  const root = await fixture(names);
  const release = deferred(),
    full = deferred();
  let active = 0,
    maximum = 0,
    initialReads = 0;
  const files = new ConfinedFilesystem(root, {
    readOnly: true,
    scanReadConcurrency: 4,
    readBuffer: async (handle, buffer, offset, length, position) => {
      active++;
      maximum = Math.max(maximum, active);
      try {
        if (position === 0 && ++initialReads === 4) full.resolve();
        await release.promise;
        return await handle.read(buffer, offset, length, position);
      } finally {
        active--;
      }
    },
  });
  opened.push(files);
  const scans = Promise.all([files.walk("a"), files.walk("b")]);
  try {
    await full.promise;
    expect(active).toBe(4);
  } finally {
    release.resolve();
  }
  const results = await scans;
  expect(maximum).toBe(4);
  expect(active).toBe(0);
  expect(initialReads).toBe(16);
  for (const [index, directory] of ["a", "b"].entries()) {
    expect(results[index]).toMatchObject({ complete: true, issues: [], scanned: 8 });
    expect(results[index]!.files.map((file) => file.path)).toEqual(
      names.filter((name) => name.startsWith(directory)),
    );
  }
});

test("cancellation drains started reads before scans reject or the filesystem closes", async () => {
  const root = await fixture(
    ["a", "b", "c"].flatMap((directory) =>
      Array.from({ length: 6 }, (_, index) => `${directory}/${index}.md`),
    ),
  );
  const release = deferred(),
    full = deferred();
  const controller = new AbortController();
  const reason = new Error("Stop obsolete source observation");
  let active = 0,
    initialReads = 0,
    readFailures = 0,
    settled = false,
    closed = false;
  const files = new ConfinedFilesystem(root, {
    readOnly: true,
    scanReadConcurrency: 2,
    readBuffer: async (handle, buffer, offset, length, position) => {
      active++;
      try {
        if (position === 0 && ++initialReads === 2) full.resolve();
        await release.promise;
        try {
          return await handle.read(buffer, offset, length, position);
        } catch (error) {
          readFailures++;
          throw error;
        }
      } finally {
        active--;
      }
    },
  });
  opened.push(files);
  const scans = Promise.allSettled(
    ["a", "b", "c"].map((name) => files.walk(name, controller.signal)),
  ).then((result) => {
    settled = true;
    return result;
  });
  await full.promise;
  controller.abort(reason);
  const closing = files.close().then(() => {
    closed = true;
  });
  try {
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(closed).toBe(false);
    expect(active).toBe(2);
  } finally {
    release.resolve();
  }
  const results = await scans;
  await closing;
  for (const result of results) {
    expect(result.status).toBe("rejected");
    if (result.status === "rejected") expect(result.reason).toBe(reason);
  }
  expect(active).toBe(0);
  expect(initialReads).toBe(2);
  expect(readFailures).toBe(0);
});

test("bounded read-ahead preserves the serial budget prefix and issue order", async () => {
  const root = await fixture(
    ["a.md", "b.md", "nested/c.md", "nested/d.md", "z.md"],
    "x".repeat(50),
  );
  await fs.symlink("missing.md", path.join(root, "c-link.md"));
  const serial = new ConfinedFilesystem(root, {
    readOnly: true,
    scanReadConcurrency: 1,
    maxScanTotalCharacters: 100,
  });
  const parallel = new ConfinedFilesystem(root, {
    readOnly: true,
    scanReadConcurrency: 4,
    maxScanTotalCharacters: 100,
  });
  opened.push(serial, parallel);
  const expected = await serial.walk();
  expect(expected).toMatchObject({ complete: false, scanned: 3 });
  expect(expected.files.map((file) => file.path)).toEqual(["a.md", "b.md"]);
  expect(expected.issues.map(({ code, path: name }) => [code, name])).toEqual([
    ["SYMLINK", "c-link.md"],
    ["SCAN_BUDGET", "nested/c.md"],
  ]);
  expect(await parallel.walk()).toEqual(expected);
});

test("concurrent reads reject retargeted allowed routes without returning outside bytes", async () => {
  const root = await fixture(["trusted/a.md", "trusted/b.md", "trusted/c.md", "trusted/d.md"]);
  const outside = await fixture(["a.md", "b.md", "c.md", "d.md"], "outside secret");
  const logical = path.join(root, "route");
  await fs.symlink(path.join(root, "trusted"), logical);
  const release = deferred(),
    full = deferred();
  let started = 0;
  const files = new ConfinedFilesystem(root, {
    readOnly: true,
    allowedSymlinkRoots: [root],
    scanReadConcurrency: 4,
    readBuffer: async (handle, buffer, offset, length, position) => {
      if (position === 0 && ++started === 4) full.resolve();
      await release.promise;
      return handle.read(buffer, offset, length, position);
    },
  });
  opened.push(files);
  const scan = files.walk("route");
  try {
    await full.promise;
    await fs.unlink(logical);
    await fs.symlink(outside, logical);
  } finally {
    release.resolve();
  }
  const result = await scan;
  expect(result.files).toEqual([]);
  expect(result.issues).toHaveLength(4);
  expect(result.issues.every((issue) => issue.code === "PATH")).toBe(true);
  expect(result.issues.map((issue) => issue.path)).toEqual([
    "route/a.md",
    "route/b.md",
    "route/c.md",
    "route/d.md",
  ]);
});
