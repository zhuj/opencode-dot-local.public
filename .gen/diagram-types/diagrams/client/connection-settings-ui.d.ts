import type { ConnectionLayoutPreferences, ModelSnapshot, ViewProjection } from "../contracts.js";
declare const fields: readonly ["connectionRouting", "edgeOverlap", "minimumNodeDistance", "minimumNodeEdgeDistance", "minimumEdgeDistance"];
type Field = (typeof fields)[number];
export type ConnectionSettingsDraft = Partial<Pick<Required<ConnectionLayoutPreferences>, Field>>;
export interface ConnectionSettingsTarget {
    modelId: string;
    viewId: string;
}
export type ConnectionSettingsAction = "reset" | "clear";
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
/** Saved defaults are edited in place. Only the fields the user changed are submitted. */
export declare class ConnectionSettingsUI {
    private readonly ctx;
    private readonly form;
    private readonly controls;
    private readonly status;
    private readonly retry;
    private readonly reset;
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
