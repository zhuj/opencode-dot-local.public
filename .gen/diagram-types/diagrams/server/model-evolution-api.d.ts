import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
export declare function modelEvolutionApi(models: ModelService, request: IncomingMessage, response: ServerResponse, url: URL, readJson: (request: IncomingMessage) => Promise<unknown>, json: (response: ServerResponse, status: number, value: unknown) => void): Promise<boolean>;
