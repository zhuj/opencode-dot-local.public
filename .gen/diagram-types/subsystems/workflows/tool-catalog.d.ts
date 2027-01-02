import type { McpServer } from "@modelcontextprotocol/server";
declare const compactCatalogNames: readonly ["core", "minimal", "knowledge", "development", "modeling", "management", "maintenance"];
export type CompactToolCatalogName = (typeof compactCatalogNames)[number];
export type ToolCatalog = "full" | CompactToolCatalogName | `${CompactToolCatalogName},${string}`;
export declare const CORE_TOOL_NAMES: Set<string>;
export declare function parseToolCatalog(value: unknown): ToolCatalog;
/** Exact allowlist membership, independent of runtime availability or permissions. */
export declare function catalogsForTool(name: string): readonly CompactToolCatalogName[];
/** Fixed at composition time, independent of permission/profile selection. */
export declare function registerToolCatalog(server: McpServer, catalog: ToolCatalog): void;
export declare function getToolCatalog(server?: McpServer): ToolCatalog;
export declare function catalogExposes(server: McpServer, name: string): boolean;
export {};
