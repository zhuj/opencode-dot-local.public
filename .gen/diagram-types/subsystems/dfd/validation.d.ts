import type { Properties } from "../base/notation.ts";
import { type DfdTypeIdentity } from "./vocabulary.ts";
interface ModelDocument {
    relationships: Record<string, {
        id: string;
        type: string;
        properties: Properties;
    }>;
}
interface Profile {
    id: string;
    edgeTypes: readonly (DfdTypeIdentity & {
        id: string;
    })[];
}
interface Diagnostic {
    code: string;
    message: string;
    severity: "error";
    elementIds: string[];
}
/** Endpoint combinations are catalog rules; the payload caption adds this value rule. */
export declare function validateDfd(document: ModelDocument, profile: Profile): Diagnostic[];
export {};
