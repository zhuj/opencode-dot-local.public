import { expect, test } from "bun:test";
import { readdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createNotesFramework } from "../../../examples/notes-library.ts";
import { withTestHome } from "../../../test/helpers/isolated-home.ts";
import { defineConfig } from "../config.ts";
import { MUTATION_JOURNAL_DIRECTORY, mutationFingerprint } from "../mutations.ts";

const request = (id: string) => ({
  type: "note",
  id,
  requestId: id,
  payload: { id },
  expectedChecksum: null,
  change: () => ({
    object: {
      id,
      name: id,
      title: id,
      description: "Test note",
      topic: "testing",
      pinned: false,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      retiredAt: null,
      tags: {},
      metadata: {},
    },
    body: "Source",
  }),
});
const filename = (id: string) => `${mutationFingerprint(id)}.json`;
const storage = { sqlite: { driver: "bun" as const }, sync: { watch: false, rescanIntervalMs: 0 } };

test("journal retention defaults and overrides require positive whole limits", () => {
  expect(defineConfig({ journalRetention: { maxCount: 3 } }).journalRetention).toEqual({
    enabled: true,
    maxAgeDays: 30,
    maxCount: 3,
  });
  for (const value of [0, -1, 1.5, Number.NaN]) {
    expect(() => defineConfig({ journalRetention: { maxCount: value } })).toThrow();
    expect(() => defineConfig({ journalRetention: { maxAgeDays: value } })).toThrow();
  }
});

test("count retention keeps the newest replayable request without deleting any source", async () => {
  await withTestHome(async (home) => {
    const framework = await createNotesFramework(home, {
      ...storage,
      journalRetention: { maxCount: 1 },
    });
    try {
      await framework.mutate(request("first"));
      const last = await framework.mutate(request("last"));
      const directory = join(framework.config.root, MUTATION_JOURNAL_DIRECTORY, "requests");
      expect(await readdir(directory)).toEqual([filename("last")]);
      expect(await framework.mutate(request("last"))).toEqual(last);
      expect((await framework.get("note", "first")).object.id).toBe("first");
    } finally {
      await framework.close();
    }
  });
});

test("restart expires old committed requests but preserves prepared, malformed and foreign files", async () => {
  await withTestHome(async (home) => {
    const framework = await createNotesFramework(home, storage);
    const directory = join(framework.config.root, MUTATION_JOURNAL_DIRECTORY, "requests");
    try {
      await framework.mutate(request("old"));
    } finally {
      await framework.close();
    }
    const file = (id: string) => join(directory, filename(id));
    const original: { receipt: { requestId: string; recordedAt: string } } = JSON.parse(
      await readFile(file("old"), "utf8"),
    );
    const old = { ...original.receipt, recordedAt: "2000-01-01T00:00:00.000Z" };
    const committed = JSON.stringify({ ...original, receipt: old });
    await writeFile(file("old"), committed);
    const prepared = JSON.stringify({
      ...original,
      state: "prepared",
      receipt: { ...old, requestId: "pending" },
    });
    await writeFile(file("pending"), prepared);
    await writeFile(file("invalid"), "{");
    await writeFile(file("wrong-name"), committed);
    await writeFile(join(directory, "README.md"), "Keep");
    await symlink(file("pending"), file("alias"));
    for (const enabled of [false, true]) {
      const reopened = await createNotesFramework(home, {
        ...storage,
        journalRetention: { enabled, maxAgeDays: 1 },
      });
      try {
        const names = await readdir(directory);
        expect(names.includes(filename("old"))).toBe(!enabled);
        expect(names).toContain(filename("alias"));
        expect(await readFile(file("pending"), "utf8")).toBe(prepared);
        expect(await readFile(file("invalid"), "utf8")).toBe("{");
        expect(await readFile(file("wrong-name"), "utf8")).toBe(committed);
        expect(await readFile(join(directory, "README.md"), "utf8")).toBe("Keep");
      } finally {
        await reopened.close();
      }
    }
  });
});
