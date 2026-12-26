import "./creation-preview.css";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { type CreationCounts, type CreationNode, type CreationPreviewHandle } from "./creation-preview.js";
/** Small transient layer, deliberately outside GLSP's authoritative model/index. */
export declare function createCreationOverlay(mount: HTMLElement, viewId: string, profile: Profile, context: {
    viewport(): {
        zoom: number;
        scroll: {
            x: number;
            y: number;
        };
    } | undefined;
    rendered(occurrenceId: string, entityId: string): boolean;
    changed(counts: CreationCounts): void;
    check(): Promise<void>;
}): {
    refresh: () => void;
    observe: (snapshot: ModelSnapshot) => void;
    begin(nodes: readonly CreationNode[]): CreationPreviewHandle | undefined;
    disconnect(): void;
    dispose(): void;
};
