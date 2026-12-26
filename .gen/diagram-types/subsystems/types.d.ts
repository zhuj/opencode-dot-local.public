import type { McpServer } from "@modelcontextprotocol/server";
import type { McpToolOptions } from "../lib/mcp.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { ObjectFieldsDefinition } from "../object-fields/types.ts";
/**
 * A pluggable application subsystem: the object definitions it contributes to
 * the core registry plus the MCP tools it registers on the composed server.
 *
 * Subsystems are consumed in order by the application composition root. The
 * library never sees subsystem types; subsystems depend on the library, not
 * the reverse.
 */
export interface Subsystem {
    readonly id: string;
    /** Object definitions contributed to the core registry, in registration order. */
    readonly definitions: readonly ObjectFieldsDefinition[];
    /** Register this subsystem's MCP tools on the composed server. */
    registerTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void;
}
