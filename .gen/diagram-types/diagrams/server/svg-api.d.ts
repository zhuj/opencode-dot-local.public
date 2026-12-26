import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
/** Read-only structured export behind the same host, origin and JSON guards as Mermaid. */
export declare function svgApi(service: ModelService, request: IncomingMessage, response: ServerResponse, url: URL, json: (response: ServerResponse, status: number, value: unknown) => void, readJson: (request: IncomingMessage) => Promise<unknown>): Promise<boolean>;
