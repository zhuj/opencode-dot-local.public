import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelService } from "../service.js";
import { type ReferencedTargetRenderer } from "../svg-preview.js";
/** Read-only snapshot endpoint for cross-model embeds. Nested references stay cards. */
export declare function viewPreviewApi(service: ModelService, request: IncomingMessage, response: ServerResponse, url: URL, renderTarget?: ReferencedTargetRenderer): Promise<boolean>;
