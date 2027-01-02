import type { DiagramDisplayOptions, PresentationMode, SlotDisplay } from "../contracts.js";

let mode: PresentationMode = "subsystem";
let defaults: DiagramDisplayOptions = Object.freeze({ mode });
const models = new Map<string, DiagramDisplayOptions>();

export function getPresentationMode(): PresentationMode {
  return mode;
}

/** Mode changes discard temporary reveals; no display state belongs to a source or view. */
export function setPresentationMode(next: PresentationMode): void {
  if (next === mode) return;
  mode = next;
  defaults = Object.freeze({ mode });
  models.clear();
}

/** Stable immutable identity lets rendered previews invalidate without source revisions. */
export function getDisplayOptions(modelId: string): DiagramDisplayOptions {
  return models.get(modelId) ?? defaults;
}

export function setNodeSlotDisplay(modelId: string, entityId: string, display: SlotDisplay): void {
  if (mode === "subsystem") return;
  const current = getDisplayOptions(modelId),
    inherited: SlotDisplay = mode === "structree-with-slots" ? "expanded" : "collapsed";
  if ((current.slotOverrides?.[entityId] ?? inherited) === display) return;
  const overrides = { ...current.slotOverrides };
  if (display === inherited) delete overrides[entityId];
  else overrides[entityId] = display;
  if (!Object.keys(overrides).length) models.delete(modelId);
  else models.set(modelId, Object.freeze({ mode, slotOverrides: Object.freeze(overrides) }));
}
