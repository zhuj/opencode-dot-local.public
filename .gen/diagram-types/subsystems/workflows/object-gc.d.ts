import type { ObjectFacade } from "../../lib/types.ts";
export interface ObjectGcConfig {
    readonly enabled: boolean;
    readonly retentionDays: number;
}
export declare function readObjectGcConfig(config: object): ObjectGcConfig;
export declare function collectDeletedObjects(facade: ObjectFacade, options: ObjectGcConfig & {
    readonly now?: Date;
}, signal?: AbortSignal): Promise<number>;
export declare function scheduleObjectGc(facade: ObjectFacade, config: ObjectGcConfig, host: {
    readonly ready: () => boolean;
    readonly reportError: (error: unknown) => void;
}): () => Promise<void>;
