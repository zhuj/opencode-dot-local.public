import type { Diagnostic, ModelDocument, Profile } from "../contracts.js";
export declare function convertedTypeReferences(before: ModelDocument, after: ModelDocument, profile: Profile): Map<string, string>;
/** Native reference fields belong to their source workflows. An authored type
 * change must not leave those fields addressing the old canonical type. */
export declare function sourceConversionReferenceDiagnostics(input: {
    modelId: string;
    changed: ReadonlyMap<string, string>;
    complete: boolean;
    sources: readonly {
        type: string;
        id: string;
        data: unknown;
        partial?: boolean;
    }[];
}): Diagnostic[];
