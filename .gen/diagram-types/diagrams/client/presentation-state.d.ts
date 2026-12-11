import type { DiagramDisplayOptions, PresentationMode, SlotDisplay } from "../contracts.js";
export declare function getPresentationMode(): PresentationMode;
/** Mode changes discard temporary reveals; no display state belongs to a source or view. */
export declare function setPresentationMode(next: PresentationMode): void;
/** Stable immutable identity lets rendered previews invalidate without source revisions. */
export declare function getDisplayOptions(modelId: string): DiagramDisplayOptions;
export declare function setNodeSlotDisplay(modelId: string, entityId: string, display: SlotDisplay): void;
