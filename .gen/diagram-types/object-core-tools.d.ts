import type { McpServer } from "@modelcontextprotocol/server";
import type { StructreeObjectService } from "./app/structree-object-service.ts";
import { type McpToolOptions } from "./lib/mcp-tool-context.ts";
import type { ObjectFacade } from "./lib/types.ts";
/** Typed generic reads let a fixed application catalog address every registered object type. */
export declare function registerCoreObjectReads(server: McpServer, facade: ObjectFacade, options: McpToolOptions, objects?: StructreeObjectService): void;
