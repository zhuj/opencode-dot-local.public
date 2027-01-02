import type { IncomingMessage, ServerResponse } from "node:http";
import type { StorageBackend } from "../dot-local/storage-contracts.js";
/** Native planning creation only. The caller groups the returned source through ordinary graph changes. */
export declare function planningNodeApi(backend: Pick<StorageBackend, "createPlanningNode">, request: IncomingMessage, response: ServerResponse, url: URL, readJson: (request: IncomingMessage) => Promise<unknown>, json: (response: ServerResponse, status: number, value: unknown) => void, write?: <T>(id: string, work: () => Promise<T>) => Promise<T>): Promise<boolean>;
