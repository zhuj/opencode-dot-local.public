interface Rectangle {
    x: number;
    y: number;
    width: number;
    height: number;
}
interface FitViewport {
    scroll: {
        x: number;
        y: number;
    };
    zoom: number;
}
/** Choose the unobscured rectangle that gives this diagram the largest readable scale. */
export declare function visibleCanvasFit(bounds: Rectangle, canvas: Rectangle, obstruction: Rectangle, padding?: number, maxZoom?: number): FitViewport | undefined;
export {};
