import type { DiagramDisplayOptions, SlotDisplay } from "./contracts.js";
export declare const DEFAULT_SLOT_DISPLAY: SlotDisplay;
/** Subsystem notation hides slots; global Structree modes permit temporary entity reveals. */
export declare function effectiveSlotDisplay(display: DiagramDisplayOptions, entityId: string): SlotDisplay;
