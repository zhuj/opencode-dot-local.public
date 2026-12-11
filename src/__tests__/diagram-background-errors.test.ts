import { expect, spyOn, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DomainError, type ModelRepository } from "#diagram/contracts.js";
import { BackgroundGitSync } from "#diagram/dot-local/git-sync.js";
import { ModelService } from "#diagram/service.js";
import { withDeadline } from "../../test/helpers/timing.ts";

test("a failed watcher fallback read reports the model, domain code and reentry stack", async () => {
  const failure = new DomainError(
    "SOURCE_LOCK_REENTRY",
    "A source transaction is already active in this task.",
    [],
    409,
  );
  let notify!: Parameters<NonNullable<ModelRepository["watchChanges"]>>[0];
  let reported!: () => void;
  const logged = new Promise<void>((resolve) => {
    reported = resolve;
  });
  const messages: Record<string, unknown>[] = [];
  const warning = spyOn(console, "warn").mockImplementation((value) => {
    messages.push(JSON.parse(String(value)));
    reported();
  });
  const unexpectedWrite = async (): Promise<never> => {
    throw new Error("Unexpected model write");
  };
  const repository: ModelRepository = {
    list: async () => [],
    get: async () => {
      throw failure;
    },
    create: unexpectedWrite,
    transact: unexpectedWrite,
    watchChanges: async (callback) => {
      notify = callback;
      return () => {};
    },
  };
  const service = new ModelService(repository);
  try {
    await service.startWatching();
    notify("model-a");
    await withDeadline(logged, 1000, "Watcher read failure was not logged");
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      component: "model-studio",
      level: "warning",
      context: "background model refresh",
      modelId: "model-a",
      status: 409,
      code: "SOURCE_LOCK_REENTRY",
      message: failure.message,
    });
    expect(messages[0]!.stack).toBe(failure.stack);
  } finally {
    service.dispose();
    warning.mockRestore();
  }
});

test("background Git reports blocked and error transitions once while repeated attempts stay quiet", async () => {
  const directory = await mkdtemp(join(tmpdir(), "modeler-git-diagnostics-"));
  const warnings: Record<string, unknown>[] = [],
    errors: Record<string, unknown>[] = [];
  const warning = spyOn(console, "warn").mockImplementation((value) => {
    warnings.push(JSON.parse(String(value)));
  });
  const error = spyOn(console, "error").mockImplementation((value) => {
    errors.push(JSON.parse(String(value)));
  });
  const git = new BackgroundGitSync(directory, {
    commit: { enabled: true, idleMs: 1_000, maxIntervalMs: 10_000 },
    push: { enabled: false, idleMs: 1_000, maxIntervalMs: 10_000 },
  });
  try {
    expect((await git.tick()).commit.state).toBe("blocked");
    expect((await git.tick()).commit.state).toBe("blocked");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      context: "background git sync",
      operation: "commit",
      state: "blocked",
      storagePath: directory,
    });
    expect(errors).toEqual([]);

    const initialized = Bun.spawn(["git", "init", "--quiet", "--initial-branch=main", directory], {
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await initialized.exited).toBe(0);
    await writeFile(join(directory, ".cache"), "not a directory");
    expect((await git.tick()).commit.state).toBe("error");
    expect((await git.tick()).commit.state).toBe("error");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      context: "background git sync",
      operation: "commit",
      state: "error",
      storagePath: directory,
      message: "The Git schedule cache path must be a directory inside storage.",
    });
    expect(warnings).toHaveLength(1);
  } finally {
    await git.close();
    warning.mockRestore();
    error.mockRestore();
    await rm(directory, { recursive: true, force: true });
  }
});
