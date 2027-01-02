import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rmdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { stringify as stringifyYaml } from "yaml";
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
import type { MemoryFilesConfig } from "./config.ts";
import { confinedMkdir, confinedRead } from "./confined.ts";
import {
  markDuplicates,
  parseMemoryDocument,
  type ScanIssue,
  safeRelativePath,
  scanMemorySource,
  sha256Hex,
} from "./records.ts";

export const INDEX_RELATIVE_PATH = "index.md";

export const MEMORY_CATEGORIES = [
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
] as const;

const _MEMORY_CATEGORY_SET = new Set<string>(MEMORY_CATEGORIES);

const INDEX_TEMPLATE = `---
project_memory_schema: 1
last_groomed: null
---

# Project Memory

> Durable project-specific knowledge. Read this map, then open only relevant
> folder indexes and entries. Missing indexes never hide entry files. Only valid
> active entries are current guidance. This is not a task log.

## Category Map

Conceptual knowledge flow only. Stored relations use the eight metadata fields;
inverse navigation and lifecycle changes aren't automatic.

\`\`\`mermaid
flowchart LR
  INV[Investigations] -->|resolved into| LES[Lessons]
  INV -->|choice made| DEC[Decisions]
  LES -->|generalized into| APP[Approaches]
  LES -->|hard invariant| RUL[Rules]
  DEC -->|establishes| RUL
  DEC -->|changes| ARC[Architecture]
  DEC -->|changes| INT[Interfaces]
  DOM[Domain] -->|shapes| ARC
  ARC -->|defines boundaries for| INT
  ENV[Environment] -->|constrains| APP
  ENV -->|constrains| OPS[Operations]
  SEC[Security] -->|constrains| ARC
  SEC -->|constrains| INT
  TST[Testing] -->|validates| RUL
  TST -->|validates| INT
  APP -->|implemented as| OPS
\`\`\`

## Read Routing

| Task signal | Read first |
|---|---|
| Code/config change | Rules, Architecture, Lessons |
| Design/restructure | Domain, Decisions, Architecture, Interfaces, Security |
| Debug/build failure | Lessons, Environment, Approaches, Testing |
| API/protocol work | Interfaces, Architecture, Decisions, Security |
| Deploy/recover/release | Operations, Environment, Security, Lessons |
| Open question | Investigations and related evidence |

## Category Indexes

| Category | Purpose | Index |
|---|---|---|
| Lessons | Observed non-obvious learnings | [lessons](lessons/index.md) |
| Approaches | Reusable methods and patterns | [approaches](approaches/index.md) |
| Rules | Active obligations and prohibitions | [rules](rules/index.md) |
| Architecture | Current components, boundaries, and flows | [architecture](architecture/index.md) |
| Decisions | Rationale and alternatives | [decisions](decisions/index.md) |
| Interfaces | Exact boundary contracts | [interfaces](interfaces/index.md) |
| Domain | Project concepts and invariants | [domain](domain/index.md) |
| Environment | Runtime/toolchain/platform facts | [environment](environment/index.md) |
| Operations | Run, deploy, diagnose, recover | [operations](operations/index.md) |
| Testing | Test strategy, fixtures, commands, gaps | [testing](testing/index.md) |
| Security | Assets, threats, trust boundaries, controls | [security](security/index.md) |
| Investigations | Time-bounded uncertainty and evidence | [investigations](investigations/index.md) |

## Folder Navigation

<!-- project-memory:entries:start -->
_No entries yet._
<!-- project-memory:entries:end -->

## Recent Changes

<!-- project-memory:recent:start -->
_No entries yet._
<!-- project-memory:recent:end -->

## Maintenance

- Last groomed: never
- Run a grooming pass when a category exceeds roughly 20 active entries.
`;

const MUTATION_LOCK_DIRECTORY = ".locks";
const MUTATION_LOCK_NAME = "memory-refresh.lock";

export interface MemoryLock {
  readonly path: string;
  readonly projectRoot: string;
  readonly token: string;
  readonly verify: StorageMutationGuard;
  /** Directory identity captured at acquire; gates removal when owner.json is missing (SUB-03). */
  readonly dev?: bigint;
  readonly ino?: bigint;
  readonly btime?: bigint;
}

export const timestampMinute = (now: Date): string => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
};

export const isMissing = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return code === "ENOENT" || code === "ENOTDIR";
};

export async function acquireMutationLock(
  root: string,
  signal?: AbortSignal,
  projectRoot = root,
  selection?: MemoryFilesConfig["vaultAdmission"],
): Promise<MemoryLock> {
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
      if (
        typeof error === "object" &&
        error !== null &&
        (error as { code?: unknown }).code === "EEXIST"
      ) {
        if (attempt >= 100)
          throw new FrameworkError(
            "BUSY",
            `The memory mutation lock is held by another writer: ${lockPath}`,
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
  lock: MemoryLock,
  primaryError?: unknown,
  saved?: Readonly<Record<string, unknown>>,
): Promise<void> {
  let failure: unknown;
  try {
    const ownerPath = path.join(lock.path, "owner.json");
    const owner = await readFile(ownerPath, "utf8").catch((error: unknown) => {
      if (isMissing(error)) return undefined;
      throw error;
    });
    if (owner !== undefined) {
      const parsed = JSON.parse(owner) as { pid?: number; token?: string };
      if (parsed.token !== lock.token) return;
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
        if (isMissing(error)) mayRemove = false;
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

// ---------- atomic writes ----------

export const writeFileAtomic = writeStorageFileAtomic;

export async function readMemoryFile(
  root: string,
  relative: string,
  projectRoot = root,
  maxFileBytes = 5_000_000,
): Promise<string> {
  return (
    await confinedRead(root, safeRelativePath(relative), maxFileBytes, projectRoot)
  ).bytes.toString("utf8");
}

// ---------- operations ----------

const CATEGORY_SET = new Set<string>(MEMORY_CATEGORIES);

export const isKnownCategory = (value: string): value is (typeof MEMORY_CATEGORIES)[number] =>
  CATEGORY_SET.has(value);

export async function memoryStart(
  config: MemoryFilesConfig,
): Promise<{ readonly created: boolean; readonly root: string; readonly indexCreated: boolean }> {
  const root = config.root;
  await assertIndependentStorageRoutes(
    config.projectRoot,
    [
      root,
      path.join(root, INDEX_RELATIVE_PATH),
      path.join(root, MUTATION_LOCK_DIRECTORY),
      ...MEMORY_CATEGORIES.map((category) => path.join(root, category, INDEX_RELATIVE_PATH)),
    ],
    config.vaultAdmission,
  );
  await confinedMkdir(
    config.projectRoot,
    path.relative(config.projectRoot, root).split(path.sep).filter(Boolean),
    config.projectRoot,
  );
  const binding = new StorageDirectoryBinding(root, config.projectRoot);
  const verify: StorageMutationGuard = async (target) => {
    if (target)
      await assertIndependentStorageRoutes(config.projectRoot, [target], config.vaultAdmission);
    await binding.verify();
  };
  await confinedMkdir(root, [MUTATION_LOCK_DIRECTORY], config.projectRoot);
  const rootIndexPath = path.join(root, INDEX_RELATIVE_PATH);
  try {
    const stats = await lstat(await resolveStoragePath(rootIndexPath, config.projectRoot));
    if (stats.isSymbolicLink() || !stats.isFile())
      throw new FrameworkError("UNSAFE_PATH", "The root index must be a regular file.");
    // Create only missing category indexes and folders.
    for (const category of MEMORY_CATEGORIES) {
      const categoryDirectory = path.join(root, category);
      await confinedMkdir(root, category.split("/"), config.projectRoot);
      const categoryIndexPath = path.join(categoryDirectory, INDEX_RELATIVE_PATH);
      try {
        const indexStats = await lstat(
          await resolveStoragePath(categoryIndexPath, config.projectRoot),
        );
        if (indexStats.isSymbolicLink() || !indexStats.isFile())
          throw new FrameworkError("UNSAFE_PATH", `${category}/index.md must be a regular file.`);
      } catch (error) {
        if (!isMissing(error)) throw error;
        await writeFileAtomic(
          categoryIndexPath,
          categoryIndexTemplate(category),
          config.projectRoot,
          null,
          config.maxFileBytes,
          verify,
        );
      }
    }
    return { created: false, root, indexCreated: false };
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  await writeFileAtomic(
    rootIndexPath,
    INDEX_TEMPLATE,
    config.projectRoot,
    null,
    config.maxFileBytes,
    verify,
  );
  for (const category of MEMORY_CATEGORIES) {
    const categoryDirectory = path.join(root, category);
    await confinedMkdir(root, category.split("/"), config.projectRoot);
    const categoryIndexPath = path.join(categoryDirectory, INDEX_RELATIVE_PATH);
    try {
      const indexStats = await lstat(
        await resolveStoragePath(categoryIndexPath, config.projectRoot),
      );
      if (indexStats.isSymbolicLink() || !indexStats.isFile())
        throw new FrameworkError("UNSAFE_PATH", `${category}/index.md must be a regular file.`);
    } catch (error) {
      if (!isMissing(error)) throw error;
      await writeFileAtomic(
        categoryIndexPath,
        categoryIndexTemplate(category),
        config.projectRoot,
        null,
        config.maxFileBytes,
        verify,
      );
    }
  }
  return { created: true, root, indexCreated: true };
}

const categoryIndexTemplate = (category: string): string =>
  `# ${labelOf(category)}

> ${categoryPurpose(category)}

This index owns immediate entries and child-folder routes, not all descendants.
Only valid active entries are current guidance; invalid entries remain inspectable.
Generated blocks are repairable routing maps.

## Relationship Map

<!-- project-memory:graph:start -->
_No relationships recorded._
<!-- project-memory:graph:end -->

## Entries and Child Folders

<!-- project-memory:entries:start -->
_No entries yet._
<!-- project-memory:entries:end -->

## Grooming Notes

- Review after about 3 months and after each use, failure, or topology change.
- Preserve superseded and obsolete entries in the generated list.
- Add manual notes only when they improve routing or explain a migration.
`;

// Topic-folder indexes get a minimal folder-local template: the root
// template's category links are relative to the memory root and would
// resolve incorrectly from a nested folder (SUB-03).
const topicIndexTemplate = (relativeDirectory: string): string => `---
project_memory_schema: 1
last_groomed: null
---

# ${relativeDirectory}

> Topic folder index. This folder owns its immediate entries only.

## Entries

<!-- project-memory:entries:start -->
_No entries yet._
<!-- project-memory:entries:end -->
`;

const labelOf = (category: string): string =>
  category.replace(
    /(^|-)([a-z])/g,
    (_, sep: string, letter: string) => `${sep === "" ? "" : " "}${letter.toUpperCase()}`,
  );

const categoryPurpose = (category: string): string =>
  ({
    lessons: "Observed, non-obvious learnings.",
    approaches: "Reusable methods and patterns.",
    rules: "Active obligations and prohibitions.",
    architecture: "Current components, boundaries, and flows.",
    decisions: "Rationale, alternatives, and consequences.",
    interfaces: "APIs, protocols, schemas, events, CLIs, and file contracts.",
    domain: "Project concepts, terminology, and invariants.",
    environment: "Runtime, toolchain, platform, and version facts.",
    operations: "Executable run, deploy, diagnose, and recovery procedures.",
    testing: "Test strategy, fixtures, commands, and known gaps.",
    security: "Assets, trust boundaries, threats, and controls.",
    investigations: "Time-bounded uncertainty, evidence, and experiments.",
  })[category] ?? "";

async function ensureMemoryTopicIndex(
  config: MemoryFilesConfig,
  relativeDirectory: string,
  guard: StorageMutationGuard,
): Promise<void> {
  const relative = `${relativeDirectory}/${INDEX_RELATIVE_PATH}`;
  try {
    await lstat(path.resolve(config.root, relative));
    return;
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  await writeFileAtomic(
    path.resolve(config.root, relative),
    topicIndexTemplate(relativeDirectory),
    config.projectRoot,
    null,
    config.maxFileBytes,
    guard,
  );
}

export interface MemoryCreateRequest {
  readonly path: string;
  readonly title: string;
  readonly summary: string;
  readonly category?: string;
  readonly status?: "draft" | "active" | "superseded" | "obsolete";
  readonly scope?: readonly string[];
  readonly tags?: readonly string[];
  readonly confidence?: "low" | "medium" | "high" | "verified";
  readonly reviewAfter?: string;
  readonly relations?: Readonly<Record<string, readonly string[]>>;
}

export async function memoryCreate(
  config: MemoryFilesConfig,
  request: MemoryCreateRequest,
): Promise<{
  readonly id: string;
  readonly path: string;
  readonly routing: MemoryIndexRefreshReceipt;
}> {
  const categoryPart = request.category?.trim().toLowerCase();
  const requestedPath = safeRelativePath(request.path);
  const target = hasMarkdownSuffix(requestedPath) ? requestedPath : `${requestedPath}.md`;
  const parts = target.split("/");
  const category = categoryPart ?? parts.find((part) => isKnownCategory(part));
  if (category === undefined || !isKnownCategory(category))
    throw new FrameworkError(
      "INVALID_INPUT",
      `The path must carry exactly one known category segment (${MEMORY_CATEGORIES.join(", ")}).`,
    );
  const categoryCount = parts.filter((part) => isKnownCategory(part)).length;
  if (categoryCount !== 1)
    throw new FrameworkError(
      "INVALID_INPUT",
      "The path must carry exactly one known category segment.",
    );
  if (!parts.includes(category))
    throw new FrameworkError("INVALID_INPUT", "category must match the category in the path.");
  if (parts.at(-1)?.toLowerCase() === "index.md")
    throw new FrameworkError(
      "INVALID_INPUT",
      "Record paths are reserved for routing indexes (any case spelling of index.md); choose another record name.",
    );
  if (typeof request.title !== "string" || request.title.trim().length === 0)
    throw new FrameworkError("INVALID_INPUT", "title must be a non-empty string.");
  if (/[\r\n]/.test(request.title))
    throw new FrameworkError("INVALID_INPUT", "title must be a single-line string.");
  if (typeof request.summary !== "string" || request.summary.trim().length === 0)
    throw new FrameworkError("INVALID_INPUT", "summary must be a non-empty string.");
  if (request.summary.length > 1000)
    throw new FrameworkError("INVALID_INPUT", "summary must be at most 1000 characters.");
  for (const value of [...(request.scope ?? []), ...(request.tags ?? [])]) {
    if (
      typeof value !== "string" ||
      value.trim().length === 0 ||
      value.includes("\n") ||
      value.includes("\r")
    )
      throw new FrameworkError("INVALID_INPUT", "scope and tags must be single-line strings.");
  }
  const relations = createRelations(request.relations ?? {});
  const now = new Date();
  const timestamp = now.toISOString();
  const id = `PM-${category.toUpperCase()}-${randomUUID()}`;
  await assertIndependentStorageRoutes(
    config.projectRoot,
    [
      path.join(config.root, ...parts),
      ...parts
        .slice(0, -1)
        .map((_, index) =>
          path.join(config.root, ...parts.slice(0, index + 1), INDEX_RELATIVE_PATH),
        ),
    ],
    config.vaultAdmission,
  );
  await assertMemoryRoutingEffects(config);
  await memoryStart(config);
  const lock = await acquireMutationLock(
    config.root,
    undefined,
    config.projectRoot,
    config.vaultAdmission,
  );
  let primaryError: unknown;
  let savedPath: string | undefined;
  try {
    const relative = `${parts.join("/")}`;
    const absolute = path.resolve(config.root, relative);
    for (const candidate of new Set([requestedPath, relative])) {
      try {
        await lstat(path.resolve(config.root, candidate));
        throw new FrameworkError("COLLISION", `An entry already exists at ${candidate}.`);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    await confinedMkdir(config.root, parts.slice(0, -1), config.projectRoot);
    // Routing refresh expects an index in every scanned directory; create
    // missing topic indexes now (under the mutation lock) for new folders.
    let topicPrefix = "";
    for (const segment of parts.slice(0, -1)) {
      topicPrefix = topicPrefix === "" ? segment : `${topicPrefix}/${segment}`;
      await ensureMemoryTopicIndex(config, topicPrefix, lock.verify);
    }
    // One YAML encoder preserves empty arrays and literal strings in every authored field.
    const frontmatter = stringifyYaml(
      {
        id,
        title: request.title.trim(),
        category,
        status: request.status ?? "draft",
        created: timestamp,
        updated: timestamp,
        summary: request.summary.trim(),
        scope: [...(request.scope ?? [])],
        tags: [...(request.tags ?? [])],
        confidence: request.confidence ?? "medium",
        ...(request.reviewAfter === undefined ? {} : { review_after: request.reviewAfter }),
        ...relations,
      },
      { defaultStringType: "QUOTE_DOUBLE", defaultKeyType: "PLAIN", lineWidth: 0 },
    );
    try {
      await writeFileAtomic(
        absolute,
        `---\n${frontmatter}---\n\n# ${request.title.trim()}\n\n${request.summary.trim()}\n`,
        config.projectRoot,
        null,
        config.maxFileBytes,
        lock.verify,
      );
    } catch (error) {
      if (error instanceof FrameworkError && error.details.published === true)
        throw new FrameworkError(
          "PUBLISH_UNCONFIRMED",
          `Memory record ${relative} (${id}) was published but durability is unconfirmed. Do not recreate it; read the current record and run memory_files_refresh to reconcile.`,
          { id, path: relative, recordSaved: true },
          { cause: error },
        );
      throw error;
    }
    savedPath = relative;
    let routing: MemoryIndexRefreshReceipt;
    try {
      routing = await refreshMemoryRouting(config, lock.verify, "throw");
    } catch (error) {
      throw new FrameworkError(
        "ROUTING_REFRESH_FAILED",
        `Memory record ${relative} (${id}) was saved, but routing refresh failed. Do not recreate it; repair the routing index and run memory_files_refresh.`,
        { id, path: relative, recordSaved: true },
        { cause: error },
      );
    }
    return { id, path: relative, routing };
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    await releaseMutationLock(lock, primaryError, {
      id,
      path: savedPath,
      recordSaved: savedPath !== undefined,
    });
  }
}

const createRelations = (
  relations: Readonly<Record<string, readonly string[]>>,
): Record<string, string[]> => {
  const keys = [
    "builds_on",
    "supersedes",
    "contradicts",
    "related_to",
    "implements",
    "constrains",
    "motivated_by",
    "validated_by",
  ];
  const result: Record<string, string[]> = Object.fromEntries(keys.map((key) => [key, []]));
  for (const [key, values] of Object.entries(relations)) {
    const canonical = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    if (!keys.includes(canonical))
      throw new FrameworkError("INVALID_INPUT", `Unknown memory relation: ${key}.`);
    if (
      !Array.isArray(values) ||
      values.some((value) => typeof value !== "string" || !value.trim() || /[\r\n]/.test(value))
    )
      throw new FrameworkError(
        "INVALID_INPUT",
        "Memory relations must contain single-line strings.",
      );
    result[canonical] = [...new Set([...(result[canonical] ?? []), ...values])];
  }
  return result;
};

export type MemoryStatus = "draft" | "active" | "superseded" | "obsolete";
const ALLOWED_TRANSITIONS = new Map<string, readonly string[]>([
  ["draft", ["active", "superseded", "obsolete"]],
  ["active", ["superseded", "obsolete"]],
  ["superseded", ["obsolete"]],
  ["obsolete", []],
]);

export async function memoryTransition(
  config: MemoryFilesConfig,
  request: {
    readonly id: string;
    readonly to: MemoryStatus;
    readonly expectedChecksum: string;
    readonly note?: string;
    readonly now?: Date;
  },
): Promise<{
  readonly state: "transitioned";
  readonly id: string;
  readonly updated: string;
  readonly routing: MemoryIndexRefreshReceipt;
}> {
  const now = request.now ?? new Date();
  if (!/^[A-Za-z0-9-]{1,128}$/.test(request.id))
    throw new FrameworkError("INVALID_INPUT", "The memory id is not safe.");
  if (!request.id.startsWith("PM-"))
    throw new FrameworkError("INVALID_INPUT", "Only PM-* identifiers can be transitioned.");
  if (!ALLOWED_TRANSITIONS.has(request.to))
    throw new FrameworkError(
      "INVALID_INPUT",
      "status must be draft, active, superseded, or obsolete.",
    );
  const timestamp = now.toISOString();
  const observation = await scanMemorySource(config);
  await assertIndependentStorageRoutes(
    config.projectRoot,
    observation.documents
      .filter(({ id }) => id === request.id)
      .map(({ relativePath }) => path.join(config.root, relativePath)),
    config.vaultAdmission,
  );
  await assertMemoryRoutingEffects(config, observation);
  const lock = await acquireMutationLock(
    config.root,
    undefined,
    config.projectRoot,
    config.vaultAdmission,
  );
  let primaryError: unknown;
  let savedPath: string | undefined;
  try {
    const scan = await scanMemorySource(config);
    if (!scan.complete)
      throw new FrameworkError("INCOMPLETE_SCAN", "Discovery is incomplete.", {
        issues: scan.issues,
      });
    const matches = scan.documents.filter((document) => document.id === request.id);
    if (matches.length === 0)
      throw new FrameworkError("NOT_FOUND", `Unknown memory id: ${request.id}.`);
    if (matches.length > 1)
      throw new FrameworkError("AMBIGUOUS_ID", `Ambiguous memory id: ${request.id}.`, {
        matches: matches.map((match) => match.relativePath),
      });
    const entry = matches[0];
    if (entry === undefined)
      throw new FrameworkError("NOT_FOUND", `Unknown memory id: ${request.id}.`);
    if (entry.checksum !== request.expectedChecksum)
      throw new FrameworkError(
        "STALE_STATE",
        "The entry no longer matches the supplied checksum; re-read before transitioning.",
        { expected: request.expectedChecksum, actual: entry.checksum },
      );
    if (!entry.valid || entry.id === null)
      throw new FrameworkError("INVALID_METADATA", "Entry must be valid before transitioning.");
    if (entry.status === null)
      throw new FrameworkError(
        "INVALID_METADATA",
        "The entry requires a recognized lifecycle status before transitioning.",
      );
    const allowed = ALLOWED_TRANSITIONS.get(entry.status) ?? [];
    if (!allowed.includes(request.to))
      throw new FrameworkError(
        "INVALID_TRANSITION",
        `Forbidden transition: ${entry.status} -> ${request.to}.`,
      );
    const { bytes } = await confinedRead(
      config.root,
      entry.relativePath,
      config.maxFileBytes,
      config.projectRoot,
    );
    if (sha256Hex(bytes) !== request.expectedChecksum)
      throw new FrameworkError(
        "STALE_STATE",
        "The entry changed since discovery; re-read before transitioning.",
      );
    const frontmatter = lifecycleFrontmatter(decodeLifecycleRecord(bytes));
    const candidate =
      updateLifecycleFrontmatter(frontmatter, { status: request.to, updated: timestamp }) +
      frontmatter.body;
    const parsed = parseMemoryDocument(Buffer.from(candidate));
    if (
      !parsed.valid ||
      parsed.id !== entry.id ||
      parsed.status !== request.to ||
      parsed.updated !== timestamp
    )
      throw new FrameworkError(
        "INVALID_METADATA",
        "The edited frontmatter did not persist the requested memory status and timestamp.",
      );
    const absolute = path.resolve(config.root, entry.relativePath);
    await writeFileAtomic(
      absolute,
      candidate,
      config.projectRoot,
      request.expectedChecksum,
      config.maxFileBytes,
      lock.verify,
    );
    savedPath = entry.relativePath;
    let routing: MemoryIndexRefreshReceipt;
    try {
      routing = await refreshMemoryRouting(config, lock.verify, "throw");
    } catch (error) {
      throw new FrameworkError(
        "ROUTING_REFRESH_FAILED",
        `Memory record ${request.id} was saved with status ${request.to}, but routing refresh failed. Do not repeat the transition; repair the routing index and run memory_files_refresh.`,
        { id: request.id, path: entry.relativePath, recordSaved: true },
        { cause: error },
      );
    }
    return { state: "transitioned", id: request.id, updated: timestamp, routing };
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    await releaseMutationLock(lock, primaryError, {
      id: request.id,
      path: savedPath,
      recordSaved: savedPath !== undefined,
    });
  }
}

// ---------- refresh ----------

export interface RefreshReport {
  readonly refreshed: readonly string[];
  readonly issues: readonly { readonly path: string; readonly message: string }[];
}

const singleLineCell = (value: string): string => value.replace(/\r\n|\r|\n/g, " ").trim();

// Context-specific escaping for generated routing blocks: table cells,
// link labels, link destinations, and code spans each need their own
// encoding so authored text cannot malform the generated index.
const tableCell = (value: string): string =>
  singleLineCell(value).replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

const linkLabel = (value: string): string =>
  singleLineCell(value).replace(/\\/g, "\\\\").replace(/\[/g, "\\[").replace(/\]/g, "\\]");

const tableLinkLabel = (value: string): string => linkLabel(value).replace(/\|/g, "\\|");

const codeSpanWith = (value: string, escapePipe: boolean): string => {
  const clean = escapePipe ? singleLineCell(value).replace(/\|/g, "\\|") : singleLineCell(value);
  const longest = clean.match(/`+/g)?.reduce((max, run) => Math.max(max, run.length), 0) ?? 0;
  const fence = "`".repeat(longest + 1);
  return clean.startsWith("`") || clean.endsWith("`")
    ? `${fence} ${clean} ${fence}`
    : `${fence}${clean}${fence}`;
};

// Table cells must escape pipes; list items must not (SUB-07).
const codeSpan = (value: string): string => codeSpanWith(value, true);
const listCodeSpan = (value: string): string => codeSpanWith(value, false);

const linkDestination = (value: string): string =>
  value
    .split("/")
    .map((segment) => encodeURIComponent(segment).replace(/\(/g, "%28").replace(/\)/g, "%29"))
    .join("/");

export const renderRecentEntries = (
  documents: readonly {
    readonly relativePath: string;
    readonly title: string | null;
    readonly summary: string | null;
    readonly category: string | null;
    readonly status: string | null;
    readonly valid: boolean;
    readonly updated: string | null;
    readonly tags: readonly string[];
  }[],
): string => {
  const valid = documents.filter(
    (document) => document.valid && document.status === "active" && document.title !== null,
  );
  valid.sort((left, right) => {
    const leftDate = left.updated ?? "";
    const rightDate = right.updated ?? "";
    return rightDate.localeCompare(leftDate);
  });
  const top = valid.slice(0, 12);
  if (top.length === 0) return "_No entries yet._";
  return top
    .map((document, index) => {
      const tags =
        document.tags.length === 0 ? "" : ` | ${document.tags.map(listCodeSpan).join(" ")}`;
      const updated = document.updated ?? "";
      const summary = document.summary ?? "";
      const number = String(index + 1).padStart(2, "0");
      void number;
      return `- [${linkLabel(document.title ?? "")}](${linkDestination(document.relativePath)}) — ${singleLineCell(summary)} | ${listCodeSpan(String(document.category))} | ${listCodeSpan(String(document.status))} | ${listCodeSpan(String(document.valid))} | ${updated}${tags}`;
    })
    .join("\n");
};

export const renderFolderEntries = (
  documents: readonly {
    readonly relativePath: string;
    readonly title: string | null;
    readonly summary: string | null;
    readonly category: string | null;
    readonly status: string | null;
    readonly scope: readonly string[];
    readonly tags: readonly string[];
    readonly updated: string | null;
    readonly valid: boolean;
  }[],
  dirOfIndex: string,
): string => {
  const dirname = dirOfIndex;
  const files = [...documents].filter((document) => {
    const parent = document.relativePath.split("/").slice(0, -1).join("/");
    return parent === dirname;
  });
  const valid = [...files].filter((document) => document.valid && document.title !== null);
  valid.sort((left, right) => (right.updated ?? "").localeCompare(left.updated ?? ""));
  if (valid.length === 0) return "_No entries yet._";
  const scopeCell = (value: readonly string[]): string =>
    value.length === 0 ? "—" : value.map(codeSpan).join("<br>");
  const tagsCell = (value: readonly string[]): string =>
    value.length === 0 ? "—" : value.map(codeSpan).join(" ");
  const rowCell = tableCell;
  const active = valid.filter((document) => document.status === "active").length;
  const directoryName = dirOfIndex.split("/").at(-1) ?? "entries";
  void directoryName;
  return [
    "## Entries",
    "",
    `Active entries: ${active}`,
    "",
    "| Entry | Summary | Category | Status | Topics | Scope | Tags | Updated |",
    "|---|---|---|---|---|---|---|---|",
    ...valid.map(
      (document) =>
        `| [${tableLinkLabel(document.title ?? "")}](${linkDestination(document.relativePath.split("/").at(-1) ?? "")}) | ${rowCell(document.summary ?? "")} | ${codeSpan(String(document.category))} | ${document.status === null ? "—" : codeSpan(document.status)} | — | ${scopeCell(document.scope)} | ${tagsCell(document.tags)} | ${document.updated?.slice(0, 10) ?? ""} |`,
    ),
  ].join("\n");
};

export const replaceMarkedBlock = (content: string, marker: string, replacement: string): string =>
  replaceMaintainedBlock(content, marker, replacement) ?? content;

function replaceMaintainedBlock(
  content: string,
  marker: string,
  replacement: string,
): string | undefined {
  const start = `<!-- project-memory:${marker}:start -->`;
  const end = `<!-- project-memory:${marker}:end -->`;
  // Only structural marker lines count (SUB-07): the marker text inside
  // authored titles/summaries on a longer line must not make the next
  // refresh reject the index this code generated.
  let startLineEnd = -1;
  let endIndex = -1;
  let startCount = 0;
  let endCount = 0;
  let offset = 0;
  for (const line of content.split("\n")) {
    const raw = line.endsWith("\r") ? line.slice(0, -1) : line;
    const trimmed = raw.trim();
    if (trimmed === start) {
      startCount += 1;
      startLineEnd = offset + raw.length;
    } else if (trimmed === end) {
      endCount += 1;
      endIndex = offset;
    }
    offset += line.length + 1;
  }
  if (
    startCount !== 1 ||
    endCount !== 1 ||
    endIndex < 0 ||
    startLineEnd < 0 ||
    endIndex < startLineEnd
  )
    return undefined;
  const ending = content.startsWith("\r\n", startLineEnd) ? "\r\n" : "\n";
  return `${content.slice(0, startLineEnd)}${ending}${replacement.replaceAll("\n", ending)}${ending}${content.slice(endIndex)}`;
}

const expectedIndexPaths = (directories: readonly string[]): readonly string[] => [
  INDEX_RELATIVE_PATH,
  ...directories.map((dir) => `${dir}/${INDEX_RELATIVE_PATH}`),
];

export interface MemoryIndexRefreshReceipt {
  /** True only when acquisition was complete and every expected route was reconciled. */
  readonly complete: boolean;
  readonly scanComplete: boolean;
  /** Expected routes in the observed inventory; a lower bound on partial scans. */
  readonly expectedIndexes: number;
  /** Includes successfully verified routes already up to date. */
  readonly refreshedIndexes: number;
  readonly writtenIndexes: number;
  readonly issues: readonly ScanIssue[];
  /** Set when routing succeeded but releasing the mutation lock failed (SUB-04). */
  lockReleaseError?: string;
}

export async function assertMemoryRoutingEffects(
  config: MemoryFilesConfig,
  observed?: Awaited<ReturnType<typeof scanMemorySource>>,
) {
  const scan = observed ?? (await scanMemorySource(config));
  if (!scan.complete) return;
  const indexes = new Set(scan.indexPaths);
  await assertIndependentStorageRoutes(
    config.projectRoot,
    expectedIndexPaths(scan.directories)
      .filter((route) => indexes.has(route))
      .map((route) => path.join(config.root, route)),
    config.vaultAdmission,
  );
}

export async function refreshIndex(
  config: MemoryFilesConfig,
  _projectRoot: string,
  _directory: string,
  _now = new Date(),
  guard?: StorageMutationGuard,
): Promise<MemoryIndexRefreshReceipt> {
  return refreshMemoryRouting(config, guard, "report");
}

async function refreshMemoryRouting(
  config: MemoryFilesConfig,
  guard: StorageMutationGuard | undefined,
  writeFailure: "report" | "throw",
): Promise<MemoryIndexRefreshReceipt> {
  const scan = await scanMemorySource(config);
  const expected = expectedIndexPaths(scan.directories);
  if (!scan.complete)
    return {
      complete: false,
      scanComplete: false,
      expectedIndexes: expected.length,
      refreshedIndexes: 0,
      writtenIndexes: 0,
      issues: scan.issues,
    };

  await assertMemoryRoutingEffects(config, scan);
  const observed = new Set(scan.indexPaths);
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const issues: ScanIssue[] = [];
  // SUB-06: case-variant index files are classified as routing by scans
  // but never satisfy lowercase expected routes; diagnose them without
  // modifying or renaming either file.
  const noncanonicalIndexes = scan.indexPaths.filter(
    (route) => route.split("/").at(-1) !== "index.md",
  );
  for (const route of noncanonicalIndexes)
    issues.push({
      path: route,
      code: "NONCANONICAL_INDEX",
      message: "Routing index filename must be exactly index.md; rename this file manually.",
    });
  let refreshedIndexes = 0;
  let writtenIndexes = 0;
  for (const route of expected) {
    if (!observed.has(route)) {
      issues.push({
        path: route,
        code: "MISSING_INDEX",
        message: "Expected memory routing index was not found.",
      });
      continue;
    }
    let bytes: Buffer;
    let content: string;
    try {
      ({ bytes } = await confinedRead(config.root, route, config.maxFileBytes, config.projectRoot));
      content = decoder.decode(bytes);
    } catch {
      issues.push({
        path: route,
        code: "INDEX_READ_FAILED",
        message: "The memory routing index could not be read.",
      });
      continue;
    }
    const next =
      route === INDEX_RELATIVE_PATH
        ? replaceMaintainedBlock(content, "recent", renderRecentEntries(scan.documents))
        : replaceMaintainedBlock(
            content,
            "entries",
            renderFolderEntries(scan.documents, path.posix.dirname(route)),
          );
    if (next === undefined) {
      issues.push({
        path: route,
        code: "INVALID_INDEX_MARKERS",
        message: "The routing index needs one ordered pair of maintained block markers.",
      });
      continue;
    }
    if (next !== content) {
      try {
        await writeFileAtomic(
          path.join(config.root, route),
          next,
          config.projectRoot,
          sha256Hex(bytes),
          config.maxFileBytes,
          guard,
        );
        writtenIndexes++;
      } catch (error) {
        // Standalone refresh reports failures; existing authored mutations still propagate them.
        if (writeFailure === "throw") throw error;
        issues.push({
          path: route,
          code: "INDEX_WRITE_FAILED",
          message: "The memory routing index could not be updated.",
        });
        continue;
      }
    }
    refreshedIndexes++;
  }
  return {
    complete: refreshedIndexes === expected.length && noncanonicalIndexes.length === 0,
    scanComplete: true,
    expectedIndexes: expected.length,
    refreshedIndexes,
    writtenIndexes,
    issues,
  };
}

// ---------- doctor & repair ----------

export interface DoctorReport {
  readonly schema: "memory-files-doctor/v1";
  readonly policy: "strict" | "advisory";
  readonly complete: boolean;
  readonly scanComplete: boolean;
  readonly projects: number;
  readonly diagnostics: readonly {
    code: string;
    path: string;
    message: string;
    severity: "error" | "warning";
  }[];
  readonly records: number;
  readonly queue: number;
  /** Regular routing index files observed during acquisition, a lower bound on partial scans. */
  readonly indexes: number;
  /** Canonical routes expected from the observed directory inventory. */
  readonly expectedIndexes: number;
  /** Exact on a complete scan; null when the inventory cannot establish absence. */
  readonly missingIndexCount: number | null;
  /** Up to 50 canonical missing routes; empty when inventory is partial. */
  readonly missingIndexPaths: readonly string[];
}

const MAX_DOCTOR_MISSING_INDEX_PATHS = 50;

export async function memoryDoctor(
  config: MemoryFilesConfig,
  request: { readonly policy?: "strict" | "advisory" } = {},
): Promise<DoctorReport> {
  const policy = request.policy ?? "strict";
  const scan = await scanMemorySource(config);
  const diagnostics: DoctorReport["diagnostics"][number][] = [];
  const { documents, directories, issues } = scan;
  const { ambiguous } = markDuplicates([...documents]);
  for (const issue of issues)
    diagnostics.push({
      code: issue.code === "UNREADABLE_DIRECTORY" ? "INCOMPLETE_SCAN" : issue.code,
      path: issue.path,
      message: issue.message,
      severity: "error",
    });
  for (const document of documents) {
    for (const issue of document.issues)
      diagnostics.push({
        code: issue.code,
        path: document.relativePath,
        message: issue.message,
        severity: "error",
      });
    if (document.note && !document.issues.some((issue) => issue.code === "UNVALIDATED_NOTE"))
      diagnostics.push({
        code: "UNVALIDATED_NOTE",
        path: document.relativePath,
        message: "Document is an untriaged note (queue/ or missing/invalid frontmatter).",
        severity: policy === "advisory" ? "warning" : "error",
      });
    else if (!document.note && document.status !== "active")
      diagnostics.push({
        code: `STATUS_${(document.status ?? "unknown").toUpperCase()}`,
        path: document.relativePath,
        message: `Entry status is ${document.status ?? "unknown"}.`,
        severity: policy === "advisory" ? "warning" : "error",
      });
  }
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
      message: `Duplicate memory id ${id}.`,
      severity: "error",
    });
  const records = documents.filter((document) => isKnownCategory(document.category ?? "")).length;
  const queue = documents.length - records;
  const expected = expectedIndexPaths(directories);
  const missingIndexPaths: string[] = [];
  let missingIndexCount = null;
  if (scan.complete) {
    missingIndexCount = 0;
    const observed = new Set(scan.indexPaths);
    for (const route of scan.indexPaths) {
      if (route.split("/").at(-1) === "index.md") continue;
      diagnostics.push({
        code: "NONCANONICAL_INDEX",
        path: route,
        message: "Routing index filename must be exactly index.md; rename this file manually.",
        severity: "error",
      });
    }
    for (const route of expected) {
      if (observed.has(route)) continue;
      missingIndexCount++;
      if (missingIndexPaths.length >= MAX_DOCTOR_MISSING_INDEX_PATHS) continue;
      missingIndexPaths.push(route);
      diagnostics.push({
        code: "MISSING_INDEX",
        path: route,
        message: "Expected memory routing index was not found.",
        severity: "error",
      });
    }
  }
  if (policy === "advisory") {
    for (let index = 0; index < diagnostics.length; index += 1) {
      const diagnostic = diagnostics[index];
      if (diagnostic !== undefined) diagnostics[index] = { ...diagnostic, severity: "warning" };
    }
  }
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error");
  return {
    schema: "memory-files-doctor/v1",
    policy,
    scanComplete: scan.complete,
    complete: scan.complete && errors.length === 0,
    projects: new Set(documents.map((document) => document.relativePath.split("/")[0])).size,
    diagnostics,
    records,
    queue,
    indexes: scan.indexFiles,
    expectedIndexes: expected.length,
    missingIndexCount,
    missingIndexPaths,
  };
}
