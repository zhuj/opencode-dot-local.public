import { type Bounds, type EdgeType, type Entity, type ModelDocument, type NodeType, type ObjectMatch, type ObjectQuery, type ObjectUsage, type Point, type Profile, type Relationship, type ViewLayoutSettings, type ViewMatch, type ViewProjection, type ViewSummary } from "./contracts.js";
export { ALL_VIEW_ID, GENERAL_VIEW_TYPE_ID } from "./packs/view-types.js";
export { allowsEdgeType, allowsNodeType, getViewTypes, viewTypeFor } from "./view-eligibility.js";
export declare function referencedViewName(document: ModelDocument, entity: Entity): string | undefined;
export declare function entityCaption(entity: Entity, type?: NodeType, document?: ModelDocument): string;
export declare function relationshipCaption(relationship: Pick<Relationship, "type" | "properties" | "label">, type?: EdgeType, fallbackSystemId?: string): string;
/** Captions are derived per view; layout storage contains only their geometry. */
export declare function viewRelationshipCaption(relationship: Relationship, type?: EdgeType, fallbackSystemId?: string, caption?: ViewLayoutSettings["caption"]): string;
/** Place entities in input order at unused grid origins, preferring clear space. */
export declare function placeNodes(entities: readonly Entity[], profile: Profile, occupied: Iterable<Point | Bounds>, origin?: Point): Record<string, Bounds>;
export declare function allNodeLayout(document: ModelDocument, profile: Profile): Record<string, Bounds>;
export declare function projectView(document: ModelDocument, profile: Profile, viewId: string): ViewProjection;
export declare function listViews(document: ModelDocument, profile: Profile): ViewSummary[];
/** Legacy synchronous API. Editor and MCP search execute the shared graph-query engine. */
export declare function findInView(document: ModelDocument, profile: Profile, viewId: string, query?: ObjectQuery): ViewMatch[];
/** Legacy synchronous API. Editor and MCP search execute the shared graph-query engine. */
export declare function findModelObjects(document: ModelDocument, profile: Profile, query?: ObjectQuery): ObjectMatch[];
/** Membership inspection has no need for node placement or complete view copies.
 * Yield between bounded batches so optional UI work can pause for new input. */
export declare function objectUsageSteps(document: ModelDocument, profile: Profile, objectId: string): Generator<void, ObjectUsage>;
export declare function getObjectUsage(document: ModelDocument, profile: Profile, objectId: string): ObjectUsage;
