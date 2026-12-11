import type { McpServer } from "@modelcontextprotocol/server";
export type ToolCatalog = "full" | "core";
export declare const CORE_TOOL_NAMES: Set<string>;
export declare function parseToolCatalog(value: unknown): ToolCatalog;
/** Fixed at composition time, independent of permission/profile selection. */
export declare function registerToolCatalog(server: McpServer, catalog: ToolCatalog): void;
export declare function getToolCatalog(server?: McpServer): ToolCatalog;
export declare function catalogExposes(server: McpServer, name: string): boolean;
