import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { inspectProgressGraph } from "./dependencies.ts";
import type { ProgressResumeRequest, ProgressReviewRequest } from "./requests.ts";
import { completeWorkItem, summarizeProgress, workItemDiagnostic } from "./source.ts";

/** A targeted source-only read. Application composition may add memory context without coupling domains. */
export async function resumeProgress(
  facade: ObjectFacade,
  request: ProgressResumeRequest,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const stored = completeWorkItem(await facade.get("work_item", request.id.toLowerCase(), signal));
  return { ...summarizeProgress(stored), ...(await inspectProgressGraph(facade, stored, signal)) };
}

/** Filters apply to the source page; continuation counts candidates, never matching items. */
export async function reviewProgress(
  facade: ObjectFacade,
  request: ProgressReviewRequest = {},
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (request.cursor !== undefined && !facade.listPagination)
    throw new FrameworkError(
      "UNSUPPORTED_CAPABILITY",
      "This host does not support progress continuation snapshots.",
    );
  const page = await facade.list(
    "work_item",
    {
      ...(request.limit === undefined && request.cursor !== undefined
        ? {}
        : { limit: request.limit ?? 20 }),
      ...(request.offset === undefined && request.cursor !== undefined
        ? {}
        : { offset: request.offset ?? 0 }),
      ...(request.cursor === undefined ? {} : { cursor: request.cursor }),
      ...(facade.listPagination
        ? {
            cursorScope: JSON.stringify([
              "progress_review",
              request.status ?? null,
              request.owner ?? null,
            ]),
          }
        : {}),
    },
    signal,
  );
  const offset = page.page?.offset ?? request.offset ?? 0;
  const limit = page.page?.limit ?? request.limit ?? 20;
  const diagnostics: NonNullable<ReturnType<typeof workItemDiagnostic>>[] = [];
  const items: ReturnType<typeof summarizeProgress>[] = [];
  for (const source of page.objects) {
    const diagnostic = workItemDiagnostic(source);
    if (diagnostic) {
      diagnostics.push(diagnostic);
      continue;
    }
    const stored = completeWorkItem(source);
    const item = stored.object;
    if (item.retiredAt !== null) continue;
    if (
      request.status === undefined
        ? item.status === "completed" || item.status === "cancelled"
        : item.status !== request.status
    )
      continue;
    if (request.owner !== undefined && item.owner !== request.owner) continue;
    items.push(summarizeProgress(stored));
  }
  const continuation =
    page.continuation !== undefined
      ? page.continuation
      : page.total !== null && offset + page.objects.length < page.total
        ? { offset: offset + page.objects.length }
        : null;
  const nonExhaustiveReasons = [
    ...(page.complete === false ? ["source-incomplete"] : []),
    ...(offset !== 0 ? ["later-page"] : []),
    ...(continuation !== null ? ["more-source-pages"] : []),
    ...(diagnostics.length > 0 ? ["unverified-records"] : []),
    ...((page.issues?.length ?? 0) > 0 ? ["source-issues"] : []),
  ];
  return {
    items,
    diagnostics,
    source: {
      offset,
      limit,
      scanned: page.objects.length,
      total: page.total,
      complete: page.complete !== false,
      ...(page.observedCount === undefined ? {} : { observedCount: page.observedCount }),
      continuation,
      issues: page.issues ?? [],
      ...(page.observation ? { observation: page.observation } : {}),
    },
    matchedCount: items.length,
    hasMore: continuation !== null,
    nonExhaustiveReasons,
    matchingTotal: null,
    exhaustive: nonExhaustiveReasons.length === 0,
  };
}
