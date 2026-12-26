import path from "node:path";
import { stringify } from "yaml";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { ConfinedFilesystem } from "../../lib/vault/index.ts";
import { storageFilesystemOptions } from "../../storage-paths.ts";
import type { StorageMutationGuard } from "../file-storage.ts";
import {
  convertLegacyWorkItemRaw,
  isRecord,
  type ProgressDependencyConversionResult,
  rawStoredRecord,
} from "./convert-native-core.ts";
import { previewProgressDependencyConversions } from "./convert-native-preview.ts";

export { createConversionCoordinationLock } from "./convert-native-lock.ts";

import { createProgressRegistry } from "./registry.ts";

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
  absolute: string,
  content: string,
  projectRoot: string,
  expectedChecksum: string,
  maxFileBytes: number,
  guard: StorageMutationGuard | undefined,
  signal?: AbortSignal,
): Promise<void> {
  const io = new ConfinedFilesystem(path.dirname(absolute), {
    ...storageFilesystemOptions(projectRoot),
    maxFileBytes,
    createRoot: false,
    ...(guard === undefined ? {} : { verifyMutation: () => guard() }),
  });
  try {
    await io.initialize();
    const staged = await io.stage(path.basename(absolute), content, signal);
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
}

export async function applyProgressDependencyConversions(
  facade: ObjectFacade,
  select: readonly string[],
  options: ProgressDependencyConversionWriteOptions = {},
  signal?: AbortSignal,
): Promise<ProgressDependencyConversionResult> {
  for (const selected of select)
    if (!/^[a-f0-9]{64}$/.test(selected))
      throw new FrameworkError("INVALID_INPUT", "select must list distinct 64-hex candidate ids.");
  if (new Set(select).size !== select.length)
    throw new FrameworkError("INVALID_INPUT", "select must list distinct candidate ids.");
  // The plan is always re-derived from current sources; callers select
  // candidates by id and never supply converted content.
  const plan = await previewProgressDependencyConversions(facade, signal);
  const byId = new Map(plan.candidates.map((candidate) => [candidate.id, candidate]));
  const results: ProgressDependencyConversionResult["results"][number][] = [];
  const processCandidate = async (selected: string): Promise<void> => {
    const candidate = byId.get(selected);
    if (candidate === undefined) {
      results.push({
        id: selected,
        recordId: "",
        path: "",
        state: "failed",
        reason: "CANDIDATE_NOT_FOUND",
      });
      return;
    }
    // R4-C1: root-direct writes REQUIRE the coordination lock. Without a
    // verified lock the candidate is blocked before any read-modify-write
    // window opens — never an unlocked fallback.
    if (options.root !== undefined && options.lock === undefined) {
      results.push({
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "LOCK_UNAVAILABLE",
        guidance:
          "The cross-process writer lock could not be opened for this vault; refusing unlocked conversion writes.",
      });
      return;
    }
    const fresh = await facade.get("work_item", candidate.recordId, signal);
    if (fresh.checksum !== candidate.checksum) {
      results.push({
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "PREIMAGE_CHANGED",
        guidance:
          "The record changed since preview; run the conversion preview again and select the fresh candidates.",
      });
      return;
    }
    if (fresh.assurance !== undefined) {
      results.push({
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "UNVERIFIED_IDENTITY",
      });
      return;
    }
    // NC2: the root-direct write bypasses facade mutation routes, so the
    // workflow claim fence is enforced here with the same semantics as
    // assertWorkflowClaim (workflows/mutations.ts): an unexpired claim
    // refuses conversion; conversion supplies no claim token.
    const rawRecord = rawStoredRecord(fresh);
    const claim = isRecord(rawRecord) && isRecord(rawRecord.claim) ? rawRecord.claim : undefined;
    const claimExpiresAt =
      claim === undefined
        ? undefined
        : claim.expiresAt instanceof Date
          ? claim.expiresAt.getTime()
          : typeof claim.expiresAt === "string"
            ? Date.parse(claim.expiresAt)
            : Number.NaN;
    if (
      claim !== undefined &&
      claimExpiresAt !== undefined &&
      Number.isFinite(claimExpiresAt) &&
      claimExpiresAt > Date.now()
    ) {
      results.push({
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: "CLAIMED",
        guidance:
          "The work item is under an active claim; release or let the claim expire, then re-preview and retry conversion.",
      });
      return;
    }
    const conversion = convertLegacyWorkItemRaw(rawRecord);
    if (conversion.kind === "already-typed") {
      results.push({
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "already-applied",
      });
      return;
    }
    if (conversion.kind === "invalid") {
      results.push({
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "failed",
        reason: conversion.reason,
      });
      return;
    }
    try {
      if (options.root !== undefined) {
        const encoded = createProgressRegistry().encode("work_item", conversion.object);
        const raw = `---\n${stringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n${fresh.body}`;
        await writeConvertedFileAtomic(
          path.join(options.root, candidate.path),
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
      results.push({
        id: selected,
        recordId: candidate.recordId,
        path: candidate.path,
        state: "applied",
      });
    } catch (error) {
      results.push({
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
      });
    }
  };
  for (const selected of select) {
    if (options.lock !== undefined && options.root !== undefined)
      await options.lock(() => processCandidate(selected), signal);
    else await processCandidate(selected);
  }
  return {
    schema: "progress-dependency-conversion-result/v1",
    results,
    remaining: plan.candidates.filter((candidate) => !select.includes(candidate.id)),
    ...(results.some((result) => result.reason === "PREIMAGE_CHANGED")
      ? { rePreviewRequired: true }
      : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Diagram-artifact conversion (Phase 5): legacy diagram nodes/edges  */
/* become native sources and native relations. Explicit preview/apply */
/* only — never on save/open, and no runtime dual-read.                */
/* ------------------------------------------------------------------ */
