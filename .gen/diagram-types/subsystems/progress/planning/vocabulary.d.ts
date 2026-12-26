import type { NotationVocabulary } from "../../base/notation.ts";
import type { PlanningEntity, PlanningProfile, PlanningRowKind, PlanningTypeIdentity } from "./contracts.ts";
export declare const PLANNING_SYSTEM_ID = "planning";
export declare const PLANNING_NODE_KINDS: readonly ["scope", "phase", "milestone", "syncpoint"];
/** Internal link kinds. `precedes` is synthesized from native dependencies and
 * `requires` only classifies vestigial document edges (ignored by the builder);
 * neither is declared in the vocabulary edgeTypes anymore. */
export declare const PLANNING_EDGE_KINDS: readonly ["contains", "schedules", "precedes", "requires", "relates"];
export type PlanningNodeKind = (typeof PLANNING_NODE_KINDS)[number];
export type PlanningEdgeKind = (typeof PLANNING_EDGE_KINDS)[number];
export declare const PLANNING_TASK_REFERENCE = "progress:work_item";
/** Native progress source type for each planning kind (dual-read alongside legacy diagram entities). */
export declare const PLANNING_SOURCE_TYPES: Readonly<Record<PlanningNodeKind, string>>;
export declare const PLANNING_NATIVE_REFERENCES: readonly string[];
export declare function planningNativeKindForSourceType(sourceType: unknown): PlanningNodeKind | undefined;
export declare const planningVocabulary: NotationVocabulary;
export declare function planningNodeKind(type: PlanningTypeIdentity | undefined, fallback?: string): PlanningNodeKind | undefined;
export declare function planningRelationshipKind(type: PlanningTypeIdentity | undefined, fallback?: string): PlanningEdgeKind | undefined;
export declare function planningKind(entity: PlanningEntity | undefined, profile: PlanningProfile): PlanningRowKind | undefined;
export declare const planningNodeType: (profile: PlanningProfile, kind: PlanningNodeKind) => string | undefined;
export declare const planningEdgeType: (profile: PlanningProfile, kind: PlanningEdgeKind) => string | undefined;
