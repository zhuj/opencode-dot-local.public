import { ModelEvolutionService } from "./model-evolution/index.js";
import type { ModelService } from "./service.js";
/** HTTP and MCP share previews and durable history within the same workspace runtime. */
export declare function modelEvolutionService(models: ModelService): Promise<ModelEvolutionService>;
