import type { DocumentationLink } from "../../../contracts.js";
import type { TypedLayoutContext, TypedLayoutEdge, TypedLayoutNode } from "../../../typed-layout/contracts.js";
import { type LayoutArc } from "../../../typed-layout/graph.js";
export declare const safeLayoutSources: readonly DocumentationLink[];
export declare function safeKind(node: TypedLayoutNode | undefined): string | undefined;
export declare const safeEdge: (edge: TypedLayoutEdge, ...types: string[]) => boolean;
export declare const nativeSafeEdge: (edge: TypedLayoutEdge, ...types: string[]) => boolean;
export declare const safeNodes: (context: TypedLayoutContext, ...types: string[]) => TypedLayoutNode[];
export declare const safeTopics: import("../../../../subsystems/safe/docs/catalog.ts").SafePublishedTopic[];
export declare const allSafeViewTypes: string[];
export declare const planningViews: string[];
export declare const outcomeViews: string[];
export declare const governanceViews: string[];
export declare const workViews: string[];
export declare const deliveryViews: string[];
export declare const safeWorkKinds: Set<string>;
/** Repeated occurrences depict one object, so explicit claims apply to every copy. */
export declare function mergeOccurrenceClaims(context: TypedLayoutContext, claims: Map<string, Set<string>>): void;
/** Ownership uses only visible explicit delivery/backlog or native assignment relationships. */
export declare function teamOwnership(context: TypedLayoutContext): {
    owners: Map<string, Set<string>>;
    teams: string[];
};
export declare function nativeParentArcs(context: TypedLayoutContext, types: readonly string[]): LayoutArc[];
export declare function laneRow(owners: ReadonlyMap<string, ReadonlySet<string>>, teams: readonly string[], id: string): number;
export declare function ownershipWarnings(owners: ReadonlyMap<string, ReadonlySet<string>>, nodes: readonly TypedLayoutNode[]): string[];
