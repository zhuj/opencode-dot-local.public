import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../../../lib/errors.ts";
import {
  decodeLifecycleRecord,
  lifecycleFrontmatter,
  updateLifecycleFrontmatter,
} from "../../file-lifecycle-yaml.ts";
import {
  assertIndependentStorageRoutes,
  hasMarkdownSuffix,
  resolveStoragePath,
  StorageDirectoryBinding,
  type StorageMutationGuard,
  storageMutationGuard,
  withStorageEntryEffect,
  writeStorageFileAtomic,
} from "../../file-storage.ts";
import type { ProgressFilesConfig } from "./config.ts";
import { confinedMkdir, confinedRead } from "./confined.ts";
import { requireProgressCreateCell } from "./create-cell.ts";
import {
  markDuplicates,
  parseProgressDocument,
  safeRelativePath,
  scanProgressSource,
  sha256Hex,
} from "./records.ts";

export const INDEX_RELATIVE_PATH = "index.md";

const createHashFromBytes = (bytes: Buffer | Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

export const INDEX_TEMPLATE = `# Progress Index

> **Purpose:** Entry point for every work session. Read this first, then open
> the relevant progress files for detail. Keep this file current — it is the
> source of truth for what's in flight.

_Last updated: {YYYY-MM-DD-HHmm}_

---

## 🟢 Active

| File                                | Title | Created  | Priority | Phase   | Status Note                 |
|-------------------------------------|-------|----------|----------|---------|-----------------------------|

---

## 🟡 Blocked

| File                                | Title | Blocked Since | Blocker Summary |
|-------------------------------------|-------|---------------|-----------------|

---

## ✅ Recently Completed

<!--
Keep last 10. Older entries can be dropped from the index
(the progress files themselves remain on disk).
-->

| File                                | Title | Completed | One-line Summary  |
|-------------------------------------|-------|-----------|-------------------|

---

## 🗃 Archive

<!--
Stubs of older completed or abandoned work.
Progress files are on disk; this section is optional shorthand.
-->

| File                                | Title | Closed   | Disposition           |
|-------------------------------------|-------|----------|-----------------------|

---

## 📋 Index Maintenance Rules

1. **On session start** — read this file, then open Active progress files
2. **On file creation** — add a row to Active immediately
3. **On status change** — move the row (Active → Blocked → Completed)
4. **On completion** — update Completed summary; prune to 10 rows max
5. **Status Note column** — update whenever something meaningful happens
6. **Never delete** progress \`.md\` files; only remove index rows when archiving

---

## 🔖 Context Hint for Agent

When resuming work:

1. Identify all Active rows
2. Read each linked progress file
3. Find the last Progress Log entry in each file
4. Check the "Next:" field — that is where to resume
5. Write a new Progress Log entry: \`### {timestamp} — Session resumed\`
`;

const RECORD_TEMPLATE = `---
id: {ID}
title: "{TITLE_YAML}"
stub: {STUB}
created: {DATETIME}
updated: {DATETIME}
status: active
# Allowed statuses: active | blocked | completed | abandoned
priority: {PRIORITY}
tags: {TAGS}
related: []
---

# {TITLE}

> **One-liner:** {Single sentence describing what this is and why it matters.}

## 1. Overview

**Problem / Motivation:**

**Approach:**

**Expected Outcome:**

## 2. Context & Background

Add only relevant constraints, related work and source links.

### Confirmed Findings

Record settled findings with source links and any limits.

## 3. Goals & Objectives

- [ ] State the outcome.

## 4. Acceptance Criteria

- [ ] AC1: State a verifiable condition and its evidence.

## 5. Scope

**In scope:**

**Out of scope:**

## 6. Plan & Phases

For each dependent phase, name its owner, scope, prerequisites, status and verification gate.

### Agent Coordination

Record authorized assignments, owners, deliverables, handoffs and reconciled evidence here.

## 7. Detailed Checklist

- [ ] Next concrete step.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Checkpoint material actions before the next dependent step. Record scope changes, handoffs, failed gates and resume points. Preserve earlier entries. -->

### {DATETIME} — Started

**Done:** Created progress file.
{START_CONTEXT}
**Next:** Define the first concrete step.

## 12. Report

At completion, state what passed, what remains and the supporting evidence.

## 13. Lessons Learned

Record reusable findings at completion, or state that none were found.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
`;

export const MUTATION_LOCK_DIRECTORY = ".locks";
export const MUTATION_LOCK_NAME = "mutation.lock";

const isMissing = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return code === "ENOENT" || code === "ENOTDIR";
};

const hasErrorCode = (error: unknown, code: string): boolean => {
  if (typeof error !== "object" || error === null) return false;
  return (error as { code?: unknown }).code === code;
};

const _realpathSafe = async (target: string): Promise<string | undefined> => {
  try {
    return await realpath(target);
  } catch {
    return undefined;
  }
};

export const timestampMinute = (now: Date): string => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
};

export const timestampIsoMinute = (now: Date): string => now.toISOString();

export const normalizeTimestampMinute = (value: string): string =>
  /^\d{4}-\d{2}-\d{2}-\d{4}$/.exec(value) !== null ? value : timestampMinute(new Date(value));

export interface ProgressLock {
  readonly path: string;
  readonly projectRoot: string;
  readonly token: string;
  readonly verify: StorageMutationGuard;
  /** Directory identity captured at acquire; gates removal when owner.json is missing (SUB-03). */
  readonly dev?: bigint;
  readonly ino?: bigint;
  readonly btime?: bigint;
}

/** Owner-checked exclusive directory lock; compatible with the progress-tracking helper protocol. */
export async function acquireMutationLock(
  root: string,
  signal?: AbortSignal,
  projectRoot = root,
  selection?: ProgressFilesConfig["vaultAdmission"],
): Promise<ProgressLock> {
  const logicalLock = path.join(root, MUTATION_LOCK_DIRECTORY, MUTATION_LOCK_NAME);
  await assertIndependentStorageRoutes(
    projectRoot,
    [root, logicalLock, path.join(logicalLock, "owner.json")],
    selection,
  );
  const sourceBinding = new StorageDirectoryBinding(root, projectRoot);
  const locksDirectory = await confinedMkdir(root, [MUTATION_LOCK_DIRECTORY], projectRoot);
  sourceBinding.verifySync();
  const verify = storageMutationGuard(
    root,
    path.join(root, MUTATION_LOCK_DIRECTORY),
    projectRoot,
    selection,
  );
  if (
    (await resolveStoragePath(path.join(root, MUTATION_LOCK_DIRECTORY), projectRoot)) !==
    locksDirectory
  )
    throw new FrameworkError(
      "UNSAFE_PATH",
      "The mutation lock route changed while opening storage.",
    );
  const lockPath = path.join(locksDirectory, MUTATION_LOCK_NAME);
  const token = randomUUID();
  const owner = JSON.stringify({ pid: process.pid, token });
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    try {
      await verify(logicalLock);
      await withStorageEntryEffect(projectRoot, logicalLock, lockPath, (target) =>
        mkdir(target, { recursive: false }),
      );
      break;
    } catch (error) {
      if (hasErrorCode(error, "EEXIST")) {
        if (attempt >= 100)
          throw new FrameworkError(
            "BUSY",
            `The progress mutation lock is held by another writer: ${lockPath}`,
          );
        await new Promise((resolvePromise) => setTimeout(resolvePromise, 25));
        continue;
      }
      throw error;
    }
  }
  let identity: { dev: bigint; ino: bigint; btime: bigint } | undefined;
  try {
    // Capture directory identity immediately after mkdir, before any other
    // fallible step, so rollback release always has positive evidence.
    const captured = await stat(lockPath, { bigint: true });
    identity = { dev: captured.dev, ino: captured.ino, btime: captured.birthtimeNs };
    await verify(path.join(logicalLock, "owner.json"));
    await withStorageEntryEffect(
      projectRoot,
      path.join(logicalLock, "owner.json"),
      path.join(lockPath, "owner.json"),
      (target) => writeFile(target, owner, { flag: "wx" }),
    );
    await verify();
  } catch (error) {
    await releaseMutationLock(
      {
        path: lockPath,
        projectRoot,
        token,
        verify,
        ...(identity ? { dev: identity.dev, ino: identity.ino, btime: identity.btime } : {}),
      },
      error,
    );
    throw error;
  }
  return {
    path: lockPath,
    projectRoot,
    token,
    verify,
    dev: identity.dev,
    ino: identity.ino,
    btime: identity.btime,
  };
}

export async function releaseMutationLock(
  lock: ProgressLock,
  primaryError?: unknown,
  saved?: Readonly<Record<string, unknown>>,
): Promise<void> {
  let failure: unknown;
  try {
    const ownerPath = path.join(lock.path, "owner.json");
    const owner = await readFile(ownerPath, "utf8").catch((error: unknown) => {
      if (hasErrorCode(error, "ENOENT")) return undefined;
      throw error;
    });
    if (owner !== undefined) {
      const parsed = JSON.parse(owner) as { pid?: number; token?: string };
      if (parsed.token !== lock.token) return; // not ours; leave the lock untouched
      try {
        await withStorageEntryEffect(lock.projectRoot, ownerPath, ownerPath, unlink);
      } catch (error) {
        try {
          await withStorageEntryEffect(lock.projectRoot, ownerPath, ownerPath, unlink);
        } catch (retryError) {
          failure = retryError;
        }
        void error;
      }
    }
    // SUB-03: with owner.json missing, only remove the directory we
    // acquired — a recreated lock dir may belong to a new writer who
    // has not written owner.json yet.
    // Without owner.json we may only remove when the captured identity
    // positively matches; unknown identity means leave the directory.
    let mayRemove = owner !== undefined;
    if (owner === undefined && lock.dev !== undefined && lock.ino !== undefined) {
      try {
        const info = await stat(lock.path, { bigint: true });
        // Birthtime distinguishes a recreated directory even when the
        // filesystem reuses the same inode number.
        mayRemove =
          info.dev === lock.dev &&
          info.ino === lock.ino &&
          (lock.btime === undefined || info.birthtimeNs === lock.btime);
      } catch (error) {
        if (hasErrorCode(error, "ENOENT")) mayRemove = false;
        else failure ??= error;
      }
    }
    if (mayRemove) {
      try {
        await withStorageEntryEffect(lock.projectRoot, lock.path, lock.path, rmdir);
      } catch (error) {
        try {
          await withStorageEntryEffect(lock.projectRoot, lock.path, lock.path, rmdir);
        } catch (retryError) {
          failure ??= retryError;
        }
        void error;
      }
    }
  } catch (error) {
    failure ??= error;
  }
  if (failure !== undefined) {
    throw new FrameworkError(
      "LOCK_RELEASE_FAILED",
      `Mutation lock at ${lock.path} could not be released; verify no writer still owns it before removing it manually.${
        primaryError instanceof Error ? ` Original error: ${primaryError.message}` : ""
      }${
        saved && saved.recordSaved === true && typeof saved.path === "string"
          ? ` Saved record: ${saved.path}${typeof saved.id === "string" ? ` (${saved.id})` : ""}.`
          : ""
      }`,
      { lockPath: lock.path, ...(saved ?? {}) },
      { cause: primaryError !== undefined ? primaryError : failure },
    );
  }
}

/** Atomic same-directory write with fsync before rename. */
export const writeFileAtomic = writeStorageFileAtomic;

export async function readProgressFile(
  root: string,
  relative: string,
  projectRoot = root,
  maxFileBytes = 5_000_000,
): Promise<string> {
  return (
    await confinedRead(root, safeRelativePath(relative), maxFileBytes, projectRoot)
  ).bytes.toString("utf8");
}

// ------- index.md model -------

export interface IndexSections {
  readonly activeHeading: number;
  readonly blockedHeading: number;
  readonly completedHeading: number;
  readonly archiveHeading: number | undefined;
}

const sectionPattern =
  /^##\s+(?:[^\p{L}\p{N}]+\s+)?(Active|Blocked|Recently Completed|Archive)\s*$/u;

export function requireIndexShape(content: string): void {
  const headings: { name: string; line: number }[] = [];
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) continue;
    const match = sectionPattern.exec(line);
    if (match?.[1]) headings.push({ name: match[1], line: index });
  }
  for (const required of ["Active", "Blocked", "Recently Completed"]) {
    const count = headings.filter(({ name }) => name === required).length;
    if (count !== 1)
      throw new FrameworkError(
        "INVALID_INDEX",
        `The progress index must contain exactly one ${required} section.`,
      );
  }
}

/** Splits content into lines preserving newline style per line is unnecessary: indexes are LF-normalized. */
export const linesOf = (content: string): string[] => content.split("\n");

// ------- record content -------

export interface ProgressFrontmatter {
  readonly boundary: string;
  readonly body: string;
  readonly status: string;
  readonly updated: string;
}

export function readFrontmatterBoundary(content: string): ProgressFrontmatter {
  const { boundary, body, status, updated } = lifecycleFrontmatter(content);
  return { boundary, body, status: status.value, updated: updated.value };
}

export function transitionRecordContent(
  content: string,
  change: { readonly to: string; readonly note: string; readonly timestamp: string },
): string {
  const frontmatter = lifecycleFrontmatter(content);
  const safeBoundary = updateLifecycleFrontmatter(frontmatter, {
    status: change.to,
    updated: change.timestamp,
  });
  const { body } = frontmatter;
  const lines = linesOf(body);
  const headings = lines.flatMap((line, index) =>
    /^##\s+(?:\d+\.\s+)?Progress Log\s*\r?$/.test(line) ? [index] : [],
  );
  if (headings.length !== 1)
    throw new FrameworkError("INVALID_LOG", "Exactly one Progress Log section is required.");
  const startIndex = headings[0];
  if (startIndex === undefined)
    throw new FrameworkError("INVALID_LOG", "Exactly one Progress Log section is required.");
  const next = lines.findIndex((line, index) => index > startIndex && /^##\s/.test(line));
  const end = next < 0 ? lines.length : next;
  const offset = lines.slice(0, end).reduce((sum, line) => sum + line.length + 1, 0);
  const insertion = Math.min(offset, body.length);
  const priorNewline = insertion > 0 ? body.lastIndexOf("\n", insertion - 1) : -1;
  const ending =
    priorNewline === -1 ? frontmatter.lineEnding : body[priorNewline - 1] === "\r" ? "\r\n" : "\n";
  const logEntry = ["", `### ${change.timestamp} — ${change.to}`, "", change.note, "", ""].join(
    ending,
  );
  const candidate = safeBoundary + body.slice(0, insertion) + logEntry + body.slice(insertion);
  const parsed = parseProgressDocument(Buffer.from(candidate));
  if (!parsed.valid || parsed.status !== change.to || parsed.updated !== change.timestamp)
    throw new FrameworkError(
      "INVALID_METADATA",
      "The edited frontmatter did not persist the requested progress status and timestamp.",
    );
  return candidate;
}

// ------- index.md rows -------

export interface OwningRow {
  readonly link: string;
  readonly lineIndex: number;
  readonly cells: readonly string[];
  readonly phase: string | undefined;
  readonly section: string;
}

const safePlainCell = (value: string): boolean =>
  !/\r|\n/.test(value) &&
  !/^\s*(?:#{1,6}(?:\s|$)|[-+*]\s|\d+[.)]\s|[-*_]{3,}\s*$|~~~| {4})/.test(value) &&
  value.trim().length > 0;

const rowLinkPattern = /^\[[A-Za-z0-9-]+\]\([^\s<>|\\]+\)$/;

export function findOwningRow(content: string, basename: string): OwningRow {
  requireIndexShape(content);
  const lines = linesOf(content);
  let section = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) continue;
    const heading = sectionPattern.exec(line);
    if (heading?.[1]) {
      section = heading[1];
      continue;
    }
    if (!line.startsWith("| ") || !line.endsWith(" |")) continue;
    if (!line.includes(`](${basename})`)) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    const link = cells[0] ?? "";
    if (!rowLinkPattern.test(link))
      throw new FrameworkError("INVALID_INDEX", "Unsafe owning row link.");
    const phaseMarker = /<!-- progress-tracking:phase=([A-Za-z0-9%_.!~()*-]+) -->/.exec(line);
    let phase: string | undefined;
    if (phaseMarker?.[1]) {
      try {
        phase = decodeURIComponent(phaseMarker[1]);
      } catch (error) {
        throw new FrameworkError("INVALID_INDEX", "Malformed saved phase.", {}, { cause: error });
      }
    } else if (section === "Active" && cells.length === 6) {
      phase = cells[4] ?? undefined;
      if (phase === "—" || phase === "-") phase = undefined;
    }
    const width = section === "Active" ? 6 : 4;
    if (cells.length !== width) {
      // Blocked/Completed rows may carry a phase marker; strip it before the width check.
      const withoutMarker = line.replace(
        /\s*<!-- progress-tracking:phase=[A-Za-z0-9%_.!~()*-]+ -->\s*$/,
        "",
      );
      const stripped = withoutMarker
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
      if (stripped.length !== width)
        throw new FrameworkError("INVALID_INDEX", "Unsafe or malformed owning row cells.");
      return { link, lineIndex: index, cells: stripped, phase, section };
    }
    return { link, lineIndex: index, cells, phase, section };
  }
  throw new FrameworkError("INVALID_ROUTE", `Missing owning row for ${basename}.`);
}

export function transitionIndexContent(
  content: string,
  change: {
    readonly basename: string;
    readonly title: string;
    readonly to: string;
    readonly created: string | null;
    readonly priority: string | null;
    readonly note: string;
    readonly timestamp: string;
  },
): string {
  const row = findOwningRow(content, change.basename);
  const to = change.to;
  if (to === "active" && row.phase === undefined)
    throw new FrameworkError(
      "MISSING_PHASE",
      "Blocked row has no saved phase; restore a phase explicitly before resuming.",
    );
  if (!safePlainCell(change.note))
    throw new FrameworkError("INVALID_INPUT", "Note must be a safe single-line value.");
  // A manually edited title with a pipe would malform the rewritten row;
  // refuse before either file is published (SUB-02).
  if (/[|\r\n]/.test(change.title))
    throw new FrameworkError(
      "INVALID_INPUT",
      "Record title must be a single-line value without '|'; fix the record title before transitioning.",
    );
  const labelCell = row.cells[0];
  if (labelCell === undefined || labelCell.trim().length === 0)
    throw new FrameworkError("INVALID_INDEX", "The owning row is missing its link cell.");
  const label = labelCell.trim();
  const createdCompact = change.created?.replace(/-/g, "").slice(0, 8) ?? "";
  const phaseMarker =
    to !== "active" && row.phase !== undefined
      ? ` <!-- progress-tracking:phase=${encodeURIComponent(row.phase)} -->`
      : "";
  const newRow =
    to === "active"
      ? `| ${label} | ${change.title} | ${createdCompact} | ${change.priority ?? "medium"} | ${row.phase} | ${change.note} |`
      : `| ${label} | ${change.title} | ${change.timestamp} | ${change.note}${phaseMarker} |`;
  const targetHeading =
    to === "active"
      ? "Active"
      : to === "blocked"
        ? "Blocked"
        : to === "completed"
          ? "Recently Completed"
          : "Archive";
  const lines = linesOf(content);
  lines.splice(row.lineIndex, 1);
  let reparsed = lines;
  let headingIndex = reparsed.findIndex((line) => {
    const match = sectionPattern.exec(line);
    return match?.[1] === targetHeading;
  });
  if (headingIndex < 0 && targetHeading === "Archive") {
    reparsed = [
      ...reparsed,
      "",
      "## 🗃 Archive",
      "",
      "| File | Title | Closed | Disposition |",
      "|---|---|---|---|",
      "",
    ];
    headingIndex = reparsed.findIndex((line) => {
      const match = sectionPattern.exec(line);
      return match?.[1] === targetHeading;
    });
  }
  if (headingIndex < 0)
    throw new FrameworkError("INVALID_INDEX", `Target section ${targetHeading} is missing.`);
  // Insert immediately after the separator row of the target table (newest first).
  let insertAfter = -1;
  for (let index = headingIndex + 1; index < reparsed.length; index += 1) {
    const line = reparsed[index];
    if (line === undefined) break;
    if (/^\|[-: ]{3,}\|/.test(line) || line.startsWith("|---")) {
      insertAfter = index;
      break;
    }
    if (/^##\s/.test(line)) break;
    if (line.trim() === "" || line.trimStart().startsWith("<!--") || line.trim() === "-->")
      continue;
    if (line.startsWith("|")) continue;
  }
  if (insertAfter < 0) insertAfter = headingIndex;
  reparsed.splice(insertAfter + 1, 0, newRow);
  if (targetHeading === "Recently Completed") {
    // Keep at most the ten most recent Completed rows.
    let kept = 0;
    for (let index = insertAfter + 1; index < reparsed.length; ) {
      const line = reparsed[index];
      if (line === undefined) break;
      if (/^##\s/.test(line)) break;
      if (line.startsWith("|")) {
        kept += 1;
        if (kept > 10) {
          reparsed.splice(index, 1);
          continue;
        }
      }
      index += 1;
    }
  }
  return reparsed.join("\n");
}

// ------- operations -------

async function ensureProgressRoot(config: ProgressFilesConfig): Promise<void> {
  await confinedMkdir(
    config.projectRoot,
    path.relative(config.projectRoot, config.root).split(path.sep).filter(Boolean),
    config.projectRoot,
  );
}

export async function progressStart(
  config: ProgressFilesConfig,
): Promise<{ readonly created: boolean; readonly root: string; readonly indexCreated: boolean }> {
  const root = config.root;
  await assertIndependentStorageRoutes(
    config.projectRoot,
    [root, path.join(root, INDEX_RELATIVE_PATH)],
    config.vaultAdmission,
  );
  await ensureProgressRoot(config);
  const binding = new StorageDirectoryBinding(root, config.projectRoot);
  const verify: StorageMutationGuard = async (target) => {
    if (target)
      await assertIndependentStorageRoutes(config.projectRoot, [target], config.vaultAdmission);
    await binding.verify();
  };
  const indexPath = path.join(root, INDEX_RELATIVE_PATH);
  try {
    const stats = await lstat(await resolveStoragePath(indexPath, config.projectRoot));
    if (stats.isSymbolicLink() || !stats.isFile())
      throw new FrameworkError("UNSAFE_PATH", "The progress index must be a regular file.");
    return { created: false, root, indexCreated: false };
  } catch (error) {
    if (!isMissing(error)) throw error;
    await writeFileAtomic(
      indexPath,
      INDEX_TEMPLATE.replaceAll("{YYYY-MM-DD-HHmm}", timestampMinute(new Date())),
      config.projectRoot,
      null,
      config.maxFileBytes,
      verify,
    );
    return { created: true, root, indexCreated: true };
  }
}

const SAFE_STUB = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export interface ProgressCreateRequest {
  /** Optional topic-relative path, e.g. `backend/gateway/checkout` or `backend/gateway/checkout.md`. */
  readonly path?: string;
  /** Stub slug; used when `path` is absent. */
  readonly stub?: string;
  readonly title: string;
  readonly priority?: "high" | "medium" | "low";
  readonly phase?: string;
  readonly statusNote?: string;
  readonly routing?: "index" | "source";
  readonly tags?: readonly string[];
}

export async function progressCreate(
  config: ProgressFilesConfig,
  request: ProgressCreateRequest,
): Promise<{
  readonly id: string;
  readonly path: string;
  readonly created: boolean;
}> {
  const maintainIndex = request.routing !== "source";
  const title = requireProgressCreateCell("title", request.title);
  const phase = requireProgressCreateCell("phase", request.phase ?? "Phase 1");
  const statusNote = requireProgressCreateCell("statusNote", request.statusNote ?? "Newly created");
  const tags = request.tags ?? [];
  for (const tag of tags) {
    if (typeof tag !== "string" || tag.trim().length === 0 || /[\r\n]/.test(tag))
      throw new FrameworkError("INVALID_INPUT", "tags must be non-empty single-line strings.");
  }
  const rawPath = request.path?.trim();
  let topics: string[];
  let stub: string;
  if (rawPath === undefined) {
    const normalized = (request.stub ?? slugFromTitle(title)).toLowerCase();
    stub = hasMarkdownSuffix(normalized) ? normalized.slice(0, -3) : normalized;
    topics = [];
  } else {
    const normalized = safeRelativePath(rawPath);
    const withoutSuffix = hasMarkdownSuffix(normalized) ? normalized.slice(0, -3) : normalized;
    const segments = withoutSuffix.split("/");
    if (segments.length > 8)
      throw new FrameworkError("INVALID_INPUT", "Progress topics may nest at most eight levels.");
    for (const segment of segments)
      if (!SAFE_STUB.test(segment))
        throw new FrameworkError(
          "INVALID_INPUT",
          `Progress topic segment ${JSON.stringify(segment)} must be kebab-case.`,
        );
    const lastSegment = segments.pop();
    if (lastSegment === undefined)
      throw new FrameworkError("INVALID_INPUT", "Progress path must end in a stub.");
    stub = lastSegment;
    topics = segments;
  }
  if (!SAFE_STUB.test(stub))
    throw new FrameworkError("INVALID_INPUT", "The progress stub must be kebab-case.");
  const priority = request.priority ?? "medium";
  if (!["high", "medium", "low"].includes(priority))
    throw new FrameworkError("INVALID_INPUT", "priority must be high, medium or low.");
  const now = new Date();
  const stamp = timestampMinute(now);
  const iso = now.toISOString();
  const id = `PG-${stamp.slice(0, 10).replace(/-/g, "")}-${stamp.slice(11)}-${stub}-${randomUUID()}`;
  const filename = `${stamp}-${stub}.md`;
  const relative = [...topics, filename].join("/");
  await assertIndependentStorageRoutes(
    config.projectRoot,
    [
      config.root,
      path.join(config.root, relative),
      path.join(config.root, MUTATION_LOCK_DIRECTORY, MUTATION_LOCK_NAME),
      ...(maintainIndex
        ? topics.map((_, index) =>
            path.join(config.root, ...topics.slice(0, index + 1), INDEX_RELATIVE_PATH),
          )
        : []),
    ],
    config.vaultAdmission,
  );
  if (maintainIndex) await progressStart(config);
  else await ensureProgressRoot(config);
  const lock = await acquireMutationLock(
    config.root,
    undefined,
    config.projectRoot,
    config.vaultAdmission,
  );
  let primaryError: unknown;
  let savedRecord = false;
  try {
    await confinedMkdir(config.root, topics, config.projectRoot);
    const directory = path.join(config.root, ...topics);
    if (maintainIndex) {
      // Ensure an index in every topic along the chain, root-adjacent first.
      let current = config.root;
      for (const topic of topics) {
        current = path.join(current, topic);
        await ensureIndex(
          path.join(current, INDEX_RELATIVE_PATH),
          iso,
          config.projectRoot,
          config.maxFileBytes,
          lock.verify,
        );
      }
    }
    const absolute = path.join(directory, filename);
    const replacements: Record<string, string> = {
      "{ID}": id,
      "{TITLE_YAML}": escapeYamlDoubleQuoted(title),
      "{TITLE}": title,
      "{STUB}": stub,
      "{DATETIME}": iso,
      "{PRIORITY}": priority,
      "{START_CONTEXT}": maintainIndex
        ? ""
        : `\n**Phase:** ${phase}\n\n**Status:** ${statusNote}\n`,
      "{TAGS}":
        tags.length === 0
          ? "[]"
          : `\n${tags.map((tag) => `  - "${escapeYamlDoubleQuoted(tag.trim())}"`).join("\n")}`,
    };
    // Single pass: inserted title text is never rescanned for placeholders.
    const content = RECORD_TEMPLATE.replace(
      /\{ID\}|\{TITLE_YAML\}|\{TITLE\}|\{STUB\}|\{DATETIME\}|\{PRIORITY\}|\{TAGS\}|\{START_CONTEXT\}/g,
      (token) => replacements[token] ?? token,
    );
    let index: { path: string; existing: string; next: string } | undefined;
    if (maintainIndex) {
      // Validate before publishing the record so a malformed legacy index cannot orphan it.
      const existing = await readProgressFile(
        config.root,
        [...topics, INDEX_RELATIVE_PATH].join("/"),
        config.projectRoot,
        config.maxFileBytes,
      );
      index = {
        path: path.join(directory, INDEX_RELATIVE_PATH),
        existing,
        next: insertActiveRow(
          existing,
          `| [${stub}](${filename}) | ${title} | ${iso.slice(0, 10).replace(/-/g, "")} | ${priority} | ${phase} | ${statusNote} |`,
          iso,
        ),
      };
    }
    try {
      await writeFileAtomic(
        absolute,
        content,
        config.projectRoot,
        null,
        config.maxFileBytes,
        lock.verify,
      );
    } catch (error) {
      if (error instanceof FrameworkError && error.details.published === true) {
        // Bytes are live but durability is unconfirmed: report the saved
        // record state instead of letting callers retry blindly.
        savedRecord = true;
        throw new FrameworkError(
          "PUBLISH_UNCONFIRMED",
          `Progress record ${relative} (${id}) was published but durability is unconfirmed. Do not recreate it; read the current record and run doctor/refresh to reconcile.`,
          { id, path: relative, recordSaved: true },
          { cause: error },
        );
      }
      // SUB-07: the create-only publish already refuses atomically; turn
      // the storage-level signal into an actionable progress collision.
      if (error instanceof FrameworkError && error.code === "ALREADY_EXISTS")
        throw new FrameworkError(
          "COLLISION",
          `A progress record already exists at ${relative}. Choose a different title or stub, or wait for the next minute.`,
          { path: relative },
          { cause: error },
        );
      throw error;
    }
    savedRecord = true;
    if (index) {
      try {
        await writeFileAtomic(
          index.path,
          index.next,
          config.projectRoot,
          sha256Hex(index.existing),
          config.maxFileBytes,
          lock.verify,
        );
      } catch (error) {
        throw new FrameworkError(
          "INDEX_WRITE_FAILED",
          `Record ${relative} (${id}) was saved, but its Active index row could not be written. Do not recreate it; run progress_files_repair_preview and apply the routing repair.`,
          { id, path: relative, recordSaved: true },
          { cause: error },
        );
      }
    }
    return { id, path: relative, created: true };
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    await releaseMutationLock(lock, primaryError, { id, path: relative, recordSaved: savedRecord });
  }
}

const escapeYamlDoubleQuoted = (value: string): string =>
  value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r|\n/g, " ");

const slugFromTitle = (title: string): string => {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return slug.length === 0 ? "task" : slug;
};

async function ensureIndex(
  absolute: string,
  iso: string,
  projectRoot: string,
  maxFileBytes: number,
  guard: StorageMutationGuard,
): Promise<void> {
  try {
    const stats = await lstat(await resolveStoragePath(absolute, projectRoot));
    if (stats.isSymbolicLink() || !stats.isFile())
      throw new FrameworkError("UNSAFE_PATH", "Index files must be regular files.");
    return;
  } catch (error) {
    if (!isMissing(error)) throw error;
    await writeFileAtomic(
      absolute,
      INDEX_TEMPLATE.replaceAll("{YYYY-MM-DD-HHmm}", timestampMinute(new Date(iso))),
      projectRoot,
      null,
      maxFileBytes,
      guard,
    );
  }
}

function insertActiveRow(content: string, row: string, iso: string): string {
  // Same index-shape contract transitions enforce, checked before any
  // record is published (SUB-01).
  requireIndexShape(content);
  const lines = linesOf(content);
  const headingIndex = lines.findIndex((line) =>
    /^##\s+(?:[^A-Za-z0-9]+\s+)?Active\s*$/u.test(line),
  );
  if (headingIndex < 0)
    throw new FrameworkError("INVALID_INDEX", "The target index is missing its Active section.");
  let insertAfter = -1;
  for (let index = headingIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) break;
    if (/^\|[-: ]{3,}\|/.test(line) || line.startsWith("|---")) {
      // The Active table has six columns; any other separator shape is a
      // malformed table, not a place to publish a six-cell row (SUB-01).
      if (!/^\|(?:\s*:?-+:?\s*\|){6}\s*$/.test(line))
        throw new FrameworkError(
          "INVALID_INDEX",
          "The target index Active section separator must have six columns.",
        );
      insertAfter = index;
      break;
    }
    if (/^##\s/.test(line)) break;
  }
  if (insertAfter < 0)
    throw new FrameworkError(
      "INVALID_INDEX",
      "The target index Active section is missing its table separator row.",
    );
  lines.splice(insertAfter + 1, 0, row);
  // Keep the _Last updated_ stamp current when present.
  const updatedIndex = lines.findIndex((line) => line.startsWith("_Last updated: "));
  if (updatedIndex >= 0)
    lines[updatedIndex] = `_Last updated: ${iso.slice(0, 16).replace("T", "-").replace(/:/g, "")}_`;
  return lines.join("\n");
}

export type TransitionTo = "active" | "blocked" | "completed" | "abandoned";
export type TransitionFrom =
  | "active"
  | "blocked"
  | "completed"
  | "abandoned"
  | "finished"
  | "discarded";

const allowedTransitions = new Map<string, readonly string[]>([
  ["active", ["blocked", "completed", "abandoned"]],
  ["blocked", ["active", "completed", "abandoned"]],
  ["completed", []],
  ["abandoned", []],
  ["finished", ["completed"]],
  ["discarded", ["abandoned"]],
]);

export async function progressTransition(
  config: ProgressFilesConfig,
  request: {
    readonly id: string;
    readonly from: TransitionFrom;
    readonly to: TransitionTo;
    readonly note: string;
    readonly expectedChecksum?: string;
    readonly routing?: "index" | "source";
    readonly now?: Date;
  },
): Promise<{
  readonly state: "transitioned" | "partial";
  readonly id: string;
  readonly path?: string;
  readonly from: string;
  readonly to: string;
  readonly updated: string;
  readonly remainingSteps?: readonly string[];
  readonly recoveryActions?: readonly string[];
}> {
  const now = request.now ?? new Date();
  const maintainIndex = request.routing !== "source";
  if (!/^[A-Za-z0-9-]{1,128}$/.test(request.id))
    throw new FrameworkError("INVALID_INPUT", "The progress id is not safe.");
  if (!/^[^|\r\n]{1,200}$/.test(request.note.trim()) || /^\s*$/.test(request.note))
    throw new FrameworkError("INVALID_INPUT", "The note must be a safe single-line value.");
  const to = request.to;
  const allowed = allowedTransitions.get(request.from);
  if (!allowed?.includes(to))
    throw new FrameworkError(
      "INVALID_TRANSITION",
      `Forbidden transition: ${request.from} -> ${to}.`,
    );
  const timestamp = now.toISOString();
  const observed = await scanProgressSource(config);
  await assertIndependentStorageRoutes(
    config.projectRoot,
    observed.documents
      .filter(({ id }) => id === request.id)
      .flatMap(({ relativePath }) => {
        const record = path.join(config.root, relativePath);
        return maintainIndex
          ? [record, path.join(path.dirname(record), INDEX_RELATIVE_PATH)]
          : [record];
      }),
    config.vaultAdmission,
  );
  const lock = await acquireMutationLock(
    config.root,
    undefined,
    config.projectRoot,
    config.vaultAdmission,
  );
  let primaryError: unknown;
  let partialRemaining: readonly string[] | undefined;
  let savedPath: string | undefined;
  const completedSteps: string[] = [];
  const remainingSteps: string[] = [
    "entry saved",
    ...(maintainIndex ? ["owning index updated"] : []),
    "mutation lock released",
  ];
  try {
    // Discovery and validation happen UNDER the lock: the record we verify and
    // the bytes we then write are one authority snapshot.
    const scan = await scanProgressSource(config);
    if (!scan.complete)
      throw new FrameworkError(
        "INCOMPLETE_SCAN",
        "Discovery is incomplete; transition refused. Resolve scan diagnostics and retry.",
        { issues: scan.issues },
      );
    const matches = scan.documents.filter((document) => document.id === request.id);
    if (matches.length === 0)
      throw new FrameworkError("NOT_FOUND", `Unknown progress id: ${request.id}.`);
    if (matches.length > 1)
      throw new FrameworkError("AMBIGUOUS_ID", `Ambiguous progress id: ${request.id}.`, {
        matches: matches.map((match) => match.relativePath),
      });
    const match = matches[0];
    if (match === undefined)
      throw new FrameworkError("NOT_FOUND", `Unknown progress id: ${request.id}.`);
    const entry = match;
    if (request.expectedChecksum !== undefined && entry.checksum !== request.expectedChecksum)
      throw new FrameworkError(
        "CHECKSUM_CONFLICT",
        "The progress record changed since it was read; reload before transitioning.",
      );
    if (
      !entry.valid ||
      entry.id === null ||
      entry.status === null ||
      !allowedTransitions.has(entry.status)
    )
      throw new FrameworkError(
        "INVALID_METADATA",
        "The record metadata must be valid and include a recognized lifecycle status before transitioning.",
      );
    if (entry.status !== request.from)
      throw new FrameworkError("STALE_STATE", `Expected ${request.from}; found ${entry.status}.`, {
        expected: request.from,
        actual: entry.status,
      });
    const relative = entry.relativePath;
    const { bytes: recordBytes } = await confinedRead(
      config.root,
      relative,
      config.maxFileBytes,
      config.projectRoot,
    );
    if (createHashFromBytes(recordBytes) !== entry.checksum)
      throw new FrameworkError(
        "STALE_STATE",
        "The record changed since discovery; re-run discovery and retry.",
      );
    const record = transitionRecordContent(decodeLifecycleRecord(recordBytes), {
      to,
      note: request.note.trim(),
      timestamp,
    });
    const absolute = path.resolve(config.root, relative);
    const indexPath = path.join(path.dirname(absolute), INDEX_RELATIVE_PATH);
    const indexPathRelative = path.relative(config.root, indexPath).split(path.sep).join("/");
    const basename = path.basename(absolute);
    const indexTransition = {
      basename,
      title: entry.title ?? stubFromFilename(basename),
      to,
      created: entry.created,
      priority: entry.priority,
      note: request.note.trim(),
      timestamp,
    };
    if (maintainIndex) {
      const { bytes: indexBytes } = await confinedRead(
        config.root,
        indexPathRelative,
        config.maxFileBytes,
        config.projectRoot,
      ).catch(() => {
        throw new FrameworkError(
          "MISSING_INDEX",
          "The owning index is missing; reconcile routing before transitioning.",
          { path: indexPath },
        );
      });
      transitionIndexContent(indexBytes.toString("utf8"), indexTransition);
    }
    await writeFileAtomic(
      absolute,
      record,
      config.projectRoot,
      entry.checksum,
      config.maxFileBytes,
      lock.verify,
    );
    savedPath = relative;
    completedSteps.push("entry saved");
    remainingSteps.shift();
    if (maintainIndex) {
      try {
        const { bytes: freshIndex } = await confinedRead(
          config.root,
          indexPathRelative,
          config.maxFileBytes,
          config.projectRoot,
        );
        const next = transitionIndexContent(freshIndex.toString("utf8"), indexTransition);
        await writeFileAtomic(
          indexPath,
          next,
          config.projectRoot,
          sha256Hex(freshIndex),
          config.maxFileBytes,
          lock.verify,
        );
        completedSteps.push("owning index updated");
        remainingSteps.shift();
      } catch (error) {
        partialRemaining = remainingSteps;
        return {
          state: "partial",
          id: request.id,
          path: relative,
          from: request.from,
          to,
          updated: timestamp,
          remainingSteps,
          recoveryActions: [
            "The record transition was saved. Inspect the record before any further work.",
            `Reconcile the owning row to ${to} without re-running the transition.`,
            "Run progress_files_doctor after manual recovery.",
            `Underlying error: ${error instanceof Error ? error.message : String(error)}`,
          ],
        };
      }
    }
    return {
      state: "transitioned",
      id: request.id,
      path: relative,
      from: request.from,
      to,
      updated: timestamp,
    };
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    await releaseMutationLock(lock, primaryError, {
      id: request.id,
      path: savedPath,
      recordSaved: savedPath !== undefined,
      ...(partialRemaining ? { remainingSteps: partialRemaining } : {}),
    });
  }
}

const stubFromFilename = (filename: string): string =>
  filename.replace(/^\d{4}-\d{2}-\d{2}-\d{4}-/, "").replace(/\.md$/, "");

// ------- interview -------

const INTERVIEW_START = "<!-- progress-tracking:interview:start -->";
const INTERVIEW_END = "<!-- progress-tracking:interview:end -->";
const INTERVIEW_HEADING = "## 14. Subagent Interview & Decisions";

export async function progressInterview(
  config: ProgressFilesConfig,
  request: {
    readonly id: string;
    readonly text?: string;
    readonly decision?: boolean;
    readonly interviewer?: string;
    readonly fields?: readonly { readonly name: string; readonly value: string }[];
    readonly note?: string;
  },
): Promise<{
  readonly id: string;
  readonly path: string;
  readonly mode: "interview" | "decision";
  readonly recorded: boolean;
}> {
  const scan = await scanProgressSource(config);
  if (!scan.complete)
    throw new FrameworkError(
      "INCOMPLETE_SCAN",
      "Discovery is incomplete; interview refused. Resolve scan diagnostics and retry.",
      { issues: scan.issues },
    );
  const matches = scan.documents.filter((document) => document.id === request.id.trim());
  if (matches.length === 0)
    throw new FrameworkError("NOT_FOUND", `Unknown progress id: ${request.id}.`);
  if (matches.length > 1)
    throw new FrameworkError("AMBIGUOUS_ID", `Ambiguous progress id: ${request.id}.`, {
      matches: matches.map((match) => match.relativePath),
    });
  const entry = matches[0];
  if (entry === undefined)
    throw new FrameworkError("NOT_FOUND", `Unknown progress id: ${request.id}.`);
  await assertIndependentStorageRoutes(
    config.projectRoot,
    [path.join(config.root, entry.relativePath)],
    config.vaultAdmission,
  );
  const lock = await acquireMutationLock(
    config.root,
    undefined,
    config.projectRoot,
    config.vaultAdmission,
  );
  let primaryError: unknown;
  let savedRecord = false;
  try {
    const absolute = path.resolve(config.root, entry.relativePath);
    const content = await readProgressFile(
      config.root,
      entry.relativePath,
      config.projectRoot,
      config.maxFileBytes,
    );
    // Revalidate identity against the bytes read under the lock: the path
    // was resolved from a pre-lock scan and may have been replaced since.
    const parsed = parseProgressDocument(Buffer.from(content, "utf8"));
    if (parsed.id !== request.id.trim())
      throw new FrameworkError(
        "SOURCE_CONFLICT",
        `Progress record at ${entry.relativePath} no longer has id ${request.id}; interview refused.`,
        { path: entry.relativePath },
      );
    const mode = request.decision === true ? "decision" : "interview";
    const interviewer = (request.interviewer ?? "agent").trim();
    if (interviewer.length === 0 || /[\r\n]/.test(interviewer))
      throw new FrameworkError("INVALID_INPUT", "interviewer must be a safe single-line value.");
    const bodyLines = [`- interviewer: ${interviewer}`, `- kind: ${mode}`];
    for (const field of request.fields ?? []) {
      const name = field.name?.trim();
      const value = field.value?.trim();
      if (
        !name ||
        /[\r\n|]/.test(name) ||
        /[\r\n]/.test(value ?? "") ||
        (value ?? "").includes(INTERVIEW_START) ||
        (value ?? "").includes(INTERVIEW_END) ||
        name.includes(INTERVIEW_START) ||
        name.includes(INTERVIEW_END)
      )
        throw new FrameworkError(
          "INVALID_INPUT",
          "Interview fields must use safe single-line name/value pairs.",
        );
      bodyLines.push(`- ${name}: ${value}`);
    }
    if (request.text !== undefined) {
      const text = request.text.trim();
      if (text.length === 0) throw new FrameworkError("INVALID_INPUT", "text must not be blank.");
      if (text.includes(INTERVIEW_START) || text.includes(INTERVIEW_END))
        throw new FrameworkError(
          "INVALID_INPUT",
          "text must not contain interview section markers.",
        );
      bodyLines.push("", text);
    }
    const body = bodyLines.join("\n");
    // Structural markers are whole lines only: marker text inside an
    // authored note must not be mistaken for the block boundary (SUB-01).
    let startOffset = -1,
      startLineEnd = -1,
      endOffset = -1,
      startCount = 0,
      endCount = 0,
      lineOffset = 0;
    for (const line of content.split("\n")) {
      const raw = line.endsWith("\r") ? line.slice(0, -1) : line;
      const trimmed = raw.trim();
      if (trimmed === INTERVIEW_START) {
        startCount += 1;
        startOffset = lineOffset;
        startLineEnd = lineOffset + raw.length;
      } else if (trimmed === INTERVIEW_END) {
        endCount += 1;
        if (endOffset < 0) endOffset = lineOffset;
      }
      lineOffset += line.length + 1;
    }
    if (
      (startCount > 0 || endCount > 0) &&
      (startCount !== 1 || endCount !== 1 || endOffset < startOffset)
    )
      throw new FrameworkError(
        "INVALID_INDEX",
        "Interview section markers are malformed; repair the section before appending.",
        { path: entry.relativePath },
      );
    let next: string;
    if (startOffset >= 0 && endOffset > startOffset) {
      const before = content.slice(0, startLineEnd);
      const after = content.slice(endOffset);
      const currentBody = content.slice(startLineEnd, endOffset);
      if (
        currentBody.trim() === "_No interview notes or subagent decisions recorded yet._" ||
        currentBody.trim() === ""
      ) {
        next = `${before}\n${body}\n${after}`;
      } else {
        next = `${before}${currentBody.replace(/\s*$/, "\n")}\n${body}\n${after}`;
      }
    } else if (content.includes(INTERVIEW_HEADING)) {
      next = content.replace(
        INTERVIEW_HEADING,
        `${INTERVIEW_HEADING}\n\n${INTERVIEW_START}\n${body}\n${INTERVIEW_END}`,
      );
    } else {
      next = `${content.trimEnd()}\n\n${INTERVIEW_HEADING}\n\n${INTERVIEW_START}\n${body}\n${INTERVIEW_END}\n`;
    }
    await writeFileAtomic(
      absolute,
      next,
      config.projectRoot,
      sha256Hex(content),
      config.maxFileBytes,
      lock.verify,
    );
    savedRecord = true;
    return { id: request.id.trim(), path: entry.relativePath, mode, recorded: true };
  } catch (error) {
    if (error instanceof FrameworkError && error.details.published === true) {
      savedRecord = true;
      primaryError = new FrameworkError(
        "PUBLISH_UNCONFIRMED",
        `Progress record ${entry.relativePath} (${request.id.trim()}) was published but durability is unconfirmed. Do not recreate it; read the current record and run doctor/refresh to reconcile.`,
        { id: request.id.trim(), path: entry.relativePath, recordSaved: true },
        { cause: error },
      );
      throw primaryError;
    }
    primaryError = error;
    throw error;
  } finally {
    await releaseMutationLock(lock, primaryError, {
      id: request.id.trim(),
      path: entry.relativePath,
      recordSaved: savedRecord,
    });
  }
}

// ------- doctor & repair -------

export interface DoctorDiagnostic {
  readonly code: string;
  readonly path: string;
  readonly message: string;
  readonly severity: "error" | "warning";
}

export interface DoctorReport {
  readonly schema: "progress-files-doctor/v1";
  readonly policy: "strict" | "advisory";
  readonly scanComplete: boolean;
  readonly complete: boolean;
  readonly diagnostics: readonly DoctorDiagnostic[];
  readonly records: number;
  readonly indexes: number;
  readonly candidates: readonly DoctorRepairCandidate[];
  readonly fix?: RepairApplyResult;
}

export interface DoctorRepairCandidate {
  readonly id: string;
  readonly kind: "TEMPLATE_EXAMPLE_ROW" | "GENERATED_INDEX_ROW";
  readonly path: string;
  readonly reason: string;
  readonly preimage: string;
  readonly postimage: string;
  readonly edits: readonly {
    readonly start: number;
    readonly end: number;
    readonly text: string;
  }[];
}

const HISTORICAL_ROWS: Record<string, string> = {
  Active:
    "| [stub]({YYYY-MM-DD-HHmm}-{stub}.md) | Title | YYYYMMDD | high     | Phase # | Brief note on current state |",
  Blocked: "| [stub]({YYYY-MM-DD-HHmm}-{stub}.md) | Title | YYYYMMDD      | Waiting on X    |",
  "Recently Completed":
    "| [stub]({YYYY-MM-DD-HHmm}-{stub}.md) | Title | YYYYMMDD  | What was achieved |",
  Archive: "| [stub]({YYYY-MM-DD-HHmm}-{stub}.md) | Title | YYYYMMDD | completed / abandoned |",
};

const sectionNameExact = (visible: string): string | null => {
  const match = /^##\s+(?:[^\p{L}\p{N}]+\s+)?(Active|Blocked|Recently Completed|Archive)\s*$/u.exec(
    visible,
  );
  return match?.[1] ?? null;
};

function templateExampleCandidates(content: string, pathRelative: string): DoctorRepairCandidate[] {
  const lines = content.split("\n");
  const sections = new Map<string, number>();
  for (const line of lines) {
    const name = sectionNameExact(line.trimEnd());
    if (name !== null) sections.set(name, (sections.get(name) ?? 0) + 1);
  }
  const candidates: DoctorRepairCandidate[] = [];
  let section: string | null = null;
  let offset = 0;
  for (const line of lines) {
    if (line.startsWith("## ")) section = sectionNameExact(line.trimEnd());
    if (section !== null && sections.get(section) === 1 && line === HISTORICAL_ROWS[section]) {
      const start = offset;
      const end = offset + line.length + 1;
      const preimage = sha256Hex(content);
      const postimage = sha256Hex(content.slice(0, start) + content.slice(end));
      candidates.push({
        id: candidateId("TEMPLATE_EXAMPLE_ROW", pathRelative, preimage, [{ start, end, text: "" }]),
        kind: "TEMPLATE_EXAMPLE_ROW",
        path: pathRelative,
        reason: `Remove exact historical placeholder row from ${section} without changing authored rows`,
        preimage,
        postimage,
        edits: [{ start, end, text: "" }],
      });
    }
    offset += line.length + 1;
  }
  return candidates;
}

function generatedIndexRowCandidates(
  content: string | null,
  pathRelative: string,
  _root: string,
  documents: readonly {
    readonly relativePath: string;
    readonly id: string | null;
    readonly title: string | null;
    readonly valid: boolean;
    readonly status: string | null;
    readonly created: string | null;
    readonly priority: string | null;
  }[],
): DoctorRepairCandidate[] {
  if (content === null) return [];
  if (pathRelative !== INDEX_RELATIVE_PATH && !pathRelative.endsWith(`/${INDEX_RELATIVE_PATH}`))
    return [];
  if (/^\s*(?:`{3,}|~{3,})/m.test(content)) return [];
  if (/<!--\s*[^>]*(?:start|end)\s*-->/.test(content)) return [];
  const headings = [...content.matchAll(/^##\s+(?:🟢\s+)?Active\s*\r?$/gm)];
  if (headings.length !== 1) return [];
  const heading = headings[0];
  if (heading?.index === undefined) return [];
  const start = heading.index + heading[0].length;
  const prefix = content.slice(0, heading.index);
  if (prefix.lastIndexOf("<!--") > prefix.lastIndexOf("-->")) return [];
  const following = content.slice(start);
  const boundary = following.search(/\n##\s/);
  const section = boundary < 0 ? following : following.slice(0, boundary);
  if (section.includes("<!--") || section.includes("-->")) return [];
  if ([...section.matchAll(/^\|\s*:?-{2,}/gm)].length !== 1) return [];
  const separator = /^\|(?:\s*:?-+:?\s*\|){6}\s*$/m.exec(section);
  if (!separator) return [];
  const separatorEnd = start + separator.index + separator[0].length;
  const insertion =
    start +
    separator.index +
    separator[0].length +
    (content.slice(separatorEnd).startsWith("\n") ? 1 : 0);
  const header =
    content
      .slice(start, start + separator.index)
      .trimEnd()
      .split(/\r?\n/)
      .at(-1)
      ?.trim() ?? "";
  if (
    header
      .split("|")
      .map((cell) => cell.trim())
      .filter(Boolean)
      .join("|") !== "File|Title|Created|Priority|Phase|Status Note"
  )
    return [];
  const links = [...content.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)].map((match) => match[1]);
  const directory = pathRelative.split("/").slice(0, -1).join("/");
  const rows: string[] = [];
  for (const document of documents) {
    if (!document.valid || document.status !== "active" || document.id === null) continue;
    if (document.created === null || document.title === null) continue;
    // A pipe/newline title would malform the generated row; leave such
    // records unrouted for manual repair instead (SUB-02).
    if (/[|\r\n]/.test(document.title)) continue;
    const documentDirectory = document.relativePath.split("/").slice(0, -1).join("/");
    if (documentDirectory !== directory) continue;
    const basename = document.relativePath.split("/").at(-1);
    if (basename === undefined) continue;
    if (links.some((target) => target === basename || target === `./${basename}`)) continue;
    const sameId = documents.filter((candidate) => candidate.id === document.id).length === 1;
    if (!sameId) continue;
    rows.push(
      `| [${document.id}](${basename}) | ${document.title} | ${document.created.slice(0, 10)} | ${document.priority} | — | — |`,
    );
  }
  if (rows.length === 0) return [];
  const edit = { start: insertion, end: insertion, text: `${rows.join("\n")}\n` };
  const preimage = sha256Hex(content);
  const postimage = sha256Hex(content.slice(0, insertion) + edit.text + content.slice(insertion));
  return [
    {
      id: candidateId("GENERATED_INDEX_ROW", pathRelative, preimage, [edit]),
      kind: "GENERATED_INDEX_ROW",
      path: pathRelative,
      reason: `Insert ${rows.length} missing Active row(s) for records of this directory`,
      preimage,
      postimage,
      edits: [edit],
    },
  ];
}

export function candidateId(
  kind: string,
  pathRelative: string,
  preimage: string,
  edits: readonly { start: number; end: number; text: string }[],
): string {
  return sha256Hex(
    `${kind}|${pathRelative}|${preimage}|${edits.map((edit) => `${edit.start}:${edit.end}:${edit.text}`).join(",")}`,
  );
}

export async function progressDoctor(
  config: ProgressFilesConfig,
  request: { readonly policy?: "strict" | "advisory"; readonly fix?: boolean } = {},
): Promise<DoctorReport> {
  const policy = request.policy ?? "strict";
  const scan = await scanProgressSource(config);
  const diagnostics: DoctorDiagnostic[] = [];
  const { documents } = scan;
  const { ambiguous } = markDuplicates([...documents]);
  for (const issue of scan.issues) {
    diagnostics.push({
      code: issue.code === "UNREADABLE_DIRECTORY" ? "INCOMPLETE_SCAN" : issue.code,
      path: issue.path,
      message: issue.message,
      severity: "error",
    });
  }
  for (const document of documents)
    for (const issue of document.issues)
      diagnostics.push({
        code: issue.code,
        path: document.relativePath,
        message: issue.message,
        severity: "error",
      });
  for (const id of ambiguous)
    diagnostics.push({
      code: "DUPLICATE_ID",
      path: [
        ...new Set(
          documents
            .filter((document) => document.id === id)
            .map((document) => document.relativePath),
        ),
      ].join(", "),
      message: `Duplicate progress id ${id}`,
      severity: "error",
    });
  // Routing diagnostics: missing index per directory, missing/ stale rows, MISSING_PHASE rows.
  const root = config.root;
  const indexMissing = new Set<string>();
  for (const directory of scan.directories) {
    try {
      const content = await readProgressFile(
        root,
        `${directory}/${INDEX_RELATIVE_PATH}`,
        config.projectRoot,
        config.maxFileBytes,
      ).catch((error: unknown) => {
        if (
          typeof error === "object" &&
          error !== null &&
          (error as { code?: unknown }).code === "ENOENT"
        )
          throw new IndexMissingSignal();
        throw error;
      });
      void content;
    } catch (error) {
      if (error instanceof IndexMissingSignal) indexMissing.add(directory);
      else throw error;
    }
  }
  for (const directory of indexMissing)
    diagnostics.push({
      code: "MISSING_INDEX",
      path: `${directory}/`,
      message: `No index.md routes this topic; records below it remain discoverable but unrouted.`,
      severity: "error",
    });
  // Candidate repair plan (read-only).
  const candidates: DoctorRepairCandidate[] = [];
  const indexFiles = new Set<string>([
    INDEX_RELATIVE_PATH,
    ...scan.directories.map((directory) => `${directory}/${INDEX_RELATIVE_PATH}`),
  ]);
  for (const candidatePath of indexFiles) {
    let content: string | null = null;
    try {
      content = await readProgressFile(
        root,
        candidatePath,
        config.projectRoot,
        config.maxFileBytes,
      );
    } catch {
      continue;
    }
    candidates.push(...templateExampleCandidates(content, candidatePath));
    candidates.push(...generatedIndexRowCandidates(content, candidatePath, root, documents));
  }
  // MISSING_PHASE detection on blocked rows.
  for (const candidatePath of indexFiles) {
    let content: string | null = null;
    try {
      content = await readProgressFile(
        root,
        candidatePath,
        config.projectRoot,
        config.maxFileBytes,
      );
    } catch {
      continue;
    }
    let section = "";
    for (const line of content.split(/\r?\n/)) {
      const name = sectionNameExact(line.trimEnd());
      if (name !== null) {
        section = name;
        continue;
      }
      if (
        section === "Blocked" &&
        line.startsWith("|") &&
        !line.includes(":---") &&
        !line.includes("<!--")
      ) {
        const cells = line
          .split("|")
          .slice(1, -1)
          .map((cell) => cell.trim());
        if (cells.length === 4 && cells[0]?.startsWith("["))
          diagnostics.push({
            code: "MISSING_PHASE",
            path: candidatePath,
            message: `Blocked row for ${cells[0]} has no recoverable saved phase.`,
            severity: "error",
          });
      }
    }
  }
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  if (policy === "advisory") {
    for (let index = 0; index < diagnostics.length; index += 1) {
      const diagnostic = diagnostics[index];
      if (diagnostic !== undefined) diagnostics[index] = { ...diagnostic, severity: "warning" };
    }
  }
  const fixOutcome = request.fix === true ? await fixCandidates(config, candidates) : undefined;
  return {
    schema: "progress-files-doctor/v1",
    policy,
    scanComplete: scan.complete,
    complete: scan.complete && errors.length === 0,
    diagnostics,
    records: documents.length,
    indexes: indexFiles.size,
    candidates: fixOutcome?.remaining ?? candidates,
    ...(fixOutcome === undefined ? {} : { fix: fixOutcome }),
  };
}

class IndexMissingSignal extends Error {
  constructor() {
    super("missing index");
    this.name = "IndexMissingSignal";
  }
}

async function fixCandidates(
  config: ProgressFilesConfig,
  candidates: readonly DoctorRepairCandidate[],
): Promise<RepairApplyResult> {
  if (candidates.length === 0) return { schema: "progress-files-repair-result/v1", results: [] };
  return progressRepairApply(config, { select: candidates.map((candidate) => candidate.id) });
}

export async function progressRepairPreview(config: ProgressFilesConfig): Promise<{
  readonly schema: "progress-files-repair-plan/v1";
  readonly candidates: readonly DoctorRepairCandidate[];
  readonly preimage: string;
}> {
  const scan = await scanProgressSource(config);
  const candidates: DoctorRepairCandidate[] = [];
  const root = config.root;
  const indexFiles = new Set<string>([
    INDEX_RELATIVE_PATH,
    ...scan.directories.map((directory) => `${directory}/${INDEX_RELATIVE_PATH}`),
  ]);
  for (const candidatePath of indexFiles) {
    let content: string | null = null;
    try {
      content = await readProgressFile(
        root,
        candidatePath,
        config.projectRoot,
        config.maxFileBytes,
      );
    } catch {
      continue;
    }
    candidates.push(...templateExampleCandidates(content, candidatePath));
    candidates.push(...generatedIndexRowCandidates(content, candidatePath, root, scan.documents));
  }
  const preimage = sha256Hex(
    candidates
      .map((candidate) => candidate.preimage)
      .sort()
      .join(",") || "empty",
  );
  return { schema: "progress-files-repair-plan/v1", candidates, preimage };
}

export interface RepairApplyResult {
  readonly schema: "progress-files-repair-result/v1";
  readonly results: readonly {
    readonly id: string;
    readonly path: string;
    readonly state: "applied" | "already-applied" | "failed";
    readonly reason?: string;
    readonly guidance?: string;
  }[];
  readonly remaining?: readonly DoctorRepairCandidate[];
  /** True when a stale preimage failed: ids embed the old preimage, so a fresh preview is required (SUB-09). */
  readonly rePreviewRequired?: boolean;
}

export async function progressRepairApply(
  config: ProgressFilesConfig,
  request: { readonly select: readonly string[] },
): Promise<RepairApplyResult> {
  for (const selected of request.select)
    if (!/^[a-f0-9]{64}$/.test(selected))
      throw new FrameworkError("INVALID_INPUT", "select must list distinct 64-hex candidate ids.");
  if (new Set(request.select).size !== request.select.length)
    throw new FrameworkError("INVALID_INPUT", "select must list distinct candidate ids.");
  const observed = await progressRepairPreview(config);
  await assertIndependentStorageRoutes(
    config.projectRoot,
    observed.candidates
      .filter(({ id }) => request.select.includes(id))
      .map((candidate) => path.join(config.root, candidate.path)),
    config.vaultAdmission,
  );
  const lock = await acquireMutationLock(
    config.root,
    undefined,
    config.projectRoot,
    config.vaultAdmission,
  );
  let primaryError: unknown;
  try {
    // The plan is always re-derived from the current source. A caller may select
    // which candidates to apply, never what they contain. Candidates that were
    // applied earlier are gone from the derived plan; absence is reported as
    // CANDIDATE_NOT_FOUND (an applied repair leaves no work to redo).
    const plan = await progressRepairPreview(config);
    const byId = new Map(plan.candidates.map((candidate) => [candidate.id, candidate]));
    const results: RepairApplyResult["results"][number][] = [];
    for (const selected of request.select) {
      const candidate = byId.get(selected);
      if (candidate === undefined)
        results.push({ id: selected, path: "", state: "failed", reason: "CANDIDATE_NOT_FOUND" });
      else results.push(await applyCandidate(config, candidate, lock.verify));
    }
    const rePreviewRequired = results.some((result) => result.reason === "PREIMAGE_CHANGED");
    return {
      schema: "progress-files-repair-result/v1",
      results,
      remaining: plan.candidates.filter((candidate) => !request.select.includes(candidate.id)),
      ...(rePreviewRequired ? { rePreviewRequired: true } : {}),
    };
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    await releaseMutationLock(lock, primaryError);
  }
}

async function applyCandidate(
  config: ProgressFilesConfig,
  candidate: DoctorRepairCandidate,
  guard: StorageMutationGuard,
): Promise<RepairApplyResult["results"][number]> {
  const absolute = path.join(config.root, candidate.path);
  let bytes: Buffer;
  try {
    bytes = (
      await confinedRead(config.root, candidate.path, config.maxFileBytes, config.projectRoot)
    ).bytes;
  } catch (error) {
    return {
      id: candidate.id,
      path: candidate.path,
      state: "failed",
      reason: `CANNOT_READ: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  const checksum = sha256Hex(bytes);
  const applyEdits = (content: string): string => {
    const ordered = [...candidate.edits].sort((left, right) => right.start - left.start);
    let next = content;
    for (const edit of ordered) next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
    return next;
  };
  if (checksum === candidate.preimage) {
    await writeFileAtomic(
      absolute,
      applyEdits(bytes.toString("utf8")),
      config.projectRoot,
      candidate.preimage,
      config.maxFileBytes,
      guard,
    );
    return { id: candidate.id, path: candidate.path, state: "applied" };
  }
  if (candidate.postimage.length > 0 && checksum === candidate.postimage)
    return { id: candidate.id, path: candidate.path, state: "already-applied" };
  return {
    id: candidate.id,
    path: candidate.path,
    state: "failed",
    reason: "PREIMAGE_CHANGED",
    guidance:
      "The file changed since preview and this candidate id embeds the old preimage; run progress_files_repair_preview again and select the fresh candidates.",
  };
}
