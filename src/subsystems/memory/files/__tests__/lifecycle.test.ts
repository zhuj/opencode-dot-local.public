import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isolatedHomeTest } from "../../../../../test/helpers/isolated-home.ts";
import { parseMemoryFilesConfig } from "../config.ts";
import { INDEX_RELATIVE_PATH, memoryCreate, memoryDoctor, memoryStart } from "../lifecycle.ts";

const scratch = async (files: Record<string, string> = {}) => {
  const directory = await mkdtemp(path.join(tmpdir(), "memory-files-lifecycle-"));
  const root = path.join(directory, ".local/.memory");
  await mkdir(root, { recursive: true });
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content);
  }
  return {
    directory,
    root,
    config: parseMemoryFilesConfig({ enabled: true }, directory),
    cleanup: () => rm(directory, { recursive: true, force: true }),
  };
};

describe("memory_files_start", () => {
  isolatedHomeTest(
    import.meta.path,
    "refuses a symlinked source ancestor before creating storage outside the project",
    async () => {
      const directory = await mkdtemp(path.join(tmpdir(), "memory-project-"));
      const outside = await mkdtemp(path.join(tmpdir(), "memory-outside-"));
      try {
        await symlink(outside, path.join(directory, ".local"));
        await expect(
          memoryStart(parseMemoryFilesConfig({ enabled: true }, directory)),
        ).rejects.toThrow();
        await expect(readFile(path.join(outside, ".memory/index.md"))).rejects.toMatchObject({
          code: "ENOENT",
        });
      } finally {
        await rm(directory, { recursive: true, force: true });
        await rm(outside, { recursive: true, force: true });
      }
    },
  );

  for (const hasIndex of [false, true]) {
    isolatedHomeTest(
      import.meta.path,
      `refuses a symlinked category without writing outside storage (index exists: ${hasIndex})`,
      async () => {
        const handle = await scratch(hasIndex ? { [INDEX_RELATIVE_PATH]: "authored index\n" } : {});
        const outside = await mkdtemp(path.join(tmpdir(), "memory-outside-"));
        try {
          await symlink(outside, path.join(handle.root, "lessons"));
          await expect(memoryStart(handle.config)).rejects.toMatchObject({ code: "UNSAFE_PATH" });
          await expect(readFile(path.join(outside, INDEX_RELATIVE_PATH))).rejects.toMatchObject({
            code: "ENOENT",
          });
        } finally {
          await handle.cleanup();
          await rm(outside, { recursive: true, force: true });
        }
      },
    );
  }

  test("creates scaffold on first use; idempotent afterwards", async () => {
    const handle = await scratch();
    try {
      const first = await memoryStart(handle.config);
      expect(first.created).toBe(true);
      expect(first.indexCreated).toBe(true);
      for (const category of [
        "lessons",
        "approaches",
        "rules",
        "architecture",
        "decisions",
        "interfaces",
        "domain",
        "environment",
        "operations",
        "testing",
        "security",
        "investigations",
      ]) {
        const index = await readFile(path.join(handle.root, category, INDEX_RELATIVE_PATH), "utf8");
        expect(index.split("\n")[0]).toMatch(/^# /);
      }
      const second = await memoryStart(handle.config);
      expect(second.created).toBe(false);
    } finally {
      await handle.cleanup();
    }
  });

  test("never overwrites existing authored content", async () => {
    const preexisting = "authored content\n";
    const handle = await scratch({ [INDEX_RELATIVE_PATH]: preexisting });
    try {
      await memoryStart(handle.config);
      expect(await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8")).toBe(preexisting);
    } finally {
      await handle.cleanup();
    }
  });
});

describe("memory_files_create", () => {
  test("creates the record and writes exactly one known category", async () => {
    const handle = await scratch();
    try {
      const result = await memoryCreate(handle.config, {
        path: "lessons/example-lesson.md",
        title: "A durable lesson",
        summary: "What changed and why.",
        tags: ["flaky", "tests"],
        scope: ["src/example.ts"],
        confidence: "high",
      });
      expect(result.id).toMatch(/^PM-LESSONS-/);
      const record = await readFile(path.join(handle.root, result.path), "utf8");
      expect(record).toContain(`id: "${result.id}"`);
      expect(record).toContain('status: "draft"');
      expect(record).toContain('category: "lessons"');
    } finally {
      await handle.cleanup();
    }
  });

  test("rejects zero or two categories in one path", async () => {
    const handle = await scratch();
    try {
      await expect(
        memoryCreate(handle.config, {
          path: "lessons/foo.md",
          title: "Nope",
          summary: "No category.",
        }),
      ).resolves.toMatchObject({ path: "lessons/foo.md" }); // has category from path
      await expect(
        memoryCreate(handle.config, {
          path: "rules/lessons/foo.md",
          title: "Two categories",
          summary: "Two categories in one path.",
        }),
      ).rejects.toThrow(/exactly one/);
      await expect(
        memoryCreate(handle.config, {
          path: "not-a-category/foo.md",
          title: "No category",
          summary: "No category.",
        }),
      ).rejects.toThrow(/exactly one/);
    } finally {
      await handle.cleanup();
    }
  });

  test("refuses traversal and blank titles", async () => {
    const handle = await scratch();
    try {
      await expect(
        memoryCreate(handle.config, { path: "../escape/lessons/x.md", title: "x", summary: "y" }),
      ).rejects.toThrow(/[Uu]nsafe/);
      await expect(
        memoryCreate(handle.config, { path: "lessons/x.md", title: "", summary: "y" }),
      ).rejects.toThrow(/non-empty/);
    } finally {
      await handle.cleanup();
    }
  });
});

describe("memory_files_doctor", () => {
  test("reports records with no issues in a well-formed tree", async () => {
    const handle = await scratch();
    try {
      await memoryStart(handle.config);
      const report = await memoryDoctor(handle.config);
      expect(report.records).toBe(0);
      expect(report.complete).toBe(true);
      expect(report.schema).toBe("memory-files-doctor/v1");
    } finally {
      await handle.cleanup();
    }
  });
});
