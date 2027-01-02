import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseMemoryFilesConfig } from "../config.ts";
import { refreshIndex } from "../lifecycle.ts";

function routing(marker: string, entries: string) {
  return `# Authored routing\n\n<!-- project-memory:${marker}:start -->\n${entries}\n<!-- project-memory:${marker}:end -->\n\nKeep this.\n`;
}

async function withRouting(use: (project: string) => Promise<void>) {
  const project = await mkdtemp(path.join(tmpdir(), "dot-local-index-refresh-"));
  try {
    await use(project);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

const record = (id: string) =>
  `---\nid: PM-${id}\ntitle: ${id}\ncategory: lessons\nstatus: active\nsummary: New ${id}\n---\n`;

test("incomplete memory discovery preserves both known-good routing blocks", async () => {
  await withRouting(async (project) => {
    const config = parseMemoryFilesConfig({ maxScanFiles: 1 }, project);
    const folder = path.join(config.root, "lessons");
    await mkdir(folder, { recursive: true });
    const rootRoute = path.join(config.root, "index.md");
    const folderRoute = path.join(folder, "index.md");
    const recent = routing("recent", "[Alpha](lessons/alpha.md) and [Beta](lessons/beta.md)");
    const entries = routing("entries", "[Alpha](alpha.md) and [Beta](beta.md)");
    await Promise.all([
      writeFile(rootRoute, recent),
      writeFile(folderRoute, entries),
      writeFile(path.join(folder, "alpha.md"), record("Alpha")),
      writeFile(path.join(folder, "beta.md"), record("Beta")),
    ]);

    const receipt = await refreshIndex(config, config.root, config.root);

    expect(await readFile(rootRoute, "utf8")).toBe(recent);
    expect(await readFile(folderRoute, "utf8")).toBe(entries);
    expect(receipt).toMatchObject({
      complete: false,
      scanComplete: false,
      refreshedIndexes: 0,
      writtenIndexes: 0,
      issues: [{ code: "MAX_FILES" }],
    });

    const full = { ...config, maxScanFiles: 2 };
    expect(await refreshIndex(full, full.root, full.root)).toMatchObject({
      complete: true,
      scanComplete: true,
      expectedIndexes: 2,
      refreshedIndexes: 2,
      writtenIndexes: 2,
      issues: [],
    });
    const folderContent = await readFile(folderRoute, "utf8");
    expect(folderContent).toContain("[Alpha](alpha.md) | New Alpha");
    expect(folderContent).toContain("[Beta](beta.md) | New Beta");
    expect(await refreshIndex(full, full.root, full.root)).toMatchObject({
      complete: true,
      refreshedIndexes: 2,
      writtenIndexes: 0,
    });
  });
});

test("category routing labels active and historical entries without hiding history", async () => {
  await withRouting(async (project) => {
    const config = parseMemoryFilesConfig({}, project);
    const folder = path.join(config.root, "lessons");
    await mkdir(folder, { recursive: true });
    const folderRoute = path.join(folder, "index.md");
    await Promise.all([
      writeFile(path.join(config.root, "index.md"), routing("recent", "stale")),
      writeFile(folderRoute, routing("entries", "stale")),
      writeFile(
        path.join(folder, "alpha.md"),
        record("Alpha").replace("summary:", "updated: 2026-12-25\nsummary:"),
      ),
      writeFile(
        path.join(folder, "beta (old).md"),
        record("Beta").replace("status: active", "status: superseded\nupdated: 2026-12-26"),
      ),
    ]);

    expect(await refreshIndex(config, config.root, config.root)).toMatchObject({ complete: true });
    expect(await readFile(folderRoute, "utf8")).toBe(
      routing(
        "entries",
        [
          "## Entries",
          "",
          "Active entries: 1",
          "",
          "| Entry | Summary | Category | Status | Topics | Scope | Tags | Updated |",
          "|---|---|---|---|---|---|---|---|",
          "| [Beta](beta%20%28old%29.md) | New Beta | `lessons` | `superseded` | — | — | — | 2026-12-26 |",
          "| [Alpha](alpha.md) | New Alpha | `lessons` | `active` | — | — | — | 2026-12-25 |",
        ].join("\n"),
      ),
    );
  });
});

test("complete discovery does not acknowledge missing, unreadable, or unmanaged routes", async () => {
  await withRouting(async (project) => {
    const config = parseMemoryFilesConfig({ maxFileBytes: 1000 }, project);
    for (const folder of ["lessons", "rules", "testing"])
      await mkdir(path.join(config.root, folder), { recursive: true });
    const authored = "# Authored, no maintained block\n";
    const oversized = routing("entries", "x".repeat(config.maxFileBytes));
    await Promise.all([
      writeFile(path.join(config.root, "index.md"), routing("recent", "stale")),
      writeFile(path.join(config.root, "rules/index.md"), authored),
      writeFile(path.join(config.root, "testing/index.md"), oversized),
    ]);

    const receipt = await refreshIndex(config, config.root, config.root);

    expect(receipt).toMatchObject({
      complete: false,
      scanComplete: true,
      expectedIndexes: 4,
      refreshedIndexes: 1,
      writtenIndexes: 1,
      issues: [
        { path: "lessons/index.md", code: "MISSING_INDEX" },
        { path: "rules/index.md", code: "INVALID_INDEX_MARKERS" },
        { path: "testing/index.md", code: "INDEX_READ_FAILED" },
      ],
    });
    expect(await readFile(path.join(config.root, "rules/index.md"), "utf8")).toBe(authored);
    expect(await readFile(path.join(config.root, "testing/index.md"), "utf8")).toBe(oversized);
  });
});

test("a write guard rejection is reported without claiming the route was refreshed", async () => {
  await withRouting(async (project) => {
    const config = parseMemoryFilesConfig({}, project);
    await mkdir(config.root, { recursive: true });
    const route = path.join(config.root, "index.md");
    const original = routing("recent", "stale");
    await writeFile(route, original);

    const receipt = await refreshIndex(config, config.root, config.root, new Date(), async () => {
      throw new Error("Fixture publication guard rejected the write.");
    });

    expect(receipt).toMatchObject({
      complete: false,
      scanComplete: true,
      refreshedIndexes: 0,
      writtenIndexes: 0,
      issues: [{ path: "index.md", code: "INDEX_WRITE_FAILED" }],
    });
    expect(await readFile(route, "utf8")).toBe(original);
  });
});
