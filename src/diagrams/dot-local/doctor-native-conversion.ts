import { randomUUID } from "node:crypto";
import { FrameworkError } from "../../lib/errors.ts";
import { FileStore } from "../../lib/filesystem.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import { OWNER_BOUND_STORAGE } from "../../lib/vault/owner-storage.ts";
import { createCoreRegistry } from "../../registry.ts";
import {
  type PreparedHeldDependencyConversion,
  prepareHeldDependencyConversion,
} from "../../subsystems/progress/convert-native-apply.ts";
import type { DoctorNativeObservation } from "./doctor-native.js";
import { SOURCE_FILE_MAX_BYTES, type SourceFiles } from "./source-files.js";

type Diagnosed = DoctorNativeObservation["legacyNativeDependsOn"][number];
type Entry = {
  readonly storageId: string;
  readonly recordId: string;
  readonly path: string;
  readonly state: "applied" | "failed";
  readonly reason?: string;
};

export interface OwnerBoundDoctorConversionOutcome {
  readonly backupDirectory?: string;
  readonly backups: readonly { storageId: string; path: string; backupPath: string }[];
  readonly results: readonly Entry[];
  readonly groups: readonly {
    storageId: string;
    backupDirectory?: string;
    results: readonly Entry[];
  }[];
  readonly error?: string;
}

function failureCode(error: unknown): string {
  if (error instanceof Error && error.name === "AbortError") return "ABORTED";
  if (error && typeof error === "object") {
    const code = Reflect.get(error, "code");
    if (typeof code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(code)) return code;
  }
  return "DOCTOR_NATIVE_CONVERSION_FAILED";
}

/** Convert only the diagnosed batch. Diagram leases stay owned by the selected-model handoff. */
export async function convertOwnerBoundDoctorDependencies({
  storageId,
  model,
  config,
  diagnosed,
  withEffectLease,
  verifyAdmission,
  verifyReviewed,
  signal,
}: {
  readonly storageId: string;
  readonly model: SourceFiles;
  readonly config: FrameworkConfig;
  readonly diagnosed: readonly Diagnosed[];
  readonly withEffectLease: <T>(work: () => Promise<T>) => Promise<T>;
  readonly verifyAdmission: () => Promise<void>;
  readonly verifyReviewed: () => Promise<void>;
  readonly signal?: AbortSignal;
}): Promise<OwnerBoundDoctorConversionOutcome> {
  const results = new Map<string, Entry>();
  const backups: { storageId: string; path: string; backupPath: string }[] = [];
  let backupDirectory: string | undefined;
  let error: string | undefined;
  let remainderReason = "NOT_ATTEMPTED";
  const failRecord = (recordId: string, path: string, reason: string) => ({
    storageId,
    recordId,
    path,
    state: "failed" as const,
    reason,
  });
  const registry = createCoreRegistry();
  const collection = registry.get("work_item").directory;
  try {
    await withEffectLease(() =>
      model.withDoctorNativeConversion(
        collection,
        async (scope) => {
          const evidence = await model.doctorEvidence(signal);
          const verifyBatch = async () => {
            signal?.throwIfAborted();
            await verifyReviewed();
            if ((await model.doctorEvidence(signal)) !== evidence)
              throw new FrameworkError(
                "PREIMAGE_CHANGED",
                "The admitted source tree changed before conversion.",
              );
          };
          await verifyBatch();
          if (
            diagnosed.length > 512 ||
            new Set(diagnosed.map((entry) => entry.path)).size !== diagnosed.length
          )
            throw new FrameworkError(
              "SOURCE_INVENTORY_INCOMPLETE",
              "Doctor cannot verify this batch of work-item paths.",
            );
          const reader = new FileStore(registry, config, { access: "read-only" });
          const prepared: PreparedHeldDependencyConversion[] = [];
          try {
            await reader.initialize();
            const scanned = await reader.scan("work_item", signal);
            if (!scanned.complete || scanned.conflictedKeys.length)
              throw new FrameworkError(
                "SOURCE_INVENTORY_INCOMPLETE",
                "The work-item inventory is not complete and unique.",
              );
            const current = new Map(scanned.documents.map((entry) => [entry.path, entry]));
            if (current.size !== scanned.documents.length)
              throw new FrameworkError(
                "SOURCE_INVENTORY_INCOMPLETE",
                "Multiple records claim one work-item path.",
              );
            for (const reviewed of diagnosed) {
              signal?.throwIfAborted();
              const entry = current.get(reviewed.path);
              if (!entry || entry.object.id !== reviewed.id || entry.checksum !== reviewed.checksum)
                throw new FrameworkError(
                  "PREIMAGE_CHANGED",
                  "The diagnosed work-item identity or bytes changed.",
                );
              prepared.push(
                await prepareHeldDependencyConversion(
                  config,
                  scope.lease,
                  entry,
                  await scope.pin(reviewed.path),
                  signal,
                ),
              );
            }
          } finally {
            await reader.close();
          }
          // The location, backup payloads and selected preimages are fixed before the first backup effect.
          const directory = `.doctor-backups/${randomUUID()}`;
          const manifestPath = `${directory}/manifest.json`;
          const copies = prepared.map((entry) =>
            Object.freeze({
              path: entry.path,
              backupPath: `${directory}/${entry.path}`,
              beforeChecksum: entry.checksum,
              verifiedChecksum: entry.checksum,
            }),
          );
          const manifest = `${JSON.stringify(
            {
              schema: "diagram-native-conversion-backup/v1",
              storageId,
              createdAt: new Date().toISOString(),
              files: copies,
            },
            null,
            2,
          )}\n`;
          await scope.withBackups(
            directory,
            async (backupScope, verifyJournal, backupIdentity, createDirectories) => {
              const io = new ConfinedFilesystem(model.root, {
                createRoot: false,
                confinement: "descriptor",
                maxFileBytes: SOURCE_FILE_MAX_BYTES,
                verifyMutation: verifyAdmission,
                [OWNER_BOUND_STORAGE]: () => backupScope,
              });
              const verifyEffects = async () => {
                signal?.throwIfAborted();
                await verifyAdmission();
                await verifyJournal("prepared.json");
              };
              const checkedCopies = new Map<string, string>();
              const verifyCopy = async (name: string, expected: string) => {
                const identity = await backupIdentity(name);
                if (
                  (checkedCopies.has(name) && checkedCopies.get(name) !== identity) ||
                  (await io.readText(name, signal)) !== expected ||
                  (await backupIdentity(name)) !== identity
                )
                  throw new FrameworkError(
                    "DOCTOR_BACKUP_CHANGED",
                    "A native conversion backup no longer matches its verified bytes and identity.",
                  );
                checkedCopies.set(name, identity);
              };
              try {
                await verifyBatch();
                for (const entry of prepared) await entry.verifyOriginal();
                await verifyEffects();
                backupDirectory = directory;
                await createDirectories(signal);
                for (const entry of prepared) {
                  const backupPath = `${directory}/${entry.path}`;
                  await io.write(backupPath, entry.original, { expectedChecksum: null }, signal);
                  await verifyCopy(backupPath, entry.original);
                  backups.push({ storageId, path: entry.path, backupPath });
                }
                await io.write(manifestPath, manifest, { expectedChecksum: null }, signal);
                await verifyCopy(manifestPath, manifest);
                await verifyBatch();
                for (const entry of prepared) {
                  if (entry.claimed) {
                    results.set(entry.path, failRecord(entry.recordId, entry.path, "CLAIMED"));
                    continue;
                  }
                  let published = false;
                  try {
                    const verifyWrite = async () => {
                      await verifyEffects();
                      await verifyCopy(manifestPath, manifest);
                      await verifyCopy(`${directory}/${entry.path}`, entry.original);
                    };
                    await verifyWrite();
                    await entry.publish(verifyWrite, () => {
                      published = true;
                    });
                    results.set(entry.path, {
                      storageId,
                      recordId: entry.recordId,
                      path: entry.path,
                      state: "applied",
                    });
                  } catch (cause) {
                    const reason = published ? "PUBLISH_UNCONFIRMED" : failureCode(cause);
                    results.set(entry.path, failRecord(entry.recordId, entry.path, reason));
                    error = reason;
                    break;
                  }
                }
              } finally {
                await io.close();
              }
            },
          );
        },
        signal,
      ),
    );
  } catch (cause) {
    error = failureCode(cause);
    remainderReason = error;
  }
  const entries = diagnosed.map(
    ({ id, path }) => results.get(path) ?? failRecord(id, path, remainderReason),
  );
  const backup = backupDirectory === undefined ? {} : { backupDirectory };
  return {
    ...backup,
    backups,
    results: entries,
    groups: [{ storageId, ...backup, results: entries }],
    ...(error === undefined
      ? {}
      : {
          error:
            backupDirectory === undefined
              ? error
              : `${error}: Review the retained backup generation and recorded per-item results before retrying.`,
        }),
  };
}
