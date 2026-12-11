import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isolatedHomeTest } from "../../../../../test/helpers/isolated-home.ts";
import { parseProgressFilesConfig, readProgressFilesConfig } from "../config.ts";
import {
  documentKeyFor,
  markDuplicates,
  parseProgressDocument,
  safeRelativePath,
  scanProgressSource,
} from "../records.ts";

const scratch = async () => mkdtemp(path.join(tmpdir(), "progress-files-records-"));

const record = (
  id: string,
  overrides: {
    status?: string;
    priority?: string;
    created?: string;
    updated?: string;
    title?: string;
    body?: string;
  } = {},
) => `---
id: ${id}
title: "${overrides.title ?? "Example record"}"
stub: example
created: ${overrides.created ?? "2026-10-19-1148"}
updated: ${overrides.updated ?? overrides.created ?? "2026-10-19-1148"}
status: ${overrides.status ?? "completed"}
priority: ${overrides.priority ?? "medium"}
tags: [graph, tools]
related: []
---

${overrides.body ?? "Body content for search."}
`;

describe("config", () => {
  test("absent section disables the adapter", () => {
    const config = parseProgressFilesConfig(undefined, tmpdir());
    expect(config.enabled).toBe(false);
    expect(config.root.endsWith(path.join(".local", ".progress"))).toBe(true);
  });

  test("explicit enabled with confined defaults", () => {
    const base = tmpdir();
    const config = parseProgressFilesConfig({ enabled: true }, base);
    expect(config.enabled).toBe(true);
    expect(config.root).toBe(path.resolve(base, ".local/.progress"));
    expect(config.cachePath).toBe(path.resolve(base, ".local/.cache/progress-files.sqlite"));
    expect(config.cacheLockPath).toBe(
      path.resolve(base, ".local/.cache/progress-files-lock.sqlite"),
    );
  });

  test("rejects out-of-project paths", () => {
    expect(() => parseProgressFilesConfig({ enabled: true, root: "../outside" }, tmpdir())).toThrow(
      /inside/,
    );
    expect(() =>
      parseProgressFilesConfig({ enabled: true, cachePath: "/opt/elsewhere/pf.sqlite" }, tmpdir()),
    ).toThrow(/inside/);
  });

  test("rejects unknown keys and NUL bytes", () => {
    expect(() => parseProgressFilesConfig({ enabled: true, nope: 1 }, tmpdir())).toThrow(/Unknown/);
    expect(() => parseProgressFilesConfig({ enabled: true, root: "a\0b" }, tmpdir())).toThrow(
      /NUL/,
    );
  });

  test("parses preserved passthrough facade config", () => {
    const facadeConfig = {
      mcp: {},
      progressFiles: { enabled: true, maxScanFiles: 5 },
    };
    const config = readProgressFilesConfig(facadeConfig, `${tmpdir()}/`);
    expect(config.enabled).toBe(true);
    expect(config.maxScanFiles).toBe(5);
    expect(readProgressFilesConfig(undefined, tmpdir()).enabled).toBe(false);
    expect(readProgressFilesConfig("nope", tmpdir()).enabled).toBe(false);
  });

  test("readProgressFilesConfig tolerates the narrow facade config without the section", () => {
    const narrow = { mcp: { inputRepair: {} } };
    expect(readProgressFilesConfig(narrow, tmpdir()).enabled).toBe(false);
  });
});

describe("document parsing", () => {
  test("decodes indented frontmatter with CRLF and BOM and keeps records raw", () => {
    const bytes = Buffer.from(
      `\uFEFF---\r\nid: PG-20261019-1148-review-abc\r\ntitle: "Quoted \\"Title\\""\r\nstub: review\r\ncreated: 2026-10-19-1148\r\nupdated: 2026-10-20-0900\r\nstatus: Blocked\r\npriority: HIGH\r\ntags: [a, b]\r\nrelated: []\r\n---\r\n\r\n# Heading\r\n`,
    );
    const parsed = parseProgressDocument(bytes);
    expect(parsed.id).toBe("PG-20261019-1148-review-abc");
    expect(parsed.status).toBe("blocked");
    expect(parsed.priority).toBe("high");
    expect(parsed.tags).toEqual(["a", "b"]);
    expect(parsed.valid).toBe(true);
    expect(parsed.body).toContain("# Heading\r\n");
    expect(parsed.checksum).toMatch(/^[a-f0-9]{64}$/);
  });

  test("missing frontmatter reports INVALID_METADATA without throwing", () => {
    const parsed = parseProgressDocument(Buffer.from("# No frontmatter\n"));
    expect(parsed.valid).toBe(false);
    expect(parsed.issues[0]?.code).toBe("INVALID_METADATA");
    expect(parsed.id).toBeNull();
  });

  test("non-object frontmatter reports INVALID_METADATA", () => {
    const parsed = parseProgressDocument(Buffer.from("---\n- just\n- a\n- list\n---\nbody\n"));
    expect(parsed.valid).toBe(false);
  });

  test("unparseable yaml is preserved raw with diagnostics", () => {
    const parsed = parseProgressDocument(Buffer.from("---\nid: [unclosed\n---\nbody\n"));
    expect(parsed.valid).toBe(false);
    expect(parsed.issues.map((issue) => issue.code)).toContain("INVALID_METADATA");
    expect(parsed.raw.length).toBeGreaterThan(0);
  });

  test("duplicate ids are flagged across a scan", async () => {
    const directory = await scratch();
    try {
      const root = path.join(directory, ".local/.progress");
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "a.md"), record("PG-dup-001"));
      await writeFile(path.join(root, "b.md"), record("PG-dup-001"));
      const config = parseProgressFilesConfig({ enabled: true }, directory);
      const scan = await scanProgressSource(config);
      expect(scan.complete).toBe(true);
      const { ambiguous } = markDuplicates([...scan.documents]);
      expect(ambiguous.has("PG-dup-001")).toBe(true);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("source confinement and inventory", () => {
  test("scanProgressSource reports an absent tree without creating it", async () => {
    const directory = await scratch();
    try {
      const config = parseProgressFilesConfig({ enabled: true }, directory);
      const scan = await scanProgressSource(config);
      expect(scan.documents).toHaveLength(0);
      expect(scan.complete).toBe(true);
      expect(scan.indexFiles).toBe(0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("index.md counts as routing, not as a record; hidden dirs and non-markdown are skipped", async () => {
    const directory = await scratch();
    try {
      const root = path.join(directory, ".local/.progress");
      await mkdir(path.join(root, "topic/.hidden"), { recursive: true });
      await mkdir(path.join(root, "notes"), { recursive: true });
      await writeFile(path.join(root, "index.md"), "# Progress Index\n");
      await writeFile(path.join(root, "evidence.json"), "{}");
      await writeFile(path.join(root, "topic/record.md"), record("PG-001"));
      await writeFile(path.join(root, "topic/.hidden/ghost.md"), record("PG-002"));
      const config = parseProgressFilesConfig({ enabled: true }, directory);
      const scan = await scanProgressSource(config);
      expect(scan.documents.map((document) => document.relativePath)).toEqual(["topic/record.md"]);
      expect(scan.indexFiles).toBe(1);
      expect(scan.directories).toContain("topic");
      expect(scan.directories).not.toContain("topic/.hidden");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  isolatedHomeTest(
    import.meta.path,
    "record links outside the project and home are rejected with diagnostics",
    async () => {
      const directory = await scratch();
      const outsideDirectory = await scratch();
      try {
        const root = path.join(directory, ".local/.progress");
        await mkdir(root, { recursive: true });
        const outside = path.join(outsideDirectory, "outside.md");
        await writeFile(outside, record("PG-link-001"));
        await symlink(outside, path.join(root, "link.md"));
        const config = parseProgressFilesConfig({ enabled: true }, directory);
        const scan = await scanProgressSource(config);
        const unsafe = scan.issues.filter((issue) => issue.code === "UNSAFE_PATH");
        expect(unsafe.length).toBeGreaterThan(0);
        expect(scan.documents.map((document) => document.relativePath)).not.toContain("link.md");
      } finally {
        await rm(directory, { recursive: true, force: true });
        await rm(outsideDirectory, { recursive: true, force: true });
      }
    },
  );

  test("record links elsewhere in the project keep their source-relative identity", async () => {
    const directory = await scratch();
    try {
      const root = path.join(directory, ".local/.progress");
      await mkdir(root, { recursive: true });
      const target = path.join(directory, "shared.md");
      await writeFile(target, record("PG-linked-project"));
      await symlink(target, path.join(root, "link.md"));
      const scan = await scanProgressSource(parseProgressFilesConfig({ enabled: true }, directory));
      expect(scan.complete).toBe(true);
      expect(scan.documents.map((entry) => entry.relativePath)).toEqual(["link.md"]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("file and total byte bounds truncate discovery and refuse repair deletion semantics", async () => {
    const directory = await scratch();
    try {
      const root = path.join(directory, ".local/.progress");
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "a.md"), record("PG-1"));
      await writeFile(path.join(root, "b.md"), record("PG-2"));
      const config = parseProgressFilesConfig({ enabled: true, maxScanFiles: 1 }, directory);
      const scan = await scanProgressSource(config);
      expect(scan.truncated).toBe(true);
      expect(scan.complete).toBe(false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("path safety", () => {
  test("documentKeyFor round-trips and rejects traversal", () => {
    const key = documentKeyFor("topic/2026-10-19-1148-review.md");
    expect(decode(key)).toBe("topic/2026-10-19-1148-review.md");
    expect(() => safeRelativePath("../escape.md")).toThrow(/Unsafe/);
    expect(() => safeRelativePath("a//b.md")).toThrow(/Unsafe/);
    expect(() => safeRelativePath("./identity.md")).toThrow(/Unsafe/);
    expect(() => safeRelativePath("/absolute.md")).toThrow(/Unsafe/);
    expect(documentKeyFor("a b.md")).toMatch(/^pf:/);
  });
});

const decode = (key: string) => Buffer.from(key.slice("pf:".length), "base64url").toString("utf8");
