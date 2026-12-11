import "./existing-links-ui.css";
import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import type { DiagramCanvas } from "./canvas.js";
interface Context {
    snapshot(): ModelSnapshot | undefined;
    profile(): Profile | undefined;
    viewId(): string;
    ready(): boolean;
    visibleFilter?(): boolean;
    canvas(): DiagramCanvas | undefined;
    submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    report(error: unknown): void;
    notify(message: string): void;
}
/** Session-only previews of stored relationships that lack an occurrence in a saved view. */
export declare class ExistingLinksUI {
    private readonly context;
    private readonly host;
    private readonly button;
    private readonly status;
    private readonly layer;
    private readonly lifetime;
    private readonly observer;
    private enabled;
    private saving;
    private displayed?;
    private pressed?;
    constructor(context: Context);
    private targetId;
    private statusText;
    private mount;
    viewChanging(): void;
    render(): void;
    private materialize;
    dispose(): void;
}
export {};
