import type { McpServer } from "@modelcontextprotocol/server";
import type { McpToolOptions } from "../lib/mcp.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { ObjectFieldsDefinition } from "../object-fields/types.ts";
import { registerKnowledgeGraphTools } from "./knowledge-graph/index.ts";
import { memoryDefinitions, registerMemoryTools } from "./memory/index.ts";
import { registerMemoryWorkflowTools } from "./memory/workflows-mcp.ts";
import { progressDefinitions, registerProgressTools } from "./progress/index.ts";
import { registerTasksTools } from "./progress/queue/mcp.ts";
import { registerSafeTools, safeDefinitions } from "./safe/index.ts";
import { registerStructreeTools, structreeDefinitions } from "./structree/index.ts";
import type { Subsystem } from "./types.ts";
import { registerDiscoveryPlanChangeTools } from "./workflows/discovery-plans-changes-mcp.ts";
import { registerWorkflowOperationTools } from "./workflows/operations-mcp.ts";
import { registerTraceabilityTools } from "./workflows/traceability-mcp.ts";
import { registerWorkflowViewTools } from "./workflows/views-mcp.ts";
import { registerWorkflowCapabilities } from "./workflows/workflow-capabilities.ts";
import { getWorkflowHostContext } from "./workflows/workflow-profiles.ts";

export type { Subsystem } from "./types.ts";

/** Workflow orchestration: no object definitions of its own; contributes host tools and guards. */
export const workflowsSubsystem: Subsystem = {
  id: "workflows",
  definitions: [],
  registerTools(server: McpServer, facade: ObjectFacade, options: McpToolOptions = {}): void {
    registerWorkflowCapabilities(server, facade, options);
    registerTraceabilityTools(server, facade, options);
    registerWorkflowOperationTools(server, facade, options);
    registerDiscoveryPlanChangeTools(server, facade, options);
    const projectRoot =
      "projectRoot" in options && typeof options.projectRoot === "string"
        ? options.projectRoot
        : (getWorkflowHostContext(facade)?.projectRoot ?? process.cwd());
    registerWorkflowViewTools(server, facade, options, { projectRoot });
  },
};

/** Structree object model: projects, ADRs, PRRs and related core schemas. */
export const structreeSubsystem: Subsystem = {
  id: "structree",
  definitions: structreeDefinitions,
  registerTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void {
    registerStructreeTools(server, facade, options);
  },
};

/** Memory: source-authoritative knowledge objects and recall workflows. */
export const memorySubsystem: Subsystem = {
  id: "memory",
  definitions: memoryDefinitions,
  registerTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void {
    registerMemoryTools(server, facade, options);
    registerMemoryWorkflowTools(server, facade, options);
  },
};

/** Progress: work items, plans, queued tasks and progress review workflows. */
export const progressSubsystem: Subsystem = {
  id: "progress",
  definitions: progressDefinitions,
  registerTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void {
    registerProgressTools(server, facade, options);
    registerTasksTools(server, facade, options);
  },
};

/** SAFe planning context reuses project intent and canonical task/progress records. */
export const safeSubsystem: Subsystem = {
  id: "safe",
  definitions: safeDefinitions,
  registerTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void {
    registerSafeTools(server, facade, options);
  },
};

/** Project-wide graph tools reuse every registered source and add no parallel object types. */
export const knowledgeGraphSubsystem: Subsystem = {
  id: "knowledge-graph",
  definitions: [],
  registerTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions): void {
    registerKnowledgeGraphTools(server, facade, options);
  },
};

/** Built-in subsystems in composition order. Workflows register first, mirroring the host wiring. */
export const coreSubsystems: readonly Subsystem[] = Object.freeze([
  workflowsSubsystem,
  structreeSubsystem,
  memorySubsystem,
  progressSubsystem,
  safeSubsystem,
  knowledgeGraphSubsystem,
]);

/** Object definitions contributed by the given subsystems, in subsystem order. */
export const subsystemDefinitions = (
  subsystems: readonly Subsystem[],
): readonly ObjectFieldsDefinition[] =>
  Object.freeze(subsystems.flatMap((subsystem) => subsystem.definitions));

export const coreSubsystemDefinitions: readonly ObjectFieldsDefinition[] =
  subsystemDefinitions(coreSubsystems);

/** Register each subsystem's MCP tools in order. */
export function registerSubsystemTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions = {},
  subsystems: readonly Subsystem[] = coreSubsystems,
): void {
  for (const subsystem of subsystems) subsystem.registerTools(server, facade, options);
}
