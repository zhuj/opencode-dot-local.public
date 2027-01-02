import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { StructreeObjectService } from "./structree-object-service.ts";
/** Shared canonical-object tools; subsystem adapters restrict scope, never fork storage or schemas. */
export declare function registerStructreeObjectTools(server: McpServer, facade: ObjectFacade, objects: StructreeObjectService, options?: McpToolOptions): void;
