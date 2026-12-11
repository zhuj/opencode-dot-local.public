import type { McpServer } from "@modelcontextprotocol/server";
import { FrameworkError } from "../../lib/errors.ts";

export type ToolCatalog = "full" | "core";
const catalogs = new WeakMap<object, ToolCatalog>();
export const CORE_TOOL_NAMES = new Set([
  "semantic_catalog",
  "semantic_resolve",
  "semantic_query",
  "semantic_explain",
  "semantic_validate",
  "semantic_export",
  "dot_local_capabilities",
  "context_bundle",
  "objects_get",
  "objects_resolve_reference",
  "objects_list",
  "objects_definitions",
  "objects_search",
  "objects_status",
  "objects_trace",
  "objects_write",
  "objects_history",
  "structree_types",
  "structree_schema",
  "structree_get",
  "structree_list",
  "structree_create",
  "structree_patch",
  "structree_delete",
  "structree_link",
  "structree_relations",
  "work_item_get",
  "memory_recall",
  "discovery_resume",
  "discovery_capture",
  "diagram_list_models",
  "diagram_create_model",
  "diagram_get_model",
  "diagram_get_model_profile",
  "diagram_list_profiles",
  "diagram_get_profile",
  "diagram_get_operation_schema",
  "diagram_get_relationship_options",
  "diagram_explain_allowed_relationships",
  "diagram_preview_changes",
  "diagram_apply_changes",
  "diagram_get_prepared_change",
  "diagram_get_change_receipt",
  "diagram_validate_model",
  "diagram_list_views",
  "diagram_get_view",
  "diagram_query",
  "diagram_get_query_schema",
  "diagram_get_view_sources",
  "diagram_set_view_sources",
  "diagram_refresh_view_sources",
  "diagram_resolve_view",
  "diagram_find_model_objects",
  "diagram_get_object_usage",
  "diagram_plan_layout",
  "diagram_flush_layout",
]);

export function parseToolCatalog(value: unknown): ToolCatalog {
  if (value === "core" || value === "full") return value;
  throw new FrameworkError("CONFIG", "Tool catalog must be core or full.");
}

/** Fixed at composition time, independent of permission/profile selection. */
export function registerToolCatalog(server: McpServer, catalog: ToolCatalog): void {
  const parsed = parseToolCatalog(catalog);
  const previous = catalogs.get(server.server);
  if (previous !== undefined && previous !== parsed)
    throw new FrameworkError("CONFIG", "The tool catalog cannot change after server composition.");
  catalogs.set(server.server, parsed);
}

export function getToolCatalog(server?: McpServer): ToolCatalog {
  return server ? (catalogs.get(server.server) ?? "full") : "full";
}

export function catalogExposes(server: McpServer, name: string): boolean {
  return getToolCatalog(server) === "full" || CORE_TOOL_NAMES.has(name);
}
