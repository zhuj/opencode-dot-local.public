import {
  GEdge,
  GGraph,
  type GModelElementConstructor,
  type GModelRoot,
  GNode,
  GPort,
} from "@eclipse-glsp/graph";
import {
  type EdgeTypeHint,
  EditMode,
  type PaletteItem,
  type RequestModelAction,
  type ShapeTypeHint,
  TriggerEdgeCreationAction,
  TriggerNodeCreationAction,
} from "@eclipse-glsp/protocol";
import {
  ClientId,
  type DiagramConfiguration,
  type GModelFactory,
  GModelIndex,
  type ModelState,
  ServerLayoutKind,
  type SourceModelStorage,
  ToolPaletteItemProvider,
} from "@eclipse-glsp/server";
import { inject, injectable } from "inversify";
import {
  type DiagramDisplayOptions,
  type DiagramView,
  DomainError,
  type Entity,
  type ModelSnapshot,
  type NodeOccurrence,
  type PlatformService,
  type PortDefinition,
  type Profile,
  type ViewProjection,
} from "../contracts.js";
import { diagramDisplayOptionsSchema } from "../display-options.js";
import { createEdgeEndpointResolver } from "../edge-label-endpoints.js";
import { parseInput } from "../profiles.js";
import { ALL_VIEW_ID, allowsEdgeType, allowsNodeType, projectView } from "../projections.js";
import { projectDiagram } from "./diagram-projection.js";
import { edgeType, nodeType, PORT_TYPE } from "./wire.js";

export { relationshipStyle } from "../edge-appearance.js";
export { projectDiagram } from "./diagram-projection.js";

export const PLATFORM = Symbol("PlatformService");

@injectable()
export class DiagramState implements ModelState {
  @inject(ClientId) readonly clientId!: string;
  @inject(GModelIndex) readonly index!: GModelIndex;
  private readonly options = new Map<string, unknown>();
  root!: GModelRoot;
  editMode = EditMode.EDITABLE;
  snapshot?: ModelSnapshot;
  viewId?: string;
  profile?: Profile;
  /** Validated session presentation, never written into the source document. */
  display: DiagramDisplayOptions = {};
  private projection?: {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    view: ViewProjection;
  };

  get sourceUri(): string | undefined {
    return this.get("sourceUri", (value): value is string => typeof value === "string");
  }
  get isReadonly(): boolean {
    return this.editMode !== EditMode.EDITABLE;
  }
  get view(): ViewProjection | undefined {
    const { snapshot, profile, viewId } = this;
    if (
      !snapshot ||
      !profile ||
      !viewId ||
      (viewId !== ALL_VIEW_ID && !Object.hasOwn(snapshot.document.views, viewId))
    )
      return undefined;
    const cached = this.projection;
    if (cached?.snapshot === snapshot && cached.profile === profile && cached.viewId === viewId)
      return cached.view;
    const view = projectView(snapshot.document, profile, viewId);
    this.projection = { snapshot, profile, viewId, view };
    return view;
  }

  get activeNodeTypes() {
    const { profile, view } = this;
    return profile && view
      ? profile.nodeTypes.filter((type) => allowsNodeType(profile, view.viewTypeId, type.id))
      : [];
  }

  get activeEdgeTypes() {
    const { profile, view } = this;
    return profile && view
      ? profile.edgeTypes.filter((type) => allowsEdgeType(profile, view.viewTypeId, type.id))
      : [];
  }

  endpoint(
    graphId: string,
  ): { occurrence: NodeOccurrence; entity: Entity; port?: PortDefinition } | undefined {
    const view = this.view;
    const document = this.snapshot?.document;
    if (!view || !document || !this.profile) return;
    try {
      return createEdgeEndpointResolver(document, this.profile, view).resolve(graphId);
    } catch (error) {
      if (error instanceof DomainError) return;
      throw error;
    }
  }

  set<P>(key: string, value: P): void {
    this.options.set(key, value);
  }
  setAll(options: Record<string, unknown>): void {
    for (const [key, value] of Object.entries(options)) this.set(key, value);
  }
  get<P>(key: string, guard?: (value: unknown) => value is P): P | undefined {
    const value = this.options.get(key);
    return guard && !guard(value) ? undefined : (value as P | undefined);
  }
  clear(key: string): void {
    this.options.delete(key);
  }
  updateRoot(root: GModelRoot): void {
    root.revision = this.root?.revision ?? 0;
    this.root = root;
    this.index.indexRoot(root);
  }
}

@injectable()
export class DiagramStorage implements SourceModelStorage {
  @inject(DiagramState) private state!: DiagramState;
  @inject(PLATFORM) private service!: PlatformService;

  async loadSourceModel(action: RequestModelAction): Promise<void> {
    const display = parseInput(
      diagramDisplayOptionsSchema,
      action.options?.display ?? {},
      "INVALID_DISPLAY_OPTIONS",
      "Diagram display options are invalid.",
    );
    const modelId = this.state.sourceUri;
    if (!modelId) throw new DomainError("MODEL_REQUIRED", "Choose a model to open.");
    const snapshot = await this.service.getModel(modelId);
    const model = snapshot.document;
    const viewId =
      this.state.get("viewId", (value): value is string => typeof value === "string") ??
      Object.keys(model.views)[0] ??
      ALL_VIEW_ID;
    if (viewId !== ALL_VIEW_ID && !Object.hasOwn(model.views, viewId)) {
      throw new DomainError("VIEW_NOT_FOUND", "This view does not exist.");
    }
    this.state.profile = this.service.getModelProfile(model);
    this.state.display = display;
    this.state.viewId = viewId;
    this.state.snapshot = snapshot;
  }

  // Every accepted operation is already durable when its projection is returned.
  saveSourceModel(): void {}
}

@injectable()
export class DiagramGraphFactory implements GModelFactory {
  @inject(DiagramState) private state!: DiagramState;

  createModel(): void {
    const { snapshot, view, profile, viewId } = this.state;
    if (!snapshot || !viewId || !profile) return;
    // A concurrent edit can delete this session's saved view. Refresh the graph and version while the shell changes views.
    const empty: DiagramView = { id: viewId, name: "", nodes: {}, edges: {} };
    this.state.updateRoot(
      projectDiagram(snapshot, view ?? empty, profile, undefined, this.state.display),
    );
  }
}

@injectable()
export class ProfileConfiguration implements DiagramConfiguration {
  @inject(DiagramState) private state!: DiagramState;
  readonly layoutKind = ServerLayoutKind.NONE;
  readonly needsClientLayout = false;
  readonly animatedUpdate = false;
  readonly typeMapping: DiagramConfiguration["typeMapping"] = new Map<
    string,
    GModelElementConstructor
  >([
    ["graph", GGraph],
    ["node", GNode],
    ["edge", GEdge],
    ["port", GPort],
  ]);

  get shapeTypeHints(): ShapeTypeHint[] {
    const nodes = this.state.activeNodeTypes;
    return [
      {
        elementTypeId: "graph",
        repositionable: false,
        deletable: false,
        resizable: false,
        reparentable: false,
        containableElementTypeIds: nodes.map((type) => nodeType(type.id)),
      },
      {
        elementTypeId: PORT_TYPE,
        repositionable: false,
        deletable: false,
        resizable: false,
        reparentable: false,
        containableElementTypeIds: [],
      },
      ...nodes.map((type) => ({
        elementTypeId: nodeType(type.id),
        repositionable: true,
        deletable: true,
        resizable: type.shape !== "junction",
        reparentable: false,
        containableElementTypeIds: [],
      })),
    ];
  }
  get edgeTypeHints(): EdgeTypeHint[] {
    const nodes = new Set(this.state.activeNodeTypes.map((type) => type.id));
    return this.state.activeEdgeTypes.map((type) => ({
      elementTypeId: edgeType(type.id),
      repositionable: true,
      deletable: true,
      routable: true,
      dynamic: true,
      sourceElementTypeIds: [
        ...type.sources.filter((id) => nodes.has(id)).map(nodeType),
        PORT_TYPE,
      ],
      targetElementTypeIds: [
        ...type.targets.filter((id) => nodes.has(id)).map(nodeType),
        PORT_TYPE,
      ],
    }));
  }
}

@injectable()
export class ProfilePalette extends ToolPaletteItemProvider {
  @inject(DiagramState) private state!: DiagramState;

  getItems(): PaletteItem[] {
    const nodes = this.state.activeNodeTypes.map((type) => ({
      id: nodeType(type.id),
      sortString: type.label,
      label: type.label,
      actions: [TriggerNodeCreationAction.create(nodeType(type.id))],
    }));
    const edges = this.state.activeEdgeTypes.map((type) => ({
      id: edgeType(type.id),
      sortString: type.label,
      label: type.label,
      actions: [TriggerEdgeCreationAction.create(edgeType(type.id))],
    }));
    return [
      { id: "nodes", sortString: "0", label: "Nodes", children: nodes, actions: [] },
      { id: "edges", sortString: "1", label: "Relationships", children: edges, actions: [] },
    ];
  }
}
