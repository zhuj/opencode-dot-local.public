import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseMemoryFilesConfig } from "../memory/files/config.ts";
import { memoryTransition } from "../memory/files/lifecycle.ts";
import { parseMemoryDocument, sha256Hex } from "../memory/files/records.ts";
import { parseProgressFilesConfig } from "../progress/files/config.ts";
import { progressCreate, progressTransition } from "../progress/files/lifecycle.ts";
import { parseProgressDocument } from "../progress/files/records.ts";

const oldTimestamp = "2026-10-01T12:00:00.000Z";
const now = new Date("2026-11-22T14:00:00.000Z");

async function withStore(use: (project: string) => Promise<void>) {
  const project = await mkdtemp(path.join(tmpdir(), "dot-local-transition-yaml-"));
  try {
    await use(project);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}

function authored(id: string, status: string, updated: string, ending: string) {
  return [
    "\uFEFF---",
    `id: ${id}`,
    "title: Authored",
    "category: lessons",
    "# lifecycle fields",
    status,
    updated,
    "private_data: {flow: ['preserve  spaces', 2]} # unrelated",
    "summary: |-",
    "  Authored  summary.",
    "---",
    "# Authored body",
    "",
    "## Progress Log",
    "",
    "Existing text  ",
    "",
    "## Next section",
    "status: this is body text",
  ].join(ending);
}

for (const [key, ending] of [
  ['"status"', "\r\n"],
  ["status", "\n"],
] as const) {
  test(`memory persists retirement with ${key} and preserves authored bytes`, async () => {
    await withStore(async (project) => {
      const config = parseMemoryFilesConfig({ enabled: true }, project);
      const relative = "lessons/example.md";
      const filename = path.join(config.root, relative);
      await mkdir(path.dirname(filename), { recursive: true });
      const status = `${key}: "active" # keep status comment`;
      const updated = `'updated': '${oldTimestamp}' # keep updated comment`;
      const original = authored("PM-TEST", status, updated, ending);
      await writeFile(filename, original);

      await expect(
        memoryTransition(config, {
          id: "PM-TEST",
          to: "obsolete",
          expectedChecksum: sha256Hex(original),
          now,
        }),
      ).resolves.toMatchObject({ state: "transitioned", updated: now.toISOString() });

      const bytes = await readFile(filename);
      expect(parseMemoryDocument(bytes)).toMatchObject({
        status: "obsolete",
        updated: now.toISOString(),
      });
      expect(bytes.toString("utf8")).toBe(
        original
          .replace(status, status.replace('"active"', '"obsolete"'))
          .replace(updated, updated.replace(oldTimestamp, now.toISOString())),
      );
    });
  });

  test(`progress persists blocking with ${key} and keeps authored bytes plus the log entry`, async () => {
    await withStore(async (project) => {
      const config = parseProgressFilesConfig({ enabled: true }, project);
      const created = await progressCreate(config, { stub: "authored", title: "Authored" });
      const filename = path.join(config.root, created.path);
      const status = `${key}: active # keep status comment`;
      const updated = `'updated': '${oldTimestamp}' # keep updated comment`;
      const original = authored(created.id, status, updated, ending);
      await writeFile(filename, original);

      await expect(
        progressTransition(config, {
          id: created.id,
          from: "active",
          to: "blocked",
          note: "Waiting",
          expectedChecksum: sha256Hex(original),
          now,
        }),
      ).resolves.toMatchObject({ state: "transitioned", updated: now.toISOString() });

      const bytes = await readFile(filename);
      expect(parseProgressDocument(bytes)).toMatchObject({
        status: "blocked",
        updated: now.toISOString(),
      });
      const log = ["", `### ${now.toISOString()} — blocked`, "", "Waiting", "", ""].join(ending);
      expect(bytes.toString("utf8")).toBe(
        original
          .replace(status, status.replace("active", "blocked"))
          .replace(updated, updated.replace(oldTimestamp, now.toISOString()))
          .replace("## Next section", `${log}## Next section`),
      );
    });
  });
}

for (const store of ["memory", "progress"] as const) {
  for (const [name, status, updated] of [
    ["missing status", "# no status", `updated: ${oldTimestamp}`],
    ["unknown status", "status: not-a-lifecycle-status", `updated: ${oldTimestamp}`],
    ["missing updated", "status: active", "# no updated"],
    ["non-string updated", "status: active", "updated: {written: yesterday}"],
    ["multiline status", "status: |-\n  active", `updated: ${oldTimestamp}`],
    ["duplicate status", 'status: active\n"status": obsolete', `updated: ${oldTimestamp}`],
    ["stale checksum", "status: active", `updated: ${oldTimestamp}`],
  ] as const) {
    test(`${store} refuses ${name} without rewriting the record`, async () => {
      await withStore(async (project) => {
        const memory = parseMemoryFilesConfig({ enabled: true }, project);
        const progress = parseProgressFilesConfig({ enabled: true }, project);
        const created =
          store === "memory"
            ? { id: "PM-TEST", path: "lessons/example.md" }
            : await progressCreate(progress, { stub: "authored", title: "Authored" });
        const filename = path.join(store === "memory" ? memory.root : progress.root, created.path);
        const original = authored(created.id, status, updated, "\n");
        await mkdir(path.dirname(filename), { recursive: true });
        await writeFile(filename, original);
        const expectedChecksum = sha256Hex(name === "stale checksum" ? `${original}\n` : original);

        const result =
          store === "memory"
            ? memoryTransition(memory, { id: created.id, to: "obsolete", expectedChecksum, now })
            : progressTransition(progress, {
                id: created.id,
                from: "active",
                to: "blocked",
                note: "Waiting",
                expectedChecksum,
                now,
              });

        expect(await result.catch((error: unknown) => error)).toMatchObject({
          code:
            name === "stale checksum"
              ? store === "memory"
                ? "STALE_STATE"
                : "CHECKSUM_CONFLICT"
              : name === "duplicate status"
                ? "NOT_FOUND"
                : "INVALID_METADATA",
        });
        expect(await readFile(filename, "utf8")).toBe(original);
      });
    });
  }
}
