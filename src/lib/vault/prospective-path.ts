import * as syncFs from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { AllowedPathPolicy, resolveAllowedPathSync } from "./allowed-path.ts";
import { assertUtf8Text } from "./utf8.ts";

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException)?.code === "ENOENT";
const components = (value: string): string[] =>
  value.split(process.platform === "win32" ? /[\\/]/ : "/").filter(Boolean);

/** Expand link components before interpreting subsequent `..` segments. */
class ProspectivePath {
  current: string;
  private readonly pending: string[];
  private links = 0;

  constructor(filename: string) {
    if (!filename || filename.includes("\0"))
      throw new FrameworkError("PATH", "A filesystem path must be nonempty and contain no NUL.");
    assertUtf8Text(filename);
    const absolute = path.isAbsolute(filename)
      ? filename
      : `${process.cwd()}${path.sep}${filename}`;
    this.current = path.parse(absolute).root;
    this.pending = components(absolute.slice(this.current.length)).reverse();
  }

  next(): string | undefined {
    while (this.pending.length) {
      const part = this.pending.pop();
      if (part === undefined || part === ".") continue;
      if (part === "..") {
        this.current = path.dirname(this.current);
        continue;
      }
      return path.join(this.current, part);
    }
    return undefined;
  }

  follow(target: string): void {
    if (++this.links > 40)
      throw new FrameworkError("PATH", "A prospective storage path has too many symbolic links.");
    assertUtf8Text(target);
    if (path.isAbsolute(target)) {
      this.current = path.parse(target).root;
      target = target.slice(this.current.length);
    }
    this.pending.push(...components(target).reverse());
  }

  accept(candidate: string, info?: syncFs.Stats): void {
    if (info && this.pending.length && !info.isDirectory())
      throw new FrameworkError("PATH", "A prospective storage path ancestor is not a directory.");
    this.current = candidate;
  }
}

/**
 * Metadata-only alias inspection for preflight checks. Unlike operational path
 * resolution, this follows a dangling directory link to its prospective target
 * without creating it. Never use this helper to authorize a source read/write.
 */
export async function resolveProspectiveAllowedPath(
  filename: string,
  allowedRoots: readonly string[],
): Promise<string> {
  const policy = await AllowedPathPolicy.create(allowedRoots);
  const state = new ProspectivePath(filename);
  for (let candidate = state.next(); candidate !== undefined; candidate = state.next()) {
    let info: syncFs.Stats | undefined;
    try {
      info = await fs.lstat(candidate);
    } catch (error) {
      if (!missing(error)) throw error;
    }
    if (info?.isSymbolicLink()) state.follow(await fs.readlink(candidate));
    else state.accept(candidate, info);
  }
  return policy.resolve(state.current, { allowMissing: true });
}

/** Synchronous metadata-only counterpart for synchronous SQLite constructors. */
export function resolveProspectiveAllowedPathSync(
  filename: string,
  allowedRoots: readonly string[],
): string {
  const state = new ProspectivePath(filename);
  for (let candidate = state.next(); candidate !== undefined; candidate = state.next()) {
    let info: syncFs.Stats | undefined;
    try {
      info = syncFs.lstatSync(candidate);
    } catch (error) {
      if (!missing(error)) throw error;
    }
    if (info?.isSymbolicLink()) state.follow(syncFs.readlinkSync(candidate));
    else state.accept(candidate, info);
  }
  return resolveAllowedPathSync(state.current, allowedRoots, { allowMissing: true });
}
