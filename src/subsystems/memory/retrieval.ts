import { defaultConfig } from "../../lib/config.ts";
import { FrameworkError } from "../../lib/errors.ts";
import { isObjectHidden } from "../../lib/object-visibility.ts";
import {
  rerankCandidateLimit,
  rerankCandidates,
  type SearchReranker,
} from "../../lib/search-rerank.ts";
import {
  createSearchSourceReader,
  matchesSearchSourceIdentity,
  type SearchSourceReader,
} from "../../lib/search-source-verification.ts";
import {
  LIST_LIMIT_DEFAULT,
  type ObjectFacade,
  type ReadObject,
  type SearchFieldFilter,
  type SearchHit,
} from "../../lib/types.ts";
import {
  completeMemory,
  type MemoryFilters,
  matchesMemory,
  memoryDiagnostic,
  summarizeMemory,
} from "./source.ts";

export async function memoryContext(
  facade: ObjectFacade,
  request: MemoryFilters & {
    readonly limit?: number;
    readonly offset?: number;
    readonly asOf?: string;
  },
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  signal?.throwIfAborted();
  const limit = request.limit ?? LIST_LIMIT_DEFAULT;
  const offset = request.offset ?? 0;
  const listed = await facade.list("memory", { limit, offset }, signal);
  const memories = [];
  const diagnostics = [];
  for (const stored of listed.objects) {
    const diagnostic = memoryDiagnostic(stored);
    if (diagnostic) {
      diagnostics.push(diagnostic);
      continue;
    }
    const valid = completeMemory(stored);
    if (matchesMemory(valid.object, request)) memories.push(summarizeMemory(valid, request.asOf));
  }
  const nextOffset = offset + listed.objects.length;
  return {
    memories,
    diagnostics,
    asOf: request.asOf ?? null,
    matchingTotal: null,
    exhaustive: false,
    source: {
      offset,
      limit,
      returned: listed.objects.length,
      total: listed.total,
      complete: listed.complete ?? true,
      ...(listed.observedCount === undefined ? {} : { observedCount: listed.observedCount }),
      issues: listed.issues ?? [],
      continuation:
        (listed.continuation ? { offset: listed.continuation.offset } : listed.continuation) ??
        (listed.total !== null && nextOffset < listed.total ? { offset: nextOffset } : null),
    },
  };
}

export async function memorySearch(
  facade: ObjectFacade,
  request: MemoryFilters & {
    readonly query: string;
    readonly mode?: "fulltext" | "semantic" | "hybrid";
    readonly topN?: number;
    readonly includeBody?: boolean;
    readonly rerank?: boolean;
  },
  signal?: AbortSignal,
  reranker?: SearchReranker,
): Promise<Record<string, unknown>> {
  signal?.throwIfAborted();
  const scoring = request.rerank === true;
  if (scoring && !reranker)
    throw new FrameworkError(
      "RERANK_UNAVAILABLE",
      "Local memory reranking is not configured or allowed. Omit rerank to use base ranking.",
    );
  const bounds = facade.config?.search ?? defaultConfig.search;
  const topN = request.topN ?? bounds.defaultTopN;
  if (scoring && (!Number.isSafeInteger(topN) || topN < 1 || topN > bounds.maxTopN))
    throw new FrameworkError("VALIDATION", `topN must be an integer from 1 to ${bounds.maxTopN}.`);
  const candidateLimit = rerankCandidateLimit(topN, bounds.maxTopN);
  const searchTopN = scoring ? candidateLimit : request.topN;
  const fieldFilters: SearchFieldFilter[] = [
    { field: "status", operator: "equals", value: request.status ?? "active" },
  ];
  if (request.category !== undefined)
    fieldFilters.push({ field: "category", operator: "equals", value: request.category });
  if (request.label !== undefined)
    fieldFilters.push({ field: "labels", operator: "includes", value: request.label });
  if (request.includeRetired !== true)
    fieldFilters.push({ field: "retiredAt", operator: "equals", value: null });
  const { fieldFiltersApplied, ...searched } = await facade.search(
    {
      query: request.query,
      mode: request.mode ?? "fulltext",
      types: ["memory"],
      ...(searchTopN === undefined ? {} : { topN: searchTopN }),
      ...(request.includeBody === undefined ? {} : { includeBody: request.includeBody }),
    },
    signal,
    fieldFilters,
  );
  const diagnostics: Record<string, unknown>[] = [];
  const pool = [];
  const expand = scoring && candidateLimit > topN;
  const candidates = scoring ? searched.hits.slice(0, candidateLimit) : searched.hits;
  {
    const read = scoring ? createSearchSourceReader(facade, signal) : undefined;
    for (const hit of candidates) {
      const valid = await readSearchCandidate(facade, hit, request, diagnostics, signal, read);
      if (!valid) continue;
      const evidence = hit.matchedChunk?.text || hit.fulltextExcerpt || valid.body;
      const passage = expand
        ? [
            valid.object.title.slice(0, 512),
            valid.object.description.slice(0, 512),
            evidence.slice(0, 7_000),
          ].join("\n")
        : "";
      pool.push({ hit: { ...hit, memory: summarizeMemory(valid) }, passage });
    }
  }
  const confirm = scoring ? createSearchSourceReader(facade, signal) : undefined;
  const ranked =
    reranker && scoring
      ? await rerankCandidates({
          query: request.query,
          hits: pool,
          topN,
          scorer: reranker,
          ...(signal === undefined ? {} : { signal }),
          text: ({ passage }) => passage,
          confirm: async (entry) => {
            const valid = await readSearchCandidate(
              facade,
              entry.hit,
              request,
              diagnostics,
              signal,
              confirm,
            );
            return valid ? entry : undefined;
          },
        })
      : undefined;
  return {
    ...searched,
    hits: (ranked?.hits ?? pool).map(({ hit, ...result }) =>
      "rerankScore" in result ? { ...hit, rerankScore: result.rerankScore } : hit,
    ),
    diagnostics,
    ...(ranked ? { reranking: ranked.reranking } : {}),
    filtering: {
      stage: fieldFiltersApplied === true ? "before-ranking" : "after-topN",
      refill: false,
      exhaustive: false,
      candidates: candidates.length,
    },
  };
}

const sourceDiagnostic = {
  missing: { code: "NOT_FOUND", message: "Search candidate is no longer available." },
  ambiguous: { code: "DUPLICATE_ID", message: "Search candidate identity is ambiguous." },
  incomplete: { code: "SCAN", message: "Search candidate source coverage is incomplete." },
} as const;

function omittedSearchSource(hit: SearchHit, reason: keyof typeof sourceDiagnostic) {
  return { id: hit.id, path: hit.path, issues: [{ ...sourceDiagnostic[reason] }] };
}

async function readSearchCandidate(
  facade: ObjectFacade,
  hit: SearchHit,
  filters: MemoryFilters,
  diagnostics: Record<string, unknown>[],
  signal?: AbortSignal,
  read?: SearchSourceReader,
): Promise<ReturnType<typeof completeMemory> | undefined> {
  signal?.throwIfAborted();
  if (hit.partial) {
    diagnostics.push({
      id: hit.id,
      path: hit.path,
      partial: true,
      issues: hit.issues,
      identity: hit.identity,
    });
    return undefined;
  }
  let stored: ReadObject;
  if (read) {
    const current = await read("memory", hit.id);
    if (current.kind !== "found") {
      diagnostics.push(omittedSearchSource(hit, current.kind));
      return undefined;
    }
    stored = current.source;
  } else {
    try {
      stored = await facade.get("memory", hit.id, signal);
    } catch (error) {
      signal?.throwIfAborted();
      if (!(error instanceof FrameworkError) || !["NOT_FOUND", "DUPLICATE_ID"].includes(error.code))
        throw error;
      diagnostics.push(
        omittedSearchSource(hit, error.code === "NOT_FOUND" ? "missing" : "ambiguous"),
      );
      return undefined;
    }
  }
  signal?.throwIfAborted();
  const diagnostic = memoryDiagnostic(stored);
  if (diagnostic) {
    diagnostics.push(diagnostic);
    return undefined;
  }
  if (read && (stored.assurance || isObjectHidden(stored.object))) {
    diagnostics.push(omittedSearchSource(hit, stored.assurance ? "incomplete" : "missing"));
    return undefined;
  }
  if (stored.checksum !== hit.checksum || (read && !matchesSearchSourceIdentity(stored, hit))) {
    diagnostics.push({
      id: hit.id,
      path: hit.path,
      issues: [
        {
          code: "REVISION_CHANGED",
          message: "Source revision changed after search; candidate omitted without refill.",
        },
      ],
    });
    return undefined;
  }
  const valid = completeMemory(stored);
  return matchesMemory(valid.object, filters) ? valid : undefined;
}
