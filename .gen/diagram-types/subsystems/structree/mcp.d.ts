import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
/** Only opted-in application definitions advertise these typed top-level fields. */
export declare function registerStructreeTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
