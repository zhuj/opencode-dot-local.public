import { type LayerLayoutPreferences } from "../contracts.js";
/** Read conditional controls without leaking hidden settings into unrelated algorithms. */
export declare function readLayerLayoutPreferences(input: {
    wrappingAvailable: boolean;
    layerWrapping: boolean;
    maxLayerSpan: string;
    edgeLengthPriority: string;
}): LayerLayoutPreferences;
