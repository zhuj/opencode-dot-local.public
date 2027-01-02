import type { DiagramDisplayOptions, SlotDisplay } from "./contracts.js";
import { presentationMode } from "./view-representation.js";

export const DEFAULT_SLOT_DISPLAY: SlotDisplay = "collapsed";

/** Subsystem notation hides slots; global Structree modes permit temporary entity reveals. */
export function effectiveSlotDisplay(
  display: DiagramDisplayOptions,
  entityId: string,
): SlotDisplay {
  const mode = presentationMode(display);
  if (mode === "subsystem") return "collapsed";
  return (
    display.slotOverrides?.[entityId] ??
    (mode === "structree-with-slots" ? "expanded" : "collapsed")
  );
}
