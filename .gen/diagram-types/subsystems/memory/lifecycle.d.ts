import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import type { MemoryStatus } from "./schemas/index.ts";
export interface MemoryStatusChange {
    readonly id: string;
    readonly from: MemoryStatus;
    readonly to: MemoryStatus;
    readonly reason: string;
    readonly updatedAt: string;
    readonly expectedChecksum: string;
}
/** Only this record changes; supersession targets and inverse links remain caller-owned. */
export declare function setMemoryStatus(facade: ObjectFacade, request: MemoryStatusChange, signal?: AbortSignal): Promise<StoredObject>;
