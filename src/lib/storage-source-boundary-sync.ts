import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  realpathSync,
  type Stats,
  statfsSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { FrameworkError } from "./errors.ts";
import { resolveAllowedPathSync } from "./vault/allowed-path.ts";
import { pathComponents, sameIdentity } from "./vault/confined-directory.ts";
import { resolveProspectiveAllowedPathSync } from "./vault/prospective-path.ts";

const collision = (): never => {
  throw new FrameworkError(
    "CONFIG",
    "A configured database or its SQLite sidecars overlap an authoritative Markdown source.",
  );
};

function descriptorsAvailable(): boolean {
  if (process.platform !== "linux" || !constants.O_DIRECTORY || !constants.O_NOFOLLOW) return false;
  try {
    return statfsSync("/proc/self/fd").type === 0x9fa0;
  } catch {
    return false;
  }
}

/** Unresolved unrelated source links remain diagnostics for the normal scanner. */
function potentialFileTarget(
  filename: string,
  allowedRoots: readonly string[],
): string | undefined {
  try {
    return resolveProspectiveAllowedPathSync(filename, allowedRoots);
  } catch {
    return undefined;
  }
}

/**
 * Metadata-only preflight for synchronous SQLite hosts. A source link must not
 * turn an authored Markdown record into a database, journal, WAL, or SHM file.
 * Database paths are already authorized by the host; this check adds no roots.
 */
export function assertDatabaseSourcesDisjointSync(
  sourceRoot: string,
  databasePaths: readonly string[],
  allowedRoots: readonly string[],
  sourceDirectories: readonly string[] = [""],
): void {
  const destinations = new Set<string>();
  const identities = new Set<string>();
  for (const database of databasePaths) {
    if (database === ":memory:") continue;
    for (const suffix of ["", "-journal", "-wal", "-shm"]) {
      const candidate = path.resolve(`${database}${suffix}`);
      destinations.add(candidate);
      try {
        destinations.add(realpathSync(candidate));
        const info = statSync(candidate);
        identities.add(`${info.dev}:${info.ino}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }
  if (destinations.size === 0) return;
  const roots = allowedRoots.map((root) => realpathSync(root));
  const descriptorMode = descriptorsAvailable();
  const pending = sourceDirectories.map((directory) =>
    path.join(sourceRoot, ...pathComponents(directory, true)),
  );
  const visited = new Set<string>();
  const inspectFile = (logical: string, physical?: string, info?: Stats): void => {
    const resolved = physical ?? potentialFileTarget(logical, roots);
    if (resolved !== undefined && destinations.has(resolved)) collision();
    if (info !== undefined && identities.has(`${info.dev}:${info.ino}`)) collision();
  };
  while (pending.length) {
    const logical = pending.pop();
    if (logical === undefined) break;
    let physical: string;
    let before: Stats;
    try {
      physical = resolveAllowedPathSync(logical, roots);
      before = lstatSync(physical);
    } catch {
      // The normal source scanner reports unrelated missing/unsafe paths.
      continue;
    }
    if (!before.isDirectory()) continue;
    const directoryKey = `${before.dev}:${before.ino}`;
    if (visited.has(directoryKey)) continue;
    const descriptor = openSync(
      physical,
      constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | (constants.O_NOFOLLOW ?? 0),
    );
    try {
      const opened = fstatSync(descriptor);
      const anchor = descriptorMode ? `/proc/self/fd/${descriptor}` : physical;
      const verify = (): void => {
        const current = lstatSync(physical);
        if (
          !current.isDirectory() ||
          !sameIdentity(before, opened) ||
          !sameIdentity(current, opened) ||
          resolveAllowedPathSync(logical, roots) !== physical ||
          (descriptorMode && realpathSync(anchor) !== physical)
        )
          throw new FrameworkError("PATH", "Source directory changed during database preflight.");
      };
      verify();
      visited.add(directoryKey);
      for (const entry of readdirSync(anchor, { withFileTypes: true })) {
        if (entry.name.startsWith(".")) continue;
        const child = path.join(logical, entry.name);
        const markdown = entry.name.toLowerCase().endsWith(".md");
        let target: string;
        let info: Stats;
        try {
          if (entry.isSymbolicLink()) {
            target = resolveAllowedPathSync(child, roots);
            info = lstatSync(target);
          } else {
            target = path.join(physical, entry.name);
            info = lstatSync(path.join(anchor, entry.name));
            if (info.isSymbolicLink()) {
              target = resolveAllowedPathSync(child, roots);
              info = lstatSync(target);
            }
          }
        } catch {
          if (markdown) inspectFile(child);
          continue;
        }
        if (info.isDirectory()) pending.push(child);
        else if (markdown) inspectFile(child, target, info);
      }
      verify();
    } finally {
      closeSync(descriptor);
    }
  }
}
