import type { Bounds } from "../contracts.js";
/**
 * Bounds of the M/L/Q/C path emitted by routePath, without querying SVG layout.
 * Read the serialized coordinates so rounding (including tiny rounded corners)
 * matches the visible path. Control-point hulls would wrongly reject contained
 * curves; endpoint-only bounds would wrongly include curves that leave the box.
 * Like SVG getBBox(), these bounds exclude strokes, markers and labels.
 */
export declare function routePathBounds(path: string): Bounds | undefined;
/** One latest path per model edge; removing the model also releases its entry. */
export declare class RouteBoundsCache {
    private readonly entries;
    get(edge: object, path: string): Bounds | undefined;
}
