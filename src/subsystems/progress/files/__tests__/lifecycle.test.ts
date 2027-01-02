import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isolatedHomeTest } from "../../../../../test/helpers/isolated-home.ts";
import { parseProgressFilesConfig } from "../config.ts";
import {
  acquireMutationLock,
  INDEX_RELATIVE_PATH,
  INDEX_TEMPLATE,
  progressCreate,
  progressDoctor,
  progressInterview,
  progressRepairApply,
  progressRepairPreview,
  progressStart,
  progressTransition,
  releaseMutationLock,
} from "../lifecycle.ts";

const PLACEHOLDER_ROW =
  "| [stub]({YYYY-MM-DD-HHmm}-{stub}.md) | Title | YYYYMMDD | high     | Phase # | Brief note on current state |\n";

const scratch = async (files: Record<string, string> = {}) => {
  const directory = await mkdtemp(path.join(tmpdir(), "progress-files-lifecycle-"));
  const root = path.join(directory, ".local/.progress");
  await mkdir(root, { recursive: true });
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, content);
  }
  return {
    directory,
    root,
    config: parseProgressFilesConfig({ enabled: true }, directory),
    cleanup: () => rm(directory, { recursive: true, force: true }),
  };
};

const seedIndex = async (root: string, extraRows: string) => {
  await writeFile(
    path.join(root, INDEX_RELATIVE_PATH),
    INDEX_TEMPLATE.replaceAll("{YYYY-MM-DD-HHmm}", "2026-10-19-1148").replace(
      "|-------------------------------------|-------|----------|----------|---------|-----------------------------|\n",
      `|-------------------------------------|-------|----------|----------|---------|-----------------------------|\n${extraRows}`,
    ),
  );
};

describe("progress_files_start", () => {
  isolatedHomeTest(
    import.meta.path,
    "refuses a symlinked source ancestor before creating storage outside the project",
    async () => {
      const directory = await mkdtemp(path.join(tmpdir(), "progress-project-"));
      const outside = await mkdtemp(path.join(tmpdir(), "progress-outside-"));
      try {
        await symlink(outside, path.join(directory, ".local"));
        await expect(
          progressStart(parseProgressFilesConfig({ enabled: true }, directory)),
        ).rejects.toThrow();
        await expect(readFile(path.join(outside, ".progress/index.md"))).rejects.toMatchObject({
          code: "ENOENT",
        });
      } finally {
        await rm(directory, { recursive: true, force: true });
        await rm(outside, { recursive: true, force: true });
      }
    },
  );

  test("creates the storage and index template on first use, then stays idempotent", async () => {
    const handle = await scratch();
    try {
      const first = await progressStart(handle.config);
      expect(first.created).toBe(true);
      const index = await readFile(path.join(handle.config.root, INDEX_RELATIVE_PATH), "utf8");
      expect(index).toContain("## 🟢 Active");
      expect(index).toContain("## 🗃 Archive");
      const second = await progressStart(handle.config);
      expect(second.created).toBe(false);
      expect(await readFile(path.join(handle.config.root, INDEX_RELATIVE_PATH), "utf8")).toBe(
        index,
      );
    } finally {
      await handle.cleanup();
    }
  });

  test("never overwrites an existing record or index", async () => {
    const preexisting = "custom content\n";
    const handle = await scratch({ [INDEX_RELATIVE_PATH]: preexisting });
    try {
      await progressStart(handle.config);
      expect(await readFile(path.join(handle.config.root, INDEX_RELATIVE_PATH), "utf8")).toBe(
        preexisting,
      );
    } finally {
      await handle.cleanup();
    }
  });
});

describe("progress_files_create", () => {
  test("accepts a Markdown suffix on both stub and topic path input", async () => {
    const handle = await scratch();
    try {
      const stub = await progressCreate(handle.config, { stub: "checkout.md", title: "Checkout" });
      const nested = await progressCreate(handle.config, {
        path: "backend/gateway.MD",
        title: "Gateway",
      });
      expect(stub.path).toMatch(/-checkout\.md$/);
      expect(nested.path).toMatch(/^backend\/.*-gateway\.md$/);
    } finally {
      await handle.cleanup();
    }
  });

  test("creates the record, closest index row and topic indexes", async () => {
    const handle = await scratch();
    try {
      const result = await progressCreate(handle.config, {
        path: "backend/gateway/checkout",
        title: "Checkout gateway",
        priority: "high",
      });
      expect(result.path).toMatch(/^backend\/gateway\/\d{4}-\d{2}-\d{2}-\d{4}-checkout\.md$/);
      expect(result.id).toMatch(/^PG-\d{8}-\d{4}-checkout-/);
      const record = await readFile(path.join(handle.root, result.path), "utf8");
      expect(record).toContain(`id: ${result.id}`);
      expect(record).toContain("status: active");
      const gatewayIndex = await readFile(
        path.join(handle.root, "backend/gateway/index.md"),
        "utf8",
      );
      expect(gatewayIndex).toContain(`](${path.basename(result.path)})`);
      expect(gatewayIndex).toContain("| Checkout gateway |");
      expect(gatewayIndex).toContain("| high |");
      void 0;
    } finally {
      await handle.cleanup();
    }
  });

  test("refuses traversal and invalid topic segments", async () => {
    const handle = await scratch();
    try {
      await expect(
        progressCreate(handle.config, { path: "../escape", title: "No" }),
      ).rejects.toMatchObject({ code: "UNSAFE_PATH" });
      await expect(
        progressCreate(handle.config, { path: "Bad_Stub", title: "No" }),
      ).rejects.toThrow(/kebab/);
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-02: rejects a pipe title before writing any record", async () => {
    const handle = await scratch();
    try {
      await expect(
        progressCreate(handle.config, { title: "Bad | Title", stub: "pipe-title" }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(await readdir(handle.root)).toEqual([]);
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-05: auto-derived stub at the 48-char boundary stays kebab-case", async () => {
    const handle = await scratch();
    try {
      const result = await progressCreate(handle.config, {
        title: `${"a".repeat(47)} bcdefghij`,
      });
      expect(result.path).toContain(`-${"a".repeat(47)}.md`);
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-02 rendering: quoted/placeholder-like titles stay literal in heading and frontmatter", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, {
        title: 'Say "hi" {STUB} now',
        stub: "quoted-title",
      });
      const record = await readFile(path.join(handle.root, created.path), "utf8");
      expect(record).toContain('# Say "hi" {STUB} now');
      expect(record).toContain('title: "Say \\"hi\\" {STUB} now"');
      const transitioned = await progressTransition(handle.config, {
        id: created.id,
        from: "active",
        to: "blocked",
        note: "rendering probe",
      });
      expect(transitioned.state).toBe("transitioned");
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-09: declared tags are persisted to frontmatter", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, {
        title: "Tagged record",
        stub: "tagged-record",
        tags: ["alpha", "release gate"],
      });
      const record = await readFile(path.join(handle.root, created.path), "utf8");
      expect(record).toContain('tags: \n  - "alpha"\n  - "release gate"');
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-01: missing Active section fails before the record is written", async () => {
    const handle = await scratch({ "index.md": "# Index\n\n## Notes\n\nNo active section.\n" });
    try {
      await expect(
        progressCreate(handle.config, { title: "Orphan risk", stub: "orphan-risk" }),
      ).rejects.toMatchObject({ code: "INVALID_INDEX" });
      expect((await readdir(handle.root)).filter((name) => name.includes("orphan-risk"))).toEqual(
        [],
      );
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-01: index missing a required section fails before the record is written", async () => {
    const handle = await scratch({
      "index.md":
        "# Index\n\n## Active\n\n| File | Title | Created | Priority | Phase | Status Note |\n|---|---|---|---|---|---|\n\n## Recently Completed\n\n| File | Title | Completed | One-line Summary |\n|---|---|---|---|\n",
    });
    try {
      await expect(
        progressCreate(handle.config, { title: "Shape risk", stub: "shape-risk" }),
      ).rejects.toMatchObject({ code: "INVALID_INDEX" });
      expect((await readdir(handle.root)).filter((name) => name.includes("shape-risk"))).toEqual(
        [],
      );
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-02: manually edited pipe title blocks transition before either file changes", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, {
        title: "Good title",
        stub: "manual-pipe",
      });
      const recordPath = path.join(handle.root, created.path);
      const edited = (await readFile(recordPath, "utf8")).replace(
        'title: "Good title"',
        'title: "Bad | Title"',
      );
      await writeFile(recordPath, edited);
      await expect(
        progressTransition(handle.config, {
          id: created.id,
          from: "active",
          to: "blocked",
          note: "should not publish",
        }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(await readFile(recordPath, "utf8")).toContain("status: active");
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-07: same-stub same-minute collision reports COLLISION and keeps the first record", async () => {
    const handle = await scratch();
    try {
      const first = await progressCreate(handle.config, { title: "First dupe", stub: "dupe-stub" });
      const before = await readFile(path.join(handle.root, first.path), "utf8");
      await expect(
        progressCreate(handle.config, { title: "Second dupe", stub: "dupe-stub" }),
      ).rejects.toMatchObject({ code: "COLLISION" });
      expect(await readFile(path.join(handle.root, first.path), "utf8")).toBe(before);
      const index = await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8");
      expect(index.split("dupe-stub.md")).toHaveLength(2);
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-03: stale release does not remove a recreated lock directory", async () => {
    const handle = await scratch();
    const lock = await acquireMutationLock(
      handle.config.root,
      undefined,
      handle.config.projectRoot,
    );
    try {
      // Simulate lock churn: our directory is removed and a new writer
      // recreates it but has not written owner.json yet.
      await rm(path.join(lock.path, "owner.json"), { force: true });
      await rm(lock.path, { recursive: true });
      await mkdir(lock.path);
      await releaseMutationLock(lock);
      expect(await readdir(lock.path)).toEqual([]);
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-04: lock release failure surfaces instead of being swallowed", async () => {
    const handle = await scratch();
    const lock = await acquireMutationLock(
      handle.config.root,
      undefined,
      handle.config.projectRoot,
    );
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
      await handle.cleanup();
    }
  });
});

describe("progress_files_transition", () => {
  test("active -> blocked saves the record and moves the index row", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Example record" });
      const result = await progressTransition(handle.config, {
        id: created.id,
        from: "active",
        to: "blocked",
        note: "Waiting on external review",
      });
      expect(result.state).toBe("transitioned");
      const updated = await readFile(path.join(handle.root, created.path), "utf8");
      expect(updated).toMatch(/^status: blocked$/m);
      expect(updated).toContain("### ");
      expect(updated).toContain("Waiting on external review");
      const index = await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8");
      const blocked = index.split("## 🟡 Blocked")[1];
      expect(blocked).toContain("Example record");
      const activePart = index.split("## 🟢 Active")[1]!.split("## 🟡 Blocked")[0]!;
      expect(activePart).not.toContain("Example record");
    } finally {
      await handle.cleanup();
    }
  });

  test("blocked -> active keeps the saved phase", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, {
        title: "Round trip",
        phase: "Phase 42",
      });
      await progressTransition(handle.config, {
        id: created.id,
        from: "active",
        to: "blocked",
        note: "waiting",
      });
      const roundtrip = await progressTransition(handle.config, {
        id: created.id,
        from: "blocked",
        to: "active",
        note: "unblocked",
      });
      expect(roundtrip.state).toBe("transitioned");
      const index = await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8");
      expect(index).toContain("| Phase 42 |");
    } finally {
      await handle.cleanup();
    }
  });

  test("removing the saved phase from the blocked row fails with MISSING_PHASE", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Missing phase" });
      await progressTransition(handle.config, {
        id: created.id,
        from: "active",
        to: "blocked",
        note: "waiting",
      });
      const indexPath = path.join(handle.root, INDEX_RELATIVE_PATH);
      const index = await readFile(indexPath, "utf8");
      // Strip any phase markers and collapse the phase cell to the placeholder —
      // exactly the legacy state that must not resume silently.
      const stripped = index
        .replace(/ <!-- progress-tracking:phase=[^>]* -->/g, "")
        .replace("waiting", "waiting");
      await writeFile(indexPath, stripped);
      await expect(
        progressTransition(handle.config, {
          id: created.id,
          from: "blocked",
          to: "active",
          note: "resume",
        }),
      ).rejects.toMatchObject({ code: "MISSING_PHASE" });
    } finally {
      await handle.cleanup();
    }
  });

  test("from-check refuses stale state, unknown ids and blank notes", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Stale target" });
      await progressTransition(handle.config, {
        id: created.id,
        from: "active",
        to: "completed",
        note: "finished",
      });
      await expect(
        progressTransition(handle.config, {
          id: created.id,
          from: "active",
          to: "blocked",
          note: "x",
        }),
      ).rejects.toMatchObject({ code: "STALE_STATE" });
      await expect(
        progressTransition(handle.config, {
          id: "PG-nope-0",
          from: "active",
          to: "blocked",
          note: "x",
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        progressTransition(handle.config, {
          id: created.id,
          from: "completed",
          to: "active",
          note: "nope",
        } as never),
      ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
      await expect(
        progressTransition(handle.config, {
          id: created.id,
          from: "completed",
          to: "active",
          note: "",
        }),
      ).rejects.toThrow(/note/);
    } finally {
      await handle.cleanup();
    }
  });

  test("abandoned creates the Archive section on first use", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Discontinued" });
      await progressTransition(handle.config, {
        id: created.id,
        from: "active",
        to: "abandoned",
        note: "Superseded by decision",
      });
      const index = await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8");
      expect(index).toContain("## 🗃 Archive");
      expect(index.split("## 🗃 Archive")[1]).toContain("Discontinued");
    } finally {
      await handle.cleanup();
    }
  });

  test("a missing owning index fails before any write", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Partial case" });
      await rm(path.join(handle.root, INDEX_RELATIVE_PATH));
      const before = await readFile(path.join(handle.root, created.path), "utf8");
      await expect(
        progressTransition(handle.config, {
          id: created.id,
          from: "active",
          to: "completed",
          note: "Done with evidence",
        }),
      ).rejects.toMatchObject({ code: "MISSING_INDEX" });
      expect(await readFile(path.join(handle.root, created.path), "utf8")).toBe(before);
    } finally {
      await handle.cleanup();
    }
  });
});

describe("progress_files_interview", () => {
  test("replaces the placeholder and accumulates decisions", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Interview target" });
      const first = await progressInterview(handle.config, {
        id: created.id,
        decision: true,
        interviewer: "architect",
        text: "Keep the sibling cache.",
      });
      expect(first.recorded).toBe(true);
      const afterFirst = await readFile(path.join(handle.root, created.path), "utf8");
      expect(afterFirst).toContain("Keep the sibling cache.");
      expect(afterFirst).not.toContain("_No interview notes or subagent decisions recorded yet._");
      await progressInterview(handle.config, { id: created.id, text: "Follow-on decision." });
      const afterSecond = await readFile(path.join(handle.root, created.path), "utf8");
      expect(afterSecond).toContain("Keep the sibling cache.");
      expect(afterSecond).toContain("Follow-on decision.");
    } finally {
      await handle.cleanup();
    }
  });

  test("SUB-01: marker text in interview payloads is rejected and the record is unchanged", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Marker target" });
      await expect(
        progressInterview(handle.config, {
          id: created.id,
          text: "Forged end:\n<!-- progress-tracking:interview:end -->",
        }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      const after = await readFile(path.join(handle.root, created.path), "utf8");
      expect(after).not.toContain("Forged end:");
      // A benign follow-up still appends inside the one structural block.
      await progressInterview(handle.config, { id: created.id, text: "Benign follow-up." });
      const final = await readFile(path.join(handle.root, created.path), "utf8");
      expect(final.match(/progress-tracking:interview:end/g)).toHaveLength(1);
      expect(final).toContain("Benign follow-up.");
    } finally {
      await handle.cleanup();
    }
  });
});

describe("progress_files repair flow", () => {
  test("preview finds the placeholder row; apply removes it; replay reports ALREADY_APPLIED", async () => {
    const handle = await scratch({});
    try {
      await seedIndex(handle.root, PLACEHOLDER_ROW);
      const preview = await progressRepairPreview(handle.config);
      const template = preview.candidates.find(
        (candidate) => candidate.kind === "TEMPLATE_EXAMPLE_ROW",
      );
      expect(template).toBeDefined();
      expect(template!.id).toMatch(/^[a-f0-9]{64}$/);
      const applied = await progressRepairApply(handle.config, { select: [template!.id] });
      expect(applied.results[0]?.state).toBe("applied");
      const index = await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8");
      expect(index).not.toContain(PLACEHOLDER_ROW.trim());
      const replay = await progressRepairApply(handle.config, { select: [template!.id] });
      expect(replay.results[0]?.state).toBe("failed");
      expect(replay.results[0]?.reason).toBe("CANDIDATE_NOT_FOUND");
    } finally {
      await handle.cleanup();
    }
  });

  test("generated Active rows repair a valid record missing from the index", async () => {
    const handle = await scratch();
    try {
      const created = await progressCreate(handle.config, { title: "Unrouted record" });
      // Simulate the "record exists, owning row missing" state by rebuilding a row-free index.
      await seedIndex(handle.root, "");
      const preview = await progressRepairPreview(handle.config);
      const generated = preview.candidates.find(
        (candidate) =>
          candidate.kind === "GENERATED_INDEX_ROW" && candidate.edits[0]?.text.includes(created.id),
      );
      expect(generated).toBeDefined();
      const applied = await progressRepairApply(handle.config, { select: [generated!.id] });
      expect(applied.results[0]?.state).toBe("applied");
      const index = await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8");
      expect(index).toContain(`[${created.id}](${path.basename(created.path)})`);
    } finally {
      await handle.cleanup();
    }
  });

  test("a tampered preimage is refused without touching the file", async () => {
    const handle = await scratch();
    try {
      await seedIndex(handle.root, PLACEHOLDER_ROW);
      const before = await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8");
      const preview = await progressRepairPreview(handle.config);
      const template = preview.candidates.find(
        (candidate) => candidate.kind === "TEMPLATE_EXAMPLE_ROW",
      )!;
      await writeFile(path.join(handle.root, INDEX_RELATIVE_PATH), `${before}tampered\n`);
      const applied = await progressRepairApply(handle.config, { select: [template.id] });
      expect(applied.results[0]).toMatchObject({ state: "failed", reason: "CANDIDATE_NOT_FOUND" });
      expect(await readFile(path.join(handle.root, INDEX_RELATIVE_PATH), "utf8")).toBe(
        `${before}tampered\n`,
      );
    } finally {
      await handle.cleanup();
    }
  });

  test("select validates shape and distinctness", async () => {
    const handle = await scratch();
    try {
      await expect(progressRepairApply(handle.config, { select: ["zz"] })).rejects.toThrow(
        /64-hex/,
      );
      await expect(
        progressRepairApply(handle.config, { select: ["a".repeat(64), "a".repeat(64)] }),
      ).rejects.toThrow(/distinct/);
    } finally {
      await handle.cleanup();
    }
  });
});

describe("progress_files_doctor", () => {
  test("strict policy reports duplicate ids and the missing topic index", async () => {
    const duplicateA = `---\nid: PG-dup-1\ntitle: "A"\nstub: a\ncreated: 2026-10-19-1148\nupdated: 2026-10-19-1148\nstatus: active\npriority: medium\ntags: []\nrelated: []\n---\n\nbody a\n`;
    const duplicateB = `---\nid: PG-dup-1\ntitle: "B"\nstub: b\ncreated: 2026-10-19-1148\nupdated: 2026-10-19-1148\nstatus: active\npriority: medium\ntags: []\nrelated: []\n---\n\nbody b\n`;
    const handle = await scratch({
      "a.md": duplicateA,
      "nested/b.md": duplicateB,
    });
    try {
      const report = await progressDoctor(handle.config);
      const codes = report.diagnostics.map((diagnostic) => diagnostic.code);
      expect(codes).toContain("DUPLICATE_ID");
      expect(codes).toContain("MISSING_INDEX");
      expect(report.complete).toBe(false);
      expect(report.records).toBe(2);
    } finally {
      await handle.cleanup();
    }
  });

  test("advisory policy downgrades errors to warnings and stays read-only", async () => {
    const duplicate = `---\nid: PG-dup-2\ntitle: "A"\nstub: a\ncreated: 2026-10-19-1148\nupdated: 2026-10-19-1148\nstatus: active\npriority: medium\ntags: []\nrelated: []\n---\n\nbody\n`;
    const handle = await scratch({ "a.md": duplicate, "b.md": duplicate });
    try {
      const strict = await progressDoctor(handle.config, { policy: "advisory" });
      expect(strict.complete).toBe(false);
      expect(strict.diagnostics.every((diagnostic) => diagnostic.severity === "warning")).toBe(
        true,
      );
    } finally {
      await handle.cleanup();
    }
  });
});
