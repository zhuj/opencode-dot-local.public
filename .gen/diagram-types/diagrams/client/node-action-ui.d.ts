import type { ModelSnapshot, Profile } from "../contracts.js";
import "./node-action-ui.css";
import "./view-presentation.css";
import type { ObjectConversionMode } from "../object-conversion/contracts.js";
export interface NodeActionContext {
    snapshot(): ModelSnapshot | undefined;
    profile(): Profile | undefined;
    viewId(): string;
    filtered?(): boolean;
    ready(): boolean;
    sourceAction?(objectId: string): (() => Promise<void>) | undefined;
    openObjectMerge?(entityIds: string[]): Promise<void>;
    openObjectConversion?(entityIds: string[], mode: ObjectConversionMode): Promise<void>;
    generateView?(entityIds: string[]): Promise<void>;
    expandView?(entityIds: string[]): Promise<void>;
    readMarkdownBody?(objectId: string, signal: AbortSignal): Promise<string | undefined>;
    editProperties?(objectId: string): Promise<void>;
    editLabel(key: string): void;
    select(key: string): Promise<void>;
    remove(fromModel: boolean): Promise<void>;
    revealUsage?(objectId: string, viewId: string): Promise<void>;
    openView(viewId: string, modelId?: string): Promise<void>;
    openViewInNewWindow?(viewId: string, modelId?: string): void;
    report(error: unknown): void;
}
/** A persistent, read-current-data action surface. Editing stays in the existing draft-aware editors. */
export declare class NodeActionUI {
    private readonly context;
    private readonly dialog;
    private readonly content;
    private target?;
    private signature;
    private display?;
    private previewObserver?;
    private readonly previewedViews;
    private usageLimit;
    private returnFocus?;
    private bodyRequest?;
    constructor(context: NodeActionContext);
    open(key: string): void;
    close(): void;
    refresh(): void;
}
