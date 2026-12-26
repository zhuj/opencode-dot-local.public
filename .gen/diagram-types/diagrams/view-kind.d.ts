import type { Entity, ModelDocument, NodeType } from "./contracts.js";
export declare const DYNAMIC_VIEW_MARKER = "*";
export declare const DYNAMIC_VIEW_LABEL = "Dynamic view";
/** Source-backed membership remains dynamic while its definitions are paused. */
export declare function isDynamicView(document: Pick<ModelDocument, "views">, viewId: string): boolean;
/** Only an available target model can establish the kind of a view reference. */
export declare function isDynamicViewReference(document: Pick<ModelDocument, "id" | "views">, entity: Pick<Entity, "properties">, type: Pick<NodeType, "special"> | undefined, resolveModel?: (modelId: string) => Pick<ModelDocument, "id" | "views"> | undefined): boolean;
