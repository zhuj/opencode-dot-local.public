import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, ReadObject } from "../../lib/types.ts";
import {
  convertLegacyWorkItemRaw,
  type ProgressDependencyConversionCandidate,
  type ProgressDependencyConversionInvalid,
  type ProgressDependencyConversionPlan,
  rawStoredRecord,
  sha256Hex,
} from "./convert-native-core.ts";

async function listAllWorkItems(facade: ObjectFacade, signal?: AbortSignal): Promise<ReadObject[]> {
  // Real list contract (lib/source-access/list.ts): pages carry
  // `page: {offset, limit, hasMore}`, a continuation cursor bound to a
  // retained observation, and a stable `total` on complete results.
  // Iteration follows the cursor when present and refuses on duplicates
  // or a unique-count/total mismatch — an incomplete or shifting scan
  // never silently truncates the inventory (R3-E6).
  const objects: ReadObject[] = [];
  const seen = new Set<string>();
  const refuse = (message: string): never => {
    throw new FrameworkError("SOURCE_INVENTORY_INCOMPLETE", message);
  };
  let offset = 0;
  let cursor: string | undefined;
  let total: number | undefined;
  for (;;) {
    const page = await facade.list(
      "work_item",
      cursor === undefined ? { limit: 1000, offset } : { limit: 1000, cursor },
      signal,
    );
    if (page.complete === false || page.total === null)
      refuse("Work-item list returned an incomplete page; refusing conversion preview.");
    const pageTotal: number = (page as { readonly total: number }).total;
    if (total === undefined) total = pageTotal;
    else if (pageTotal !== total)
      refuse("Work-item list total changed between pages; refusing conversion preview.");
    for (const object of page.objects) {
      const key = `${object.object.id ?? object.path}`.toLowerCase();
      if (seen.has(key))
        refuse(
          "Work-item list returned a duplicate record across pages; refusing conversion preview.",
        );
      seen.add(key);
    }
    objects.push(...page.objects);
    const hasMore = page.page?.hasMore ?? !!page.continuation;
    if (!hasMore) {
      if (objects.length < pageTotal)
        refuse("Work-item list ended before its reported total; refusing conversion preview.");
      break;
    }
    if (page.objects.length === 0)
      refuse(
        "Work-item list returned an empty page before its reported total; refusing conversion preview.",
      );
    if (page.continuation?.cursor !== undefined && page.continuation.cursor !== null) {
      cursor = page.continuation.cursor;
    } else {
      cursor = undefined;
      offset += page.objects.length;
      if (page.continuation && page.continuation.offset !== offset)
        refuse("Work-item list continuation offset diverged; refusing conversion preview.");
    }
  }
  if (total !== undefined && seen.size !== total)
    refuse(
      "Work-item list unique record count diverged from its reported total; refusing conversion preview.",
    );
  return objects;
}

export async function previewProgressDependencyConversions(
  facade: ObjectFacade,
  signal?: AbortSignal,
): Promise<ProgressDependencyConversionPlan> {
  const candidates: ProgressDependencyConversionCandidate[] = [];
  const invalid: ProgressDependencyConversionInvalid[] = [];
  for (const source of await listAllWorkItems(facade, signal)) {
    const recordId = source.object.id;
    if (source.assurance !== undefined) {
      invalid.push({ recordId, path: source.path, reason: "UNVERIFIED_IDENTITY" });
      continue;
    }
    const conversion = convertLegacyWorkItemRaw(rawStoredRecord(source));
    if (conversion.kind === "already-typed") continue;
    if (conversion.kind === "invalid") {
      invalid.push({ recordId, path: source.path, reason: conversion.reason });
      continue;
    }
    const targetIds = conversion.object.relations.dependencies.map(
      (dependency) => dependency.targetId,
    );
    candidates.push({
      id: sha256Hex(
        JSON.stringify([
          "native-work-item-dependencies",
          "work_item",
          recordId,
          source.checksum,
          targetIds,
        ]),
      ),
      kind: "native-work-item-dependencies",
      type: "work_item",
      recordId,
      path: source.path,
      checksum: source.checksum,
      dependencyCount: targetIds.length,
      targetIds,
    });
  }
  return {
    schema: "progress-dependency-conversion-plan/v1",
    candidates,
    invalid,
    preimage: sha256Hex(
      candidates
        .map((candidate) => candidate.id)
        .sort()
        .join(",") || "empty",
    ),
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
