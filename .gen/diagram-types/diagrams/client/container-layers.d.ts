interface SceneItem {
    id: string;
    args?: Record<string, unknown>;
    position?: {
        x: number;
        y: number;
    };
    size?: {
        width: number;
        height: number;
    };
    sourceId?: string;
    targetId?: string;
}
export declare function containerLinks(value: unknown): string[];
/** At gesture start, carry assigned appearances only when their current bodies overlap a moving container. */
export declare function containerMovementSelection(ids: readonly string[], children: readonly SceneItem[]): string[];
/** Also runs before the transient position-only fast path, so dragging cannot retain stale z-order. */
export declare function orderSceneContainers<T extends SceneItem>(parent: {
    children: readonly T[];
    move(child: T, index: number): void;
}): boolean;
/** Follow current positions during live layout. Derived arrows never enter the source operation stream. */
export declare function updateMembershipGeometry(children: readonly SceneItem[]): void;
export {};
