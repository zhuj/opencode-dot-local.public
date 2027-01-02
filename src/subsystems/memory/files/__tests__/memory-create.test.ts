import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseMemoryFilesConfig } from "../config.ts";
import {
  acquireMutationLock,
  memoryCreate,
  memoryStart,
  refreshIndex,
  releaseMutationLock,
} from "../lifecycle.ts";
import { parseMemoryDocument, scanMemorySource } from "../records.ts";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true })));
});

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "memory-create-contract-"));
  directories.push(directory);
  return parseMemoryFilesConfig({ enabled: true }, directory);
}

describe("memory creation source contract", () => {
  test("a suffixless create returns a discoverable Markdown path", async () => {
    const config = await fixture();
    const created = await memoryCreate(config, {
      path: "lessons/suffixless",
      title: "Discoverable finding",
      summary: "The returned ID resolves in source scans.",
    });
    expect(created.path).toBe("lessons/suffixless.md");
    expect((await scanMemorySource(config)).documents).toEqual([
      expect.objectContaining({ id: created.id, relativePath: created.path }),
    ]);
    await expect(
      memoryCreate(config, {
        path: created.path,
        title: "Duplicate finding",
        summary: "The explicit extension names the same record path.",
      }),
    ).rejects.toMatchObject({ code: "COLLISION" });
  });

  test("default entries are valid, discoverable YAML with empty list fields", async () => {
    const config = await fixture();
    const created = await memoryCreate(config, {
      path: "lessons/defaults.md",
      title: "Preserve a durable finding",
      summary: "Default metadata must remain readable.",
    });
    const parsed = parseMemoryDocument(await readFile(path.join(config.root, created.path)));
    expect(parsed).toMatchObject({
      id: created.id,
      valid: true,
      status: "draft",
      scope: [],
      tags: [],
      confidence: "medium",
      issues: [],
    });
    const scan = await scanMemorySource(config);
    expect(scan.documents.some((document) => document.id === created.id && document.valid)).toBe(
      true,
    );
  });

  test("YAML-looking strings round-trip without coercion or metadata injection", async () => {
    const config = await fixture();
    const strings = [
      "true",
      "null",
      "001",
      "[one, two]",
      "*alias",
      "{key: value}",
      'a "quote"',
      "a\\b",
    ];
    const reviewAfter = '2027-01-01"\nstatus: active\n#';
    const created = await memoryCreate(config, {
      path: "lessons/quoted.md",
      title: 'A "quoted" title',
      summary: "Literal strings remain literal.",
      scope: strings,
      tags: strings,
      reviewAfter,
      relations: { related_to: ["true", "001", "*alias"] },
    });
    const parsed = parseMemoryDocument(await readFile(path.join(config.root, created.path)));
    expect(parsed.valid).toBe(true);
    expect(parsed.status).toBe("draft");
    expect(parsed.scope).toEqual(strings);
    expect(parsed.tags).toEqual(strings);
    expect(parsed.reviewAfter).toBe(reviewAfter);
    expect(parsed.relations.relatedTo).toEqual(["true", "001", "*alias"]);
  });

  test("both supported relation spellings are preserved and unknown keys fail explicitly", async () => {
    const config = await fixture();
    const created = await memoryCreate(config, {
      path: "lessons/relations.md",
      title: "Relations",
      summary: "Preserve both spellings.",
      relations: { buildsOn: ["PM-A"], builds_on: ["PM-B", "PM-A"], relatedTo: ["PM-C"] },
    });
    const parsed = parseMemoryDocument(await readFile(path.join(config.root, created.path)));
    expect(parsed.relations.buildsOn).toEqual(["PM-A", "PM-B"]);
    expect(parsed.relations.relatedTo).toEqual(["PM-C"]);
    await expect(
      memoryCreate(config, {
        path: "lessons/unknown.md",
        title: "Unknown",
        summary: "Do not silently lose a relation.",
        relations: { typo: ["PM-A"] },
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  test("SUB-02: newline titles are rejected while pipe titles survive intact", async () => {
    const config = await fixture();
    await expect(
      memoryCreate(config, {
        path: "lessons/newline-title",
        title: "Bad\nTitle",
        summary: "Embedded line breaks split the record heading.",
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const created = await memoryCreate(config, {
      path: "lessons/pipe-title",
      title: "A | B",
      summary: "Pipes are ordinary heading text for memory records.",
    });
    const parsed = parseMemoryDocument(await readFile(path.join(config.root, created.path)));
    expect(parsed.valid).toBe(true);
    expect(parsed.title).toBe("A | B");
  });

  test("SUB-06: case-variant index names are reserved for routing", async () => {
    const config = await fixture();
    for (const path of ["lessons/Index.md", "lessons/INDEX.md", "lessons/deep/iNdEx.md"]) {
      await expect(
        memoryCreate(config, { path, title: "Reserved", summary: "Routing name." }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
  });

  test("SUB-06: a case-variant index beside the canonical one is diagnosed, never renamed", async () => {
    const config = await fixture();
    await memoryCreate(config, {
      path: "lessons/pair-note",
      title: "Pair note",
      summary: "Creates the canonical lessons index.",
    });
    await writeFile(path.join(config.root, "lessons/Index.md"), "# stray variant\n");
    const receipt = await refreshIndex(config, config.root, config.root, new Date());
    expect(receipt.complete).toBe(false);
    expect(receipt.issues.some((issue) => issue.code === "NONCANONICAL_INDEX")).toBe(true);
    expect(await readFile(path.join(config.root, "lessons/Index.md"), "utf8")).toBe(
      "# stray variant\n",
    );
  });

  test("the explicit category must match the category in the source path", async () => {
    const config = await fixture();
    await expect(
      memoryCreate(config, {
        path: "lessons/mismatch.md",
        category: "rules",
        title: "Mismatch",
        summary: "Reject contradictory routing.",
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  test("SUB-03: nested-topic create returns a complete routing receipt and topic index", async () => {
    const config = await fixture();
    const created = await memoryCreate(config, {
      path: "lessons/deep/nested-note",
      title: "Nested note",
      summary: "Routing should cover the new topic folder.",
    });
    expect(created.routing?.complete).toBe(true);
    expect(created.routing?.issues).toEqual([]);
    const topicIndex = await readFile(path.join(config.root, "lessons/deep/index.md"), "utf8");
    expect(topicIndex).toContain("nested-note");
    // Folder-local template: no root-relative category links that would
    // resolve incorrectly from the nested folder (SUB-03).
    expect(topicIndex).not.toContain("](lessons/index.md)");
    expect(topicIndex).toContain("<!-- project-memory:entries:start -->");
  });

  test("SUB-07: generated indexes escape Markdown-sensitive authored text per context", async () => {
    const config = await fixture();
    await memoryCreate(config, {
      path: "lessons/escape-note",
      title: "A | B [draft]",
      summary: "Pipe | in summary",
      scope: ["x | y", "back`tick"],
      tags: ["a|b"],
      status: "active",
    });
    const folderIndex = await readFile(path.join(config.root, "lessons/index.md"), "utf8");
    expect(folderIndex).toContain("[A \\| B \\[draft\\]]");
    expect(folderIndex).toContain("`x \\| y`");
    expect(folderIndex).toContain("``back`tick``");
    expect(folderIndex).toContain("`a\\|b`");
    const rootIndex = await readFile(path.join(config.root, "index.md"), "utf8");
    // Recent list is not a table: brackets are escaped, pipes stay literal.
    expect(rootIndex).toContain("[A | B \\[draft\\]]");
  });

  test("SUB-03: corrupted routing markers surface as an incomplete receipt, not silent success", async () => {
    const config = await fixture();
    await memoryCreate(config, {
      path: "lessons/first-note",
      title: "First note",
      summary: "Establishes the category routing index.",
    });
    const indexPath = path.join(config.root, "lessons/index.md");
    const corrupted = (await readFile(indexPath, "utf8")).replace(
      "<!-- project-memory:entries:start -->",
      "<!-- corrupted:start -->",
    );
    await writeFile(indexPath, corrupted);
    const created = await memoryCreate(config, {
      path: "lessons/second-note",
      title: "Second note",
      summary: "Routing for this create must report the corruption.",
    });
    expect(created.routing.complete).toBe(false);
    expect(created.routing.issues.some((issue) => issue.code === "INVALID_INDEX_MARKERS")).toBe(
      true,
    );
  });

  test("SUB-07: authored marker text does not break a second routing refresh", async () => {
    const config = await fixture();
    await memoryCreate(config, {
      path: "lessons/marker-note",
      title: "Use <!-- project-memory:entries:start --> carefully",
      summary: "Marker text as ordinary authored content.",
      status: "active",
    });
    const first = await refreshIndex(config, config.root, config.root, new Date());
    const second = await refreshIndex(config, config.root, config.root, new Date());
    expect(first.complete).toBe(true);
    expect(second.complete).toBe(true);
  });

  test("SUB-04: memory lock release failure surfaces instead of being swallowed", async () => {
    const config = await fixture();
    await memoryStart(config);
    const lock = await acquireMutationLock(config.root, undefined, config.projectRoot);
    try {
      // A nonempty lock directory makes rmdir fail deterministically,
      // including under privileged execution where chmod would not.
      await writeFile(path.join(lock.path, "extra.txt"), "held");
      await expect(releaseMutationLock(lock)).rejects.toMatchObject({
        code: "LOCK_RELEASE_FAILED",
      });
    } finally {
      await rm(path.join(lock.path, "extra.txt"), { force: true }).catch(() => undefined);
      await releaseMutationLock(lock).catch(() => undefined);
    }
  });
});
