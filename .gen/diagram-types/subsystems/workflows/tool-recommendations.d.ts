import { type DiscoveryStep } from "./discovery-intents.ts";
export interface RecommendationRequest {
    readonly intent?: string | undefined;
    readonly subsystem?: string | undefined;
}
export interface DiscoveryBlock {
    readonly kind: "catalog" | "profile" | "runtime" | "not_mounted" | "disabled";
    readonly reason: string;
}
/** Select from a fixed intent table; caller phrases never become tool names, arguments or output. */
export declare function recommendTools(request: RecommendationRequest, blocked: (step: DiscoveryStep) => DiscoveryBlock | undefined, includeGuidance?: boolean): Record<string, unknown>;
