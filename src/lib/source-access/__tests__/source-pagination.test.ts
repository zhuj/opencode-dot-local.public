import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { BaseObjectSchema } from "../../base-schema.ts";
import { defineConfig } from "../../config.ts";
import { FileStore } from "../../filesystem.ts";
import { createFramework } from "../../framework.ts";
import type { ObjectDefinition, ObjectListResult, ReadObject } from "../../types.ts";
import { createSourceAccess } from "../index.ts";

const definitions = [
  { name: "entry", directory: "entries", description: "Entries", schema: BaseObjectSchema },
  { name: "peer", directory: "peers", description: "Peers", schema: BaseObjectSchema },
] satisfies readonly ObjectDefinition[];
const roots: string[] = [];
const open: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((access) => access.close()));
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function markdown(id: string, body = "Observed body") {
  return `---\n${JSON.stringify({ id, name: id, title: id, description: "Pagination fixture", createdAt: "2026-11-11T00:00:00.000Z", updatedAt: "2026-11-11T00:00:00.000Z", retiredAt: null, tags: {}, metadata: {} })}\n---\n${body}\n`;
}

async function fixture(count = 13) {
  const directory = await mkdtemp(path.join(tmpdir(), "source-pagination-"));
  roots.push(directory);
  const config = defineConfig(
    {
      root: "objects",
      sqlite: { path: "cache/index.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
    },
    directory,
  );
  await Promise.all(
    definitions.map((definition) =>
      mkdir(path.join(config.root, definition.directory), { recursive: true }),
    ),
  );
  await Promise.all(
    Array.from({ length: count }, (_, i) =>
      writeFile(
        path.join(config.root, "entries", `entry-${String(i).padStart(3, "0")}.md`),
        markdown(`entry-${String(i).padStart(3, "0")}`),
      ),
    ),
  );
  return { directory, config };
}

function cursor(page: ObjectListResult) {
  const token = page.continuation?.cursor;
  if (!token) throw new Error("Expected retained continuation");
  return token;
}

test("source cursor pages recheck visibility without substituting fresh payloads", async () => {
  const { directory, config } = await fixture();
  let reads = 0;
  const access = await createSourceAccess({
    config,
    definitions,
    readBuffer: async (handle, buffer, offset, length, position) => {
      if (position === 0) reads++;
      return handle.read(buffer, offset, length, position);
    },
  });
  open.push(access);
  const before = (await readdir(directory, { recursive: true })).sort();
  let page = await access.list("entry", { limit: 3, cursorScope: "query" });
  expect(reads).toBe(13);
  expect(page.observation).toMatchObject({
    retention: "retained",
    reused: false,
    consistency: "non-transactional-source-observation",
  });
  expect((await readdir(directory, { recursive: true })).sort()).toEqual(before);
  const firstCursor = cursor(page);
  const accumulated: ReadObject[] = [...page.objects];
  await writeFile(
    path.join(config.root, "entries/entry-008.md"),
    markdown("entry-008", "Changed body"),
  );
  await rm(path.join(config.root, "entries/entry-010.md"));
  while (page.continuation) {
    page = await access.list("entry", { cursor: cursor(page), cursorScope: "query" });
    accumulated.push(...page.objects);
    expect(page.observation?.reused).toBe(true);
    expect(page.page?.limit).toBe(3);
  }
  expect(reads).toBe(13 + 4 * 12);
  expect(accumulated).toHaveLength(13);
  expect(accumulated.find((item) => item.object.id === "entry-008")?.body).toBe("Observed body\n");
  expect(accumulated.some((item) => item.object.id === "entry-010")).toBe(true);
  const repeat = await access.list("entry", { cursor: firstCursor, cursorScope: "query" });
  const changed = repeat.objects[0];
  if (!changed || changed.partial) throw new Error("Expected complete fixture");
  Reflect.set(changed.object, "title", "Caller mutation");
  expect(
    (await access.list("entry", { cursor: firstCursor, cursorScope: "query" })).objects[0]?.object
      .title,
  ).toBe("entry-003");
  expect((await access.list("entry", { limit: 100 })).total).toBe(12);
  expect(reads).toBe(13 + 7 * 12);
  expect((await access.get("entry", "entry-008")).body).toBe("Changed body\n");
});

test("native pagination rejects query, limit, offset, cancellation and closed-session misuse", async () => {
  const { config } = await fixture(4);
  const access = await createSourceAccess({ config, definitions });
  open.push(access);
  const first = await access.list("entry", { limit: 1, cursorScope: "filter-a" });
  const token = cursor(first);
  for (const options of [
    { cursor: token, cursorScope: "filter-b" },
    { cursor: token, cursorScope: "filter-a", limit: 2 },
    { cursor: token, cursorScope: "filter-a", offset: 0 },
  ])
    await expect(access.list("entry", options)).rejects.toMatchObject({ code: "CURSOR_MISMATCH" });
  await expect(
    access.list("peer", { cursor: token, cursorScope: "filter-a" }),
  ).rejects.toMatchObject({ code: "CURSOR_MISMATCH" });
  const abort = new AbortController();
  abort.abort(new Error("stop-list"));
  await expect(
    access.list("entry", { cursor: token, cursorScope: "filter-a" }, abort.signal),
  ).rejects.toBeDefined();
  await access.close();
  expect(() => access.list("entry", { cursor: token, cursorScope: "filter-a" })).toThrow("closed");
});

test("incomplete source observations keep unknown totals and diagnostics on every cursor page", async () => {
  const { config } = await fixture(5);
  await writeFile(path.join(config.root, "entries/copy.md"), markdown("entry-001"));
  const access = await createSourceAccess({ config, definitions });
  open.push(access);
  const first = await access.list("entry", { limit: 1 });
  expect(first).toMatchObject({ total: null, complete: false, observedCount: 4 });
  expect(first.issues?.some((issue) => issue.code === "DUPLICATE_ID")).toBe(true);
  const next = await access.list("entry", { cursor: cursor(first) });
  expect(next).toMatchObject({ total: null, complete: false, observedCount: 4 });
  expect(next.issues).toEqual(first.issues);
});

test("the writable framework scans once per continuation or fresh offset request", async () => {
  const { config } = await fixture(5);
  const framework = await createFramework({ config, definitions });
  open.push(framework);
  const scan = spyOn(FileStore.prototype, "scan");
  try {
    const first = await framework.list("entry", { limit: 2 });
    const next = await framework.list("entry", { cursor: cursor(first) });
    expect(next.page).toEqual({ offset: 2, limit: 2, hasMore: true });
    expect(scan).toHaveBeenCalledTimes(2);
    await framework.list("entry", { offset: 2, limit: 2 });
    expect(scan).toHaveBeenCalledTimes(3);
    expect(framework.listPagination).toMatchObject({ mode: "snapshot-cursor", maxSnapshots: 2 });
  } finally {
    scan.mockRestore();
  }
});
