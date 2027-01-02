import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { resolveAllowedPath } from "../vault/allowed-path.ts";
import { checksum } from "../vault/checksums.ts";
import { errorCode } from "../vault/confined-directory.ts";
import { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import {
  assertLegacyStoragePath,
  bootstrapLegacyVault,
  LEGACY_VAULT_EFFECTS,
  type LegacyVaultAdmission,
  type OwnerBoundVaultAdmission,
  probeVaultAdmission,
  type VaultAdmission,
} from "../vault/owner-admission.ts";
import { OWNER_BOUND_STORAGE } from "../vault/owner-storage.ts";
import { REPAIR_RECOVERY_DIRECTORY } from "../vault/recovery-namespace.ts";
import type { RepairBackupKind, RepairBackups } from "../vault/repair-backups.ts";
import type { PreparedRepairCall } from "./apply.ts";
import {
  bytesFromPlan,
  conflict,
  ensureBackup,
  prepareRepairCall,
  result,
  SourceRepairError,
  safePath,
} from "./apply.ts";
import {
  openOwnerRepairWriter,
  readHeldRepairBytes,
  verifyPlanningSource,
} from "./owner-writer.ts";
import { makePlan, planChanged, snapshotOptions } from "./plan.ts";
import type { AnySourceRepairPlan, SourceRepairOptions, SourceRepairSession } from "./types.ts";
import {
  type HeldRepairAction,
  openRepairWriter,
  type RepairRootIdentity,
  type RepairWriter,
} from "./writer.ts";

export async function createSourceRepairSession(
  options: SourceRepairOptions,
): Promise<SourceRepairSession> {
  return createSession(options, false);
}

/** Trusted host composition when the old proposal differs from the authored assertion. */
export function createRoutedSourceRepairSession(
  options: SourceRepairOptions,
  legacyLockPath?: string,
): Promise<SourceRepairSession> {
  return createSession(options, false, undefined, legacyLockPath);
}

/** Exact owner-bound composition for an already admitted host. */
export function createOwnerBoundSourceRepairSession(
  options: SourceRepairOptions,
  admission?: OwnerBoundVaultAdmission,
  beforeWrite?: () => Promise<void>,
): Promise<SourceRepairSession> {
  return createSession(options, true, admission, undefined, beforeWrite);
}

async function createSession(
  options: SourceRepairOptions,
  ownerBound: boolean,
  admission?: OwnerBoundVaultAdmission,
  legacyLockPath?: string,
  beforeWrite?: () => Promise<void>,
): Promise<SourceRepairSession> {
  const settings = snapshotOptions(options);
  const readFiles = new ConfinedFilesystem(settings.root, {
    readOnly: true,
    createRoot: false,
    maxFileBytes: settings.maxBytes,
    confinement: settings.confinement,
    ...(settings.allowedSymlinkRoots ? { allowedSymlinkRoots: settings.allowedSymlinkRoots } : {}),
  });
  try {
    await readFiles.initialize();
  } catch {
    await readFiles.close();
    throw new SourceRepairError("ROOT_UNAVAILABLE", "The repair root is unavailable.");
  }
  const canonicalRoot = readFiles.root;
  let rootIdentity: RepairRootIdentity | undefined;
  try {
    await readFiles[OWNER_BOUND_STORAGE](async (root) => {
      const { dev, ino } = await root.handle.stat({ bigint: true });
      rootIdentity = { dev, ino };
    });
    if (!rootIdentity)
      throw new SourceRepairError("ROOT_UNAVAILABLE", "The repair root is unavailable.");
  } catch {
    await readFiles.close();
    throw new SourceRepairError("ROOT_UNAVAILABLE", "The repair root is unavailable.");
  }
  const admittedIdentity = rootIdentity;
  // Recovery storage is lazy: even a legacy planning session must not create it.
  let recoveryFiles: ConfinedFilesystem | undefined;
  let recoveryProof: LegacyVaultAdmission | undefined;
  const recover = async (files: ConfinedFilesystem) => {
    if (path.resolve(settings.recoveryRoot) === path.resolve(canonicalRoot)) return files;
    if (!recoveryFiles) {
      const route = await probeVaultAdmission({
        vaultPath: settings.recoveryRoot,
        confinement: settings.confinement,
        ...(settings.allowedSymlinkRoots
          ? { allowedSymlinkRoots: settings.allowedSymlinkRoots }
          : {}),
      });
      if (route.kind === "legacy-unmarked") recoveryProof = route;
      else {
        try {
          if (route.kind !== "missing")
            throw new SourceRepairError(
              "VAULT_PUBLICATION_REFUSED",
              "Legacy repair cannot write backups inside an owning vault.",
            );
          recoveryProof = await bootstrapLegacyVault(route);
        } finally {
          await route.close();
        }
      }
      recoveryFiles = new ConfinedFilesystem(settings.recoveryRoot, {
        createRoot: false,
        maxFileBytes: settings.maxBytes,
        confinement: settings.confinement,
        ...(settings.allowedSymlinkRoots
          ? { allowedSymlinkRoots: settings.allowedSymlinkRoots }
          : {}),
        [LEGACY_VAULT_EFFECTS]: recoveryProof,
      });
    }
    try {
      await recoveryFiles.initialize();
    } catch {
      throw new SourceRepairError("ROOT_UNAVAILABLE", "The repair recovery root is unavailable.");
    }
    return recoveryFiles;
  };
  const withBackups = async <A>(
    files: ConfinedFilesystem,
    held: HeldRepairAction | undefined,
    plan: AnySourceRepairPlan,
    signal: AbortSignal,
    work: (backups: RepairBackups) => Promise<A>,
  ) => {
    if (held) return held.withBackups(plan.actionId, work);
    const route = await select();
    if (route.kind !== "legacy-unmarked")
      throw new SourceRepairError(
        "VAULT_PUBLICATION_REFUSED",
        "Legacy repair authority is unavailable.",
      );
    await verifyLegacyTarget(route, plan.sourcePath);
    const backupFiles = await recover(files);
    const target = (kind: RepairBackupKind) =>
      kind === "original"
        ? plan.backupPath
        : `${REPAIR_RECOVERY_DIRECTORY}/backups/${plan.actionId}.rollback.bak`;
    return work({
      read: (kind) =>
        backupFiles.readBytes(target(kind), signal).catch((error: unknown) => {
          if (errorCode(error) === "ENOENT") return undefined;
          throw error;
        }),
      ensure: (kind, bytes) => ensureBackup(backupFiles, target(kind), bytes, signal),
    });
  };
  const closed = new AbortController();
  const pending = new Set<Promise<unknown>>();
  let writer: RepairWriter | undefined;
  let writablePromise: Promise<RepairWriter> | undefined;
  let closePromise: Promise<void> | undefined;
  const ensureOpen = () => {
    if (closed.signal.aborted) throw new SourceRepairError("CLOSED", "Repair session is closed.");
  };
  const withWork = <T>(work: () => Promise<T>): Promise<T> => {
    ensureOpen();
    const task = Promise.resolve()
      .then(work)
      .catch((error: unknown) => {
        if (error instanceof SourceRepairError) throw error;
        if (error instanceof FrameworkError)
          throw new SourceRepairError(
            error.code,
            "Repair operation was blocked by the source boundary.",
          );
        if (error instanceof Error && error.name === "AbortError")
          throw new SourceRepairError("ABORTED", "Repair operation was aborted.");
        throw new SourceRepairError("SOURCE_IO", "Source repair operation could not be completed.");
      });
    pending.add(task);
    void task.finally(() => pending.delete(task)).catch(() => undefined);
    return task;
  };
  const replacementPlan = (input: Parameters<SourceRepairSession["planReplacement"]>[0]) => {
    const snapshot = {
      sourcePath: input.sourcePath,
      payload: Uint8Array.from(input.payload),
      ...(input.expectedChecksum === undefined ? {} : { expectedChecksum: input.expectedChecksum }),
    };
    return withWork(async () => {
      await verifyPlanningSource(readFiles, snapshot.sourcePath);
      return planChanged(readFiles, settings.maxBytes, "replace", snapshot, closed.signal);
    });
  };
  const patchPlan = (input: Parameters<SourceRepairSession["planPatch"]>[0]) => {
    const snapshot = {
      sourcePath: input.sourcePath,
      edits: input.edits.map((edit) => ({ ...edit, insert: Uint8Array.from(edit.insert) })),
      ...(input.expectedChecksum === undefined ? {} : { expectedChecksum: input.expectedChecksum }),
    };
    return withWork(async () => {
      await verifyPlanningSource(readFiles, snapshot.sourcePath);
      return planChanged(readFiles, settings.maxBytes, "patch", snapshot, closed.signal);
    });
  };
  let selection: Promise<VaultAdmission> | undefined;
  const select = () =>
    (selection ??= probeVaultAdmission({
      vaultPath: settings.root,
      confinement: settings.confinement,
      ...(settings.allowedSymlinkRoots
        ? { allowedSymlinkRoots: settings.allowedSymlinkRoots }
        : {}),
      ...(settings.lockPath === undefined ? {} : { assertedCoordinatorPath: settings.lockPath }),
    }));
  const verifyLegacyTarget = async (proof: LegacyVaultAdmission, relative: string) => {
    safePath(relative);
    const logicalPath = path.join(settings.root, relative);
    const physical = settings.allowedSymlinkRoots
      ? await resolveAllowedPath(logicalPath, settings.allowedSymlinkRoots, { allowMissing: true })
      : logicalPath;
    await assertLegacyStoragePath(proof, physical);
  };

  const writable = async (target: string): Promise<RepairWriter> => {
    await beforeWrite?.();
    const selected = ownerBound ? admission : await select();
    if (selected?.kind === "missing")
      throw new SourceRepairError("ROOT_CHANGED", "Repair root changed.");
    if (selected?.kind === "legacy-unmarked") await verifyLegacyTarget(selected, target);
    if (!writablePromise) {
      const opened =
        ownerBound || selected?.kind === "owner-bound"
          ? openOwnerRepairWriter(
              settings,
              canonicalRoot,
              admittedIdentity,
              selected?.kind === "owner-bound" ? selected : undefined,
            )
          : openRepairWriter(
              legacyLockPath === undefined ? settings : { ...settings, lockPath: legacyLockPath },
              canonicalRoot,
              admittedIdentity,
              selected,
            );
      writablePromise = opened.then((value) => {
        writer = value;
        return value;
      });
      void writablePromise.catch(() => {
        writablePromise = undefined;
      });
    }
    return writablePromise;
  };
  const requireNotAborted = (signal: AbortSignal) => {
    if (signal.aborted) throw new SourceRepairError("ABORTED", "Repair operation was aborted.");
  };
  const admittedWriter = async (signal: AbortSignal, target: string) => {
    requireNotAborted(signal);
    try {
      const ready = await writable(target);
      requireNotAborted(signal);
      return ready;
    } catch (error) {
      requireNotAborted(signal);
      throw error;
    }
  };
  const missingBackup = (held: HeldRepairAction | undefined, error: unknown): undefined => {
    if (!held || errorCode(error) === "ENOENT") return undefined;
    throw error;
  };
  const applyPlan = async (plan: AnySourceRepairPlan, approval: PreparedRepairCall["approval"]) => {
    if (plan.operation === "replace" || plan.operation === "patch") {
      if (plan.sourcePath === plan.backupPath) conflict();
    }
    if (plan.operation === "salvage" && plan.sourcePath === plan.destinationPath) conflict();
    if (plan.operation === "salvage" && plan.destinationPath === plan.backupPath) conflict();
    const signal = approval.signal
      ? AbortSignal.any([closed.signal, approval.signal])
      : closed.signal;
    const target = plan.operation === "salvage" ? plan.destinationPath : plan.sourcePath;
    safePath(target);
    const { files, run } = await admittedWriter(signal, target);
    return run(async (held) => {
      const scope = held?.scope;
      const read = (relative: string) =>
        scope
          ? readHeldRepairBytes(files, scope, relative, signal)
          : files.readBytes(relative, signal);
      const desired = bytesFromPlan(plan, settings.maxBytes);
      if (plan.operation === "draft") {
        const existing = await read(target).catch((error: unknown) => {
          if (errorCode(error) === "ENOENT") return undefined;
          throw error;
        });
        if (existing) {
          if (checksum(existing) === plan.afterChecksum) return result("already-applied", target);
          conflict();
        }
        await files.writeBytes(target, desired, { expectedChecksum: null }, signal);
        return result("committed", target);
      }
      if (plan.operation === "salvage") {
        const source = await read(plan.sourcePath);
        if (checksum(source) !== plan.beforeChecksum || checksum(source) !== plan.afterChecksum)
          conflict();
        const existing = await read(target).catch((error: unknown) => {
          if (errorCode(error) === "ENOENT") return undefined;
          throw error;
        });
        if (existing) {
          if (checksum(existing) === plan.afterChecksum) return result("already-applied", target);
          conflict();
        }
        await files.writeBytes(target, source, { expectedChecksum: null }, signal);
        return result("committed", target);
      }
      let current: Uint8Array;
      try {
        current = await read(plan.sourcePath);
      } catch (error) {
        if (errorCode(error) === "ENOENT") conflict();
        throw error;
      }
      const currentHash = checksum(current);
      if (currentHash !== plan.beforeChecksum && currentHash !== plan.afterChecksum) conflict();
      return withBackups(files, held, plan, signal, async (backups) => {
        if (currentHash === plan.afterChecksum) {
          const backup = await backups
            .read("original")
            .catch((error: unknown) => missingBackup(held, error));
          if (backup && checksum(backup) === plan.beforeChecksum) {
            if (held && checksum(await read(plan.sourcePath)) !== plan.afterChecksum) conflict();
            return result("already-applied", plan.sourcePath);
          }
        }
        if (currentHash !== plan.beforeChecksum || plan.beforeChecksum === null) conflict();
        const source = held ? await read(plan.sourcePath) : current;
        if (checksum(source) !== plan.beforeChecksum) conflict();
        await backups.ensure("original", source);
        await files.writeBytes(
          plan.sourcePath,
          desired,
          { expectedChecksum: plan.beforeChecksum },
          signal,
        );
        return result("committed", plan.sourcePath);
      });
    }, signal);
  };
  const rollback = async (plan: AnySourceRepairPlan, approval: PreparedRepairCall["approval"]) => {
    if (plan.operation !== "replace")
      throw new SourceRepairError("UNSUPPORTED", "Only replacement plans can be rolled back.");
    const signal = approval.signal
      ? AbortSignal.any([closed.signal, approval.signal])
      : closed.signal;
    safePath(plan.sourcePath);
    const { files, run } = await admittedWriter(signal, plan.sourcePath);
    return run(async (held) => {
      const scope = held?.scope;
      const read = () =>
        scope
          ? readHeldRepairBytes(files, scope, plan.sourcePath, signal)
          : files.readBytes(plan.sourcePath, signal);
      const current = await read();
      const currentHash = checksum(current);
      if (currentHash !== plan.beforeChecksum && currentHash !== plan.afterChecksum) conflict();
      return withBackups(files, held, plan, signal, async (backups) => {
        const original = await backups.read("original");
        if (!original)
          throw new SourceRepairError("SOURCE_IO", "The original repair backup is unavailable.");
        if (checksum(original) !== plan.beforeChecksum) conflict();
        if (currentHash === plan.beforeChecksum) {
          const rollbackBackup = await backups
            .read("rollback")
            .catch((error: unknown) => missingBackup(held, error));
          if (rollbackBackup && checksum(rollbackBackup) === plan.afterChecksum) {
            if (held && checksum(await read()) !== plan.beforeChecksum) conflict();
            return result("already-applied", plan.sourcePath);
          }
          conflict();
        }
        const source = held ? await read() : current;
        if (checksum(source) !== plan.afterChecksum) conflict();
        await backups.ensure("rollback", source);
        await files.writeBytes(
          plan.sourcePath,
          original,
          { expectedChecksum: plan.afterChecksum },
          signal,
        );
        return result("committed", plan.sourcePath);
      });
    }, signal);
  };
  const session: SourceRepairSession = {
    planReplacement: replacementPlan,
    planPatch: patchPlan,
    planDraft: (input) => {
      const sourcePath = input.sourcePath;
      const payload = Uint8Array.from(input.payload);
      return withWork(async () => {
        if (payload.byteLength > settings.maxBytes) throw new RangeError("Draft exceeds maxBytes.");
        return makePlan("draft", sourcePath, null, payload);
      });
    },
    planSalvage: (input) => {
      const sourcePath = input.sourcePath;
      const destinationPath = input.destinationPath;
      return withWork(async () => {
        safePath(destinationPath);
        await verifyPlanningSource(readFiles, sourcePath);
        const source = await readFiles.readBytes(sourcePath, closed.signal);
        if (source.byteLength > settings.maxBytes) throw new RangeError("Source exceeds maxBytes.");
        return makePlan("salvage", sourcePath, source, source, { destinationPath });
      });
    },
    apply: (plan, approval) => {
      const captured = prepareRepairCall(plan, approval, settings.maxBytes, ensureOpen);
      if ("failure" in captured) return Promise.reject(captured.failure);
      return withWork(() => applyPlan(captured.prepared.plan, captured.prepared.approval));
    },
    rollbackReplace: (plan, approval) => {
      const captured = prepareRepairCall(plan, approval, settings.maxBytes, ensureOpen);
      if ("failure" in captured) return Promise.reject(captured.failure);
      return withWork(() => rollback(captured.prepared.plan, captured.prepared.approval));
    },
    close: () => {
      if (closePromise) return closePromise;
      closed.abort();
      closePromise = (async () => {
        await Promise.allSettled([...pending]);
        const disposal = await Promise.allSettled([
          ...(writer ? [writer.close()] : []),
          readFiles.close(),
          ...(recoveryFiles ? [recoveryFiles.close()] : []),
          ...(recoveryProof ? [recoveryProof.close()] : []),
          ...(selection
            ? [
                selection.then(
                  (route) => route.close(),
                  () => undefined,
                ),
              ]
            : []),
        ]);
        if (disposal.some((entry) => entry.status === "rejected"))
          throw new SourceRepairError(
            "CLOSE_FAILED",
            "Repair session resources could not be closed.",
          );
      })();
      return closePromise;
    },
  };
  return session;
}
