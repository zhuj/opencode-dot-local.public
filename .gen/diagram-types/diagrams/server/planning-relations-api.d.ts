import type { IncomingMessage, ServerResponse } from "node:http";
import type { StorageBackend } from "../dot-local/storage-contracts.js";
/**
 * Native planning relations writes only (dependencies / readinessInputs).
 * Diagram membership stays a separate guarded graph edit, as with nodes.
 */
export declare function planningRelationsApi(backend: Pick<StorageBackend, "updatePlanningRelations">, request: IncomingMessage, response: ServerResponse, url: URL, readJson: (request: IncomingMessage) => Promise<unknown>, json: (response: ServerResponse, status: number, value: unknown) => void, write?: <T>(id: string, work: () => Promise<T>) => Promise<T>): Promise<boolean>;
