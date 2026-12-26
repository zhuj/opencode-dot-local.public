/**
 * UI/MCP guidance for the pinned upstream write guards. These annotations do
 * not replace the authoritative codecs or workflow checks on source writes.
 * See upstream lib/filesystem.ts, tasks/guards.ts and safe/observation-guard.ts.
 */
export interface SourceFieldGuidance {
    immutablePaths: string[];
    immutableReason: Record<string, string>;
    /** Stored fields maintained by native writes, excluded from authoring inputs. */
    managedPaths: string[];
    /** Native portable identifiers can be prefilled without changing their schema. */
    generateId: true;
    /** The native write path supplies these values when creating an omitted field. */
    inputDefaults: Record<string, unknown>;
    appendOnly?: boolean;
    bodyImmutable?: boolean;
    creation?: Record<string, unknown>;
}
export declare function sourceFieldGuidance(type: string, schema: Record<string, unknown>): SourceFieldGuidance;
/** Apply the discovered creation contract without restricting ordinary updates. */
export declare function sourceSchemaForCreation(schema: Record<string, unknown>): Record<string, unknown>;
