import type { Diagnostic, ModelDocument, Profile } from "../contracts.js";
/** Only declared exact reference fields may be rewritten; native owners and executable queries require their own review. */
export declare function repairConvertedReferences(before: ModelDocument, proposed: ModelDocument, profile: Profile, diagnostics: Diagnostic[], warnings: string[]): void;
