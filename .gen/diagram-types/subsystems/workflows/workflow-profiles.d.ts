import type { McpServer } from "@modelcontextprotocol/server";
import { type SourceAccess } from "../../lib/source-access/index.ts";
import type { FrameworkConfig, ObjectDefinition, ObjectFacade } from "../../lib/types.ts";
export declare const WORKFLOW_PROFILES: readonly ["ordinary-capture", "planning", "strict-read-only"];
export type WorkflowProfile = (typeof WORKFLOW_PROFILES)[number];
export interface WorkflowHostContext {
    readonly profile?: WorkflowProfile;
    /** Trusted host requirement to refuse legacy fallback; not writer authority. */
    readonly bindingRequired?: true;
    /** Application root for resolving declared verification inputs and artifacts. */
    readonly projectRoot?: string;
    readonly config: FrameworkConfig;
    readonly reconciliation: "maintenance" | "projection" | "none" | "unknown";
}
export interface WorkflowOperation {
    readonly name: string;
    readonly readOnly: boolean;
    readonly available: boolean;
    readonly reason?: string;
}
export declare function registerWorkflowServerInfo(server: McpServer, info: {
    readonly name: string;
    readonly version: string;
}): void;
export declare function getWorkflowServerInfo(server: McpServer): {
    readonly name: string;
    readonly version: string;
} | undefined;
export declare function getWorkflowContextOwner(facade: ObjectFacade): ObjectFacade;
/** Application guards retain the same host declaration and operation inventory. */
export declare function inheritWorkflowProfile(source: ObjectFacade, target: ObjectFacade): void;
/** Unknown profiles fail before a host opens a source root, index, or model provider. */
export declare function parseWorkflowProfile(value: unknown): WorkflowProfile;
/** Profiles affect this session only; selecting one never rewrites configuration. */
export declare function resolveWorkflowConfig(config: FrameworkConfig, requested: WorkflowProfile): FrameworkConfig;
export declare function registerWorkflowHostContext(facade: ObjectFacade, context: WorkflowHostContext): void;
export declare function getWorkflowHostContext(facade: ObjectFacade): WorkflowHostContext | undefined;
export declare function getWorkflowProfile(facade: ObjectFacade): WorkflowProfile | undefined;
export declare function getWorkflowOperations(facade: ObjectFacade, server?: McpServer): readonly WorkflowOperation[];
/**
 * Apply the application policy at registration, including tools added by the host.
 * Disabled SDK registrations preserve its return contract and cannot be called by name.
 */
export declare function workflowToolServer(server: McpServer, facade: ObjectFacade): McpServer;
export interface WorkflowRuntimeOptions {
    readonly profile: WorkflowProfile;
    readonly config: FrameworkConfig;
    readonly definitions: readonly ObjectDefinition[];
    /** Application-owned config keys carried through the strict schema verbatim. */
    readonly passthroughSections?: readonly string[];
}
/** A read-only profile deliberately never constructs the optional writer/index factory. */
export declare function createWorkflowRuntime(options: WorkflowRuntimeOptions): Promise<SourceAccess>;
/** Internal staged writer composition; strict-read-only still has no writer factory. */
export declare function createOwnerBoundWorkflowRuntime(options: WorkflowRuntimeOptions): Promise<SourceAccess>;
