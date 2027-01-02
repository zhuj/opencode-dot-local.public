import * as syncFs from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { assertUtf8Text } from "./utf8.ts";

export interface AllowedPathOptions {
  /** Resolve an absent tail without creating it. Dangling links are never creation targets. */
  readonly allowMissing?: boolean;
}

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException)?.code === "ENOENT";

function absolutePath(filename: string): string {
  if (!filename || filename.includes("\0"))
    throw new FrameworkError("PATH", "A filesystem path must be nonempty and contain no NUL.");
  assertUtf8Text(filename);
  return path.resolve(filename);
}

function inside(root: string, filename: string): boolean {
  const relative = path.relative(root, filename);
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

function assertAllowed(filename: string, roots: readonly string[]): void {
  if (!roots.some((root) => inside(root, filename)))
    throw new FrameworkError("PATH", "The resolved storage path is outside the allowed roots.");
}

function assertRoots(roots: readonly string[]): void {
  if (roots.length === 0)
    throw new FrameworkError("CONFIG", "Symlink access requires at least one allowed root.");
}

function resolutionError(error: unknown, isLink: boolean): never {
  if (isLink && (missing(error) || (error as NodeJS.ErrnoException)?.code === "ELOOP"))
    throw new FrameworkError(
      "PATH",
      "A storage symlink is dangling or cyclic.",
      {},
      { cause: error },
    );
  throw error;
}

/** Canonical authorization roots shared by the descriptor-backed filesystem. */
export class AllowedPathPolicy {
  private constructor(private readonly roots: readonly string[]) {}

  static async create(allowedRoots: readonly string[]): Promise<AllowedPathPolicy> {
    assertRoots(allowedRoots);
    const roots = await Promise.all(
      allowedRoots.map(async (root) => {
        const absolute = await fs.realpath(absolutePath(root));
        if (!(await fs.lstat(absolute)).isDirectory())
          throw new FrameworkError("CONFIG", "An allowed symlink root must be a directory.");
        return absolute;
      }),
    );
    return new AllowedPathPolicy([...new Set(roots)]);
  }

  async resolve(filename: string, options: AllowedPathOptions = {}): Promise<string> {
    let current = absolutePath(filename);
    const tail: string[] = [];
    let absent: unknown;
    for (;;) {
      let stat: syncFs.Stats;
      try {
        stat = await fs.lstat(current);
      } catch (error) {
        if (!missing(error)) throw error;
        absent ??= error;
        const parent = path.dirname(current);
        if (parent === current) throw error;
        tail.unshift(path.basename(current));
        current = parent;
        continue;
      }
      let resolved: string;
      try {
        resolved = await fs.realpath(current);
      } catch (error) {
        resolutionError(error, stat.isSymbolicLink());
      }
      if (tail.length && !(await fs.lstat(resolved)).isDirectory())
        throw new FrameworkError("PATH", "A storage path ancestor must be a directory.");
      const result = path.join(resolved, ...tail);
      assertAllowed(result, this.roots);
      if (absent && !options.allowMissing) throw absent;
      return result;
    }
  }
}

/**
 * Resolve an absolute or logical path against explicit trusted roots. The caller
 * retains the logical path and resolves it for each operation; this helper does
 * not pin an open descriptor. Use ConfinedFilesystem for guarded file operations.
 */
export async function resolveAllowedPath(
  filename: string,
  allowedRoots: readonly string[],
  options: AllowedPathOptions = {},
): Promise<string> {
  return (await AllowedPathPolicy.create(allowedRoots)).resolve(filename, options);
}

/** Synchronous counterpart for APIs that must open a cache synchronously. */
export function resolveAllowedPathSync(
  filename: string,
  allowedRoots: readonly string[],
  options: AllowedPathOptions = {},
): string {
  assertRoots(allowedRoots);
  const roots = allowedRoots.map((root) => {
    const absolute = syncFs.realpathSync(absolutePath(root));
    if (!syncFs.lstatSync(absolute).isDirectory())
      throw new FrameworkError("CONFIG", "An allowed symlink root must be a directory.");
    return absolute;
  });
  let current = absolutePath(filename);
  const tail: string[] = [];
  let absent: unknown;
  for (;;) {
    let stat: syncFs.Stats;
    try {
      stat = syncFs.lstatSync(current);
    } catch (error) {
      if (!missing(error)) throw error;
      absent ??= error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      tail.unshift(path.basename(current));
      current = parent;
      continue;
    }
    let resolved: string;
    try {
      resolved = syncFs.realpathSync(current);
    } catch (error) {
      resolutionError(error, stat.isSymbolicLink());
    }
    if (tail.length && !syncFs.lstatSync(resolved).isDirectory())
      throw new FrameworkError("PATH", "A storage path ancestor must be a directory.");
    const result = path.join(resolved, ...tail);
    assertAllowed(result, roots);
    if (absent && !options.allowMissing) throw absent;
    return result;
  }
}
