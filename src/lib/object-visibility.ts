import type { ScanResult } from "./filesystem.ts";
import type { ObjectListOptions, ReadDocument } from "./types.ts";

export const OBJECT_LIFECYCLE_FIELDS = ["archivedAt", "deletedAt"] as const;

export function isEncodedObjectTimestamp(value: string): boolean {
  const date =
    /^((?:\d{4}|[+-]\d{6})-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.exec(
      value,
    )?.[1];
  if (date === undefined || !Number.isFinite(Date.parse(value))) return false;
  // Date.parse can roll over some impossible calendar days rather than rejecting them.
  const midnight = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().startsWith(`${date}T`);
}

function isTimestamp(value: unknown): boolean {
  return value instanceof Date
    ? Number.isFinite(value.getTime())
    : typeof value === "string" && isEncodedObjectTimestamp(value);
}

/** Interpret only own top-level lifecycle values, never metadata or inherited properties. */
export function isObjectHidden(object: unknown): boolean {
  if (object === null || typeof object !== "object" || Array.isArray(object)) return false;
  return OBJECT_LIFECYCLE_FIELDS.some((field) =>
    isTimestamp(Object.getOwnPropertyDescriptor(object, field)?.value),
  );
}

/** Keep raw scans authoritative for publication and recovery; apply visibility on read projections. */
export function projectObjectVisibility(
  scan: ScanResult,
  visibility: NonNullable<ObjectListOptions["visibility"]> = "active",
) {
  const excludedKeys = new Set<string>();
  const excludedPaths = new Set<string>();
  const include = (document: ReadDocument) => {
    if (isObjectHidden(document.object) === (visibility === "hidden")) return true;
    excludedKeys.add(document.key);
    excludedPaths.add(document.path);
    return false;
  };
  const documents = scan.documents.filter(include);
  const conflictedDocuments = scan.conflictedDocuments?.filter(include);
  const visibleConflicts =
    conflictedDocuments && new Set(conflictedDocuments.map(({ key }) => key));
  return {
    scan: {
      ...scan,
      documents,
      ...(conflictedDocuments === undefined ? {} : { conflictedDocuments }),
      conflictedKeys: visibleConflicts
        ? scan.conflictedKeys.filter((key) => visibleConflicts.has(key))
        : scan.conflictedKeys,
      issues: scan.issues.filter(({ path }) => !excludedPaths.has(path)),
    },
    excludedKeys,
  };
}
