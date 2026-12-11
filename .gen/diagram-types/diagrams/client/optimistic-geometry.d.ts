import { type Operation } from "@eclipse-glsp/protocol";
import type { Point } from "../contracts.js";
import type { DisplayedVersion } from "./bend-gesture.js";
interface Size {
    width: number;
    height: number;
}
/** The common mutable geometry of a GLSP model and a plain test fixture. */
export interface GeometryElement {
    id: string;
    type: string;
    position?: Point;
    size?: Size;
    routingPoints?: Point[];
    sourceId?: string;
    targetId?: string;
    children?: readonly GeometryElement[];
    args?: Record<string, unknown>;
}
/**
 * Presentation-only geometry, layered over the last authoritative graphical model.
 * The file-backed model's revision/checksum are never changed by a local preview.
 */
export declare class OptimisticGeometry {
    private modelId;
    private viewId;
    private changed;
    private invalidated;
    private pending;
    private authoritative;
    private authoritativeVersion?;
    private readonly deliveries;
    private readonly acknowledged;
    private authoritativeDelivery;
    private sequence;
    private inFlight?;
    private closed;
    constructor(modelId: string, viewId: string, changed?: (count: number) => void, invalidated?: () => void);
    get count(): number;
    /** Record wire order separately from the asynchronous GLSP command/render queue. */
    received(action: object): void;
    /** Called inside Set/UpdateModelCommand, before the new root can reach the viewer. */
    receiveModel(root: GeometryElement, action: object, changed?: ReadonlySet<string>): boolean;
    /** Register a completed gesture. Sending is separate from immediate rendering. */
    enqueue(id: string, operation: Operation, root: GeometryElement): string;
    /** One write at a time; only successful writes from this canvas may advance guards. */
    next(): {
        id: string;
        operation: Operation;
    } | undefined;
    /** Recover observation metadata without changing the actual revision/checksum guards. */
    versionForGuards(revision: number, checksum: string): DisplayedVersion;
    /** Advance only through this canvas's verified writes, never foreign observations. */
    rebaseVersion(version: DisplayedVersion): DisplayedVersion;
    applied(id: string, beforeChecksum: string, after: DisplayedVersion): boolean;
    private resetPending;
    rejected(id: string): boolean;
    /** Dispatch failed before a server acknowledgement; restore the known model. */
    failed(id: string): void;
    disconnect(): void;
    /** Synchronous: safe inside a GLSP command immediately before viewer.update. */
    render(root: GeometryElement): void;
}
export {};
