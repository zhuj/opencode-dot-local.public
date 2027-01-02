import { z } from "zod";
import { type ObjectSourceKind, type SourceTypeProfile } from "./storage.ts";
export interface DomainObjectValidationOptions {
    /** Read compatibility only. New source schemas never advertise presentation fields. */
    readonly allowLegacyPresentation?: boolean;
    /** Preserve historical port presentation on read or an unchanged legacy field. */
    readonly allowLegacyPortPresentation?: boolean;
    /** Storage writers bind a legacy local view reference before it becomes shared. */
    readonly defaultModelId?: string;
}
/** Closed object and property envelopes, derived from the authored domain vocabulary. */
export declare function domainObjectSchema(kind: ObjectSourceKind, type: string, profile: SourceTypeProfile, options?: DomainObjectValidationOptions): z.ZodType;
export declare function domainObjectJsonSchema(kind: ObjectSourceKind, type: string, profile: SourceTypeProfile): Record<string, unknown>;
/** Validate without changing authored metadata keys or introducing schema defaults. */
export declare function validateDomainObject<T extends {
    readonly type: string;
}>(kind: ObjectSourceKind, object: T, profile: SourceTypeProfile, options?: DomainObjectValidationOptions): T;
/** Persist semantic ports; geometry belongs to occurrence hints in the view.
 * Historical source fields survive an unchanged edit until explicitly removed.
 */
export declare function prepareDomainObject<T extends {
    readonly type: string;
}>(kind: ObjectSourceKind, object: T, profile: SourceTypeProfile, options?: DomainObjectValidationOptions, previous?: unknown): T;
