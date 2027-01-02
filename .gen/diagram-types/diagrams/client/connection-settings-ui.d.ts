import type { ModelSnapshot, ViewLayoutSettings, ViewProjection } from "../contracts.js";
export declare function edgeCaptionOptions(viewCaption: ViewLayoutSettings["caption"]): HTMLOptionElement[];
declare const fields: readonly ["connectionRouting", "caption", "labelPosition", "structreeMarkdown", "edgeOverlap", "minimumNodeDistance", "minimumNodeEdgeDistance", "minimumEdgeDistance"];
type Field = (typeof fields)[number];
export type ConnectionSettingsDraft = Pick<ViewLayoutSettings, Field>;
export interface ConnectionSettingsTarget {
    modelId: string;
    viewId: string;
}
export type ConnectionSettingsAction = "all" | "reset" | "clear" | "labels";
interface ConnectionSettingsContext {
    state(): {
        snapshot: ModelSnapshot;
        view: ViewProjection;
    } | undefined;
    ready(): boolean;
    filtered(): boolean;
    canRetry?(target: ConnectionSettingsTarget): boolean;
    /** True means the mutation has been confirmed, not just projected optimistically. */
    apply(settings: ConnectionSettingsDraft, target: ConnectionSettingsTarget, action?: ConnectionSettingsAction): Promise<boolean>;
    previewBalanced?(target: ConnectionSettingsTarget, isCurrent: () => boolean): Promise<void> | void;
    report(error: unknown): void;
}
/** Save only the view defaults edited by the user, retaining drafts across navigation. */
export declare class ConnectionSettingsUI {
    private readonly ctx;
    private readonly form;
    private readonly controls;
    private readonly status;
    private readonly retry;
    private readonly resetAll;
    private readonly reset;
    private readonly resetLabels;
    private readonly clear;
    private readonly resetToggle;
    private readonly resetMenu;
    private readonly entries;
    private active?;
    private preview?;
    constructor(ctx: ConnectionSettingsContext);
    hasUnsettled(): boolean;
    render(): void;
    /** Navigation can await valid edits; invalid/error drafts stay attached to their original view. */
    flush(): Promise<boolean>;
    resetEdges(action: ConnectionSettingsAction): Promise<boolean>;
    private capture;
    private previewBalanced;
    private schedule;
    private clearTimer;
    private flushEntry;
    private run;
}
export {};
