import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
/** Read one guarded source observation; exporting never changes graph data or geometry. */
export declare function estimationApi(service: ModelService, request: IncomingMessage, response: ServerResponse, url: URL, json: (response: ServerResponse, status: number, value: unknown) => void): Promise<boolean>;
