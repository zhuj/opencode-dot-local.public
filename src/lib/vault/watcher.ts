import { lstatSync } from "node:fs";
import { lstat } from "node:fs/promises";
import path from "node:path";
import chokidar, { type FSWatcher } from "chokidar";
import { resolveAllowedPath, resolveAllowedPathSync } from "./allowed-path.ts";
import { type AuthorizedWatchTarget, authorizedWatchTargets } from "./watch-targets.ts";

export interface FileChange {
  readonly event: "add" | "change" | "unlink" | "addDir" | "unlinkDir";
  readonly path: string;
}

export interface WatchCallbacks {
  readonly onChange: (change: FileChange) => void;
  readonly onError: (error: unknown) => void;
}

export interface WatchSource {
  start(callbacks: WatchCallbacks): Promise<void>;
  close(): Promise<void>;
}

export interface FileWatcherOptions {
  readonly root: string;
  readonly allowedSymlinkRoots?: readonly string[];
  readonly extensions?: readonly string[];
  readonly stabilityThresholdMs?: number;
  readonly pollIntervalMs?: number;
  readonly ignored?: (relativePath: string) => boolean;
}

export class WatcherClosedError extends Error {
  constructor() {
    super("The file watcher is closing or closed.");
    this.name = "WatcherClosedError";
  }
}

export class FileWatcher implements WatchSource {
  readonly root: string;
  private readonly extensions: readonly string[];
  private watcher: FSWatcher | undefined;
  private callbacks: WatchCallbacks | undefined;
  private startPromise: Promise<void> | undefined;
  private closePromise: Promise<void> | undefined;
  private rejectStartup: ((reason: unknown) => void) | undefined;
  private ready = false;
  private closed = false;
  private targets: readonly AuthorizedWatchTarget[] = [];
  private watched = new Set<string>();
  private refreshTail = Promise.resolve();
  private refreshPending: Promise<void> | undefined;
  private refreshRequested = false;
  private readonly pendingEvents = new Set<Promise<void>>();

  constructor(private readonly options: FileWatcherOptions) {
    this.options = {
      ...options,
      ...(options.allowedSymlinkRoots === undefined
        ? {}
        : { allowedSymlinkRoots: Object.freeze([...options.allowedSymlinkRoots]) }),
    };
    this.root = path.resolve(options.root);
    this.extensions = (options.extensions ?? [".md"]).map((extension) => {
      if (!extension.startsWith(".") || extension.length < 2 || /[\\/]/.test(extension))
        throw new TypeError("Watched extensions must be filename suffixes beginning with a dot.");
      return extension.toLowerCase();
    });
    for (const value of [options.stabilityThresholdMs ?? 100, options.pollIntervalMs ?? 50])
      if (!Number.isSafeInteger(value) || value < 1)
        throw new TypeError("Watcher intervals must be positive integers.");
  }

  get isWatching(): boolean {
    return this.ready && !this.closed;
  }

  private relative(filename: string): string[] {
    const routes = [{ physical: this.root, logical: "", directory: true }, ...this.targets];
    const results = new Set<string>();
    for (const route of routes) {
      const relative = path.relative(route.physical, filename);
      if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))
        continue;
      if (!route.directory && relative !== "") continue;
      results.add([route.logical, relative.split(path.sep).join("/")].filter(Boolean).join("/"));
    }
    return [...results];
  }

  private ignoredRelative(relative: string): boolean {
    return (
      relative.split("/").some((part) => part.startsWith(".")) ||
      (this.options.ignored?.(relative) ?? false)
    );
  }

  private ignored(filename: string): boolean {
    if (this.relative(filename).every((relative) => this.ignoredRelative(relative))) return true;
    if (this.options.allowedSymlinkRoots !== undefined) {
      try {
        resolveAllowedPathSync(filename, this.options.allowedSymlinkRoots, { allowMissing: true });
      } catch {
        // Observe a link entry itself so replacement invalidates the target map.
        // followSymlinks remains false; descendants of a rejected route stay ignored.
        try {
          return !lstatSync(filename).isSymbolicLink();
        } catch {
          return true;
        }
      }
    }
    return false;
  }

  private reportError(error: unknown): void {
    try {
      this.callbacks?.onError(error);
    } catch {
      // Host diagnostics must not escape an EventEmitter callback or strand watcher cleanup.
    }
  }

  start(callbacks: WatchCallbacks): Promise<void> {
    if (this.closed) return Promise.reject(new WatcherClosedError());
    if (this.startPromise) return this.startPromise;
    this.callbacks = callbacks;
    const starting = this.initialize();
    this.startPromise = starting.catch(async (error: unknown) => {
      await this.close().catch(() => undefined);
      throw error;
    });
    return this.startPromise;
  }

  private async refreshTargets(): Promise<void> {
    const roots = this.options.allowedSymlinkRoots;
    if (roots === undefined || this.closed) return;
    const targets = await authorizedWatchTargets(
      this.root,
      roots,
      (relative) => this.ignoredRelative(relative),
      (error) => this.reportError(error),
    );
    if (this.closed) return;
    const watched = new Set(targets.map((target) => target.physical));
    this.targets = targets;
    if (this.watcher) {
      this.watcher.add([...watched].filter((target) => !this.watched.has(target)));
      await this.watcher.unwatch([...this.watched].filter((target) => !watched.has(target)));
    }
    this.watched = watched;
  }

  private queueRefresh(): Promise<void> {
    this.refreshRequested = true;
    if (this.refreshPending) return this.refreshPending;
    this.refreshPending = this.refreshTail
      .then(async () => {
        while (this.refreshRequested && !this.closed) {
          this.refreshRequested = false;
          await this.refreshTargets();
        }
      })
      .catch((error) => this.reportError(error))
      .finally(() => {
        this.refreshPending = undefined;
      });
    this.refreshTail = this.refreshPending;
    return this.refreshPending;
  }

  private async handleEvent(event: FileChange["event"], filename: string): Promise<void> {
    if (this.closed || this.ignored(filename)) return;
    const relativePaths = this.relative(filename).filter(
      (relative) => !this.ignoredRelative(relative),
    );
    let topologyChanged = event === "addDir" || event === "unlinkDir";
    if (this.options.allowedSymlinkRoots !== undefined) {
      try {
        topologyChanged ||= (await lstat(filename)).isSymbolicLink();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        topologyChanged ||= this.targets.some((target) => relativePaths.includes(target.logical));
      }
      if (topologyChanged) await this.queueRefresh();
    }
    for (const relative of relativePaths) {
      if (this.closed) return;
      if (
        !topologyChanged &&
        !this.extensions.some((extension) => relative.toLowerCase().endsWith(extension))
      )
        continue;
      if (this.options.allowedSymlinkRoots !== undefined && !topologyChanged) {
        const logical = path.join(this.root, relative);
        const [target, actual] = await Promise.all([
          resolveAllowedPath(logical, this.options.allowedSymlinkRoots, { allowMissing: true }),
          resolveAllowedPath(filename, this.options.allowedSymlinkRoots, { allowMissing: true }),
        ]);
        if (target !== actual) continue;
      }
      this.callbacks?.onChange({
        event: topologyChanged && event === "add" ? "addDir" : event,
        path: relative,
      });
    }
  }

  private async initialize(): Promise<void> {
    await this.queueRefresh();
    if (this.closed) throw new WatcherClosedError();
    if (this.watched.size === 0) this.watched.add(this.root);
    return new Promise<void>((resolve, reject) => {
      this.rejectStartup = reject;
      this.watcher = chokidar.watch([...this.watched], {
        ignoreInitial: true,
        persistent: true,
        followSymlinks: false,
        ignored: (filename) => this.ignored(filename),
        awaitWriteFinish: {
          stabilityThreshold: this.options.stabilityThresholdMs ?? 100,
          pollInterval: this.options.pollIntervalMs ?? 50,
        },
      });
      this.watcher.on("all", (event, filename) => {
        if (this.closed || this.ignored(filename)) return;
        if (
          event !== "add" &&
          event !== "change" &&
          event !== "unlink" &&
          event !== "addDir" &&
          event !== "unlinkDir"
        )
          return;
        const pending = this.handleEvent(event, filename).catch((error) => this.reportError(error));
        this.pendingEvents.add(pending);
        void pending.finally(() => this.pendingEvents.delete(pending));
      });
      this.watcher.on("error", (error) => {
        this.rejectStartup?.(error);
        this.rejectStartup = undefined;
        this.reportError(error);
      });
      this.watcher.once("ready", () => {
        if (this.closed) return;
        this.ready = true;
        this.rejectStartup = undefined;
        resolve();
      });
    });
  }

  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closed = true;
    this.ready = false;
    this.rejectStartup?.(new WatcherClosedError());
    this.rejectStartup = undefined;
    this.callbacks = undefined;
    this.closePromise = Promise.resolve().then(async () => {
      await this.refreshTail;
      await Promise.allSettled([...this.pendingEvents]);
      await this.watcher?.close();
    });
    return this.closePromise;
  }
}
