import type { DiagramDisplayOptions, EdgeType, Entity, NodeType, PresentationMode, Relationship, ViewRepresentation } from "./contracts.js";
export declare function presentationMode(display?: DiagramDisplayOptions): PresentationMode;
export declare function viewRepresentation(display?: DiagramDisplayOptions): ViewRepresentation;
/** Appearance only: IDs, property definitions, slots and write ownership are retained. */
export declare function nodeTypeForView(type: NodeType, display?: DiagramDisplayOptions, entity?: Pick<Entity, "properties">): NodeType;
/** Structree shows the stored reference direction; subsystem display may use a mapped inverse glyph. */
export declare function edgeTypeForView(type: EdgeType, display?: DiagramDisplayOptions, relationship?: Pick<Relationship, "properties">): EdgeType;
