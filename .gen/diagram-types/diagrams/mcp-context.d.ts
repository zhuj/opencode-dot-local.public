import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { type McpResultBudget } from "../lib/mcp-budget.ts";
import { type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { ModelService } from "./service.js";
export declare function diagramToolContext(server: McpServer, facade: ObjectFacade, options: McpToolOptions & {
    readonly diagram: () => Promise<ModelService>;
}): {
    register: <Request extends Schema.ConstraintDecoder<object>, Output extends Schema.Struct<Schema.Struct.Fields> & Schema.ConstraintDecoder<Record<string, unknown>>>(config: {
        name: `diagram_${string}`;
        description: string;
        mode?: "read" | "write" | "destructive";
        request: Request;
        output: Output;
        budget?: (args: Request["Type"]) => McpResultBudget | undefined;
        present?: (result: CallToolResult) => CallToolResult;
        run: (args: Request["Type"], context: {
            signal?: AbortSignal;
        }) => Promise<Record<string, unknown>> | Record<string, unknown>;
    }) => void;
    diagram: () => Promise<ModelService>;
    readModel: (modelId: string, mode?: "observe" | "preview") => Promise<{
        snapshot: import("./contracts.js").ModelSnapshot;
        document: import("./contracts.js").ModelDocument;
        profile: import("./contracts.js").Profile;
    }>;
    compact: boolean;
};
export type DiagramToolContext = ReturnType<typeof diagramToolContext>;
