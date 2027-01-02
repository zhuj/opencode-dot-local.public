import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
/** Native bodies and canonical joins are read together. Nothing is materialized into the view. */
export declare function embeddedContentApi(service: ModelService, request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean>;
