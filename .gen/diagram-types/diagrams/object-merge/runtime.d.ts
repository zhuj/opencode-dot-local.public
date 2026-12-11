import type { ModelService } from "../service.js";
import { ObjectMergeService } from "./service.js";
/** One shared preview and receipt registry for HTTP, MCP, and the same model-service lifetime. */
export declare function objectMergeService(models: ModelService): Promise<ObjectMergeService>;
