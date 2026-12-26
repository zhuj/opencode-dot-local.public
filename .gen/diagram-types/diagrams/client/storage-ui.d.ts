import "./storage-ui.css";
import type { ModelSnapshot, Point } from "../contracts.js";
import type { ViewReferenceAddress } from "../view-references.js";
import "./view-presentation.css";
export type ApiRequest = <T>(path: string, method?: "GET" | "POST" | "PUT" | "DELETE", body?: unknown) => Promise<T>;
export interface RelationDraft {
    path: string;
    cardinality: "one" | "many";
    targetId: string;
    typeId: string;
    sourceEntityId: string;
    targetEntityId: string;
    routing?: import("../contracts.js").EdgeRouting;
    routingPoints?: Point[];
}
export interface SourcePlacement {
    viewId: string;
    entityId?: string;
    position?: Point;
    relation?: RelationDraft;
    viewReference?: ViewReferenceAddress;
}
interface EditorOptions {
    position?: Point;
    place?: boolean;
    relation?: RelationDraft;
}
interface StorageUIOptions {
    api: ApiRequest;
    currentView(storageId: string): string | undefined;
    activeView?(): string | undefined;
    changed(snapshot: ModelSnapshot, placement?: SourcePlacement): Promise<void>;
    include(storageId: string, entityId: string, viewReference?: ViewReferenceAddress): Promise<void>;
    locate(storageId: string, entityId: string, viewReference?: ViewReferenceAddress): Promise<void>;
}
export declare class StorageUI {
    private readonly options;
    private panel;
    private editor;
    private panelContent;
    private editorContent;
    private storageId;
    private panelEpoch;
    private editorEpoch;
    private editorVersion;
    private editorStorageId;
    private editorBusy;
    private tab;
    private refreshTab;
    private refreshEditor;
    private markdownEditor;
    private sourceType;
    private sourceText;
    constructor(options: StorageUIOptions);
    open(storageId: string, name: string): void;
    filesChanged(storageId: string): void;
    /** Call after accepting a live model snapshot, once its source index is current. */
    observe(snapshot: ModelSnapshot): void;
    create(storageId: string, type: string, options?: EditorOptions): Promise<void>;
    edit(storageId: string, type: string, id: string, options?: EditorOptions): Promise<void>;
    private showTab;
    private sources;
    private sourceRow;
    private search;
    private index;
    private status;
    private openEditor;
    private perform;
}
export {};
