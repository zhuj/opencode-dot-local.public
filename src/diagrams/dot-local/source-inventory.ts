import type { Dirent } from "node:fs";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { type FSWatcher, watch } from "chokidar";
import { FrameworkError } from "../../lib/errors.ts";
import { AllowedPathPolicy } from "../../lib/vault/allowed-path.ts";
import { errorCode, pathComponents } from "../../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import {
  type FileChange,
  FileWatcher,
  type WatchCallbacks,
  WatcherClosedError,
  type WatchSource,
} from "../../lib/vault/watcher.ts";
import {
  domainSourceDirectories,
  isSharedSemanticSourcePath,
  legacyObjectSourceDirectories,
  objectSourceDirectories,
  relationAnnotationDirectory,
  relationAnnotationSourceDirectories,
} from "../../subsystems/domain-objects/storage.ts";
import { STORAGE_CONFIG_FILE } from "./config.js";
import type { ProjectionSourceInventoryResult } from "./projection-reconciliation.js";
import { ownsDiagramSource } from "./source-ownership.js";

export type ProjectionSourceNamespace = "diagram" | "native" | "object";

/** Shared with the durable SQLite manifest; hashes use raw bytes, without normalization. */
export function projectionSourceKey(
  namespace: ProjectionSourceNamespace,
  relative: string,
): string {
  pathComponents(relative);
  return `${namespace}:${relative}`;
}

export interface ProjectionSourceInventoryOptions {
  readonly diagramRoot: string;
  /** Canonical project objects may be shared while views remain in this model. */
  readonly objectRoot?: string;
  readonly native: {
    readonly root: string;
    readonly directories: readonly string[];
    readonly maxFileBytes?: number;
    readonly confinement?: "auto" | "descriptor" | "portable";
    readonly allowedSymlinkRoots?: readonly string[];
  };
  readonly maxEntries?: number;
  /** Shared child models use the primary source's native notifications. */
  readonly watchNative?: boolean;
}

export const SOURCE_INVENTORY_DEFAULT_MAX_ENTRIES = 250_000;
const diagramDirectories = [
  ...objectSourceDirectories.map(([directory]) => directory),
  ...relationAnnotationSourceDirectories.map(([directory]) => directory),
  "views",
];
const presentationDirectories = [
  ...legacyObjectSourceDirectories.map(([directory]) => directory),
  "diagram/annotations",
  "views",
];
const domainDirectories = [
  ...domainSourceDirectories.map(([directory]) => directory),
  relationAnnotationDirectory,
];
const internalDirectories = new Set([".git", ".cache", ".locks", ".transactions"]);

function withinRoots(relative: string, roots: readonly string[]): boolean {
  return (
    relative === "" ||
    roots.some(
      (root) =>
        relative === root || relative.startsWith(`${root}/`) || root.startsWith(`${relative}/`),
    )
  );
}

/** Chokidar must observe the dot-prefixed manifest; the native watcher excludes dotfiles. */
class DiagramSourceWatcher implements WatchSource {
  private watcher?: FSWatcher;
  private starting?: Promise<void>;
  private closing?: Promise<void>;
  private rejectStartup?: (error: unknown) => void;
  private closed = false;

  constructor(
    private readonly root: string,
    private readonly directories: readonly string[] = diagramDirectories,
    private readonly namespace: "diagram" | "object" = "diagram",
  ) {}

  start(callbacks: WatchCallbacks): Promise<void> {
    if (this.closed) return Promise.reject(new WatcherClosedError());
    this.starting ??= new Promise<void>((resolve, reject) => {
      this.rejectStartup = reject;
      this.watcher = watch(
        [...(this.namespace === "diagram" ? [STORAGE_CONFIG_FILE] : []), ...this.directories].map(
          (name) => path.join(this.root, name),
        ),
        {
          ignoreInitial: true,
          followSymlinks: false,
          awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 40 },
          ignored: (filename) =>
            path
              .relative(this.root, filename)
              .split(path.sep)
              .some((part) => internalDirectories.has(part.toLowerCase())),
        },
      )
        .on("all", (event, filename) => {
          if (this.closed || !["add", "change", "unlink", "addDir", "unlinkDir"].includes(event))
            return;
          const relative = path.relative(this.root, filename).split(path.sep).join("/");
          const directoryEvent = event === "addDir" || event === "unlinkDir";
          const owned =
            this.namespace === "object"
              ? isSharedSemanticSourcePath(relative)
              : ownsDiagramSource(relative) &&
                (relative === STORAGE_CONFIG_FILE || withinRoots(relative, this.directories));
          if (!owned && !(directoryEvent && withinRoots(relative, this.directories))) return;
          try {
            callbacks.onChange({
              event: event as FileChange["event"],
              path: projectionSourceKey(this.namespace, relative),
            });
          } catch (error) {
            callbacks.onError(error);
          }
        })
        .on("error", (error) => {
          if (this.closed) return;
          this.rejectStartup?.(error);
          this.rejectStartup = undefined;
          callbacks.onError(error);
        })
        .once("ready", () => {
          if (this.closed) return;
          this.rejectStartup = undefined;
          resolve();
        });
    });
    return this.starting;
  }

  close(): Promise<void> {
    if (this.closing) return this.closing;
    this.closed = true;
    this.rejectStartup?.(new WatcherClosedError());
    this.rejectStartup = undefined;
    this.closing = Promise.resolve().then(() => this.watcher?.close());
    return this.closing;
  }
}

class ProjectionSourceWatcher implements WatchSource {
  private starting?: Promise<void>;
  private closing?: Promise<void>;
  private closed = false;
  constructor(
    private readonly diagram: WatchSource,
    private readonly native?: WatchSource,
    private readonly objects?: WatchSource,
  ) {}

  start(callbacks: WatchCallbacks): Promise<void> {
    if (this.closed) return Promise.reject(new WatcherClosedError());
    this.starting ??= Promise.all([
      this.diagram.start(callbacks),
      ...(this.objects ? [this.objects.start(callbacks)] : []),
      ...(this.native
        ? [
            this.native.start({
              onChange: (change) =>
                callbacks.onChange({ ...change, path: projectionSourceKey("native", change.path) }),
              onError: callbacks.onError,
            }),
          ]
        : []),
    ])
      .then(() => undefined)
      .catch(async (error) => {
        await this.close().catch(() => undefined);
        throw error;
      });
    return this.starting;
  }

  close(): Promise<void> {
    this.closed = true;
    this.closing ??= Promise.allSettled([
      this.diagram.close(),
      ...(this.native ? [this.native.close()] : []),
      ...(this.objects ? [this.objects.close()] : []),
    ]).then((results) => {
      for (const result of results) if (result.status === "rejected") throw result.reason;
    });
    return this.closing;
  }
}

/**
 * Read-only discovery and hashing share the existing source confinement rules.
 * Directory enumeration reads names only; content hashing is explicitly per-key.
 */
export class ProjectionSourceInventory {
  readonly watcher: WatchSource;
  private readonly diagram: ConfinedFilesystem;
  private readonly native: ConfinedFilesystem;
  private readonly objects?: ConfinedFilesystem;
  private readonly localDirectories: readonly string[];
  private readonly directories: readonly string[];
  private readonly maxEntries: number;
  private nativePolicy?: AllowedPathPolicy;
  private initialized?: Promise<void>;
  private closing?: Promise<void>;

  constructor(private readonly options: ProjectionSourceInventoryOptions) {
    this.directories = [...new Set(options.native.directories)];
    for (const directory of this.directories) pathComponents(directory);
    this.maxEntries = options.maxEntries ?? SOURCE_INVENTORY_DEFAULT_MAX_ENTRIES;
    if (!Number.isSafeInteger(this.maxEntries) || this.maxEntries < 1)
      throw new TypeError("The source inventory limit must be a positive integer.");
    this.diagram = new ConfinedFilesystem(options.diagramRoot, {
      readOnly: true,
      createRoot: false,
      confinement: "descriptor",
      maxFileBytes: 64 * 1024 * 1024,
    });
    const separateObjects =
      options.objectRoot !== undefined &&
      path.resolve(options.objectRoot) !== path.resolve(options.diagramRoot);
    this.localDirectories = separateObjects ? presentationDirectories : diagramDirectories;
    if (separateObjects)
      this.objects = new ConfinedFilesystem(options.objectRoot!, {
        readOnly: true,
        createRoot: false,
        confinement: "descriptor",
        maxFileBytes: 64 * 1024 * 1024,
      });
    this.native = new ConfinedFilesystem(options.native.root, {
      readOnly: true,
      createRoot: false,
      ...(options.native.maxFileBytes === undefined
        ? {}
        : { maxFileBytes: options.native.maxFileBytes }),
      ...(options.native.confinement === undefined
        ? {}
        : { confinement: options.native.confinement }),
      ...(options.native.allowedSymlinkRoots === undefined
        ? {}
        : { allowedSymlinkRoots: options.native.allowedSymlinkRoots }),
    });
    this.watcher = new ProjectionSourceWatcher(
      new DiagramSourceWatcher(path.resolve(options.diagramRoot), this.localDirectories),
      options.watchNative === false
        ? undefined
        : new FileWatcher({
            root: options.native.root,
            ...(options.native.allowedSymlinkRoots === undefined
              ? {}
              : { allowedSymlinkRoots: options.native.allowedSymlinkRoots }),
            extensions: [".md"],
            ignored: (relative) => !withinRoots(relative, this.directories),
            stabilityThresholdMs: 100,
            pollIntervalMs: 40,
          }),
      separateObjects
        ? new DiagramSourceWatcher(path.resolve(options.objectRoot!), domainDirectories, "object")
        : undefined,
    );
  }

  private initialize(): Promise<void> {
    if (this.closing) return Promise.reject(new WatcherClosedError());
    this.initialized ??= Promise.all([
      this.diagram.initialize(),
      this.native.initialize(),
      ...(this.objects ? [this.objects.initialize()] : []),
      ...(this.options.native.allowedSymlinkRoots === undefined
        ? []
        : [
            AllowedPathPolicy.create(this.options.native.allowedSymlinkRoots).then((policy) => {
              this.nativePolicy = policy;
            }),
          ]),
    ]).then(() => undefined);
    return this.initialized;
  }

  async inventory(signal?: AbortSignal): Promise<ProjectionSourceInventoryResult> {
    await this.initialize();
    signal?.throwIfAborted();
    const keys = new Set<string>();
    const issueCodes = new Set<string>();
    let exhausted = false;
    const issue = (error: unknown) => {
      signal?.throwIfAborted();
      const value = errorCode(error);
      issueCodes.add(
        value && /^[A-Z][A-Z0-9_]{0,95}$/.test(value) ? value : "SOURCE_INVENTORY_FAILED",
      );
    };
    let entries = 0;
    const enumerate = async (
      files: ConfinedFilesystem,
      namespace: ProjectionSourceNamespace,
      relative: string,
      ancestors: ReadonlySet<string>,
    ): Promise<void> => {
      signal?.throwIfAborted();
      if (exhausted) return;
      let physical: string;
      try {
        physical = await files.ensureDirectory(relative, false);
      } catch (error) {
        if (errorCode(error) === "ENOENT") return;
        issue(error);
        return;
      }
      if (ancestors.has(physical)) {
        issueCodes.add("SYMLINK_CYCLE");
        return;
      }
      const next = new Set(ancestors).add(physical);
      let children: Dirent[];
      try {
        children = await files.readDirectory(relative);
      } catch (error) {
        if (errorCode(error) !== "ENOENT") issue(error);
        return;
      }
      for (const entry of children) {
        signal?.throwIfAborted();
        if (++entries > this.maxEntries) {
          issueCodes.add("SOURCE_SCAN_LIMIT");
          exhausted = true;
          return;
        }
        if (
          namespace === "native"
            ? entry.name.startsWith(".")
            : internalDirectories.has(entry.name.toLowerCase())
        )
          continue;
        const candidate = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) {
          if (namespace !== "native") {
            issueCodes.add("INVALID_SOURCE_PATH");
            continue;
          }
          if (!this.nativePolicy) continue;
          try {
            const resolved = await this.nativePolicy.resolve(
              path.join(this.options.native.root, candidate),
            );
            const kind = await lstat(resolved);
            if (kind.isDirectory()) {
              await enumerate(files, namespace, candidate, next);
              continue;
            }
            if (!kind.isFile()) continue;
          } catch (error) {
            issue(error);
            continue;
          }
        } else if (entry.isDirectory()) {
          await enumerate(files, namespace, candidate, next);
          continue;
        } else if (!entry.isFile()) continue;
        if (
          namespace !== "native"
            ? /\.(?:yaml|yml|json)$/i.test(candidate)
            : /\.md$/i.test(candidate)
        )
          keys.add(projectionSourceKey(namespace, candidate));
      }
    };
    // The manifest is an explicitly authoritative dotfile, not an incidental cache.
    try {
      const root = await this.diagram.readDirectory();
      if (root.some((entry) => entry.name === STORAGE_CONFIG_FILE))
        keys.add(projectionSourceKey("diagram", STORAGE_CONFIG_FILE));
    } catch (error) {
      issue(error);
    }
    for (const directory of this.localDirectories)
      await enumerate(this.diagram, "diagram", directory, new Set());
    if (this.objects)
      for (const directory of domainDirectories)
        await enumerate(this.objects, "object", directory, new Set());
    for (const directory of this.directories)
      await enumerate(this.native, "native", directory, new Set());
    return { keys: [...keys].sort(), complete: issueCodes.size === 0, issueCodes: [...issueCodes] };
  }

  async fingerprint(key: string, signal?: AbortSignal): Promise<string | null> {
    await this.initialize();
    signal?.throwIfAborted();
    const split = key.indexOf(":");
    const namespace = key.slice(0, split);
    const relative = key.slice(split + 1);
    pathComponents(relative);
    if (
      namespace === "diagram" &&
      ownsDiagramSource(relative) &&
      (relative === STORAGE_CONFIG_FILE || withinRoots(relative, this.localDirectories))
    )
      return this.diagram.hash(relative, signal);
    if (namespace === "object" && this.objects && isSharedSemanticSourcePath(relative))
      return this.objects.hash(relative, signal);
    if (
      namespace === "native" &&
      /\.md$/i.test(relative) &&
      this.directories.some((directory) => relative.startsWith(`${directory}/`))
    )
      return this.native.hash(relative, signal);
    throw new FrameworkError(
      "INVALID_SOURCE_PATH",
      "The requested file is outside the source inventory.",
    );
  }

  close(): Promise<void> {
    this.closing ??= (async () => {
      const results = await Promise.allSettled([
        this.watcher.close(),
        this.diagram.close(),
        this.native.close(),
        ...(this.objects ? [this.objects.close()] : []),
        ...(this.initialized ? [this.initialized] : []),
      ]);
      for (const result of results) if (result.status === "rejected") throw result.reason;
    })();
    return this.closing;
  }
}
