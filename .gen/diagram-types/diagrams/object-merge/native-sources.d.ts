import type { DiagramSource, SourceObservation } from "../../app/diagram-source.ts";
import type { ReadObject } from "../../lib/types.ts";
import { type Diagnostic, type ModelDocument, type Profile } from "../contracts.js";
import type { ObjectMergeConflict, ObjectMergeRequest } from "./contracts.js";
import type { NativeSourceMergeChange, NativeSourceMergePreview } from "./native-contracts.js";
export interface NativeSourceMergePlan {
    objects: ReadObject[];
    changes: NativeSourceMergeChange[];
    conflicts: ObjectMergeConflict[];
    diagnostics: Diagnostic[];
    warnings: string[];
    aliases: Record<string, string>;
    summaries: NativeSourceMergePreview[];
}
/** Canonical codecs and workflow guards remain authoritative; diagram display fields are never written back. */
export declare function planNativeSources(input: {
    document: ModelDocument;
    profile: Profile;
    native: SourceObservation;
    framework: DiagramSource;
    request: ObjectMergeRequest;
    now: Date;
}): Promise<NativeSourceMergePlan>;
/** Native relation IDs are derived from the source field; map by that semantic identity after rewriting. */
export declare function nativeRelationshipAliases(before: ModelDocument, after: ModelDocument, nativeIds: ReadonlySet<string>, aliases: Readonly<Record<string, string>>): Record<string, string | null>;
