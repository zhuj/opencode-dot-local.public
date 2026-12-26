import { FrameworkError } from "../lib/errors.ts";
import {
  formatObjectReference as formatReferenceValue,
  type LocalObjectReference,
  maximumProjectedReferences,
  type ObjectAddress,
  parseObjectReference,
} from "./object-reference-values.ts";

export {
  type LocalObjectReference,
  maximumProjectedReferences,
  maximumReferenceCharacters,
  type ObjectAddress,
  parseObjectReference,
  referenceSourceTypePattern,
} from "./object-reference-values.ts";

function invalidReference(): never {
  throw new FrameworkError(
    "INVALID_REFERENCE",
    "Use a canonical dot-local object, memory or progress reference with a bounded, percent-encoded identity.",
  );
}

/** Server boundary preserves the established structured error contract. */
export function formatObjectReference(reference: LocalObjectReference): string {
  try {
    return formatReferenceValue(reference);
  } catch {
    return invalidReference();
  }
}

export function objectReference(address: ObjectAddress): string {
  return formatObjectReference({ kind: "object", type: address.type, id: address.id });
}

export interface ProjectedObjectReference {
  /** The authored relation field, without inferring a backlink or target lifecycle. */
  readonly field: string;
  readonly reference: string;
  readonly target: LocalObjectReference;
}

export type ObjectReferenceProjection = {
  readonly references: readonly ProjectedObjectReference[];
  readonly referencesTruncated: boolean;
};

/** Bounded read projection; original relation strings remain authoritative and unmodified. */
export function projectObjectReferences(
  fields: Readonly<Record<string, readonly string[]>>,
): ObjectReferenceProjection {
  const references: ProjectedObjectReference[] = [];
  const seen = new Set<string>();
  for (const [field, values] of Object.entries(fields)) {
    for (const value of values) {
      const target = parseObjectReference(value);
      const key = JSON.stringify([field, value]);
      if (!target || seen.has(key)) continue;
      if (references.length === maximumProjectedReferences)
        return { references, referencesTruncated: true };
      seen.add(key);
      references.push({ field, reference: value, target });
    }
  }
  return { references, referencesTruncated: false };
}

export interface ObjectReferenceReaders {
  readonly object?: (address: ObjectAddress) => unknown | Promise<unknown>;
  readonly memory?: (id: string) => unknown | Promise<unknown>;
  readonly progress?: (id: string) => unknown | Promise<unknown>;
}

/**
 * Dispatch one explicitly requested read. Readers retain scope, ambiguity,
 * checksum and confinement checks. This function never initializes a backend,
 * follows references recursively, creates objects, or writes reciprocal links.
 */
export async function resolveObjectReference(
  value: string,
  readers: ObjectReferenceReaders,
): Promise<{ reference: string; target: LocalObjectReference; value: unknown }> {
  const target = parseObjectReference(value);
  if (!target) invalidReference();
  const read = readers[target.kind];
  if (!read)
    throw new FrameworkError(
      "REFERENCE_BACKEND_UNAVAILABLE",
      `The ${target.kind} reference reader is not available in this scope.`,
    );
  const result =
    target.kind === "object"
      ? await readers.object?.({ type: target.type, id: target.id })
      : target.kind === "memory"
        ? await readers.memory?.(target.id)
        : await readers.progress?.(target.id);
  return { reference: value, target, value: result };
}
