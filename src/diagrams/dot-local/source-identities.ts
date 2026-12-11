import { createHash } from "node:crypto";

const digest = (values: readonly string[]): string =>
  createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 40);

/** Stable identities shared by source projection and source-only recovery. */
export const nativeId = (type: string, id: string): string => `source-${digest([type, id])}`;

export const nativeEdgeId = (
  type: string,
  id: string,
  field: string,
  targetType: string,
  targetId: string,
  discriminator?: string,
): string =>
  `relation-${digest(
    discriminator === undefined
      ? [type, id, field, targetType, targetId]
      : [type, id, field, targetType, targetId, discriminator],
  )}`;

/** Logical-identity discriminator for one typed dependency (see above). */
export function nativeDependencyLogicalDiscriminator(
  targetType: string,
  targetId: string,
  type: string,
  lagDays: number,
  duplicateIndex = 0,
): string {
  const base = digest([targetType, targetId.toLowerCase(), type, String(lagDays)]).slice(0, 16);
  return duplicateIndex === 0 ? base : `${base}#${duplicateIndex}`;
}

/**
 * Logical-identity discriminator for the occurrence-th typed
 * relations.dependencies entry matching this reference, when the decoded
 * header carries one. The discriminator hashes the dependency's logical
 * identity (targetType + targetId + type + lagDays), so removing an
 * unrelated sibling dependency never renames survivors (saved references
 * stay stable), while distinct types/lags to the same target stay
 * distinct. Exact duplicate entries (identical logical identity) fall
 * back to a duplicate index, since they are otherwise indistinguishable.
 */
export function nativeDependencyDiscriminator(
  header: Readonly<Record<string, unknown>>,
  targetType: string,
  targetId: string,
  occurrence = 0,
): string | undefined {
  const relations = header.relations;
  if (!relations || typeof relations !== "object" || Array.isArray(relations)) return undefined;
  const dependencies = (relations as Record<string, unknown>).dependencies;
  if (!Array.isArray(dependencies)) return undefined;
  const logicalKeyOf = (record: Record<string, unknown>): string =>
    JSON.stringify([
      targetType,
      targetId.toLowerCase(),
      record.type,
      typeof record.lagDays === "number" ? record.lagDays : 0,
    ]);
  let seen = 0;
  const priorKeys: string[] = [];
  for (const entry of dependencies) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    if (
      record.targetType === targetType &&
      typeof record.targetId === "string" &&
      record.targetId.toLowerCase() === targetId.toLowerCase() &&
      typeof record.type === "string"
    ) {
      const key = logicalKeyOf(record);
      if (seen === occurrence) {
        const duplicateIndex = priorKeys.filter((prior) => prior === key).length;
        return nativeDependencyLogicalDiscriminator(
          targetType,
          targetId,
          record.type,
          typeof record.lagDays === "number" ? record.lagDays : 0,
          duplicateIndex,
        );
      }
      seen++;
      priorKeys.push(key);
    }
  }
  return undefined;
}
