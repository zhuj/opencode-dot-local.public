import type { IncomingMessage, ServerResponse } from "node:http";
import type { StorageBackend } from "../dot-local/storage-contracts.js";
export declare function storageApi(backend: StorageBackend, request: IncomingMessage, response: ServerResponse, url: URL, readJson: (request: IncomingMessage) => Promise<unknown>, json: (response: ServerResponse, status: number, value: unknown) => void, write?: <T>(id: string, work: () => Promise<T>) => Promise<T>): Promise<boolean>;
