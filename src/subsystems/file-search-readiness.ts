import { FrameworkError } from "../lib/errors.ts";

export interface FileDocumentCounts {
  readonly total: number;
  /** Valid, unambiguous records; memory notes are excluded. */
  readonly records: number;
  readonly notes: number;
  readonly invalid: number;
  readonly ambiguous: number;
  /** Existing embedding accounting includes valid, unambiguous notes. */
  readonly embeddingEligible: number;
}

export type FileProviderState = "disabled" | "uninitialized" | "initializing" | "ready" | "failed";

export function sourceDocumentCounts(
  documents: readonly {
    readonly id: string | null;
    readonly valid: boolean;
    readonly note?: boolean;
  }[],
): FileDocumentCounts {
  const identifiers = new Map<string, number>();
  for (const document of documents)
    if (document.id !== null) identifiers.set(document.id, (identifiers.get(document.id) ?? 0) + 1);
  let records = 0;
  let notes = 0;
  let invalid = 0;
  let ambiguous = 0;
  let embeddingEligible = 0;
  for (const document of documents) {
    const duplicate = document.id !== null && (identifiers.get(document.id) ?? 0) > 1;
    if (document.note) notes += 1;
    if (!document.valid) invalid += 1;
    if (duplicate) ambiguous += 1;
    if (document.valid && !duplicate) {
      embeddingEligible += 1;
      if (!document.note) records += 1;
    }
  }
  return { total: documents.length, records, notes, invalid, ambiguous, embeddingEligible };
}

/** Describe observations without initializing models or treating coverage as queued work. */
export function fileSearchReadiness(input: {
  readonly strictReadOnly: boolean;
  readonly providerState: FileProviderState;
  readonly counts: FileDocumentCounts;
  readonly generation?: number;
  readonly lastCompleteGeneration?: number;
  readonly lastScanMillis?: number | null;
  readonly sourceComplete?: boolean;
  readonly fingerprintValidated: boolean;
  readonly embedded?: number;
  readonly pendingEmbeddings?: number;
}) {
  const sourceOnly = input.strictReadOnly;
  const observed = sourceOnly || (input.generation ?? 0) > 0;
  const complete = sourceOnly
    ? input.sourceComplete === true
    : observed && input.generation === input.lastCompleteGeneration;
  const coverageValidated = !sourceOnly && input.fingerprintValidated;
  const covered = coverageValidated ? (input.embedded ?? 0) : null;
  const missing = coverageValidated ? (input.pendingEmbeddings ?? 0) : null;
  return {
    lexical: {
      available: !sourceOnly,
      state: sourceOnly
        ? ("disabled-by-profile" as const)
        : !observed
          ? ("not-indexed" as const)
          : complete
            ? ("indexed" as const)
            : ("incomplete-observation" as const),
      indexedDocuments: sourceOnly ? null : input.counts.total,
      sourceComplete: observed ? complete : null,
      lastScanMillis: input.lastScanMillis ?? null,
      freshness: sourceOnly
        ? ("source-observation" as const)
        : ("returned-hits-revalidated" as const),
    },
    semantic: {
      providerState: input.providerState,
      disabledByProfile: sourceOnly,
      inferenceAssessed: false,
      coverage: {
        eligibleDocuments: input.counts.embeddingEligible,
        coveredDocuments: covered,
        missingDocuments: missing,
        validated: coverageValidated,
        state: !coverageValidated
          ? ("unverified" as const)
          : input.counts.embeddingEligible === 0
            ? ("empty" as const)
            : missing === 0
              ? ("complete" as const)
              : covered === 0
                ? ("missing" as const)
                : ("partial" as const),
        accounting: "valid-unambiguous-documents" as const,
        meaning: "Coverage counts do not describe queued or running embedding jobs.",
      },
    },
  };
}

export type FileRefreshTool = "memory_files_refresh" | "progress_files_refresh";

export interface FileSearchRecovery {
  readonly tool: FileRefreshTool;
  readonly arguments: { readonly embeddings?: true };
}

/** A source observation can prove there is nothing to rank, not that the index is ready. */
export function emptySourceSearch(scan: { complete: boolean; documents: readonly unknown[] }) {
  if (!scan.complete || scan.documents.length !== 0) return undefined;
  return {
    hits: [],
    effectiveMode: "fulltext",
    degraded: false,
    generation: 0,
    staleDropped: 0,
    indexState: "not-indexed",
    scanComplete: true,
  } as const;
}

export function assertFileIndexReady(generation: number, refreshTool: FileRefreshTool): void {
  if (generation === 0)
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      `The file index has not been populated. Call ${refreshTool}({}) first.`,
      { reason: "FILE_INDEX_NOT_READY", recovery: { tool: refreshTool, arguments: {} } },
    );
}
