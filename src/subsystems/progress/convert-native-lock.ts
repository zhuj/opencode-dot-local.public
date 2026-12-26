import path from "node:path";
import {
  ConfiguredDatabaseBinding,
  prepareConfiguredDatabasePath,
} from "../../lib/storage-initialization.ts";

/**
 * R3-C4: build the SAME cross-process coordination lock ordinary facade
 * mutations hold (FileStore's SqliteProcessLock over the configured
 * coordination database), so root-direct conversion writes fence
 * against editor/doctor writers. Returns undefined when no usable
 * coordination path can be derived from the config.
 */
export async function createConversionCoordinationLock(
  config: {
    readonly root: string;
    readonly sqlite?: {
      readonly lockPath?: string;
      readonly driver?: "better-sqlite3" | "bun";
      readonly customSQLite?: string;
    };
    readonly sync?: {
      readonly lockTimeoutMs?: number;
      readonly allowedSymlinkRoots?: readonly string[];
    };
  },
  projectRoot: string,
): Promise<
  | {
      readonly lock: <A>(work: () => Promise<A>, signal?: AbortSignal) => Promise<A>;
      readonly verify: () => Promise<void>;
      readonly close: () => Promise<void>;
    }
  | undefined
> {
  try {
    const { SqliteProcessLock } = await import("../../lib/sqlite/process-lock.ts");
    const lockPath = config.sqlite?.lockPath;
    if (lockPath === ":memory:") return undefined;
    const logical =
      lockPath === undefined
        ? path.join(path.resolve(projectRoot, config.root), ".object-mcp-lock.sqlite")
        : path.resolve(projectRoot, lockPath);
    const roots = config.sync?.allowedSymlinkRoots;
    const physical = await prepareConfiguredDatabasePath(logical, roots);
    const coordination = await SqliteProcessLock.open({
      path: physical,
      ...(config.sqlite?.driver === undefined ? {} : { driver: config.sqlite.driver }),
      ...(config.sqlite?.customSQLite === undefined
        ? {}
        : { customSQLite: config.sqlite.customSQLite }),
      ...(config.sync?.lockTimeoutMs === undefined ? {} : { timeoutMs: config.sync.lockTimeoutMs }),
    });
    try {
      const binding = ConfiguredDatabaseBinding.capture(logical, coordination.path, roots);
      return {
        lock: (work, signal) =>
          coordination.run(async () => {
            await binding.verify();
            const result = await work();
            await binding.verify();
            return result;
          }, signal),
        verify: () => binding.verify(),
        close: () => coordination.close(),
      };
    } catch (error) {
      await coordination.close();
      throw error;
    }
  } catch {
    return undefined;
  }
}
