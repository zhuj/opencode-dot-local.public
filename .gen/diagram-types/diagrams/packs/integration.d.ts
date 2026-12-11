import type { Diagnostic, ModelDocument, Profile, PropertySpec, ViewType } from "../contracts.js";
/** Bridges describe declared context. They never imply lifecycle, scheduling or equivalence. */
export declare const INTEGRATION_SYSTEM = "integration";
type Family = "any" | "design" | "work" | "requirement" | "decision" | "evidence" | "estimate" | "plan" | "outcome" | "view" | "container";
interface Bridge {
    id: string;
    label: string;
    from: Family;
    to: Family;
    description: string;
    symmetric?: boolean;
    native?: boolean;
    properties?: Record<string, PropertySpec>;
}
export declare const integrationBridges: readonly Bridge[];
export declare const integrationViewTypes: ViewType[];
export declare const integrationProfile: Profile;
/** Endpoint rules resolve against the composed catalog, including mounted native schemas. */
export declare function composeIntegrationBridges(profile: Profile): void;
export declare function validateIntegration(document: ModelDocument, profile: Profile): Diagnostic[];
export {};
