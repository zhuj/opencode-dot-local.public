import type { McpServer } from "@modelcontextprotocol/server";
import type { McpToolOptions } from "../lib/mcp.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { ObjectFieldsDefinition } from "../object-fields/types.ts";
import type { Subsystem } from "./types.ts";
export type { Subsystem } from "./types.ts";
/** Workflow orchestration: no object definitions of its own; contributes host tools and guards. */
export declare const workflowsSubsystem: Subsystem;
/** Structree object model: projects, ADRs, PRRs and related core schemas. */
export declare const structreeSubsystem: Subsystem;
/** Memory: source-authoritative knowledge objects and recall workflows. */
export declare const memorySubsystem: Subsystem;
/** Progress: work items, plans, queued tasks and progress review workflows. */
export declare const progressSubsystem: Subsystem;
/** SAFe planning context reuses project intent and canonical task/progress records. */
export declare const safeSubsystem: Subsystem;
/** Project-wide graph tools reuse every registered source and add no parallel object types. */
export declare const knowledgeGraphSubsystem: Subsystem;
/** Built-in subsystems in composition order. Workflows register first, mirroring the host wiring. */
export declare const coreSubsystems: readonly Subsystem[];
/** Object definitions contributed by the given subsystems, in subsystem order. */
export declare const subsystemDefinitions: (subsystems: readonly Subsystem[]) => readonly ObjectFieldsDefinition[];
export declare const coreSubsystemDefinitions: readonly ObjectFieldsDefinition[];
/** Register each subsystem's MCP tools in order. */
export declare function registerSubsystemTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions, subsystems?: readonly Subsystem[]): void;
