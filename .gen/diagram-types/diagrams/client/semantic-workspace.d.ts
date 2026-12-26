import type { ModelSnapshot, Profile } from "../contracts.js";
import "./semantic-workspace.css";
type Lens = "statements" | "facts" | "vocabulary";
interface SemanticWorkspaceContext {
    snapshot(): ModelSnapshot | undefined;
    profile(): Profile | undefined;
    selectedObject(): string | undefined;
    reveal(id: string): Promise<void>;
    edit(id: string): Promise<void>;
    annotate(id: string): Promise<void>;
    compose(subjectId?: string): Promise<void>;
    schema(owner: string): void;
    report(error: unknown): void;
}
/** Coordinated read lenses over one model. Writes continue through existing owning editors. */
export declare class SemanticWorkspaceUI {
    private readonly context;
    private dialog?;
    private base?;
    private projection?;
    private catalog?;
    private lens;
    private focus?;
    private selectedEntry?;
    private offset;
    private referenceIds;
    private labels;
    private search?;
    private state?;
    private result?;
    private detail?;
    private status?;
    private page?;
    private tabs;
    constructor(context: SemanticWorkspaceContext);
    open(lens?: Lens, objectId?: string | undefined): void;
    refresh(force?: boolean): void;
    private label;
    private selectObject;
    private chooseObject;
    private run;
    private statementDetails;
    private typeList;
    private render;
}
export {};
