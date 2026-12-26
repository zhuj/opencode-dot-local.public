import type { ModelSnapshot, Operation } from "../contracts.js";
import { type CreationCounts, type CreationPreviewHandle } from "./creation-preview.js";
/** A reversible presentation layer. Cancelling a request never means undoing a write. */
export declare function createDeletionOverlay(mount: HTMLElement, viewId: string, context: {
    changed(counts: CreationCounts): void;
    check(): Promise<void>;
}): {
    refresh: () => void;
    observe: (next: ModelSnapshot) => void;
    begin(operations: readonly Operation[], base: ModelSnapshot): CreationPreviewHandle | undefined;
    disconnect(): void;
    dispose(): void;
};
