import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { FileBackend } from "../subsystems/file-tools.ts";
import type { StructreeObjectService } from "./structree-object-service.ts";
/** A reference follows one selected authority. It never imports isolated records into Structree. */
export declare function registerObjectReferenceTool(server: McpServer, facade: ObjectFacade, readers: {
    objects?: StructreeObjectService;
    memory?: FileBackend;
    progress?: FileBackend;
}, options?: McpToolOptions): void;
