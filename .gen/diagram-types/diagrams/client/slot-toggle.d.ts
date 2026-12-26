import type { NodeShape, SlotDisplay } from "../contracts.js";
/** Keep the control inside shaped node bodies as well as rectangular cards. */
export declare function slotToggleBounds(width: number, height: number, shape: NodeShape): {
    x: number;
    y: number;
    size: number;
};
/** Own toggle events before GLSP selection, gestures, or label editing see them. */
export declare function installSlotToggles(mount: HTMLElement, options: {
    enabled(): boolean;
    toggle(occurrenceId: string, display: SlotDisplay): void;
}): () => void;
