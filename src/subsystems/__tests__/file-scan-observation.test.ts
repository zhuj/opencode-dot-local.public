import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import * as storage from "../file-storage.ts";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import {
  markDuplicates as markMemoryDuplicates,
  parseMemoryDocument,
  scanMemorySource,
} from "../memory/files/records.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import {
  markDuplicates as markProgressDuplicates,
  parseProgressDocument,
  scanProgressSource,
} from "../progress/files/records.ts";

async function withTmpDir<T>(prefix: string, run: (dir: string) => Promise<T>): Promise<T> {
  const root = path.resolve(import.meta.dir, "../../../.tmp");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, prefix));
  let failed = false;
  try {
    return await run(directory);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch((error: unknown) => {
      if (!failed) throw error;
      console.error("Failed to clean up scan observation fixture", error);
    });
  }
}

for (const [kind, parseConfig, scan] of [
  ["progress", parseProgressFilesConfig, scanProgressSource],
  ["memory", parseMemoryFilesConfig, scanMemorySource],
] as const) {
  test(`${kind} distinguishes absent, bounded, and complete observations`, async () => {
    await withTmpDir("file-scan-state-", async (projectRoot) => {
      const config = parseConfig({ enabled: true }, projectRoot);
      expect(await scan(config)).toEqual({
        present: false,
        complete: true,
        truncated: false,
        documents: [],
        directories: [],
        indexFiles: 0,
        indexPaths: [],
        issues: [],
      });

      await mkdir(config.root, { recursive: true });
      await writeFile(path.join(config.root, "a.md"), "---\nid: a\ncategory: lessons\n---\n");
      await writeFile(path.join(config.root, "b.md"), "---\nid: b\ncategory: lessons\n---\n");
      await writeFile(path.join(config.root, "INDEX.MD"), "# Generated index\n");

      const limited = await scan({ ...config, maxScanFiles: 1 });
      expect(limited).toMatchObject({
        present: true,
        complete: false,
        truncated: true,
        issues: [{ path: ".", code: "MAX_FILES" }],
      });
      expect(limited.documents).toHaveLength(1);

      const complete = await scan(config);
      expect(complete).toMatchObject({
        present: true,
        complete: true,
        truncated: false,
        indexFiles: 1,
        indexPaths: ["INDEX.MD"],
        issues: [],
      });
      expect(complete.documents.map((document) => document.relativePath).sort()).toEqual([
        "a.md",
        "b.md",
      ]);
    });
  });
}

test("parsed storage observation supplies exact bytes and an authoritative logical path", async () => {
  await withTmpDir("file-scan-parser-", async (projectRoot) => {
    const config = parseProgressFilesConfig({ enabled: true }, projectRoot);
    await mkdir(config.root, { recursive: true });
    const bytes = Buffer.from([0xef, 0xbb, 0xbf, 0xff, 0x0a]);
    await writeFile(path.join(projectRoot, "physical.md"), bytes);
    await symlink(path.join(projectRoot, "physical.md"), path.join(config.root, "alias.md"));
    await writeFile(path.join(config.root, "index.md"), bytes);

    expect(storage).toHaveProperty("scanParsedStorageDocuments");
    const scan = await storage.scanParsedStorageDocuments(config, (input, logicalPath) => ({
      input,
      logicalPath,
      relativePath: "not-the-observed-path.md",
    }));
    expect(scan).toEqual({
      present: true,
      complete: true,
      truncated: false,
      documents: [{ input: bytes, logicalPath: "alias.md", relativePath: "alias.md" }],
      directories: [],
      indexFiles: 1,
      indexPaths: ["index.md"],
      issues: [],
    });
  });
});

test("both adapters retain duplicate IDs across aliases and store-specific classification", async () => {
  await withTmpDir("file-scan-duplicates-", async (projectRoot) => {
    const config = parseMemoryFilesConfig({ enabled: true }, projectRoot);
    await mkdir(path.join(config.root, "lessons"), { recursive: true });
    await mkdir(path.join(config.root, "domain"));
    const entry = Buffer.concat([
      Buffer.from("\uFEFF---\r\nid: same\r\ncategory: lessons\r\n---\r\nCafé "),
      Buffer.from([0xff, 0x0a]),
    ]);
    await writeFile(path.join(config.root, "lessons/entry.md"), entry);
    await symlink(path.join(config.root, "lessons"), path.join(config.root, "queue"));
    await writeFile(path.join(config.root, "domain/no-category.md"), "---\nid: same\n---\n");
    await writeFile(path.join(config.root, "plain.md"), "No frontmatter.\n");

    const memory = await scanMemorySource(config);
    const progress = await scanProgressSource(config);
    expect(memory.complete).toBe(true);
    expect(progress.complete).toBe(true);
    const paths = ["domain/no-category.md", "lessons/entry.md", "plain.md", "queue/entry.md"];
    expect(memory.documents.map(({ relativePath }) => relativePath).sort()).toEqual(paths);
    expect(progress.documents.map(({ relativePath }) => relativePath).sort()).toEqual(paths);
    expect(
      memory.documents.find(({ relativePath }) => relativePath === "lessons/entry.md"),
    ).toEqual({ ...parseMemoryDocument(entry), relativePath: "lessons/entry.md" });
    expect(memory.documents.find(({ relativePath }) => relativePath === "queue/entry.md")).toEqual({
      ...parseMemoryDocument(entry),
      relativePath: "queue/entry.md",
      note: true,
    });
    expect(
      progress.documents.find(({ relativePath }) => relativePath === "queue/entry.md"),
    ).toEqual({ ...parseProgressDocument(entry), relativePath: "queue/entry.md" });
    expect(
      memory.documents.find(({ relativePath }) => relativePath === "domain/no-category.md"),
    ).toMatchObject({ id: "same", category: "domain", valid: false, note: true });
    const duplicates = { ids: new Map([["same", 3]]), ambiguous: new Set(["same"]) };
    expect(markMemoryDuplicates(memory.documents)).toEqual(duplicates);
    expect(markProgressDuplicates([...progress.documents])).toEqual(duplicates);
  });
});
