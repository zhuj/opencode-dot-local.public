import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import {
  ObjectFieldIdentifierSchema,
  ObjectFieldTimestampSchema,
} from "../../object-fields/schemas.ts";
import { WorkItemIDSchema } from "../progress/schemas.ts";
import { type CompleteWorkItem, completeWorkItem, workItemDiagnostic } from "../progress/source.ts";
import { assessVerification } from "./verification.ts";

export const ProgressProjectionRequestSchema = Schema.Struct({
  id: WorkItemIDSchema,
  observedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
  offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  requiredReviews: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        workId: WorkItemIDSchema,
        ids: Schema.Array(ObjectFieldIdentifierSchema).check(Schema.isMaxLength(50)),
      }),
    ).check(Schema.isMaxLength(101)),
  ),
});
export type ProgressProjectionRequest = typeof ProgressProjectionRequestSchema.Type;
export interface ProjectionOptions {
  readonly projectRoot?: string;
}

export const CHECKLIST_MARKERS = {
  " ": "Pending",
  x: "Done and verified",
  "•": "In progress",
  "!": "Blocked",
  "-": "Not applicable",
  "?": "Needs clarification",
  ">": "Deferred",
  "#": "Priority",
  "+": "Added",
  r: "Needs review or verification",
  d: "Delegated",
  w: "Waiting externally",
  c: "Cancelled",
} as const;
export type ChecklistMarker = keyof typeof CHECKLIST_MARKERS;

interface ProjectionFinding {
  readonly code: string;
  readonly workId: string;
  readonly message: string;
}

async function projectItem(
  facade: ObjectFacade,
  stored: CompleteWorkItem,
  observedAt: string,
  requiredReviews: readonly string[],
  options: ProjectionOptions,
  signal?: AbortSignal,
) {
  const item = stored.object;
  const findings: ProjectionFinding[] = [];
  let support = false;
  let verification: Awaited<ReturnType<typeof assessVerification>> | undefined;
  try {
    verification = await assessVerification(
      facade,
      item.id,
      { ...options, observationLimit: 100, maxFiles: 200 },
      signal,
    );
    support = verification.currentPassingSupport && verification.checksum === stored.checksum;
    if (verification.checksum !== stored.checksum)
      findings.push({
        code: "SOURCE_CHANGED",
        workId: item.id,
        message: "The work source changed during projection; recorded display facts may be stale.",
      });
  } catch {
    signal?.throwIfAborted();
    findings.push({
      code: "VERIFICATION_UNAVAILABLE",
      workId: item.id,
      message: "Current verification could not be established.",
    });
  }
  const reviews = requiredReviews.map((id) => {
    const review = item.reviews?.find((candidate) => candidate.id === id);
    return {
      id,
      state:
        review === undefined ? "missing" : review.limitations.length > 0 ? "limited" : "recorded",
      ...(review
        ? { scope: review.scope, limitations: review.limitations, reviewedAt: review.reviewedAt }
        : {}),
    };
  });
  const reviewReady = reviews.every((review) => review.state === "recorded");
  const display = item.display;
  const activeClaim =
    item.claim !== undefined && Date.parse(item.claim.expiresAt) > Date.parse(observedAt);
  const owner =
    display?.kind === "delegated"
      ? (display.owner ?? item.owner ?? (activeClaim ? item.claim?.owner : undefined))
      : (item.owner ?? (activeClaim ? item.claim?.owner : undefined));
  let marker: ChecklistMarker = " ";
  let note = display?.note ?? "";
  const missingDisplay = (message: string) => {
    marker = "?";
    note = message;
    findings.push({ code: "DISPLAY_DETAIL_MISSING", workId: item.id, message });
  };
  if (item.status === "cancelled") {
    marker = "c";
    note = "Removed from the planned scope.";
  } else if (item.status === "completed") {
    marker = support && reviewReady ? "x" : "r";
    note =
      marker === "x"
        ? "Current declared criterion and input scope has passing observed support."
        : "Implementation is completed; current verification or an explicitly required review remains unsupported.";
  } else if (display?.kind === "waiting") {
    if (!display.dependency)
      missingDisplay("Name the external dependency before displaying an external wait.");
    else {
      marker = "w";
      note = `Waiting on ${display.dependency}; ETA: ${display.eta ?? "unknown"}.${note ? ` ${note}` : ""}`;
    }
  } else if (display?.kind === "deferred") {
    if (!display.target)
      missingDisplay("Record a target date or cycle before displaying deferred work.");
    else {
      marker = ">";
      note = `Target: ${display.target}.${note ? ` ${note}` : ""}`;
    }
  } else if (display?.kind === "delegated") {
    if (!owner) missingDisplay("Name the delegated owner before displaying delegated work.");
    else {
      marker = "d";
      note = `Owner: ${owner}.${note ? ` ${note}` : ""}`;
    }
  } else if (item.status === "blocked" || item.blockers.length > 0) {
    marker = "!";
    note = "See Blockers; the next action remains in the owning work record.";
  } else if (display?.kind === "clarification") {
    marker = "?";
    note ||= "Clarify the outstanding requirement or decision.";
  } else if (display?.kind === "na") {
    marker = "-";
    note ||= "Explicitly recorded as not applicable to this context.";
  } else if (item.status === "active") {
    marker = "•";
    if (display?.kind === "priority") note = `Priority.${note ? ` ${note}` : ""}`;
    if (display?.kind === "added") note = `Added during the cycle.${note ? ` ${note}` : ""}`;
  } else if (display?.kind === "priority") marker = "#";
  else if (display?.kind === "added") marker = "+";
  else if (item.status === "paused") note = `Paused.${note ? ` ${note}` : ""}`;
  if (marker === "x" && item.blockers.length > 0) {
    marker = "r";
    note = "Completed work still has recorded blockers requiring reconciliation.";
  }
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    marker,
    label: CHECKLIST_MARKERS[marker],
    note,
    owner: owner ?? null,
    nextAction: item.nextAction,
    blockers: item.blockers,
    source: { type: "work_item", id: item.id, path: stored.path, checksum: stored.checksum },
    verification: {
      currentPassingSupport: support,
      criteria: verification?.criteria ?? [],
      diagnostics: verification?.diagnostics ?? [],
      historyOmitted: verification?.history.omitted ?? null,
      executionIndependentlyVerified: false,
    },
    requiredReviews: reviews,
    claim: item.claim
      ? {
          owner: item.claim.owner,
          expiresAt: item.claim.expiresAt,
          fence: item.claim.fence,
          active: activeClaim,
        }
      : null,
    acceptanceEstablished: false,
    findings,
  };
}

function markdownText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/[[\]`*_|<>]/g, (character) => `\\${character}`)
    .replace(/\r?\n/g, " ");
}

function sourceLink(path: string): string {
  return encodeURI(path).replace(
    /[()<>"]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

type ProjectedItem = Awaited<ReturnType<typeof projectItem>>;

function markdownProjection(
  parent: ProjectedItem,
  children: readonly ProjectedItem[],
  observedAt: string,
  summary: { scope: string; total: number; done: number; counts: Record<string, number> },
  complete: boolean,
  markers: readonly ChecklistMarker[],
) {
  const lines = [
    `# Progress: ${markdownText(parent.title)}`,
    "",
    `Derived view observed at ${observedAt}. Source links are relative to the authoritative source root.`,
    "",
    "Task records own live state. This view does not establish owner acceptance and does not write checkbox changes back.",
    "",
    "## Parent acceptance gate",
    "",
    `- [${parent.marker}] [${markdownText(parent.title)}](${sourceLink(parent.source.path)}) — ${markdownText(parent.note)}`,
  ];
  if (children.length > 0) {
    lines.push(
      "",
      "## Child report index",
      "",
      "| Status | Owning report | Owner | Note |",
      "| --- | --- | --- | --- |",
    );
    for (const child of children)
      lines.push(
        `| [${child.marker}] | [${markdownText(child.title)}](${sourceLink(child.source.path)}) | ${markdownText(child.owner ?? "unassigned")} | ${markdownText(child.note)} |`,
      );
  }
  lines.push(
    "",
    "## Progress",
    "",
    `Progress: ${summary.done}/${summary.total} done. Counted scope: ${summary.scope}. ${complete ? "The inspected child inventory is complete." : "The child inventory is bounded or incomplete; totals describe only this view."}`,
    "",
    "The parent's gate is evaluated independently. Child results never complete it automatically.",
  );
  const blocked = [parent, ...children].filter(
    (item) => item.marker === "!" || item.blockers.length > 0,
  );
  if (blocked.length > 0) {
    lines.push("", "## Blockers", "");
    for (const item of blocked)
      lines.push(
        `- **${markdownText(item.title)}** — ${markdownText(item.blockers.join("; "))} Next: ${markdownText(item.nextAction)}`,
      );
  }
  lines.push("", "## Source revisions", "", "| Owner | Checksum |", "| --- | --- |");
  for (const item of [parent, ...children])
    lines.push(`| ${markdownText(item.id)} | ${item.source.checksum} |`);
  lines.push(
    "",
    `<!-- Status legend: ${markers.map((marker) => `[${marker}] ${CHECKLIST_MARKERS[marker]}`).join("; ")} -->`,
    "",
  );
  return lines.join("\n");
}

/** Parent gates and direct-child report indexes are projections of their original owners. */
export async function projectProgress(
  facade: ObjectFacade,
  request: ProgressProjectionRequest,
  options: ProjectionOptions = {},
  signal?: AbortSignal,
) {
  let input: ProgressProjectionRequest;
  try {
    input = Schema.decodeUnknownSync(ProgressProjectionRequestSchema, {
      onExcessProperty: "error",
    })(request);
  } catch (cause) {
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Invalid progress projection request.",
      {},
      { cause },
    );
  }
  const observedAt = input.observedAt ?? new Date().toISOString();
  const root = completeWorkItem(await facade.get("work_item", input.id.toLowerCase(), signal));
  const limit = input.limit ?? 100;
  const offset = input.offset ?? 0;
  const page = await facade.list("work_item", { limit, offset }, signal);
  const diagnostics: Record<string, unknown>[] = [];
  const children: CompleteWorkItem[] = [];
  for (const source of page.objects) {
    const diagnostic = workItemDiagnostic(source);
    if (diagnostic) {
      diagnostics.push(diagnostic);
      continue;
    }
    const item = completeWorkItem(source);
    if (item.object.id !== root.object.id && item.object.relations.parent === root.object.id)
      children.push(item);
  }
  const reviewIds = (id: string) => [
    ...new Set(
      (input.requiredReviews ?? [])
        .filter((entry) => entry.workId.toLowerCase() === id)
        .flatMap((entry) => entry.ids),
    ),
  ];
  const parent = await projectItem(
    facade,
    root,
    observedAt,
    reviewIds(root.object.id),
    options,
    signal,
  );
  const projected: ProjectedItem[] = [];
  for (const child of children.sort((left, right) =>
    left.object.id.localeCompare(right.object.id),
  )) {
    signal?.throwIfAborted();
    projected.push(
      await projectItem(facade, child, observedAt, reviewIds(child.object.id), options, signal),
    );
  }
  const rows = projected.length > 0 ? projected : [parent];
  const counts: Record<string, number> = {};
  for (const item of rows) counts[item.marker] = (counts[item.marker] ?? 0) + 1;
  const summary = {
    scope:
      projected.length > 0
        ? "direct children in this source page; parent excluded"
        : "owning root only; no child records in this source page",
    ids: rows.map((item) => item.id),
    total: rows.length,
    done: counts.x ?? 0,
    counts,
  };
  const continuation =
    page.continuation === undefined
      ? page.total !== null && offset + page.objects.length < page.total
        ? { offset: offset + page.objects.length }
        : null
      : page.continuation
        ? { offset: page.continuation.offset }
        : null;
  const complete =
    page.complete !== false &&
    offset === 0 &&
    continuation === null &&
    diagnostics.length === 0 &&
    (page.issues?.length ?? 0) === 0;
  const used = new Set([parent, ...projected].map((item) => item.marker));
  const markers = (Object.keys(CHECKLIST_MARKERS) as ChecklistMarker[]).filter((marker) =>
    used.has(marker),
  );
  return {
    version: 1,
    observedAt,
    derived: true,
    parent,
    children: projected,
    summary,
    source: {
      offset,
      limit,
      scanned: page.objects.length,
      total: page.total,
      complete,
      continuation,
      issues: page.issues ?? [],
    },
    diagnostics,
    legend: markers.map((marker) => ({ marker, meaning: CHECKLIST_MARKERS[marker] })),
    markdown: markdownProjection(parent, projected, observedAt, summary, complete, markers),
    limitations: [
      "The view is read-only. Checkbox edits do not update the owning records.",
      "Passing support uses the declared criterion and input scope; Structree does not independently execute tests or infer owner acceptance.",
      "Only explicitly requested review IDs are treated as review gates; generic historical review entries do not create unstated approval requirements.",
      "The index covers direct child sources in the stated page, not an implicitly complete descendant tree.",
      "Identical source and verification-input revisions with the same observedAt produce the same projection. Later changes can make it stale.",
    ],
  };
}
