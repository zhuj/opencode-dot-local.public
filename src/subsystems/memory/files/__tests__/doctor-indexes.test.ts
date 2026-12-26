import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseMemoryFilesConfig } from "../config.ts";
import { memoryDoctor } from "../lifecycle.ts";

async function withStore(use: (project: string) => Promise<void>) {
  const project = await mkdtemp(path.join(tmpdir(), "dot-local-doctor-indexes-"));
  try {
    await use(project);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

const source = (id: string) => `---\nid: PM-${id}\ncategory: testing\nstatus: active\n---\n`;

test("doctor reports missing routes without changing the record or creating indexes", async () => {
  await withStore(async (project) => {
    const config = parseMemoryFilesConfig({}, project);
    const folder = path.join(config.root, "testing");
    const record = path.join(folder, "entry.md");
    const original = source("EXAMPLE");
    await mkdir(folder, { recursive: true });
    await writeFile(record, original);

    const report = await memoryDoctor(config);

    expect(report).toMatchObject({
      indexes: 0,
      expectedIndexes: 2,
      missingIndexCount: 2,
      missingIndexPaths: ["index.md", "testing/index.md"],
      records: 1,
      scanComplete: true,
      complete: false,
      diagnostics: [
        { code: "MISSING_INDEX", path: "index.md", severity: "error" },
        { code: "MISSING_INDEX", path: "testing/index.md", severity: "error" },
      ],
    });
    expect(await readdir(config.root)).toEqual(["testing"]);
    expect(await readdir(folder)).toEqual(["entry.md"]);
    expect(await readFile(record, "utf8")).toBe(original);
  });
});

test("doctor counts present indexes and bounds missing route details without losing the total", async () => {
  await withStore(async (project) => {
    const config = parseMemoryFilesConfig({}, project);
    await mkdir(config.root, { recursive: true });
    await writeFile(path.join(config.root, "index.md"), "Authored index\n");
    await Promise.all(
      Array.from({ length: 55 }, (_, index) =>
        mkdir(path.join(config.root, `folder-${String(index).padStart(2, "0")}`)),
      ),
    );

    const report = await memoryDoctor(config, { policy: "advisory" });

    expect(report).toMatchObject({
      indexes: 1,
      expectedIndexes: 56,
      missingIndexCount: 55,
      scanComplete: true,
      complete: true,
    });
    expect(report.missingIndexPaths).toHaveLength(50);
    expect(report.missingIndexPaths[0]).toBe("folder-00/index.md");
    expect(report.missingIndexPaths.at(-1)).toBe("folder-49/index.md");
    expect(report.diagnostics).toHaveLength(50);
    expect(report.diagnostics.every((issue) => issue.severity === "warning")).toBe(true);
  });
});

test("doctor does not infer missing routes from a partial scan", async () => {
  await withStore(async (project) => {
    const config = parseMemoryFilesConfig({ maxScanFiles: 1 }, project);
    const folder = path.join(config.root, "testing");
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "alpha.md"), source("ALPHA"));
    await writeFile(path.join(folder, "beta.md"), source("BETA"));

    const report = await memoryDoctor(config);

    expect(report).toMatchObject({
      indexes: 0,
      expectedIndexes: 2,
      missingIndexCount: null,
      missingIndexPaths: [],
      records: 1,
      scanComplete: false,
      complete: false,
      diagnostics: [{ code: "MAX_FILES" }],
    });
  });
});
