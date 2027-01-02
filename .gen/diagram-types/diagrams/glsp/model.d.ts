import { type GModelRoot } from "@eclipse-glsp/graph";
import { type EdgeTypeHint, type PaletteItem, type RequestModelAction, type ShapeTypeHint } from "@eclipse-glsp/protocol";
import { type DiagramConfiguration, type GModelFactory, GModelIndex, type ModelState, ServerLayoutKind, type SourceModelStorage, ToolPaletteItemProvider } from "@eclipse-glsp/server";
import { type DiagramDisplayOptions, type Entity, type ModelSnapshot, type NodeOccurrence, type PortDefinition, type Profile, type ViewProjection } from "../contracts.js";
export { relationshipStyle } from "../edge-appearance.js";
export { projectDiagram } from "./diagram-projection.js";
export declare const PLATFORM: unique symbol;
export declare class DiagramState implements ModelState {
    readonly clientId: string;
    readonly index: GModelIndex;
    private readonly options;
    root: GModelRoot;
    editMode: "editable";
    snapshot?: ModelSnapshot;
    viewId?: string;
    profile?: Profile;
    /** Validated session presentation, never written into the source document. */
    display: DiagramDisplayOptions;
    private projection?;
    get sourceUri(): string | undefined;
    get isReadonly(): boolean;
    get view(): ViewProjection | undefined;
    get activeNodeTypes(): import("../contracts.js").NodeType[];
    get activeEdgeTypes(): import("../contracts.js").EdgeType[];
    endpoint(graphId: string): {
        occurrence: NodeOccurrence;
        entity: Entity;
        port?: PortDefinition;
    } | undefined;
    set<P>(key: string, value: P): void;
    setAll(options: Record<string, unknown>): void;
    get<P>(key: string, guard?: (value: unknown) => value is P): P | undefined;
    clear(key: string): void;
    updateRoot(root: GModelRoot): void;
}
export declare class DiagramStorage implements SourceModelStorage {
    private state;
    private service;
    loadSourceModel(action: RequestModelAction): Promise<void>;
    saveSourceModel(): void;
}
export declare class DiagramGraphFactory implements GModelFactory {
    private state;
    createModel(): void;
}
export declare class ProfileConfiguration implements DiagramConfiguration {
    private state;
    readonly layoutKind = ServerLayoutKind.NONE;
    readonly needsClientLayout = false;
    readonly animatedUpdate = false;
    readonly typeMapping: DiagramConfiguration["typeMapping"];
    get shapeTypeHints(): ShapeTypeHint[];
    get edgeTypeHints(): EdgeTypeHint[];
}
export declare class ProfilePalette extends ToolPaletteItemProvider {
    private state;
    getItems(): PaletteItem[];
}
