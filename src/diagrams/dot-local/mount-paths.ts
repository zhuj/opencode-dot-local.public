import { lstat, realpath, statfs } from "node:fs/promises";
import path from "node:path";
import { resolveConfiguredDatabasePath } from "../../lib/storage-initialization.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { DomainError } from "../contracts.js";

export async function openModelDirectory(absolute: string): Promise<ConfinedDirectory> {
  if ((await realpath(absolute)) !== absolute) throw invalidStoragePath();
  const descriptors =
    process.platform === "linux" &&
    (await statfs("/proc/self/fd").catch(() => undefined))?.type === 0x9fa0;
  return ConfinedDirectory.openAbsolute(absolute, descriptors, undefined, absolute, async () => {
    if ((await realpath(absolute)) !== absolute) throw invalidStoragePath();
  });
}

export function invalidStoragePath(): DomainError {
  return new DomainError(
    "INVALID_STORAGE_PATH",
    "Model storage must be a real directory below its configured parent.",
    [],
    400,
  );
}

export async function withModelChild<T>(
  parent: ConfinedDirectory,
  options: { readonly id: string; readonly create?: boolean },
  work: (directory: ConfinedDirectory) => Promise<T>,
): Promise<T> {
  const model = await parent.open(options.id, options.create);
  try {
    const child = await model.open(".local", options.create);
    try {
      return await work(child);
    } finally {
      await child.close();
    }
  } finally {
    await model.close();
  }
}

const sidecars = ["", "-journal", "-wal", "-shm"];

/** Resolve aliases before creating Studio, including aliases to native coordination files. */
export async function assertSeparateStudioCache(
  studioPath: string,
  storage: string,
  source: FrameworkConfig,
): Promise<void> {
  const nativePaths = [
    source.sqlite.path,
    source.sqlite.lockPath ?? path.join(source.root, ".object-mcp-lock.sqlite"),
  ].filter((name) => name !== ":memory:");
  async function fileFamily(filename: string, roots?: readonly string[]) {
    const physical = await resolveConfiguredDatabasePath(filename, roots);
    return Promise.all(
      sidecars.map(async (suffix) => {
        const candidate = await resolveConfiguredDatabasePath(physical + suffix, roots);
        const stat = await lstat(candidate, { bigint: true }).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          },
        );
        return { candidate, stat };
      }),
    );
  }
  const studio = await fileFamily(studioPath, [storage]);
  for (const filename of nativePaths) {
    const native = await fileFamily(filename, source.sync.allowedSymlinkRoots);
    if (
      studio.some((left) =>
        native.some(
          (right) =>
            left.candidate === right.candidate ||
            (left.stat &&
              right.stat &&
              left.stat.dev === right.stat.dev &&
              left.stat.ino === right.stat.ino),
        ),
      )
    )
      throw new DomainError(
        "INVALID_STORAGE_CONFIG",
        "Studio cannot share a native object cache, coordination file, or SQLite sidecar.",
        [],
        409,
      );
  }
}
