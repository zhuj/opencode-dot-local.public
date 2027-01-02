import {
  EDGE_LENGTH_PRIORITIES,
  type EdgeLengthPriority,
  type LayerLayoutPreferences,
  MAX_LAYER_SPAN,
  MIN_LAYER_SPAN,
} from "../contracts.js";

/** Read conditional controls without leaking hidden settings into unrelated algorithms. */
export function readLayerLayoutPreferences(input: {
  wrappingAvailable: boolean;
  layerWrapping: boolean;
  maxLayerSpan: string;
  edgeLengthPriority: string;
}): LayerLayoutPreferences {
  if (!EDGE_LENGTH_PRIORITIES.includes(input.edgeLengthPriority as EdgeLengthPriority))
    throw new Error("Choose a supported connection-length priority.");
  const preferences: LayerLayoutPreferences = {
    edgeLengthPriority: input.edgeLengthPriority as EdgeLengthPriority,
  };
  if (!input.wrappingAvailable) return preferences;
  preferences.layerWrapping = input.layerWrapping;
  if (input.layerWrapping && input.maxLayerSpan.trim()) {
    const value = Number(input.maxLayerSpan);
    if (!Number.isFinite(value) || value < MIN_LAYER_SPAN || value > MAX_LAYER_SPAN)
      throw new Error(
        `Enter a maximum layer span from ${MIN_LAYER_SPAN} to ${MAX_LAYER_SPAN} canvas units, or leave it blank for automatic sizing.`,
      );
    preferences.maxLayerSpan = value;
  }
  return preferences;
}
