/** Browser-only export of the complete rendered graph, including sanitized HTML previews. */
export interface RenderedSvgScope {
    nodeIds: readonly string[];
    edgeIds: readonly string[];
}
/** Call while viewport culling and overview-label detachment are suspended. */
export declare function captureRenderedSvg(source: SVGSVGElement, scope: RenderedSvgScope): SVGSVGElement;
/** Embed target SVG bytes so the downloaded file never depends on editor API URLs. */
export declare function inlineRenderedSvgImages(root: SVGSVGElement, maxBytes: number): Promise<void>;
