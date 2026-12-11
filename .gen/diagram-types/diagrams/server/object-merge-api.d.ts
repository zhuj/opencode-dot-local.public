import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
/** Reviewed identity operations are independent of snapshot/scenario merge routes. */
export declare function objectMergeApi(models: ModelService, request: IncomingMessage, response: ServerResponse, url: URL, readJson: (request: IncomingMessage) => Promise<unknown>, json: (response: ServerResponse, status: number, value: unknown) => void): Promise<boolean>;
