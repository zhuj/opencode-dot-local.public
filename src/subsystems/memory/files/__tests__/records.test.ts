import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseMemoryFilesConfig, readMemoryFilesConfig } from "../config.ts";
import {
  classificationFor,
  documentKeyFor,
  MEMORY_ROOT_RELATIVE,
  parseMemoryDocument,
  safeRelativePath,
  scanMemorySource,
} from "../records.ts";

const scratch = async () => mkdtemp(path.join(tmpdir(), "memory-files-records-"));

const record = (
  id: string,
  overrides: {
    status?: string;
    created?: string;
    title?: string;
    category?: string;
    tags?: string;
    scope?: string;
    summary?: string;
    body?: string;
  } = {},
) => {
  const _tags = overrides.tags ?? "[build, cache]";
  const _scope = overrides.scope ?? "";
  const summary = overrides.summary ?? "A durable memory entry.";
  return `---
id: "${id}"
title: "${overrides.title ?? "Example memory"}"
category: "${overrides.category ?? "lessons"}"
status: "${overrides.status ?? "active"}"
created: "${overrides.created ?? "2026-10-01T12:00:00.000Z"}"
updated: "${overrides.created ?? "2026-10-01T12:00:00.000Z"}"
summary: "${summary}"
scope:
  - "src/example.ts"
tags:
  - build
  - cache
confidence: "high"
review_after: ""
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---

${overrides.body ?? "Body text."}
`;
};

describe("config", () => {
  test("absent section disables the adapter", () => {
    const config = parseMemoryFilesConfig(undefined, tmpdir());
    expect(config.enabled).toBe(false);
  });

  test("explicit enabled with confined defaults", () => {
    const base = tmpdir();
    const config = parseMemoryFilesConfig({ enabled: true }, base);
    expect(config.enabled).toBe(true);
    expect(config.root).toBe(path.resolve(base, ".local/.memory"));
    expect(config.cachePath).toBe(path.resolve(base, ".local/.cache/memory-files.sqlite"));
    expect(config.cacheLockPath).toBe(path.resolve(base, ".local/.cache/memory-files-lock.sqlite"));
  });

  test("rejects out-of-project paths and unknown keys", () => {
    expect(() => parseMemoryFilesConfig({ enabled: true, root: "../outside" }, tmpdir())).toThrow(
      /inside/,
    );
    expect(() =>
      parseMemoryFilesConfig({ enabled: true, cachePath: "/opt/elsewhere/mf.sqlite" }, tmpdir()),
    ).toThrow(/inside/);
    expect(() => parseMemoryFilesConfig({ enabled: true, nope: 1 }, tmpdir())).toThrow(/Unknown/);
  });

  test("passthrough facade config parses when enabled", () => {
    const facadeConfig = { memoryFiles: { enabled: true, maxScanFiles: 3 } };
    const config = readMemoryFilesConfig(facadeConfig, tmpdir());
    expect(config.enabled).toBe(true);
    expect(config.maxScanFiles).toBe(3);
    expect(readMemoryFilesConfig(undefined, tmpdir()).enabled).toBe(false);
  });

  test("embedding refresh budget is opt-in through the facade config", () => {
    const base = tmpdir();
    const configured = readMemoryFilesConfig(
      { memoryFiles: { maxEmbeddingDocumentsPerRefresh: 2 } },
      base,
    );
    expect(configured.maxEmbeddingDocumentsPerRefresh).toBe(2);
    expect(parseMemoryFilesConfig({}, base).maxEmbeddingDocumentsPerRefresh).toBeUndefined();
    expect(parseMemoryFilesConfig(undefined, base).maxEmbeddingDocumentsPerRefresh).toBeUndefined();
  });

  test("embedding refresh budget rejects values other than positive safe integers", () => {
    for (const value of [
      0,
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      Infinity,
      NaN,
      "2",
      false,
      null,
    ]) {
      expect(() =>
        parseMemoryFilesConfig({ maxEmbeddingDocumentsPerRefresh: value }, tmpdir()),
      ).toThrow(/maxEmbeddingDocumentsPerRefresh must be a safe integer/);
    }
  });
});

describe("document parsing", () => {
  test("decodes a valid entry preserving raw and PM id", () => {
    const bytes = Buffer.from(record("PM-LESSONS-abc-123"));
    const parsed = parseMemoryDocument(bytes);
    expect(parsed.id).toBe("PM-LESSONS-abc-123");
    expect(parsed.category).toBe("lessons");
    expect(parsed.status).toBe("active");
    expect(parsed.valid).toBe(true);
    expect(parsed.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(parsed.raw.length).toBeGreaterThan(0);
    expect(parsed.note).toBe(false);
  });

  test("notes in queue/ are never valid entries", () => {
    const bytes = Buffer.from("# working note\n\nNo frontmatter here.\n");
    const parsed = parseMemoryDocument(bytes);
    expect(parsed.note).toBe(true);
    expect(parsed.valid).toBe(false);
    expect(parsed.issues.length).toBeGreaterThanOrEqual(1);
  });

  test("invalid YAML yields diagnostics without throwing", () => {
    const parsed = parseMemoryDocument(Buffer.from("---\nid: [broken\n---\nbody\n"));
    expect(parsed.valid).toBe(false);
    expect(parsed.issues.map((issue) => issue.code)).toContain("INVALID_METADATA");
    expect(parsed.raw.length).toBeGreaterThan(0);
  });

  test("queue folder is an entry point of one root .local/.memory dir", () => {
    expect(MEMORY_ROOT_RELATIVE).toBe(".local/.memory");
  });
});

describe("source confinement and inventory", () => {
  test("scan reports absent tree; present tree indexes entries and treats notes as not-valid", async () => {
    const directory = await scratch();
    try {
      const root = path.join(directory, ".local/.memory");
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "index.md"), "# Project Memory\n");
      const cfg = parseMemoryFilesConfig({ enabled: true }, directory);
      const empty = await scanMemorySource(cfg);
      expect(empty.present).toBe(true);
      expect(empty.documents).toHaveLength(0);
      expect(empty.indexFiles).toBe(1);

      await mkdir(path.join(root, "lessons"));
      await writeFile(path.join(root, "lessons/index.md"), "# Lessons\n");
      await writeFile(path.join(root, "lessons/lesson-one.md"), record("PM-LESSONS-a"));
      await mkdir(path.join(root, "queue"));
      await writeFile(path.join(root, "queue/wip.md"), "# wip\n");
      const scan = await scanMemorySource(cfg);
      expect(scan.complete).toBe(true);
      expect(scan.documents.map((d) => d.relativePath).sort()).toEqual([
        "lessons/lesson-one.md",
        "queue/wip.md",
      ]);
      expect(scan.documents.filter((d) => d.note).map((d) => d.relativePath)).toEqual([
        "queue/wip.md",
      ]);
      // classificationFor agrees with the stored category mapping
      expect(classificationFor("lessons/lesson-one.md").category).toBe("lessons");
      expect(classificationFor("queue/wip.md").note).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("documentKeyFor round-trips and rejects traversal", () => {
    const key = documentKeyFor("lessons/2026-10-01.md");
    expect(Buffer.from(key.slice("mf:".length), "base64url").toString("utf8")).toBe(
      "lessons/2026-10-01.md",
    );
    expect(() => safeRelativePath("../escape.md")).toThrow(/Unsafe/);
    expect(() => safeRelativePath("a//b.md")).toThrow(/Unsafe/);
  });
});
