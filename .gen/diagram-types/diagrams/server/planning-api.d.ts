import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
export declare function planningApi(service: ModelService, request: IncomingMessage, response: ServerResponse, url: URL, json: (response: ServerResponse, status: number, value: unknown) => void): Promise<boolean>;
