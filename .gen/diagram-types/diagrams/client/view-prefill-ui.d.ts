import { type ModelSnapshot, type Operation, type Profile, type ViewSource } from "../contracts.js";
import "./view-prefill-ui.css";
interface PrefillPanelOptions {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewTypeId: string;
    viewId?: string;
    selectedObjectIds?: string[];
    selectionSeeds?: string[];
    source?: ViewSource;
    currentSnapshot(): ModelSnapshot | undefined;
    currentProfile(): Profile | undefined;
    onChange(): void;
}
/** The same generated form is embedded in New view and used to fill an existing view. */
export declare class ViewPrefillPanel {
    private readonly options;
    readonly element: HTMLElement;
    private readonly recipeSelect;
    private readonly body;
    private readonly description;
    private readonly parameters;
    private readonly inclusions;
    private readonly queryEditor;
    private readonly queryText;
    private readonly parameterText;
    private readonly queryDetails;
    private readonly scopeHint;
    private readonly result;
    private readonly message;
    private readonly saveSource;
    private readonly previewButton;
    private readonly reuseButton;
    private readonly savedRecipes;
    private readonly runner;
    private readonly task;
    private readonly id;
    private recipes;
    private recipe?;
    private values;
    private nodeTypes;
    private edgeTypes;
    private snapshot;
    private profile;
    private viewTypeId;
    private prepared?;
    private compiled?;
    private generation;
    private busy;
    private closed;
    constructor(options: PrefillPanelOptions);
    get selected(): boolean;
    get canApply(): boolean;
    get savesSource(): boolean;
    setViewType(viewTypeId: string): void;
    private restoreSource;
    private updateReuse;
    private restoreRecent;
    private chooseRecipe;
    private parameterControl;
    private drawTypes;
    private invalidate;
    private changed;
    private compile;
    private preview;
    private renderResult;
    private previewFailed;
    prepare(viewId: string): {
        base: ModelSnapshot;
        operations: Operation[];
    } | undefined;
    private remember;
    private copyQuery;
    fail(message: string): void;
    dispose(): void;
}
export declare function openViewPrefillDialog(options: {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    selectedObjectIds?: string[];
    source?: ViewSource;
    currentSnapshot(): ModelSnapshot | undefined;
    currentProfile(): Profile | undefined;
    apply(operations: Operation[], base: ModelSnapshot): Promise<boolean>;
}): {
    close(): void;
};
export {};
