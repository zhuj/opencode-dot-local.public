import path from "node:path";
import type { FrameworkConfig } from "../lib/types.ts";
import { PlacementError, placementLimits } from "./placement-inventory.ts";
import { reviewPlacementInventory } from "./placement-review.ts";
import { readPlacementStorage, storageDiagnostic } from "./placement-storage.ts";

const safety = {
  readOnly: true,
  executionSupported: false,
  exclusiveWriterVerified: false,
  atomicSnapshot: false,
  indexChecked: false,
  projectFileBindingsChecked: false,
  agreementEvaluated: false,
  scope: "Default project v3 native Markdown objects and registered relations only.",
  nextAction:
    "Stop all writers before preview. Resolve blockers and rerun; no reported mapping authorizes a file move.",
} as const;

export interface PlacementCandidate {
  readonly source: string;
  readonly destination: string | null;
  readonly type: string;
  readonly id: string | null;
  readonly checksum: string;
  readonly bytes: number;
  readonly visibility: "visible" | "hidden" | null;
  readonly hasAuthoredDecisionStatus: boolean | null;
  readonly outgoingReferences: number | null;
  readonly status: "placement-only" | "blocked" | "unverified";
}

export interface PlacementDiagnostic {
  readonly code: string;
  readonly path?: string;
  readonly field?: string;
  readonly message: string;
}

export interface PlacementPreview {
  readonly schema: "object-placement-preview/v1";
  readonly storageRoot: ".local/objects";
  readonly complete: boolean;
  readonly observedRevision: string | null;
  readonly candidateCount: number;
  readonly diagnosticCount: number;
  readonly limits: typeof placementLimits;
  readonly safety: typeof safety;
  readonly candidates: readonly PlacementCandidate[];
  readonly diagnostics: readonly PlacementDiagnostic[];
}

/** Read source twice without opening an index, taking a writer lock, or staging a move. */
export async function previewPlacement({
  projectRoot,
  config,
}: {
  readonly projectRoot: string;
  readonly config: FrameworkConfig;
}): Promise<PlacementPreview> {
  const project = path.resolve(projectRoot);
  const storageRoot = ".local/objects";
  const base = {
    schema: "object-placement-preview/v1",
    storageRoot,
    limits: placementLimits,
    safety,
  } as const;
  let reviewed: ReturnType<typeof reviewPlacementInventory> | undefined;
  let rechecking = false;
  try {
    if (config.root !== path.join(project, storageRoot))
      throw new PlacementError(
        "PROJECT_BINDING",
        "The effective config must select this project's default object vault.",
      );
    if (!Number.isSafeInteger(config.sync.maxFileBytes) || config.sync.maxFileBytes < 1)
      throw new PlacementError(
        "PROJECT_BINDING",
        "The effective config has no valid source byte limit.",
      );
    const first = await readPlacementStorage(project, config);
    reviewed = reviewPlacementInventory(first.inventory);
    rechecking = true;
    const second = await readPlacementStorage(project, config);
    if (first.revision !== second.revision)
      throw new PlacementError(
        "SOURCE_DRIFT",
        "Storage or source changed between observations. Discard this report and rerun offline.",
      );
    return {
      ...base,
      ...reviewed,
      observedRevision: first.revision,
      complete: reviewed.diagnosticCount === 0,
    };
  } catch (error) {
    const failure = storageDiagnostic(error, rechecking);
    const diagnostic: PlacementDiagnostic = {
      code: failure.code,
      message: failure.message,
      ...(failure.path !== undefined ? { path: failure.path } : {}),
    };
    return {
      ...base,
      complete: false,
      observedRevision: null,
      candidateCount: reviewed?.candidateCount ?? 0,
      diagnosticCount: (reviewed?.diagnosticCount ?? 0) + 1,
      diagnostics: [diagnostic, ...(reviewed?.diagnostics ?? [])].slice(
        0,
        placementLimits.diagnostics,
      ),
      candidates: (reviewed?.candidates ?? []).map((candidate) => ({
        ...candidate,
        outgoingReferences: null,
        status: candidate.status === "blocked" ? "blocked" : "unverified",
      })),
    };
  }
}
