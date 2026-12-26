import { type DiagramView, type ModelDocument, type ViewSource, type ViewSourceRetention } from "../contracts.js";
import type { ViewGenerationState, ViewMembershipDecision, ViewUpdatePolicy } from "./contracts.js";
export declare function evolutionDigest(value: unknown): string;
export declare const semanticFingerprint: (document: ModelDocument) => string;
export declare const generationFingerprint: (view: DiagramView) => string;
export declare const membershipFingerprint: (view: DiagramView) => string;
/** Read-only legacy interpretation; reading a view never performs migration or membership writes. */
export declare function resolveViewGeneration(view: DiagramView): ViewGenerationState;
export declare function ensureViewGeneration(view: DiagramView): ViewGenerationState;
/** Preserve only explicitly unobserved claims; ordinary removed occurrences never keep orphan support. */
export declare function preserveRetainedSupport(view: DiagramView, original: DiagramView | undefined, retained?: ViewSourceRetention): void;
export declare function syncViewSupport(view: DiagramView, retained?: ViewSourceRetention): void;
export declare function promoteGenerationMembers(view: DiagramView, entityIds: ReadonlySet<string>, relationshipIds: ReadonlySet<string>): void;
export declare function generationAllowsRefresh(view: DiagramView): boolean;
export declare function setGenerationPolicy(view: DiagramView, options: {
    policy?: ViewUpdatePolicy;
    paused?: boolean;
    placement?: ViewGenerationState["placement"];
}): void;
export declare function materializeView(view: DiagramView): void;
export declare function validateMembershipDecision(document: ModelDocument, view: DiagramView, decision: ViewMembershipDecision): void;
export declare function updateMembershipOverrides(view: DiagramView, decision: ViewMembershipDecision): void;
/** Explicit deletion forgets placement/exclusion memory so a later textual-ID reuse is a new object. */
export declare function forgetDeletedViewObject(document: ModelDocument, kind: "node" | "edge", id: string): void;
export declare function sourceRecipeStatus(source: ViewSource): "none" | "attached" | "detached";
