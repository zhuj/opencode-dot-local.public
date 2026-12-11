import { type Operation as GlspOperation } from "@eclipse-glsp/protocol";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { type ForceLayoutOptions } from "../force-layout.js";
import type { LiveHierarchyRoutingQuality } from "../live-hierarchy-routing.js";
import type { CanvasGestureState, DiagramCanvas } from "./canvas.js";
import "./dynamic-layout-ui.css";
interface DynamicLayoutContext {
    snapshot(): ModelSnapshot | undefined;
    profile(): Profile | undefined;
    viewId(): string;
    selection(): string[];
    canvas(): DiagramCanvas | undefined;
    visibleFilter?(): boolean;
    ready?(): boolean;
    /** Resolve only after the exact rounded positions are present in authoritative storage. */
    confirmLayout?(modelId: string, viewId: string, positions: readonly Placement[], signal: AbortSignal): Promise<boolean>;
    /** Route only after the exact live positions are confirmed; the host guards the model snapshot. */
    routeHierarchy?(modelId: string, viewId: string, options: ForceLayoutOptions, signal: AbortSignal): Promise<{
        quality: LiveHierarchyRoutingQuality;
        signature: string;
    } | undefined>;
    changed?(): void;
    report(error: unknown): void;
}
interface Placement {
    occurrenceId: string;
    x: number;
    y: number;
}
/** Live force layout changes the current canvas; its controls and pin state are session-only. */
export declare class DynamicLayoutUI {
    private readonly ctx;
    private run?;
    private stopping?;
    constructor(ctx: DynamicLayoutContext);
    active(): boolean;
    presentationChanged(): void;
    start(options?: Partial<ForceLayoutOptions>): Promise<void>;
    private graph;
    private signature;
    observe(snapshot: ModelSnapshot): void;
    private frame;
    private paint;
    private schedulePaint;
    private drainPaint;
    private placements;
    private cancelRouting;
    /** Movement and route refinement share a save boundary, never one planner per animation frame. */
    private finishHierarchy;
    private currentView;
    private canSave;
    private interactive;
    /** Retiring a deleted view must not wait for a render/save that its old canvas can no longer finish. */
    private untilDiscarded;
    private save;
    /** Halt a rejected live writer while the canvas waits for its authoritative replacement. */
    pause(): void;
    /** Used before property dialogs/structural edits: keep controls open but drain the current geometry. */
    pauseAndFlush(): Promise<boolean>;
    stop(flush?: boolean): Promise<void>;
    /** Explicit retry can reuse its base or already-applied positions, never overwrite a foreign move. */
    private retryMatches;
    private retainForRetry;
    gestureChanged(state: CanvasGestureState): void;
    /** Call for user geometry operations only; periodic bufferLayout writes must not call this hook. */
    geometryEdited(operation: GlspOperation): void;
    private pinSelection;
    private status;
    dispose(): Promise<void>;
}
export {};
