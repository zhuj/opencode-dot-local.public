import { z } from "zod";
import { type ModelDocument, type Profile, type SafeConversionReport } from "./contracts.js";
export declare const safeCopyRequestSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    expectedRevision: z.ZodNumber;
    expectedChecksum: z.ZodString;
}, z.core.$strict>;
/** Build and validate a separate revision-zero document. The source document is never mutated. */
export declare function convertSafeModel(source: ModelDocument, availableProfiles: readonly Profile[], input: {
    id: string;
    name: string;
}): {
    document: ModelDocument;
    profile: Profile;
    report: SafeConversionReport;
};
