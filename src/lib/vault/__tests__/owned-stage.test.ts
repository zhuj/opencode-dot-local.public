import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ConfinedDirectory } from "../confined-directory.ts";
import { OwnedStage } from "../owned-stage.ts";

function fakeParent(directory: string, syncError?: Error): ConfinedDirectory {
  return {
    verify: async () => undefined,
    child: (name: string) => path.join(directory, name),
    sync: async () => {
      if (syncError) throw syncError;
    },
    close: async () => undefined,
  } as unknown as ConfinedDirectory;
}

test("publish reports unconfirmed durability instead of rejecting after bytes land", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "owned-stage-"));
  try {
    const stage = await OwnedStage.create(
      "record.md",
      "published payload",
      fakeParent(directory, new Error("sync failed")),
      () => undefined,
    );
    const outcome = await stage.publish(false);
    expect(outcome.durable).toBe(false);
    expect(outcome.error).toBeInstanceOf(Error);
    // The destination bytes are live even though durability is unconfirmed.
    expect(await readFile(path.join(directory, "record.md"), "utf8")).toBe("published payload");
    await stage.cleanup();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("publish reports durable when cleanup and sync succeed", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "owned-stage-"));
  try {
    const stage = await OwnedStage.create(
      "record.md",
      "durable payload",
      fakeParent(directory),
      () => undefined,
    );
    const outcome = await stage.publish(true);
    expect(outcome.durable).toBe(true);
    expect(outcome.error).toBeUndefined();
    expect(await readFile(path.join(directory, "record.md"), "utf8")).toBe("durable payload");
    await stage.cleanup();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
