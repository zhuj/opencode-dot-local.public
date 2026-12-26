import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  access,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  realpath,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { withLogTimestamp } from "../../logging.js";

export interface GitSyncConfig {
  commit: { enabled: boolean; idleMs: number; maxIntervalMs: number };
  push: { enabled: boolean; idleMs: number; maxIntervalMs: number; remote?: string };
}

export const DEFAULT_GIT_SYNC_CONFIG: GitSyncConfig = {
  commit: { enabled: false, idleMs: 60_000, maxIntervalMs: 15 * 60_000 },
  push: { enabled: false, idleMs: 15 * 60_000, maxIntervalMs: 60 * 60_000 },
};

export interface GitSyncOperationStatus {
  state: "disabled" | "waiting" | "clean" | "succeeded" | "blocked" | "error";
  message?: string;
  dueAt?: number;
  lastSuccessAt?: number;
}

export interface GitSyncStatus {
  repoRoot?: string;
  branch?: string;
  commit: GitSyncOperationStatus;
  push: GitSyncOperationStatus;
}

export interface GitSyncOptions {
  isSourcePath?: (relativeToStorage: string) => boolean;
  now?: () => number;
  withSourceLock?: <T>(task: () => Promise<T>) => Promise<T>;
}

interface Repository {
  root: string;
  storage: string;
  prefix: string;
  gitDir: string;
  commonDir: string;
  index: string;
}

interface Activity {
  firstAt: number;
  lastAt: number;
  fingerprint: string;
}

interface Schedule {
  version: 1;
  repoRoot: string;
  branch: string;
  commit?: Activity;
  push?: Activity;
  pushed?: { destination: string; head: string };
}

interface GitResult {
  code: number;
  output: string;
  error: string;
}

interface GitOptions {
  input?: string;
  index?: string;
}

const repoEnvironment = [
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_COMMON_DIR",
  "GIT_INDEX_FILE",
  "GIT_NAMESPACE",
  "GIT_PREFIX",
  "GIT_OBJECT_DIRECTORY",
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
];
const ignoredDirectories = new Set([
  ".git",
  ".cache",
  ".locks",
  ".journal",
  ".journals",
  "journal",
  "journals",
  ".transactions",
  ".object-mcp-operations",
]);
const commitHooks = [
  "pre-commit",
  "prepare-commit-msg",
  "commit-msg",
  "post-commit",
  "post-index-change",
];
const operationMarkers = [
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "rebase-merge",
  "rebase-apply",
  "sequencer",
  "BISECT_LOG",
];
const retryMs = 30_000;

async function git(cwd: string, args: string[], options: GitOptions = {}): Promise<GitResult> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    LC_ALL: "C",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
  };
  for (const key of repoEnvironment) delete env[key];
  if (options.index) env.GIT_INDEX_FILE = options.index;
  const runtime = (
    globalThis as unknown as {
      Bun: {
        spawn(
          command: string[],
          options: {
            cwd: string;
            env: NodeJS.ProcessEnv;
            stdin: "ignore" | Uint8Array;
            stdout: "pipe";
            stderr: "pipe";
          },
        ): {
          exited: Promise<number>;
          stdout: ReadableStream;
          stderr: ReadableStream;
          kill(signal: string): void;
        };
      };
    }
  ).Bun;
  const child = runtime.spawn(["git", ...args], {
    cwd,
    env,
    stdin: options.input === undefined ? "ignore" : new TextEncoder().encode(options.input),
    stdout: "pipe",
    stderr: "pipe",
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Git timed out after 30 seconds."));
    }, 30_000);
    timeout.unref();
  });
  try {
    const [code, output, error] = await Promise.race([
      expired,
      Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]),
    ]);
    return { code, output, error };
  } finally {
    clearTimeout(timeout);
  }
}

function gitError(result: GitResult, operation: string): Error {
  const details = (result.error.trim() || result.output.trim())
    .replace(/([a-z][a-z\d+.-]*:\/\/)[^\s/@]+@/gi, "$1[redacted]@")
    .slice(0, 1500);
  return new Error(`${operation}: ${details || `Git exit ${result.code}`}`);
}

async function checkedGit(cwd: string, args: string[], options?: GitOptions): Promise<string> {
  const result = await git(cwd, args, options);
  if (result.code !== 0) throw gitError(result, `git ${args[0]}`);
  return result.output;
}

async function gitConfig(
  repo: Repository,
  key: string,
  type?: "bool" | "path",
): Promise<string | undefined> {
  const result = await git(repo.root, [
    "config",
    ...(type ? [`--type=${type}`] : []),
    "--get",
    key,
  ]);
  if (result.code === 1 && !result.error) return undefined;
  if (result.code !== 0) throw gitError(result, `git config ${key}`);
  return result.output.replace(/\r?\n$/, "");
}

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function exists(path: string, mode?: number): Promise<boolean> {
  try {
    await access(path, mode);
    return true;
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "EACCES"].includes(errorCode(error) ?? "")) return false;
    throw error;
  }
}

function updateActivity(
  previous: Activity | undefined,
  fingerprint: string,
  now: number,
): Activity {
  if (previous?.fingerprint === fingerprint && previous.lastAt <= now) return previous;
  return { firstAt: Math.min(previous?.firstAt ?? now, now), lastAt: now, fingerprint };
}

function dueAt(activity: Activity, config: { idleMs: number; maxIntervalMs: number }): number {
  return Math.min(activity.lastAt + config.idleMs, activity.firstAt + config.maxIntervalMs);
}

function isActivity(value: unknown): value is Activity {
  if (!value || typeof value !== "object") return false;
  const activity = value as Partial<Activity>;
  return (
    typeof activity.fingerprint === "string" &&
    Number.isFinite(activity.firstAt) &&
    Number.isFinite(activity.lastAt) &&
    activity.firstAt! <= activity.lastAt!
  );
}

async function findRepository(storageRoot: string): Promise<Repository | undefined> {
  let storage: string;
  try {
    storage = await realpath(storageRoot);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
  const discovery = await git(storage, ["rev-parse", "--show-toplevel"]);
  if (discovery.code !== 0) {
    if (discovery.error.includes("not a git repository")) return undefined;
    throw gitError(discovery, "Git repository discovery");
  }
  const root = await realpath(discovery.output.replace(/\r?\n$/, ""));
  const prefix = relative(root, storage).split(sep).join("/");
  if (prefix === ".." || prefix.startsWith("../") || isAbsolute(prefix)) {
    throw new Error("The storage directory is outside the Git worktree.");
  }
  const [gitDir, commonDir, index] = (
    await checkedGit(root, [
      "rev-parse",
      "--path-format=absolute",
      "--git-dir",
      "--git-common-dir",
      "--git-path",
      "index",
    ])
  )
    .trimEnd()
    .split("\n");
  return { root, storage, prefix, gitDir, commonDir, index };
}

interface ChangedPaths {
  source: string[];
  hasStagedSource: boolean;
}

async function sourceChanges(
  repo: Repository,
  isSourcePath: (path: string) => boolean,
): Promise<ChangedPaths> {
  const scopedPaths = repo.prefix ? [`:(top,literal)${repo.prefix}`] : [];
  const entries = (
    await checkedGit(repo.root, [
      "status",
      "--porcelain=v1",
      "-z",
      "--untracked-files=all",
      "--no-renames",
      "--ignore-submodules=all",
      "--",
      ...scopedPaths,
    ])
  ).split("\0");
  const source: string[] = [];
  let hasStagedSource = false;
  for (const entry of entries) {
    if (!entry) continue;
    const path = entry.slice(3);
    if (repo.prefix && !path.startsWith(`${repo.prefix}/`)) continue;
    const localPath = repo.prefix ? path.slice(repo.prefix.length + 1) : path;
    if (
      !/\.(md|ya?ml|json)$/i.test(localPath) ||
      localPath.split("/").some((part) => ignoredDirectories.has(part.toLowerCase())) ||
      !isSourcePath(localPath)
    )
      continue;
    if (entry.startsWith("??") || (entry[0] === " " && entry[1] !== " ")) source.push(path);
    else hasStagedSource = true;
  }
  return { source: source.sort(), hasStagedSource };
}

async function changeFingerprint(repo: Repository, paths: string[]): Promise<string> {
  const entries = await Promise.all(
    paths.map(async (path) => {
      try {
        const stat = await lstat(join(repo.root, path), { bigint: true });
        return [
          path,
          String(stat.ino),
          String(stat.size),
          String(stat.mtimeNs),
          String(stat.ctimeNs),
        ];
      } catch (error) {
        if (errorCode(error) === "ENOENT" || errorCode(error) === "ENOTDIR")
          return [path, "missing"];
        throw error;
      }
    }),
  );
  return JSON.stringify(entries);
}

class GitBlocked extends Error {}

export type RefUpdateOutcome = "updated" | "not-updated" | "ambiguous";

/**
 * Reconciles an uncertain ref update (timeout/crash may have lost the
 * result after the ref moved): compare the live ref against the intended
 * commit and the pre-update value before touching the prepared index.
 */
export function reconcileRefUpdate(
  currentRef: string,
  intendedCommit: string,
  oldHead: string,
  expectedOld: string,
): RefUpdateOutcome {
  if (currentRef === intendedCommit) return "updated";
  if (currentRef === oldHead || currentRef === expectedOld) return "not-updated";
  return "ambiguous";
}

async function commitSources(
  repo: Repository,
  branchRef: string,
  isSourcePath: (path: string) => boolean,
): Promise<boolean> {
  // Block native index writers while keeping the automatic commit and the user's staging in separate indexes.
  const lockPath = `${repo.index}.lock`;
  const indexLock = await open(lockPath, "wx").catch((error) => {
    if (errorCode(error) === "EEXIST")
      throw new GitBlocked("The Git index is locked by another operation.");
    throw error;
  });
  let temporary: string | undefined;
  let refUpdated = false;
  let retainPreparedIndex = false;
  try {
    const activeOperation = (
      await Promise.all(operationMarkers.map((marker) => exists(join(repo.gitDir, marker))))
    ).some(Boolean);
    if (activeOperation || (await checkedGit(repo.root, ["ls-files", "-u", "-z"]))) {
      throw new GitBlocked(
        "A Git operation is in progress. Finish it before automatic commits resume.",
      );
    }
    const configuredHooks = await gitConfig(repo, "core.hooksPath", "path");
    const hookDirectory =
      configuredHooks === undefined
        ? join(repo.commonDir, "hooks")
        : resolve(repo.root, configuredHooks);
    const hooks = await Promise.all(
      commitHooks.map(async (hook) => await exists(join(hookDirectory, hook), constants.X_OK)),
    );
    if (hooks.some(Boolean))
      throw new GitBlocked(
        "Commit hooks are configured. Commit manually to run the configured checks.",
      );

    const headResult = await git(repo.root, ["rev-parse", "--verify", "--quiet", branchRef]);
    if (headResult.code !== 0 && headResult.code !== 1)
      throw gitError(headResult, "Git branch lookup");
    const head = headResult.output.trim();
    const { source } = await sourceChanges(repo, isSourcePath);
    const staged = new Set(
      (
        await checkedGit(repo.root, [
          "diff",
          "--cached",
          "--name-only",
          "-z",
          "--no-renames",
          "--ita-visible-in-index",
        ])
      ).split("\0"),
    );
    const selected = source.filter((path) => !staged.has(path));
    if (!selected.length) {
      if (source.length)
        throw new GitBlocked(
          "Source files staged by another Git operation require a manual commit.",
        );
      return false;
    }
    temporary = await mkdtemp(join(repo.gitDir, "glsp-modeler-index-"));
    const commitIndex = join(temporary, "commit-index");
    const userIndex = join(temporary, "worktree-index");
    await checkedGit(repo.root, ["read-tree", head || "--empty"], { index: commitIndex });
    await checkedGit(
      repo.root,
      ["--literal-pathspecs", "add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"],
      { index: commitIndex, input: `${selected.join("\0")}\0` },
    );
    const changed = (
      await checkedGit(repo.root, ["diff", "--cached", "--name-only", "-z", "--no-renames"], {
        index: commitIndex,
      })
    )
      .split("\0")
      .filter(Boolean);
    if (!changed.length) return false;
    const selectedPaths = new Set(selected);
    if (changed.some((path) => !selectedPaths.has(path))) {
      throw new GitBlocked(
        "A source path changed shape while staging. Git will retry after another scan.",
      );
    }
    const tree = (await checkedGit(repo.root, ["write-tree"], { index: commitIndex })).trim();
    try {
      await copyFile(repo.index, userIndex);
      await indexLock.chmod((await lstat(repo.index)).mode & 0o777);
    } catch (error) {
      if (errorCode(error) !== "ENOENT") throw error;
      await checkedGit(repo.root, ["read-tree", "--empty"], { index: userIndex });
    }
    await checkedGit(
      repo.root,
      [
        "--literal-pathspecs",
        "restore",
        "--staged",
        `--source=${tree}`,
        "--pathspec-from-file=-",
        "--pathspec-file-nul",
      ],
      { index: userIndex, input: `${changed.join("\0")}\0` },
    );
    await indexLock.writeFile(await readFile(userIndex));
    await indexLock.sync();
    await indexLock.close();

    const sign = await gitConfig(repo, "commit.gpgsign", "bool");
    const creation = await git(repo.root, [
      "-c",
      "user.useConfigOnly=true",
      "commit-tree",
      tree,
      ...(head ? ["-p", head] : []),
      ...(sign === "true" ? ["-S"] : []),
      "-m",
      "Save GLSP Modeler sources",
    ]);
    if (creation.code !== 0) throw gitError(creation, "git commit-tree");
    const commit = creation.output.trim();
    const currentBranch = (await checkedGit(repo.root, ["symbolic-ref", "--quiet", "HEAD"])).trim();
    if (currentBranch !== branchRef)
      throw new GitBlocked("The checked-out Git branch changed during the commit.");
    const expectedOld = head || "0".repeat(commit.length);
    try {
      await checkedGit(repo.root, [
        "update-ref",
        "-m",
        "commit: Save GLSP Modeler sources",
        branchRef,
        commit,
        expectedOld,
      ]);
    } catch (error) {
      // Uncertain outcome (timeout/crash can lose the result after the ref
      // moved): reconcile against the live ref before touching the index.
      const current = (
        await git(repo.root, ["rev-parse", "--verify", "--quiet", branchRef])
      ).output.trim();
      const outcome = reconcileRefUpdate(current, commit, head, expectedOld);
      if (outcome === "updated") {
        // The update landed; fall through to install the prepared index.
      } else if (outcome === "not-updated") {
        throw error;
      } else {
        retainPreparedIndex = true;
        throw new Error(
          `Git ref update outcome is ambiguous (branch is now at ${current || "unknown"}); the prepared index remains at ${lockPath}. Reconcile the branch manually before retrying.`,
          { cause: error },
        );
      }
    }
    // Once the ref moves, leave the prepared native index lock in place if installation fails.
    refUpdated = true;
    try {
      await rename(lockPath, repo.index);
    } catch (error) {
      throw new Error(
        `The commit succeeded, but Git could not install its index. The prepared index remains at ${lockPath}. ${errorMessage(error)}`,
      );
    }
    return true;
  } finally {
    await indexLock.close();
    if (!refUpdated && !retainPreparedIndex) await unlink(lockPath);
    if (temporary) await rm(temporary, { recursive: true, force: true });
  }
}

interface PushTarget {
  remote: string;
  destination: string;
  upstream: string;
}

async function pushTarget(
  repo: Repository,
  branch: string,
  branchRef: string,
  configuredRemote?: string,
): Promise<PushTarget> {
  const branchRemote = await gitConfig(repo, `branch.${branch}.remote`);
  const remote = configuredRemote ?? branchRemote;
  if (!remote) throw new GitBlocked("Set a Git upstream or configure a push remote.");
  const remotes = (await checkedGit(repo.root, ["remote"])).split("\n");
  if (!remotes.includes(remote)) throw new GitBlocked(`Git remote "${remote}" is unavailable.`);
  let branchMerge: string | undefined;
  if (branchRemote === remote) {
    const merges = await git(repo.root, [
      "config",
      "--null",
      "--get-all",
      `branch.${branch}.merge`,
    ]);
    if (merges.code !== 0 && !(merges.code === 1 && !merges.error))
      throw gitError(merges, "Git upstream configuration");
    const destinations = merges.output.split("\0").filter(Boolean);
    if (destinations.length > 1)
      throw new GitBlocked("The current branch has multiple Git upstream destinations.");
    branchMerge = destinations[0];
  }
  if (!branchMerge && !configuredRemote)
    throw new GitBlocked("The current branch has no Git upstream destination.");
  const destination = branchMerge ?? branchRef;
  if (
    !destination.startsWith("refs/heads/") ||
    (await git(repo.root, ["check-ref-format", destination])).code !== 0
  ) {
    throw new GitBlocked("The Git push destination is not a branch.");
  }
  const upstream = branchMerge
    ? (await checkedGit(repo.root, ["for-each-ref", "--format=%(upstream)", branchRef])).trim()
    : "";
  return {
    remote,
    destination,
    upstream: upstream || `refs/remotes/${remote}/${destination.slice(11)}`,
  };
}

export class BackgroundGitSync {
  private readonly storageRoot: string;
  private readonly now: () => number;
  private readonly isSourcePath: (path: string) => boolean;
  private readonly withSourceLock: NonNullable<GitSyncOptions["withSourceLock"]>;
  private readonly owner = `${process.pid} ${randomUUID()}\n`;
  private timer?: ReturnType<typeof setInterval>;
  private active?: Promise<GitSyncStatus>;
  private closed = false;
  private lease?: string;
  private schedule?: Schedule;
  private savedSchedule?: string;
  private notifiedAt?: number;
  private commitRetryAt = 0;
  private pushRetryAt = 0;
  private current: GitSyncStatus;

  constructor(
    storageRoot: string,
    private readonly config: GitSyncConfig,
    options: GitSyncOptions = {},
  ) {
    this.storageRoot = resolve(storageRoot);
    this.now = options.now ?? Date.now;
    this.isSourcePath = options.isSourcePath ?? (() => true);
    this.withSourceLock = options.withSourceLock ?? ((task) => task());
    this.current = {
      commit: { state: config.commit.enabled ? "waiting" : "disabled" },
      push: { state: config.push.enabled ? "waiting" : "disabled" },
    };
  }

  start(): void {
    if (this.timer || this.closed || !(this.config.commit.enabled || this.config.push.enabled))
      return;
    const period = Math.max(
      250,
      Math.min(
        5_000,
        ...[this.config.commit, this.config.push]
          .filter((config) => config.enabled)
          .flatMap((config) => [config.idleMs, config.maxIntervalMs]),
      ),
    );
    this.timer = setInterval(() => void this.tick(), period);
    this.timer.unref();
    void this.tick();
  }

  noteChange(): void {
    this.notifiedAt = this.now();
    if (this.timer) void this.tick();
  }

  status(): GitSyncStatus {
    return { ...this.current, commit: { ...this.current.commit }, push: { ...this.current.push } };
  }

  tick(now = this.now()): Promise<GitSyncStatus> {
    if (this.closed || !(this.config.commit.enabled || this.config.push.enabled))
      return Promise.resolve(this.status());
    if (this.active) return this.active;
    this.active = this.run(now).finally(() => {
      this.active = undefined;
    });
    return this.active;
  }

  async close(): Promise<void> {
    this.closed = true;
    clearInterval(this.timer);
    await this.active;
    await this.releaseLease();
  }

  private setStatus(operation: "commit" | "push", value: GitSyncOperationStatus): void {
    if (!this.config[operation].enabled) return;
    const previous = this.current[operation];
    this.current[operation] = { lastSuccessAt: previous.lastSuccessAt, ...value };
    if (
      (value.state === "blocked" || value.state === "error") &&
      (previous.state !== value.state || previous.message !== value.message)
    ) {
      const log = value.state === "error" ? console.error : console.warn;
      log(
        JSON.stringify(
          withLogTimestamp({
            component: "model-studio",
            level: value.state === "error" ? "error" : "warning",
            context: "background git sync",
            storagePath: this.storageRoot,
            operation,
            state: value.state,
            message: value.message,
          }),
        ),
      );
    }
  }

  private setBoth(value: GitSyncOperationStatus): void {
    this.setStatus("commit", value);
    this.setStatus("push", value);
  }

  private async releaseLease(): Promise<void> {
    const lease = this.lease;
    this.lease = undefined;
    if (!lease) return;
    try {
      if ((await readFile(lease, "utf8")) === this.owner) await unlink(lease);
    } catch (error) {
      if (errorCode(error) !== "ENOENT") throw error;
    }
  }

  private async acquireLease(repo: Repository): Promise<void> {
    const lease = join(repo.commonDir, "glsp-modeler-git-sync.lock");
    if (this.lease && this.lease !== lease) await this.releaseLease();
    if (
      this.lease === lease &&
      (await readFile(lease, "utf8").catch(() => undefined)) === this.owner
    )
      return;
    this.lease = undefined;
    try {
      await writeFile(lease, this.owner, { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (errorCode(error) === "EEXIST") {
        throw new GitBlocked(
          `Git automation is locked at ${lease}. Another worker may own this repository.`,
        );
      }
      throw error;
    }
    this.lease = lease;
  }

  private async loadSchedule(repo: Repository, branch: string): Promise<Schedule> {
    if (this.schedule?.repoRoot === repo.root && this.schedule.branch === branch)
      return this.schedule;
    this.commitRetryAt = this.pushRetryAt = 0;
    this.savedSchedule = undefined;
    const cache = join(repo.storage, ".cache");
    if ((await exists(cache)) && !(await lstat(cache)).isDirectory()) {
      throw new Error("The Git schedule cache path must be a directory inside storage.");
    }
    let raw: string;
    try {
      const path = join(cache, "git-sync.json");
      if (!(await lstat(path)).isFile())
        throw new Error("The Git schedule cache must be a regular file.");
      raw = await readFile(path, "utf8");
    } catch (error) {
      if (errorCode(error) !== "ENOENT") throw error;
      return { version: 1, repoRoot: repo.root, branch };
    }
    try {
      const saved = JSON.parse(raw) as Partial<Schedule> | null;
      if (saved?.version === 1 && saved.repoRoot === repo.root && saved.branch === branch) {
        const restored: Schedule = {
          version: 1,
          repoRoot: repo.root,
          branch,
          commit: isActivity(saved.commit) ? saved.commit : undefined,
          push: isActivity(saved.push) ? saved.push : undefined,
          pushed:
            typeof saved.pushed?.destination === "string" && typeof saved.pushed.head === "string"
              ? saved.pushed
              : undefined,
        };
        this.savedSchedule = JSON.stringify(restored);
        return restored;
      }
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    return { version: 1, repoRoot: repo.root, branch };
  }

  private async saveSchedule(repo: Repository, schedule: Schedule): Promise<void> {
    const serialized = JSON.stringify(schedule);
    if (serialized === this.savedSchedule) return;
    if (!schedule.commit && !schedule.push && !schedule.pushed && this.savedSchedule === undefined)
      return;
    const cache = join(repo.storage, ".cache");
    await mkdir(cache, { recursive: true });
    if (!(await lstat(cache)).isDirectory())
      throw new Error("The Git schedule cache path must be a directory inside storage.");
    const path = join(cache, "git-sync.json");
    const temporary = join(cache, `git-sync-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, `${serialized}\n`, { flag: "wx", mode: 0o600 });
      await rename(temporary, path);
      this.savedSchedule = serialized;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  private async run(now: number): Promise<GitSyncStatus> {
    try {
      const repo = await findRepository(this.storageRoot);
      this.current.repoRoot = repo?.root;
      this.current.branch = undefined;
      if (!repo) {
        await this.releaseLease();
        this.setBoth({
          state: "blocked",
          message: "No existing Git worktree contains the storage directory.",
        });
        return this.status();
      }
      await this.acquireLease(repo);
      const branchResult = await git(repo.root, ["symbolic-ref", "--quiet", "HEAD"]);
      if (branchResult.code === 1)
        throw new GitBlocked("Git HEAD is detached. Check out a branch to resume automation.");
      if (branchResult.code !== 0) throw gitError(branchResult, "Git branch discovery");
      const branchRef = branchResult.output.trim();
      if (!branchRef.startsWith("refs/heads/"))
        throw new GitBlocked("Git HEAD does not point to a branch.");
      const branch = branchRef.slice("refs/heads/".length);
      this.current.branch = branch;
      const schedule = (this.schedule = await this.loadSchedule(repo, branch));
      if (this.config.commit.enabled) await this.advanceCommit(repo, branchRef, schedule, now);
      if (this.config.push.enabled) await this.advancePush(repo, branchRef, schedule, now);
      await this.saveSchedule(repo, schedule);
    } catch (error) {
      this.setBoth({
        state: error instanceof GitBlocked ? "blocked" : "error",
        message: errorMessage(error),
      });
    }
    return this.status();
  }

  private async advanceCommit(
    repo: Repository,
    branchRef: string,
    schedule: Schedule,
    now: number,
  ): Promise<void> {
    let due: number | undefined;
    try {
      const changes = await sourceChanges(repo, this.isSourcePath);
      if (!changes.source.length) {
        schedule.commit = undefined;
        this.commitRetryAt = 0;
        this.setStatus(
          "commit",
          changes.hasStagedSource
            ? {
                state: "blocked",
                message: "Source files staged by another Git operation require a manual commit.",
              }
            : { state: "clean" },
        );
        return;
      }

      schedule.commit = updateActivity(
        schedule.commit,
        await changeFingerprint(repo, changes.source),
        now,
      );
      if (this.notifiedAt !== undefined && this.notifiedAt <= now) {
        schedule.commit.lastAt = Math.max(schedule.commit.lastAt, this.notifiedAt);
      }
      due = Math.max(dueAt(schedule.commit, this.config.commit), this.commitRetryAt);
      if (now < due) {
        this.setStatus(
          "commit",
          now < this.commitRetryAt
            ? { ...this.current.commit, dueAt: due }
            : { state: "waiting", dueAt: due },
        );
        return;
      }

      const committed = await this.withSourceLock(() =>
        commitSources(repo, branchRef, this.isSourcePath),
      );
      schedule.commit = undefined;
      this.commitRetryAt = 0;
      this.setStatus(
        "commit",
        committed ? { state: "succeeded", lastSuccessAt: now } : { state: "clean" },
      );
    } catch (error) {
      this.commitRetryAt = now + retryMs;
      this.setStatus("commit", {
        state: error instanceof GitBlocked ? "blocked" : "error",
        message: errorMessage(error),
        dueAt: Math.max(due ?? now, this.commitRetryAt),
      });
    }
  }

  private async advancePush(
    repo: Repository,
    branchRef: string,
    schedule: Schedule,
    now: number,
  ): Promise<void> {
    if (now < this.pushRetryAt) return;
    try {
      const target = await pushTarget(repo, schedule.branch, branchRef, this.config.push.remote);
      const destination = JSON.stringify([target.remote, target.destination]);
      const headResult = await git(repo.root, ["rev-parse", "--verify", "--quiet", branchRef]);
      if (headResult.code !== 0 && headResult.code !== 1)
        throw gitError(headResult, "Git branch lookup");
      const head = headResult.output.trim();
      const trackingResult = await git(repo.root, [
        "rev-parse",
        "--verify",
        "--quiet",
        target.upstream,
      ]);
      if (trackingResult.code !== 0 && trackingResult.code !== 1)
        throw gitError(trackingResult, "Git upstream lookup");
      const tracking = trackingResult.output.trim();
      if (
        !head ||
        head === tracking ||
        (schedule.pushed?.destination === destination && schedule.pushed.head === head)
      ) {
        schedule.push = undefined;
        this.setStatus("push", { state: "clean" });
        return;
      }
      let behind = 0;
      if (tracking) {
        const counts = await checkedGit(repo.root, [
          "rev-list",
          "--left-right",
          "--count",
          `${tracking}...${head}`,
        ]);
        const [remoteOnly, localOnly] = counts.trim().split(/\s+/).map(Number);
        if (!localOnly) {
          schedule.push = undefined;
          this.setStatus("push", { state: "clean" });
          return;
        }
        behind = remoteOnly;
      }

      const scope = `${destination}\n`;
      const pending = schedule.push?.fingerprint.startsWith(scope) ? schedule.push : undefined;
      schedule.push = updateActivity(pending, `${scope}${head}`, now);
      schedule.push.lastAt = Math.max(
        schedule.push.lastAt,
        schedule.commit?.lastAt ?? 0,
        this.notifiedAt !== undefined && this.notifiedAt <= now ? this.notifiedAt : 0,
      );
      const due = dueAt(schedule.push, this.config.push);
      if (behind) {
        throw new GitBlocked(
          "The local Git branch and upstream have diverged. Resolve the divergence manually.",
        );
      }
      if (now < due) {
        this.setStatus("push", { state: "waiting", dueAt: due });
        return;
      }

      await checkedGit(repo.root, [
        "push",
        "--porcelain",
        "--no-force",
        "--no-mirror",
        "--no-follow-tags",
        "--recurse-submodules=no",
        "--",
        target.remote,
        `${head}:${target.destination}`,
      ]);
      schedule.pushed = { destination, head };
      schedule.push = undefined;
      this.setStatus("push", { state: "succeeded", lastSuccessAt: now });
    } catch (error) {
      this.pushRetryAt = now + retryMs;
      this.setStatus("push", {
        state: error instanceof GitBlocked ? "blocked" : "error",
        message: errorMessage(error),
        dueAt: this.pushRetryAt,
      });
    }
  }
}
