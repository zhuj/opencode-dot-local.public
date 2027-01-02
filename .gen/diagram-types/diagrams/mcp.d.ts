import type { McpServer } from "@modelcontextprotocol/server";
import type { McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { ModelService } from "./service.js";
/** The host supplies the workflow-scoped server and owns the lazy service lifetime. */
export declare function registerDiagramTools(server: McpServer, facade: ObjectFacade, options: McpToolOptions & {
    readonly diagram: () => Promise<ModelService>;
}): void;
