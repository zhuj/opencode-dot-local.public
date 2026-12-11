/** Stable identities shared by source projection and source-only recovery. */
export declare const nativeId: (type: string, id: string) => string;
export declare const nativeEdgeId: (type: string, id: string, field: string, targetType: string, targetId: string, discriminator?: string) => string;
/** Logical-identity discriminator for one typed dependency (see above). */
export declare function nativeDependencyLogicalDiscriminator(targetType: string, targetId: string, type: string, lagDays: number, duplicateIndex?: number): string;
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
export declare function nativeDependencyDiscriminator(header: Readonly<Record<string, unknown>>, targetType: string, targetId: string, occurrence?: number): string | undefined;
