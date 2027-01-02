import type { McpServer } from "@modelcontextprotocol/server";
import { FrameworkError } from "../../lib/errors.ts";

const compactCatalogNames = [
  "core",
  "minimal",
  "knowledge",
  "development",
  "modeling",
  "management",
  "maintenance",
] as const;
export type CompactToolCatalogName = (typeof compactCatalogNames)[number];
export type ToolCatalog = "full" | CompactToolCatalogName | `${CompactToolCatalogName},${string}`;

const coreToolNames = [
  "semantic_catalog",
  "semantic_resolve",
  "semantic_query",
  "semantic_explain",
  "semantic_validate",
  "semantic_export",
  "dot_local_capabilities",
  "context_bundle",
  "intent_preview",
  "intent_apply",
  "objects_get",
  "objects_get_write_receipt",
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
  "diagram_review_layout",
  "diagram_plan_layout_fixes",
  "diagram_plan_layout",
  "diagram_flush_layout",
];
export const CORE_TOOL_NAMES = new Set(coreToolNames);

const objectReads = [
  "objects_get",
  "objects_get_many",
  "objects_resolve_reference",
  "objects_list",
  "objects_definitions",
  "objects_search",
];

function compactTools(...names: string[]): ReadonlySet<string> {
  return new Set(["dot_local_capabilities", ...names]);
}

const compactCatalogs = {
  core: new Set(coreToolNames),
  minimal: compactTools(
    ...objectReads,
    "objects_status",
    "context_bundle",
    "discovery_resume",
    "work_item_get",
    "semantic_catalog",
    "semantic_resolve",
  ),
  knowledge: compactTools(
    ...objectReads,
    "context_bundle",
    "memory_context",
    "memory_recall",
    "memory_related",
    "memory_remember",
    "memory_review",
    "memory_revise",
    "memory_search",
    "memory_set_status",
    "memory_files_context",
    "memory_files_create",
    "memory_files_list",
    "memory_files_read",
    "memory_files_search",
    "memory_files_set_status",
    "read_graph",
    "search_nodes",
    "open_nodes",
    "semantic_catalog",
    "semantic_resolve",
    "semantic_query",
    "semantic_explain",
    "semantic_validate",
  ),
  development: compactTools(
    ...objectReads,
    "context_bundle",
    "structree_types",
    "structree_schema",
    "structree_get",
    "structree_list",
    "structree_create",
    "structree_patch",
    "structree_link",
    "structree_relations",
    "intent_preview",
    "intent_apply",
    "intent_work_items",
    "discovery_capture",
    "discovery_resume",
    "work_item_get",
    "tasks_create",
    "tasks_get",
    "tasks_query",
    "tasks_ready",
    "tasks_update",
    "tasks_transition",
    "tasks_checklist",
    "tasks_relation",
    "progress_acceptance_set",
    "progress_record_verification",
    "progress_verification",
    "progress_traceability",
    "progress_projection",
    "plan_preview",
    "plan_publish",
    "plan_resume",
    "change_preview",
    "change_propose",
    "change_apply",
    "change_inspect",
    "change_reject",
    "change_review_queue",
    "change_review_record",
  ),
  modeling: compactTools(
    "objects_get",
    "objects_get_many",
    "objects_resolve_reference",
    "archimate_types",
    "archimate_schema",
    "archimate_list",
    "archimate_get",
    "archimate_create",
    "archimate_patch",
    "archimate_relations",
    "diagram_list_models",
    "diagram_create_model",
    "diagram_get_model",
    "diagram_get_model_profile",
    "diagram_list_profiles",
    "diagram_get_profile",
    "diagram_get_schema_view",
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
    "diagram_list_source_types",
    "diagram_get_source_schema",
    "diagram_list_sources",
    "diagram_get_source",
    "diagram_create_source",
    "diagram_find_in_view",
    "diagram_review_layout",
    "diagram_plan_layout_fixes",
    "diagram_plan_layout",
    "diagram_flush_layout",
    "diagram_get_mermaid_capabilities",
    "diagram_export_mermaid",
    "diagram_get_svg_capabilities",
    "diagram_export_svg",
  ),
  management: compactTools(
    "context_bundle",
    "intent_work_items",
    "work_item_get",
    "tasks_query",
    "tasks_get",
    "tasks_ready",
    "tasks_tree",
    "progress_ready",
    "progress_projection",
    "progress_traceability",
    "safe_context",
    "safe_pi_board",
    "safe_outcome_history",
    "safe_record_observation",
    "safe_validate",
    "safe_wsjf",
    "diagram_list_models",
    "diagram_estimation_create",
    "diagram_estimation_get",
    "diagram_estimation_add_node",
    "diagram_estimation_update_node",
    "diagram_estimation_reparent",
    "diagram_estimation_set_estimate",
    "diagram_estimation_calculate",
    "diagram_estimation_validate",
    "diagram_estimation_export",
    "diagram_planning_create",
    "diagram_planning_get",
    "diagram_planning_include_scope",
    "diagram_planning_remove_from_scope",
    "diagram_planning_attach_task",
    "diagram_planning_add_node",
    "diagram_planning_link",
    "diagram_planning_set_schedule",
    "diagram_planning_decide",
    "diagram_planning_calculate",
    "diagram_planning_validate",
    "diagram_planning_export",
  ),
  maintenance: compactTools(
    "objects_get",
    "objects_get_many",
    "objects_status",
    "objects_trace",
    "objects_list_hidden",
    "objects_history",
    "objects_validate",
    "objects_doctor",
    "objects_repair_plan",
    "objects_repair_apply",
    "objects_repair_rollback",
    "objects_resync",
    "memory_files_doctor",
    "memory_files_index_status",
    "progress_files_doctor",
    "progress_files_index_status",
    "progress_files_repair_preview",
    "progress_files_repair_apply",
    "diagram_list_storages",
    "diagram_get_storage_status",
    "diagram_describe_index",
    "diagram_rebuild_index",
  ),
} satisfies Record<CompactToolCatalogName, ReadonlySet<string>>;

interface ToolCatalogSelection {
  readonly catalog: ToolCatalog;
  readonly tools?: ReadonlySet<string>;
}

const catalogs = new WeakMap<object, ToolCatalogSelection>();
const maxCatalogLength = 256;
const maxCatalogParts = 16;

export function parseToolCatalog(value: unknown): ToolCatalog {
  if (typeof value === "string" && value.length <= maxCatalogLength) {
    const parts = value.split(",");
    if (parts.length <= maxCatalogParts) {
      const selected = new Set(parts.map((part) => part.trim()));
      if (selected.size === 1 && selected.has("full")) return "full";
      const names = compactCatalogNames.filter((name) => selected.has(name));
      const [first, ...rest] = names;
      if (first !== undefined && names.length === selected.size)
        return rest.length === 0 ? first : `${first},${rest.join(",")}`;
    }
  }
  throw new FrameworkError(
    "CONFIG",
    `Tool catalog must be full by itself or a comma-separated selection of ${compactCatalogNames.join(", ")} (at most ${maxCatalogParts} entries and ${maxCatalogLength} characters).`,
  );
}

/** Exact allowlist membership, independent of runtime availability or permissions. */
export function catalogsForTool(name: string): readonly CompactToolCatalogName[] {
  return compactCatalogNames.filter((catalog) => compactCatalogs[catalog].has(name));
}

/** Fixed at composition time, independent of permission/profile selection. */
export function registerToolCatalog(server: McpServer, catalog: ToolCatalog): void {
  const parsed = parseToolCatalog(catalog);
  const previous = catalogs.get(server.server);
  if (previous !== undefined) {
    if (previous.catalog !== parsed)
      throw new FrameworkError(
        "CONFIG",
        "The tool catalog cannot change after server composition.",
      );
    return;
  }
  if (parsed === "full") {
    catalogs.set(server.server, { catalog: parsed });
    return;
  }
  const selected = parsed.split(",");
  const tools = new Set(
    compactCatalogNames
      .filter((name) => selected.includes(name))
      .flatMap((name) => [...compactCatalogs[name]]),
  );
  catalogs.set(server.server, { catalog: parsed, tools });
}

export function getToolCatalog(server?: McpServer): ToolCatalog {
  return server ? (catalogs.get(server.server)?.catalog ?? "full") : "full";
}

export function catalogExposes(server: McpServer, name: string): boolean {
  return catalogs.get(server.server)?.tools?.has(name) ?? true;
}
