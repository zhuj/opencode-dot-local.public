import {
  type Action,
  GEdge,
  GNode,
  GPort,
  HoverFeedbackAction,
  type IDebugManager,
  type IGridManager,
  InitializeCanvasBoundsAction,
  type IVNodePostprocessor,
  type ModelRendererFactory,
  ModelViewer,
  type PatcherProvider,
  SetViewportAction,
  TYPES,
} from "@eclipse-glsp/client";
import { inject, injectable, multiInject, optional } from "inversify";
import { toVNode, type VNode } from "snabbdom";
import { GRAPH_DELTA_KIND, type GraphDelta } from "../graph-delta.js";
import { orderSceneContainers, updateMembershipGeometry } from "./container-layers.js";
import { WorkspaceEdgeRouter } from "./edge-router.js";
import { PositionGeometryPainter } from "./geometry-painter.js";
import { updateNamedPortGeometry } from "./named-ports.js";
import { captureRenderedSvg, type RenderedSvgScope } from "./rendered-svg-export.js";

function renderingState(element: object): string {
  const item = element as {
    position?: { x: number; y: number };
    size?: { width: number; height: number };
    selected?: boolean;
    hoverFeedback?: boolean;
    type?: string;
    args?: object;
    alignment?: object;
    anchorKind?: string;
    strokeWidth?: number;
    opacity?: number;
    cssClasses?: string[];
    routingPoints?: { x: number; y: number }[];
    sourceId?: string;
    targetId?: string;
    sourceAnchorCorrection?: number;
    targetAnchorCorrection?: number;
    children?: object[];
  };
  return JSON.stringify([
    item.type,
    item.args,
    item.position,
    item.size,
    item.alignment,
    item.anchorKind,
    item.strokeWidth,
    item.selected,
    item.hoverFeedback,
    item.opacity,
    item.cssClasses,
    item.routingPoints,
    item.sourceId,
    item.targetId,
    item.sourceAnchorCorrection,
    item.targetAnchorCorrection,
    item.children?.map((child) => {
      const port = child as typeof item;
      return [
        port.type,
        port.args,
        port.position,
        port.size,
        port.selected,
        port.hoverFeedback,
        port.opacity,
        port.cssClasses,
      ];
    }),
  ]);
}
interface RenderedElement {
  element: object;
  state: string;
  children: readonly object[];
  vnode: VNode | undefined;
}
function cacheable(element: object): boolean {
  return element instanceof GNode
    ? element.children.every((child) => child instanceof GPort && !child.children.length)
    : element instanceof GEdge && !element.children.length;
}

export const GEOMETRY_RENDER_KIND = "platformRenderGeometry";

@injectable()
export class GeometryModelViewer extends ModelViewer {
  @inject(TYPES.IDebugManager) @optional() protected debugManager?: IDebugManager;
  @inject(WorkspaceEdgeRouter) private readonly geometryRouter!: WorkspaceEdgeRouter;
  @inject(TYPES.IGridManager) @optional() private readonly geometryGridManager?: IGridManager;
  private geometryPainter?: PositionGeometryPainter;
  private readonly detailHighlights = new Set<string>();
  private renderedElements = new Map<string, RenderedElement>();
  private renderedRoot?: object;
  private renderedZoom?: number;
  private renderedDebug?: boolean;
  private disposed = false;
  private resizeWindow?: Window;
  private resizeObserver?: ResizeObserver;
  private observedMount?: HTMLElement;
  private lastCanvasBounds?: { x: number; y: number; width: number; height: number };
  private readonly resizeListener = () => {
    if (!this.disposed && this.lastVDOM) this.onWindowResize(this.lastVDOM);
  };
  constructor(
    @inject(TYPES.ModelRendererFactory) private readonly rendererFactory: ModelRendererFactory,
    @inject(TYPES.PatcherProvider) patcher: PatcherProvider,
    @multiInject(TYPES.IVNodePostprocessor)
    @optional()
    private readonly renderPostprocessors: IVNodePostprocessor[],
  ) {
    super(rendererFactory, patcher, renderPostprocessors);
  }

  private mountElement(): HTMLElement | null {
    if (typeof document === "undefined") return null;
    if (this.options.shadowRoot)
      return (
        document
          .getElementById(this.options.shadowRoot)
          ?.shadowRoot?.getElementById(this.options.baseDiv) ?? null
      );
    return document.getElementById(this.options.baseDiv);
  }

  private initializeMount(): void {
    if (this.lastVDOM) return;
    const mount = this.mountElement();
    if (!mount) return;
    // Enter the ordinary VDOM-patch branch on the first render too. The stock
    // first-mount branch installs an anonymous window listener that cannot be
    // disposed and would retain every previously opened diagram and its cache.
    const initial = toVNode(mount);
    const classes = ((initial.data ??= {}).class ??= {});
    for (const name of mount.classList) classes[name] = true;
    classes[this.options.baseClass] = true;
    this.lastVDOM = initial;
    if (typeof window !== "undefined") {
      this.resizeWindow = window;
      window.addEventListener("resize", this.resizeListener);
      // A shell rearrangement can move the canvas without changing its size.
      window.addEventListener("workspace-layout-change", this.resizeListener);
    }
  }

  private observeMount(): void {
    const mount = this.mountElement();
    if (!mount || mount === this.observedMount || typeof ResizeObserver === "undefined") return;
    if (this.resizeObserver) this.resizeObserver.disconnect();
    else this.resizeObserver = new ResizeObserver(this.resizeListener);
    this.observedMount = mount;
    this.lastCanvasBounds = undefined;
    this.resizeObserver.observe(mount);
  }

  protected override onWindowResize(_vdom: VNode): void {
    if (this.disposed) return;
    const mount = this.mountElement();
    if (!mount) return;
    const bounds = this.getBoundsInPage(mount),
      previous = this.lastCanvasBounds;
    if (
      previous &&
      previous.x === bounds.x &&
      previous.y === bounds.y &&
      previous.width === bounds.width &&
      previous.height === bounds.height
    )
      return;
    this.lastCanvasBounds = bounds;
    // Update page coordinates only; resizing the workspace must preserve zoom and pan.
    void this.actiondispatcher
      .dispatch(InitializeCanvasBoundsAction.create(bounds))
      .catch((error) => {
        if (this.lastCanvasBounds === bounds) this.lastCanvasBounds = undefined;
        if (!this.disposed) this.logger.error(this, "Resizing diagram failed", error);
      });
  }

  /** Presentation-only search state; it must never enter the source model. */
  setDetailHighlights(ids: readonly string[]): boolean {
    if (
      this.disposed ||
      (ids.length === this.detailHighlights.size &&
        ids.every((id) => this.detailHighlights.has(id)))
    )
      return false;
    this.detailHighlights.clear();
    for (const id of ids) this.detailHighlights.add(id);
    return true;
  }

  captureSvg(scope: RenderedSvgScope): SVGSVGElement {
    if (this.disposed) throw new Error("The diagram was closed before SVG export finished.");
    const capture = () => {
      const svg = this.mountElement()?.querySelector<SVGSVGElement>("svg.sprotty-graph");
      if (!svg) throw new Error("The rendered graph is not ready for SVG export.");
      return captureRenderedSvg(svg, scope);
    };
    return this.geometryPainter ? this.geometryPainter.withFullScene(capture) : capture();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeWindow?.removeEventListener("resize", this.resizeListener);
    this.resizeWindow?.removeEventListener("workspace-layout-change", this.resizeListener);
    this.resizeWindow = undefined;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.observedMount = undefined;
    this.lastCanvasBounds = undefined;
    try {
      this.geometryPainter?.restore();
    } finally {
      this.geometryPainter = undefined;
      this.detailHighlights.clear();
      this.renderedElements.clear();
      this.renderedRoot = undefined;
      this.renderedZoom = undefined;
      this.renderedDebug = undefined;
      // The upstream declaration is non-optional, but is also absent until the
      // first mount. A disposed viewer must not retain its VDOM or model scene.
      Reflect.deleteProperty(this, "lastVDOM");
    }
  }

  override update(model: Parameters<ModelViewer["update"]>[0], cause?: Action): void {
    if (this.disposed) return;
    updateMembershipGeometry(model.children);
    const layerOrderChanged = orderSceneContainers(model);
    // Final transient positions can change the slots on a stationary neighbor.
    updateNamedPortGeometry(model);
    const release = model.children.some(
      (child) => (child as GNode & { args?: { edgeLabelAnchor?: boolean } }).args?.edgeLabelAnchor,
    )
      ? this.geometryRouter.beginLabelFrame(model)
      : undefined;
    try {
      this.renderGeometry(model, cause, layerOrderChanged);
    } finally {
      release?.();
    }
  }

  private renderGeometry(
    model: Parameters<ModelViewer["update"]>[0],
    cause: Action | undefined,
    layerOrderChanged: boolean,
  ): void {
    const zoom = (model as typeof model & { zoom?: number }).zoom;
    const positionOnly =
      !this.debugManager?.isDebugEnabled &&
      cause?.kind === GEOMETRY_RENDER_KIND &&
      (cause as Action & { transientOnly?: boolean }).transientOnly === true;
    if (
      (cause as (Action & { releaseTransientCache?: boolean }) | undefined)?.releaseTransientCache
    ) {
      this.geometryPainter?.restore();
      this.geometryPainter = undefined;
    }
    if (!this.debugManager?.isDebugEnabled)
      this.geometryPainter ??= new PositionGeometryPainter(
        this.geometryRouter,
        this.geometryGridManager,
        this.detailHighlights,
      );
    // GLSP also schedules cause-less feedback/RAF redraws of the same model.
    // Ordinary viewport navigation uses the same guarded path as live layout.
    // New roots, selection, topology and styling retain the complete renderer.
    const geometryOnly =
      positionOnly ||
      cause === undefined ||
      cause.kind === SetViewportAction.KIND ||
      cause.kind === HoverFeedbackAction.KIND;
    if (
      !layerOrderChanged &&
      !this.debugManager?.isDebugEnabled &&
      geometryOnly &&
      this.geometryPainter?.paint(model)
    ) {
      this.renderedZoom = zoom;
      this.renderer.postUpdate(cause);
      return;
    }
    const delta = cause?.kind === GRAPH_DELTA_KIND ? (cause as GraphDelta) : undefined;
    const reusable =
      !this.debugManager?.isDebugEnabled &&
      this.renderedRoot === model &&
      this.renderedZoom === zoom &&
      this.renderedDebug === Boolean(this.debugManager?.isDebugEnabled);
    const dirty = reusable
      ? new Set(delta ? [...delta.removed, ...delta.changed.map((item) => item.element.id)] : [])
      : undefined;
    if (dirty) {
      for (const element of model.children) {
        const previous = this.renderedElements.get(element.id);
        if (
          !cacheable(element) ||
          !previous ||
          previous.element !== element ||
          previous.state !== renderingState(element) ||
          previous.children.length !== element.children.length ||
          previous.children.some((child, index) => child !== element.children[index])
        )
          dirty.add(element.id);
      }
      // A stationary edge must be repainted when either endpoint's geometry changed.
      const endpoints = new Set<string>();
      for (const element of model.children)
        if (dirty.has(element.id)) {
          endpoints.add(element.id);
          for (const child of element.children) endpoints.add(child.id);
        }
      for (const element of model.children) {
        const edge = element as typeof element & { sourceId?: string; targetId?: string };
        if (endpoints.has(edge.sourceId ?? "") || endpoints.has(edge.targetId ?? ""))
          dirty.add(element.id);
      }
    }
    this.geometryPainter?.restore(dirty);
    this.initializeMount();
    const renderChildren = this.renderer.renderChildren,
      previous = this.renderedElements;
    const next = new Map<string, RenderedElement>();
    this.renderer.renderChildren = (element, args) => {
      if (element !== model) return renderChildren.call(this.renderer, element, args);
      // SGraphView supplies {edgeRouting}; upstream renderChildren creates a
      // separate ModelRenderer for that scope. Hooking renderElement on the
      // root renderer therefore misses every graph child. Preserve the scoped
      // args and its ordinary nested rendering/decorating, caching only here.
      const context = args
        ? this.rendererFactory(this.renderer.targetKind, this.renderPostprocessors, {
            ...args,
            parentArgs: {},
          })
        : this.renderer;
      return element.children.flatMap((child) => {
        const cached = dirty && !dirty.has(child.id) ? previous.get(child.id) : undefined;
        const vnode =
          cached?.element === child
            ? cached.vnode
            : child instanceof GEdge && child.args?.membershipHidden === true
              ? undefined
              : context.renderElement(child);
        next.set(child.id, {
          element: child,
          state: renderingState(child),
          children: [...child.children],
          vnode,
        });
        return vnode === undefined ? [] : [vnode];
      });
    };
    try {
      super.update(model, cause);
      this.renderedElements = next;
      this.renderedRoot = model;
      this.renderedZoom = zoom;
      this.renderedDebug = Boolean(this.debugManager?.isDebugEnabled);
    } finally {
      this.renderer.renderChildren = renderChildren;
    }
    // The first Snabbdom patch may replace the placeholder. Observe the mounted
    // element after patching so panel resizing never watches a detached node.
    this.observeMount();
    if (!this.debugManager?.isDebugEnabled)
      this.geometryPainter?.capture(model, this.lastVDOM, dirty);
  }
}
