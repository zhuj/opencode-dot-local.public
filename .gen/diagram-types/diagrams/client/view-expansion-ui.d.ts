import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import "./view-expansion-ui.css";
export interface ViewExpansionDialogOptions {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    anchorIds: string[];
    currentSnapshot(): ModelSnapshot | undefined;
    currentProfile(): Profile | undefined;
    apply(operations: Operation[], base: ModelSnapshot): Promise<boolean>;
    onClosed?(): void;
}
/** Preview a bounded selection from the model, then add only its missing view references. */
export declare function openViewExpansionDialog(options: ViewExpansionDialogOptions): {
    close(): void;
};
