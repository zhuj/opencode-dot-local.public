import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
/** Read-only POST accepts a bounded structured scope/query; existing host request guards still apply. */
export declare function mermaidApi(service: ModelService, request: IncomingMessage, response: ServerResponse, url: URL, json: (response: ServerResponse, status: number, value: unknown) => void, readJson: (request: IncomingMessage) => Promise<unknown>): Promise<boolean>;
