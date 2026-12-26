import { type Action, type IDebugManager, type IVNodePostprocessor, type ModelRendererFactory, ModelViewer, type PatcherProvider } from "@eclipse-glsp/client";
import { type VNode } from "snabbdom";
import { type RenderedSvgScope } from "./rendered-svg-export.js";
export declare const GEOMETRY_RENDER_KIND = "platformRenderGeometry";
export declare class GeometryModelViewer extends ModelViewer {
    private readonly rendererFactory;
    private readonly renderPostprocessors;
    protected debugManager?: IDebugManager;
    private readonly geometryRouter;
    private readonly geometryGridManager?;
    private geometryPainter?;
    private readonly detailHighlights;
    private renderedElements;
    private renderedRoot?;
    private renderedZoom?;
    private renderedDebug?;
    private disposed;
    private resizeWindow?;
    private resizeObserver?;
    private observedMount?;
    private lastCanvasBounds?;
    private readonly resizeListener;
    constructor(rendererFactory: ModelRendererFactory, patcher: PatcherProvider, renderPostprocessors: IVNodePostprocessor[]);
    private mountElement;
    private initializeMount;
    private observeMount;
    protected onWindowResize(_vdom: VNode): void;
    /** Presentation-only search state; it must never enter the source model. */
    setDetailHighlights(ids: readonly string[]): boolean;
    captureSvg(scope: RenderedSvgScope): SVGSVGElement;
    dispose(): void;
    update(model: Parameters<ModelViewer["update"]>[0], cause?: Action): void;
    private renderGeometry;
}
