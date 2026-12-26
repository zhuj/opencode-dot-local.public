import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DomainError } from "../contracts.js";
import { SourceFiles } from "../dot-local/source-files.js";
import type { SourceLeaseRetryRuntime } from "../dot-local/source-lease-admission.js";

async function fixture(task: (storage: string, directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "modeler-source-lease-retry-"));
  try {
    await task(join(directory, "model"), directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function clock(afterWait?: (elapsed: number) => Promise<void>) {
  let elapsed = 0;
  const waits: number[] = [];
  const runtime: SourceLeaseRetryRuntime = {
    now: () => elapsed,
    random: () => 0.5,
    async wait(milliseconds, signal) {
      signal?.throwIfAborted();
      waits.push(milliseconds);
      elapsed += milliseconds;
      await afterWait?.(elapsed);
    },
  };
  return { runtime, waits, elapsed: () => elapsed };
}

async function existingLease(storage: string, host = hostname()) {
  const directory = join(storage, ".transactions");
  await mkdir(directory);
  const path = join(directory, "write.lock");
  const contents = JSON.stringify({ host, pid: process.pid, nonce: randomUUID() });
  await writeFile(path, contents);
  return { path, contents };
}

test("lease acquisition survives contention beyond the former 2.5 seconds and runs its callback once", async () => {
  await fixture(async (storage) => {
    let lease: Awaited<ReturnType<typeof existingLease>>,
      released = false,
      calls = 0;
    const time = clock(async (elapsed) => {
      if (!released && elapsed >= 3000) {
        released = true;
        await unlink(lease.path);
      }
    });
    const files = new SourceFiles(storage, { leaseRetryRuntime: time.runtime });
    lease = await existingLease(storage);
    assert.equal(
      await files.withLock(async () => {
        calls++;
        return "acquired";
      }),
      "acquired",
    );
    assert.equal(calls, 1);
    assert.ok(time.elapsed() >= 3000 && time.elapsed() < 10_000);
    assert.deepEqual(time.waits.slice(0, 5), [25, 50, 100, 200, 400]);
    assert.ok(time.waits.every((value) => value <= 500));
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
  });
});

test("lease retry stops when the caller no longer admits the storage", async () => {
  await fixture(async (storage) => {
    let admitted = true;
    let lease: Awaited<ReturnType<typeof existingLease>>;
    const time = clock(async () => {
      admitted = false;
      await unlink(lease.path);
    });
    const files = new SourceFiles(storage, {
      leaseRetryRuntime: time.runtime,
      async verifyRoot() {
        if (!admitted) throw new Error("Storage is no longer admitted");
      },
    });
    lease = await existingLease(storage);
    const journal = join(storage, ".transactions", "prepared.json");
    await writeFile(journal, "retained invalid journal");

    await assert.rejects(
      () => files.withLock(async () => assert.fail("Transaction must not begin")),
      /Storage is no longer admitted/,
    );
    assert.equal(await readFile(journal, "utf8"), "retained invalid journal");
    assert.deepEqual(await readdir(join(storage, ".transactions")), ["prepared.json"]);
  });
});

test("persistent contention exhausts one bounded budget and retains the unchanged foreign lease", async () => {
  await fixture(async (storage) => {
    const time = clock(),
      files = new SourceFiles(storage, { leaseRetryRuntime: time.runtime });
    const lease = await existingLease(storage);
    let calls = 0;
    await assert.rejects(
      () =>
        files.withLock(async () => {
          calls++;
        }),
      (error: unknown) => {
        assert.ok(error instanceof DomainError);
        assert.equal(error.code, "SOURCE_BUSY");
        assert.equal(error.status, 503);
        assert.match(error.message, /waiting up to 10 seconds/);
        assert.doesNotMatch(error.message, /another writer/);
        assert.deepEqual(error.details, [
          {
            code: "SOURCE_LOCK_OWNER",
            severity: "info",
            elementIds: [],
            message: `Recorded lock owner: process ${process.pid} on host ${hostname()}.`,
          },
        ]);
        return true;
      },
    );
    assert.equal(calls, 0);
    assert.equal(time.elapsed(), 10_000);
    assert.equal(await readFile(lease.path, "utf8"), lease.contents);
    assert.deepEqual(await readdir(join(storage, ".transactions")), ["write.lock"]);
  });
});

test("retry exhaustion never reflects arbitrary lock contents into public diagnostics", async () => {
  await fixture(async (storage) => {
    const time = clock(),
      files = new SourceFiles(storage, { leaseRetryRuntime: time.runtime });
    const lease = await existingLease(storage, "private\ninvalid owner payload");
    await assert.rejects(
      () => files.withLock(async () => assert.fail("A held lock was bypassed")),
      (error: unknown) => {
        assert.ok(error instanceof DomainError);
        assert.equal(error.code, "SOURCE_BUSY");
        assert.equal(error.status, 503);
        assert.deepEqual(error.details, []);
        assert.doesNotMatch(JSON.stringify(error), /private|invalid owner payload/);
        return true;
      },
    );
    assert.equal(await readFile(lease.path, "utf8"), lease.contents);
  });
});

test("a post-commit SOURCE_BUSY callback error is propagated without replay or backoff", async () => {
  await fixture(async (storage) => {
    const time = clock(),
      files = new SourceFiles(storage, { leaseRetryRuntime: time.runtime });
    const failure = new DomainError("SOURCE_BUSY", "An injected later failure.", [], 503);
    let calls = 0;
    await assert.rejects(
      () =>
        files.withLock(async () => {
          calls++;
          await files.commit([
            { path: "diagram/entities/e1.yaml", expectedChecksum: null, contents: "id: e1\n" },
          ]);
          throw failure;
        }),
      (error: unknown) => error === failure,
    );
    assert.equal(calls, 1);
    assert.deepEqual(time.waits, []);
    assert.equal(await files.read("diagram/entities/e1.yaml"), "id: e1\n");
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
  });
});

test("nested same-storage acquisition through another instance fails immediately rather than deadlocking", async () => {
  await fixture(async (storage) => {
    const time = clock(),
      first = new SourceFiles(storage, { leaseRetryRuntime: time.runtime });
    const second = new SourceFiles(storage, { leaseRetryRuntime: time.runtime });
    let nestedCalls = 0,
      observations = 0;
    await first.withLock(async () => {
      await assert.rejects(
        () =>
          first.withLock(async () => {
            nestedCalls++;
          }),
        { code: "SOURCE_LOCK_REENTRY", status: 500 },
      );
      await assert.rejects(
        () =>
          second.withLock(async () => {
            nestedCalls++;
          }),
        { code: "SOURCE_LOCK_REENTRY", status: 500 },
      );
      await first.withObservation(async () => {
        observations++;
      });
    });
    assert.equal(nestedCalls, 0);
    assert.equal(observations, 1);
    assert.deepEqual(time.waits, []);
    await second.withLock(async () => {
      nestedCalls++;
    });
    assert.equal(nestedCalls, 1);
  });
});

test("same-storage operations queue in order while another storage proceeds independently", async () => {
  await fixture(async (storage, directory) => {
    const first = new SourceFiles(storage),
      second = new SourceFiles(storage),
      third = new SourceFiles(storage);
    const other = new SourceFiles(join(directory, "independent"));
    let release!: () => void, entered!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const order: string[] = [];
    const current = first.withLock(async () => {
      order.push("first");
      entered();
      await held;
    });
    await started;
    const next = second.withLock(async () => {
      order.push("second");
    });
    const last = third.withLock(async () => {
      order.push("third");
    });
    try {
      await other.withLock(async () => {
        order.push("independent");
      });
      assert.deepEqual(order, ["first", "independent"]);
    } finally {
      release();
      await Promise.all([current, next, last]);
    }
    assert.deepEqual(order, ["first", "independent", "second", "third"]);
  });
});

test("an expired local admission is removed without releasing its owner or blocking a later waiter", async () => {
  await fixture(async (storage) => {
    const first = new SourceFiles(storage),
      time = clock();
    const impatient = new SourceFiles(storage, { leaseRetryRuntime: time.runtime }),
      later = new SourceFiles(storage);
    let release!: () => void,
      entered!: () => void,
      laterCalls = 0;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const current = first.withLock(async () => {
      entered();
      await held;
    });
    await started;
    let next: Promise<void> | undefined;
    try {
      const owner = await readFile(join(storage, ".transactions", "write.lock"), "utf8");
      await assert.rejects(
        () => impatient.withLock(async () => assert.fail("Expired callback ran")),
        { code: "SOURCE_BUSY", status: 503 },
      );
      assert.equal(time.elapsed(), 10_000);
      assert.equal(await readFile(join(storage, ".transactions", "write.lock"), "utf8"), owner);
      next = later.withLock(async () => {
        laterCalls++;
      });
      assert.equal(laterCalls, 0);
    } finally {
      release();
      await Promise.all([current, next]);
    }
    assert.equal(laterCalls, 1);
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
  });
});

test("publication and observation contention report operational unavailability rather than semantic conflict", async () => {
  await fixture(async (storage) => {
    let prepared!: () => void, release!: () => void;
    const started = new Promise<void>((resolve) => {
      prepared = resolve;
    });
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const files = new SourceFiles(storage, {
      async onPhase(phase) {
        if (phase === "prepared") {
          prepared();
          await held;
        }
      },
    });
    await files.withLock(async () => {
      const pending = files.commit([
        { path: "diagram/entities/e1.yaml", expectedChecksum: null, contents: "id: e1\n" },
      ]);
      await started;
      try {
        await assert.rejects(
          () =>
            files.withObservation(async () => assert.fail("Publication bytes became observable")),
          { code: "SOURCE_BUSY", status: 503, message: "A source transaction is being published." },
        );
        await assert.rejects(() => files.commit([]), {
          code: "SOURCE_BUSY",
          status: 503,
          message: "Another source transaction is active in this task.",
        });
      } finally {
        release();
        await pending;
      }
      await files.withObservation(async () => {
        await assert.rejects(() => files.commit([]), { code: "SOURCE_BUSY", status: 503 });
      });
    });
    assert.equal(await files.read("diagram/entities/e1.yaml"), "id: e1\n");
    assert.deepEqual(await readdir(join(storage, ".transactions")), []);
  });
});
