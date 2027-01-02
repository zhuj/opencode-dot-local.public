import type { EdgeLabelPlacement, EdgeRouting, Point } from "../contracts.js";
import { type CaptionRouteOptions } from "../edge-labels.js";
interface CaptionPositionFields {
    readonly segment: number;
    readonly percent: number;
    readonly offset: number;
}
export interface CaptionPositionPreview {
    readonly seed: EdgeLabelPlacement | undefined;
}
export declare function seedCaptionPosition(caption: string, points: readonly Point[], options: CaptionRouteOptions): EdgeLabelPlacement | undefined;
/** Keep a local seed distinct from the values sent through guarded autosave. */
export declare class CaptionPositionDraft {
    private reference;
    private original;
    private value;
    private expanded;
    constructor(saved?: EdgeLabelPlacement | null, preview?: CaptionPositionPreview);
    get custom(): boolean;
    get placement(): EdgeLabelPlacement | null;
    get basis(): EdgeLabelPlacement["basis"];
    get fields(): CaptionPositionFields | undefined;
    open(seed: EdgeLabelPlacement | undefined): void;
    auto(): boolean;
    edit({ segment, percent, offset }: CaptionPositionFields, routing: EdgeRouting): boolean;
}
/** Only a persisted position change reaches autosave; opening Custom is a local preview. */
export declare function bindCaptionPositionMode(control: EventTarget & {
    readonly value: string;
}, actions: {
    open(): void;
    reset(value: string): boolean;
}): void;
type PositionInput = EventTarget & {
    required: boolean;
    readonly validity: Pick<ValidityState, "valid">;
    readonly valueAsNumber: number;
};
export declare function bindCaptionPositionFields({ segment, percent, offset }: Record<keyof CaptionPositionFields, PositionInput>, edit: (fields: CaptionPositionFields) => void): void;
export {};
