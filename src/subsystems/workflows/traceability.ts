import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, ReadObject } from "../../lib/types.ts";
import { type WorkItem, WorkItemSchema } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { structreeDefinitions } from "../structree/registry.ts";
import {
  type IntentTarget,
  intentTargetId,
  intentTargetKey,
  isModeledIntentTarget,
  permitsIntentTarget,
  type WorkIntentReference,
  WorkIntentReferencesSchema,
  type WorkIntentRole,
} from "./contracts.ts";
import { readModeledIntentTarget } from "./intent-target-reader.ts";

export interface TraceabilityFinding {
  readonly code: string;
  readonly message: string;
  readonly referenceId?: string;
  readonly workId?: string;
  readonly target?: IntentTarget;
  readonly path?: string;
}

export interface IntentReferenceInspection {
  readonly reference: WorkIntentReference;
  readonly state:
    | "resolved"
    | "changed"
    | "retired"
    | "missing"
    | "partial"
    | "unverified"
    | "ambiguous"
    | "unavailable";
  readonly source?: {
    readonly type: string;
    readonly id: string;
    readonly title: string;
    readonly path: string;
    readonly checksum: string;
  };
  readonly findings: readonly TraceabilityFinding[];
}

export function intentReferenceDiagnostics(
  references: readonly WorkIntentReference[],
): TraceabilityFinding[] {
  const findings: TraceabilityFinding[] = [];
  const ids = new Set<string>();
  const targets = new Set<string>();
  for (const reference of references) {
    if (ids.has(reference.id))
      findings.push({
        code: "DUPLICATE_REFERENCE_ID",
        message: "Two intent references use the same stable identifier.",
        referenceId: reference.id,
      });
    ids.add(reference.id);
    if (!permitsIntentTarget(reference.role, reference.target.type)) {
      findings.push({
        code: "INVALID_ROLE_TARGET",
        message: "The declared role does not permit this target type.",
        referenceId: reference.id,
        target: reference.target,
      });
    }
    const key = `${reference.role}:${intentTargetKey(reference.target)}`;
    if (targets.has(key))
      findings.push({
        code: "DUPLICATE_REFERENCE_TARGET",
        message: "The same role and target are declared more than once.",
        referenceId: reference.id,
        target: reference.target,
      });
    targets.add(key);
  }
  if (!Schema.is(WorkIntentReferencesSchema)(references))
    findings.push({
      code: "INVALID_REFERENCES",
      message: "Intent references must satisfy the bounded typed-reference schema.",
    });
  return findings;
}

/** Reference identity persists through refreshes; a different relation receives a new identity. */
export function withIntentRefs(item: WorkItem, refs: readonly WorkIntentReference[]): WorkItem {
  const normalized = refs.map((reference) => ({
    ...reference,
    target: { ...reference.target, id: intentTargetId(reference.target) },
  }));
  const findings = intentReferenceDiagnostics(normalized);
  for (const reference of normalized) {
    const previous = item.intentRefs?.find((candidate) => candidate.id === reference.id);
    if (
      previous &&
      (previous.role !== reference.role ||
        intentTargetKey(previous.target) !== intentTargetKey(reference.target))
    ) {
      findings.push({
        code: "IMMUTABLE_REFERENCE_ID",
        message:
          "A stable reference ID cannot be rebound to a different role or target; remove it and use a new ID.",
        referenceId: reference.id,
        target: reference.target,
      });
    }
  }
  if (findings.length)
    throw new FrameworkError("VALIDATION_ERROR", "Invalid work-to-intent references.", {
      findings,
    });
  return { ...item, intentRefs: normalized };
}

function supportedTarget(facade: ObjectFacade, target: IntentTarget): boolean {
  const canonical = structreeDefinitions.find((definition) => definition.name === target.type);
  return (
    canonical !== undefined &&
    facade.definitions.some(
      (definition) => definition.name === canonical.name && definition.schema === canonical.schema,
    )
  );
}

function sourceSummary(stored: ReadObject) {
  return {
    type: stored.type,
    id: stored.object.id,
    title: typeof stored.object.title === "string" ? stored.object.title : stored.object.id,
    path: stored.path,
    checksum: stored.checksum,
  };
}

export async function inspectIntentReference(
  facade: ObjectFacade,
  reference: WorkIntentReference,
  signal?: AbortSignal,
): Promise<IntentReferenceInspection> {
  signal?.throwIfAborted();
  const issue = (code: string, message: string): TraceabilityFinding => ({
    code,
    message,
    referenceId: reference.id,
    target: reference.target,
  });
  if (isModeledIntentTarget(reference.target.type))
    return readModeledIntentTarget(facade, reference, signal);
  if (!supportedTarget(facade, reference.target))
    return {
      reference,
      state: "unavailable",
      findings: [
        issue("UNSUPPORTED_TARGET", "This host does not register the canonical target schema."),
      ],
    };
  try {
    const stored = await facade.get(
      reference.target.type,
      reference.target.id.toLowerCase(),
      signal,
    );
    const source = sourceSummary(stored);
    if (stored.partial)
      return {
        reference,
        source,
        state: "partial",
        findings: [
          issue(
            "PARTIAL_TARGET",
            "The target source is incomplete or schema-invalid; it cannot establish coverage.",
          ),
        ],
      };
    if (stored.assurance)
      return {
        reference,
        source,
        state: "unverified",
        findings: [
          issue(
            "UNVERIFIED_TARGET",
            "The target identity could not be established from complete source coverage.",
          ),
        ],
      };
    if (stored.object.retiredAt !== null)
      return {
        reference,
        source,
        state: "retired",
        findings: [
          issue(
            "RETIRED_TARGET",
            "The referenced intent is retired; review its continued applicability.",
          ),
        ],
      };
    if (reference.expectedChecksum !== undefined && stored.checksum !== reference.expectedChecksum)
      return {
        reference,
        source,
        state: "changed",
        findings: [
          issue(
            "TARGET_REVISION_CHANGED",
            "The target has changed since the reference's declared revision.",
          ),
        ],
      };
    return { reference, source, state: "resolved", findings: [] };
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof FrameworkError) {
      if (error.code === "NOT_FOUND") {
        let absent = false;
        try {
          const coverage = await facade.list(reference.target.type, { limit: 1 }, signal);
          absent = coverage.complete !== false && !coverage.issues?.length;
        } catch {
          signal?.throwIfAborted();
        }
        if (!absent)
          return {
            reference,
            state: "unavailable",
            findings: [
              issue(
                "UNREADABLE_TARGET",
                "The target was not observed, but omitted or invalid sources prevent establishing absence.",
              ),
            ],
          };
        return {
          reference,
          state: "missing",
          findings: [
            issue(
              "MISSING_TARGET",
              "The referenced target does not exist in the inspected sources.",
            ),
          ],
        };
      }
      if (error.code === "DUPLICATE_ID")
        return {
          reference,
          state: "ambiguous",
          findings: [
            issue("AMBIGUOUS_TARGET", "Multiple source records share the referenced identity."),
          ],
        };
    }
    return {
      reference,
      state: "unavailable",
      findings: [
        issue(
          "UNREADABLE_TARGET",
          "The target could not be safely read; presence and coverage remain unknown.",
        ),
      ],
    };
  }
}

export async function inspectIntentReferences(
  facade: ObjectFacade,
  refs: readonly WorkIntentReference[],
  signal?: AbortSignal,
) {
  const findings = intentReferenceDiagnostics(refs);
  if (findings.length)
    return {
      references: [] as IntentReferenceInspection[],
      findings,
      complete: false as boolean,
      coverageEstablished: false as const,
    };
  const references: IntentReferenceInspection[] = [];
  for (const reference of refs) {
    signal?.throwIfAborted();
    const inspected = await inspectIntentReference(facade, reference, signal);
    references.push(inspected);
    findings.push(...inspected.findings);
  }
  return {
    references,
    findings,
    complete: references.every((reference) => reference.state === "resolved"),
    coverageEstablished: false as const,
  };
}

/** Validate new links inside the writer operation. External edits can still race across files. */
export async function guardIntentReferences(
  facade: ObjectFacade,
  refs: readonly WorkIntentReference[],
  signal?: AbortSignal,
): Promise<void> {
  const result = await inspectIntentReferences(facade, refs, signal);
  if (!result.complete)
    throw new FrameworkError(
      "INTENT_REFERENCE_CONFLICT",
      "Intent references could not be resolved at their declared revisions.",
      { findings: result.findings },
    );
}

export async function inspectWorkTraceability(
  facade: ObjectFacade,
  id: string,
  signal?: AbortSignal,
) {
  const stored = completeWorkItem(await facade.get("work_item", id.toLowerCase(), signal));
  const inspected = await inspectIntentReferences(facade, stored.object.intentRefs ?? [], signal);
  return {
    id: stored.object.id,
    path: stored.path,
    checksum: stored.checksum,
    ...inspected,
    consistency: "Independent source reads; no cross-object transactional snapshot.",
  };
}

export async function reverseIntentReferences(
  facade: ObjectFacade,
  request: {
    readonly target: IntentTarget;
    readonly role?: WorkIntentRole;
    readonly limit?: number;
    readonly offset?: number;
  },
  signal?: AbortSignal,
) {
  const limit = request.limit ?? 100;
  const offset = request.offset ?? 0;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 200 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Use a source-page limit of 1..200 and a nonnegative offset.",
    );
  const target = { ...request.target, id: intentTargetId(request.target) };
  const targetInspection = await inspectIntentReference(
    facade,
    { id: "reverse-query", role: "investigates", target },
    signal,
  );
  const page = await facade.list("work_item", { limit, offset }, signal);
  const findings: TraceabilityFinding[] = [...targetInspection.findings];
  const items: {
    id: string;
    title: string;
    status: string;
    path: string;
    checksum: string;
    references: readonly WorkIntentReference[];
  }[] = [];
  for (const stored of page.objects) {
    signal?.throwIfAborted();
    if (stored.partial || stored.assurance || !Schema.is(WorkItemSchema)(stored.object)) {
      findings.push({
        code: "UNREADABLE_WORK",
        message:
          "A partial or unverified work source was excluded; this page cannot establish absence of other owners.",
        workId: stored.object.id,
        path: stored.path,
      });
      continue;
    }
    const matches = (stored.object.intentRefs ?? []).filter(
      (reference) =>
        intentTargetKey(reference.target) === intentTargetKey(target) &&
        (request.role === undefined || reference.role === request.role),
    );
    if (matches.length)
      items.push({
        id: stored.object.id,
        title: stored.object.title,
        status: stored.object.status,
        path: stored.path,
        checksum: stored.checksum,
        references: matches,
      });
  }
  const continuation =
    (page.continuation ? { offset: page.continuation.offset } : page.continuation) ??
    (page.total !== null && offset + page.objects.length < page.total
      ? { offset: offset + page.objects.length }
      : null);
  const complete =
    offset === 0 &&
    page.complete !== false &&
    !page.issues?.length &&
    continuation === null &&
    findings.length === 0;
  return {
    target: targetInspection,
    items,
    findings,
    complete,
    coverageEstablished: false as const,
    source: {
      limit,
      offset,
      total: page.total,
      observedCount: page.objects.length,
      continuation,
      issues: page.issues ?? [],
    },
    consistency:
      "Source-backed references within the reported page; no inferred prose links or transactional snapshot.",
  };
}
