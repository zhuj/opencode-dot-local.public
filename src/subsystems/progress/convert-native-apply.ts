import path from "node:path";
import { stringify } from "yaml";
import { FrameworkError } from "../../lib/errors.ts";
import type { FrameworkConfig, ObjectFacade, ReadObject } from "../../lib/types.ts";
import { ConfinedFilesystem } from "../../lib/vault/index.ts";
import {
  LEGACY_VAULT_EFFECTS,
  type LegacyVaultAdmission,
  probeVaultAdmission,
} from "../../lib/vault/owner-admission.ts";
import type { VaultPublicationTarget } from "../../lib/vault/owner-binding.ts";
import type { VaultPublicationLease } from "../../lib/vault/owner-coordinator.ts";
import { storageFilesystemOptions } from "../../storage-paths.ts";
import type { StorageMutationGuard } from "../file-storage.ts";
import {
  convertLegacyWorkItemRaw,
  isRecord,
  type ProgressDependencyConversionResult,
  rawStoredRecord,
  sha256Hex,
} from "./convert-native-core.ts";
import {
  verifyHeldConversionTarget,
  withOwnerBoundConversionLease,
  writeOwnerBoundConversion,
} from "./convert-native-lock.ts";
import { previewProgressDependencyConversions } from "./convert-native-preview.ts";

export { createConversionCoordinationLock } from "./convert-native-lock.ts";

import { createProgressRegistry } from "./registry.ts";

function hasActiveClaim(raw: unknown): boolean {
  const claim = isRecord(raw) && isRecord(raw.claim) ? raw.claim : undefined;
  const expiry = claim?.expiresAt;
  const expires =
    expiry instanceof Date
      ? expiry.getTime()
      : typeof expiry === "string"
        ? Date.parse(expiry)
        : Number.NaN;
  return Number.isFinite(expires) && expires > Date.now();
}

export interface HeldDoctorWorkItem {
  readonly target: VaultPublicationTarget;
  readonly original: string;
  readonly verifyTarget: (target: VaultPublicationTarget) => Promise<void>;
  readonly readCurrent: () => Promise<string>;
}

export interface PreparedHeldDependencyConversion {
  readonly path: string;
  readonly recordId: string;
  readonly checksum: string;
  readonly original: string;
  readonly claimed: boolean;
  readonly verifyOriginal: () => Promise<void>;
  readonly publish: (
    verifyAdmission: () => Promise<void>,
    notePublication: () => void,
  ) => Promise<void>;
}

/** Prepare one freshly observed record without acquiring a lock or accepting a new writer. */
export async function prepareHeldDependencyConversion(
  config: FrameworkConfig,
  lease: VaultPublicationLease,
  source: ReadObject,
  pinned: HeldDoctorWorkItem,
  signal?: AbortSignal,
): Promise<PreparedHeldDependencyConversion> {
  const { target, original } = pinned;
  const registry = createProgressRegistry();
  const collection = registry.get("work_item").directory;
  if (
    source.assurance ||
    (source.partial &&
      (source.identity.source !== "frontmatter" ||
        source.identity.id !== source.object.id ||
        source.identity.type !== "work_item"))
  )
    throw new FrameworkError(
      "UNVERIFIED_IDENTITY",
      "Doctor will not convert a work item identified only by its path.",
    );
  if (
    source.type !== "work_item" ||
    source.path !== `${collection}/${target.name}` ||
    target.logicalPath !== path.join(config.root, source.path) ||
    sha256Hex(original) !== source.checksum
  )
    throw new FrameworkError(
      "PREIMAGE_CHANGED",
      "The admitted work item does not match the observed source.",
    );
  const verifyOriginal = async () => {
    signal?.throwIfAborted();
    await verifyHeldConversionTarget(config, lease, target);
    await pinned.verifyTarget(target);
    if ((await pinned.readCurrent()) !== original)
      throw new FrameworkError(
        "PREIMAGE_CHANGED",
        "The work-item bytes changed before conversion.",
      );
  };
  await verifyOriginal();
  const raw = rawStoredRecord(source);
  const conversion = convertLegacyWorkItemRaw(raw);
  if (conversion.kind !== "candidate")
    throw new FrameworkError(
      "PREIMAGE_CHANGED",
      "The diagnosed work item is not an eligible legacy record.",
    );
  const encoded = registry.encode("work_item", conversion.object);
  const contents = `---\n${stringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n${source.body}`;
  if (Buffer.byteLength(contents) > Math.min(config.sync.maxFileBytes, 64 * 1024 * 1024))
    throw new FrameworkError(
      "SOURCE_TOO_LARGE",
      "The normalized work item exceeds the conversion write limit.",
    );
  return {
    path: source.path,
    recordId: source.object.id,
    checksum: source.checksum,
    original,
    claimed: hasActiveClaim(raw),
    verifyOriginal,
    publish: async (verifyAdmission, notePublication) => {
      await verifyOriginal();
      if (hasActiveClaim(raw))
        throw new FrameworkError("CLAIMED", "The work item is under an active claim.");
      await writeOwnerBoundConversion(
        config,
        lease,
        {
          path: source.path,
          contents,
          expectedChecksum: source.checksum,
          verifyAdmission,
          verifyTarget: pinned.verifyTarget,
          notePublication,
        },
        signal,
      );
      if ((await pinned.readCurrent()) !== contents)
        throw new FrameworkError(
          "PUBLISH_UNCONFIRMED",
          "The converted work item did not match exact read-back.",
        );
    },
  };
}

/**
 * NE5-evidence: writeStorageFileAtomic's namespace assertion rejects any
 * absolute route containing a semantic-owner segment (e.g. ".local/objects"),
 * which is exactly the vault layout of current projects
 * (.local/objects/work-items/...). The conversion write therefore uses
 * the same confined stage/publish primitive directly: confinement to the
 * record directory, checksum-guarded publish, and the caller guard
 * (directory-binding verify) run as verifyMutation. Claim fencing (NC2)
 * happens before this point per candidate.
 */
async function writeConvertedFileAtomic(
  relative: string,
  admission: LegacyVaultAdmission,
  content: string,
  projectRoot: string,
  expectedChecksum: string,
  maxFileBytes: number,
  guard: StorageMutationGuard | undefined,
  signal?: AbortSignal,
): Promise<void> {
  const io = new ConfinedFilesystem(admission.logicalRoot, {
    ...storageFilesystemOptions(projectRoot),
    maxFileBytes,
    createRoot: false,
    [LEGACY_VAULT_EFFECTS]: admission,
    ...(guard === undefined ? {} : { verifyMutation: () => guard() }),
  });
  try {
    await io.initialize();
    await io.ensureDirectory(path.dirname(relative), false);
    const staged = await io.stage(relative, content, signal);
    try {
      await io.publish(staged, { expectedChecksum }, signal);
    } finally {
      await staged.cleanup();
    }
  } finally {
    await io.close();
  }
}

export interface ProgressDependencyConversionWriteOptions {
  /**
   * Vault root for the direct checksum-guarded file write. Facade mutation
   * paths refuse partial sources ("Repair the partial source before
   * mutation"), so a pre-flip record can only be rewritten through the
   * same confined atomic write the progress-files repair uses. Without a
   * root, apply falls back to facade.update.
   */
  readonly root?: string;
  readonly projectRoot?: string;
  readonly maxFileBytes?: number;
  readonly guard?: StorageMutationGuard;
  /**
   * R3-C4: cross-process writer lock (the same coordination ordinary
   * facade mutations hold). When supplied with a root-direct write, each
   * candidate's fresh-read -> claim-check -> publication runs inside it.
   */
  readonly lock?: <A>(work: () => Promise<A>, signal?: AbortSignal) => Promise<A>;
  /** Staged internal owner admission replaces both the raw root and the legacy mutex. */
  readonly ownerVault?: FrameworkConfig;
}

type ConversionSelection = ProgressDependencyConversionResult["results"][number];

/**
 * Applies in selection order, not as an atomic batch. If staged owner conversion is interrupted,
 * previously settled results are retained and subsequent selections are NOT_ATTEMPTED.
 * On interruption, remaining is the original plan minus confirmed results, not a retry plan:
 * re-preview the current bytes, especially after PUBLISH_UNCONFIRMED, before selecting again.
 */
export async function applyProgressDependencyConversions(
  facade: ObjectFacade,
  select: readonly string[],
  options: ProgressDependencyConversionWriteOptions = {},
  signal?: AbortSignal,
): Promise<ProgressDependencyConversionResult> {
  const ownerVault = options.ownerVault;
  if (ownerVault && (options.root !== undefined || options.lock !== undefined))
    throw new FrameworkError(
      "CONFIG",
      "Owner-bound conversion cannot use a legacy root or lock override.",
    );
  for (const selected of select)
    if (!/^[a-f0-9]{64}$/.test(selected))
      throw new FrameworkError("INVALID_INPUT", "select must list distinct 64-hex candidate ids.");
  if (new Set(select).size !== select.length)
    throw new FrameworkError("INVALID_INPUT", "select must list distinct candidate ids.");
  if (options.root === undefined || options.lock === undefined)
    return applyConversions(facade, select, options, undefined, signal);
  const admission = await probeVaultAdmission({
    vaultPath: path.resolve(options.root),
    ...storageFilesystemOptions(options.projectRoot ?? options.root),
  });
  try {
    if (admission.kind !== "legacy-unmarked")
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "A raw legacy conversion requires an existing unmarked vault.",
      );
    return await applyConversions(facade, select, options, admission, signal);
  } finally {
    await admission.close();
  }
}

async function applyConversions(
  facade: ObjectFacade,
  select: readonly string[],
  options: ProgressDependencyConversionWriteOptions,
  legacy: LegacyVaultAdmission | undefined,
  signal?: AbortSignal,
): Promise<ProgressDependencyConversionResult> {
  const ownerVault = options.ownerVault;
  // The plan is always re-derived from current sources; callers select
  // candidates by id and never supply converted content.
  const plan = await previewProgressDependencyConversions(facade, signal);
  const byId = new Map(plan.candidates.map((candidate) => [candidate.id, candidate]));
  const results: ConversionSelection[] = [];
  const processCandidate = async (
    selected: string,
    lease?: VaultPublicationLease,
    notePublication?: () => void,
  ): Promise<ConversionSelection> => {
    const candidate = byId.get(selected);
    if (candidate === undefined) {
      return {
        id: selected,
        recordId: "",
        path: "",
        state: "failed",
        reason: "CANDIDATE_NOT_FOUND",
      };
    }
    // R4-C1: root-direct writes REQUIRE the coordination lock. Without a
    // verified lock the candidate is blocked before any read-modify-write
    // window opens — never an unlocked fallback.
    if (options.root !== undefined && options.lock === undefined) {
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "LOCK_UNAVAILABLE",
        guidance:
          "The cross-process writer lock could not be opened for this vault; refusing unlocked conversion writes.",
      };
    }
    const fresh = await facade.get("work_item", candidate.recordId, signal);
    if (fresh.checksum !== candidate.checksum) {
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "PREIMAGE_CHANGED",
        guidance:
          "The record changed since preview; run the conversion preview again and select the fresh candidates.",
      };
    }
    if (fresh.assurance !== undefined) {
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "UNVERIFIED_IDENTITY",
      };
    }
    // NC2: the root-direct write bypasses facade mutation routes, so the
    // workflow claim fence is enforced here with the same semantics as
    // assertWorkflowClaim (workflows/mutations.ts): an unexpired claim
    // refuses conversion; conversion supplies no claim token.
    const rawRecord = rawStoredRecord(fresh);
    if (hasActiveClaim(rawRecord)) {
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "CLAIMED",
        guidance:
          "The work item is under an active claim; release or let the claim expire, then re-preview and retry conversion.",
      };
    }
    const conversion = convertLegacyWorkItemRaw(rawRecord);
    if (conversion.kind === "already-typed") {
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "already-applied",
      };
    }
    if (conversion.kind === "invalid") {
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: conversion.reason,
      };
    }
    try {
      if (ownerVault || options.root !== undefined) {
        const encoded = createProgressRegistry().encode("work_item", conversion.object);
        const raw = `---\n${stringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n${fresh.body}`;
        if (ownerVault) {
          if (!lease)
            throw new FrameworkError(
              "VAULT_PUBLICATION_REFUSED",
              "Native conversion requires a live vault lease.",
            );
          await writeOwnerBoundConversion(
            ownerVault,
            lease,
            {
              path: candidate.path,
              contents: raw,
              expectedChecksum: candidate.checksum,
              ...(options.maxFileBytes === undefined ? {} : { maxFileBytes: options.maxFileBytes }),
              ...(options.guard ? { verifyAdmission: options.guard } : {}),
              ...(notePublication ? { notePublication } : {}),
            },
            signal,
          );
        } else if (options.root !== undefined && legacy)
          await writeConvertedFileAtomic(
            candidate.path,
            legacy,
            raw,
            options.projectRoot ?? options.root,
            candidate.checksum,
            options.maxFileBytes ?? 5_000_000,
            options.guard,
            signal,
          );
      } else {
        await facade.update(
          "work_item",
          candidate.recordId,
          conversion.object,
          fresh.body,
          fresh.checksum,
          signal,
        );
      }
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "applied",
      };
    } catch (error) {
      if (ownerVault) throw error;
      return {
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason:
          error instanceof FrameworkError
            ? `${error.code}: ${error.message}`
            : error instanceof Error
              ? error.message
              : String(error),
      };
    }
  };
  const failed = (id: string, reason: string, guidance: string): ConversionSelection => {
    const candidate = byId.get(id);
    return {
      id,
      recordId: candidate?.recordId ?? "",
      path: candidate?.path ?? "",
      state: "failed",
      reason,
      guidance,
    };
  };
  let interrupted = false;
  for (const [index, selected] of select.entries()) {
    if (!ownerVault) {
      const result =
        options.lock !== undefined && options.root !== undefined
          ? await options.lock(() => processCandidate(selected), signal)
          : await processCandidate(selected);
      results.push(result);
      continue;
    }
    let admitted = false;
    let published = false;
    try {
      const result = await withOwnerBoundConversionLease(
        ownerVault,
        (lease) => {
          admitted = true;
          return processCandidate(selected, lease, () => {
            published = true;
          });
        },
        signal,
      );
      results.push(result);
    } catch (error) {
      // Preserve the existing first-admission error when nothing has started.
      if (!admitted && results.length === 0) throw error;
      const cancelled =
        (signal?.aborted && error === signal.reason) ||
        (error instanceof Error && error.name === "AbortError");
      // Publication is recorded at the actual rename, not merely at lease callback completion.
      const reason = published
        ? "PUBLISH_UNCONFIRMED"
        : cancelled
          ? "CANCELLED"
          : error instanceof FrameworkError && error.code !== "PUBLISH_UNCONFIRMED"
            ? error.code
            : admitted
              ? "CONVERSION_FAILED"
              : "LOCK_UNAVAILABLE";
      results.push(
        failed(
          selected,
          reason,
          published
            ? "Publication or durability could not be confirmed. Re-preview the current source before retrying."
            : "Conversion stopped before this selection published. Re-preview before retrying.",
        ),
      );
      for (const pending of select.slice(index + 1))
        results.push(failed(pending, "NOT_ATTEMPTED", "Re-preview before selecting again."));
      interrupted = true;
      break;
    }
  }
  const settled = new Set(
    interrupted ? results.filter(({ state }) => state !== "failed").map(({ id }) => id) : select,
  );
  return {
    schema: "progress-dependency-conversion-result/v1",
    results,
    remaining: plan.candidates.filter(({ id }) => !settled.has(id)),
    ...(interrupted || results.some(({ reason }) => reason === "PREIMAGE_CHANGED")
      ? { rePreviewRequired: true }
      : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Diagram-artifact conversion (Phase 5): legacy diagram nodes/edges  */
/* become native sources and native relations. Explicit preview/apply */
/* only — never on save/open, and no runtime dual-read.                */
/* ------------------------------------------------------------------ */
