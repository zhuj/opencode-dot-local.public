---
name: dot-local-diagrams
description: Read, review, create or edit dot-local GLSP models and view sets through diagram MCP tools. Use for design-to-edit handoffs, prepared changes, receipt recovery, canonical object reuse, scoped or staged layout, preserving pins, groups and swimlanes, overlapping edges and balanced routing, SVG and Mermaid view export, Studio queries, and mind map, dependency or Universal profiles. Route domain semantics, estimation, schedules and ontology questions to the relevant dot-local companion.
metadata:
  cross-skill-refs/requires: "dot-local"
  cross-skill-refs/optional: "dot-local-estimation dot-local-planning dot-local-ontology archimate-design dot-local-archimate"
---

# Dot-local diagrams

Load skill `dot-local`, then read `references/access-and-effects.md` from its returned base. Confirm the connected project, what may be changed, and whether the requested output is a draft, a read-only review, a persisted diagram, or a native record change. Tool availability is not permission to write.

## Choose the workflow and mutation owner

Read [view workflows](references/view-workflows.md) for end-to-end review,
saved-view creation, selection-scoped layout, geometry followed by routing,
consistent view sets, dense coverage, and conflict recovery. Use the
[diagram handoff](assets/diagram-handoff.md) for a bounded design or editing
delegation; it is message content, not an MCP schema.

Keep one mutation owner for the model and its shared sources. A design-only
delegate returns advice without preparing competing changes or delegating
execution back. Preserve the user's established authority through preview and
apply; an already authorized save needs no second blanket confirmation. If a
needed notation companion is unavailable, stay within the discovered model
semantics and supported generic operations and report the missing guidance.

## Read the right layer

1. Check `dot_local_capabilities`, its `toolCatalog` and the connected tool schemas. Full capability detail does not enable full-catalog tools. The standard strict read-only profile does not advertise diagram tools. Some ordinary hosts open the model service lazily even for reads. If tools are absent or a no-side-effects boundary rules out opening them, do not switch profiles or start a server; report the gap and use authorized records or supplied artifacts.
2. Discover registered model IDs with `diagram_list_models` and profile versions with `diagram_list_profiles`. Use `diagram_get_profile` for the versioned catalog and `diagram_get_model_profile` for exact composed IDs, properties, ports, and permitted relations in an existing model. Use `diagram_get_operation_schema` for operation arguments and layout options.
3. Use `diagram_get_model` for semantic objects and stored membership; `diagram_list_views` and `diagram_get_view` for visible occurrences; `diagram_find_model_objects` to find objects not in any ordinary view; `diagram_get_object_usage` to locate occurrences and related edges. Keep a model revision and checksum together and recheck them across reads/pages. A missing item on one page or in one view is not evidence of model-wide absence.
4. Use `diagram_list_storages` before source or Studio calls that ask for `storageId`. For derived SQL-backed data, discover tables/fields with `diagram_describe_index`, query only those fields with `diagram_query_index`, and report freshness/generation from the response. Studio rows cannot write through to sources or prove authoritative state.

## Change the right layer

- **Canonical source:** use the owning workflow or advertised `structree_schema`, `structree_get` and guarded `structree_patch`, with the source checksum. Native workflow restrictions still apply. `objects_definitions` and `diagram_get_source_schema` describe different scopes. A projected record, relation pointer or port is not a second writable object.
- **Model and view:** use semantic operations for authored modeled entities/edges, and occurrence/layout operations for presentation. Use the same semantic ID across views; `includeObjects` places existing objects without cloning them. `@all` is virtual: ordinary membership edits belong to a saved view.
- **New model:** call `diagram_create_model` only for an authorized new destination. Pin an available `profileId` and `profileVersion`. Managed models may share project records by default; select `sourceScope: "isolated"` when separate native scope is intended and supported. Do not change an existing model's pin or scope as a shortcut.

For model edits, read [prepared changes and recovery](references/changes.md).
Prefer `diagram_preview_changes` with `prepare:true`, inspect the exact semantic
diff and diagnostics, then apply its `changeSet.id` with one logical `requestId`
when authorized. Preview reserves no revision. Resolve an uncertain apply through
`diagram_get_change_receipt`; do not manufacture a new request ID or repeat a
committed source write because projection is blocked. Older advertised schemas
and file-backed hosts without preparation can use the documented original-guard
legacy route.

Use `dot-local-estimation` for semantic estimation trees, `dot-local-planning`
for canonical-task Gantt schedules, and `dot-local-ontology` for predicate and
evidence questions when available. They share source identities, not lifecycle
or calculation semantics. Missing companions do not authorize invented tools.

## Make connections traceable

Recognize stacked cards, aligned fan-outs, shared lanes, and routes through
intervening nodes. Use the [balanced routing recipe](references/recipes.md#balanced-routing)
and the single **Routing strategy → Balanced routes** option. For connection-only
repair, use `preset:"route"` to keep node geometry fixed. When arrangement is
requested, retain the chosen finite algorithm and run balanced routing after its
placement. If that arrangement is discarded, report the retry at the original
positions; do not describe it as an applied arrangement. Distinguish a shared
line segment from an isolated transverse crossing: accept a clean crossing when
it avoids a large detour. Read the planner's deterministic geometry diagnostics
and unresolved edge IDs; visual inspection supplements those checks. Preview the
original guarded proposal, preserve manual routes unless their change is
authorized, then verify the saved view and render. Never describe a valid partial
proposal as a fully repaired diagram.

## Preserve existing groups

Use the [group-preservation recipe](references/recipes.md#preserve-groups-and-swimlanes)
when rearranging a view whose enclosing groups, pools, or lanes must remain
fixed. Discover support for `preserveGroups:true`; keep the selected finite
algorithm, original frame geometry, source membership, and authorized scope.
Distinguish enclosed members from children displayed outside an owner card.
Report retained regions and no-fit warnings instead of claiming they were
rearranged. Do not infer ownership from an ordinary dependency, type reference,
generic verb, or visual overlap, or rewrite a generated lens's rows as graph
membership.

Composition, aggregation, and equivalent membership edges are implicit while
their member occurrence is inside its assigned owning frame. Verify that they
are omitted from the graph drawing and reappear outside the frame, while other
relationships remain visible. Keep the semantic edges and saved routes intact;
visual containment does not authorize deleting relationships.

## Export a reviewed view

Discover `diagram_get_svg_capabilities` before using `diagram_export_svg` with
the exact model and view IDs. Follow the [SVG export recipe](references/recipes.md#svg-view-export)
and return a complete artifact only when the result reports `complete`.
Unsupported renderers or output limits are explicit blocked results, not
permission to substitute a different view or silently omit members. SVG is a
rendered image; use the companion Mermaid export for reviewed diagram source.
Browser exports can include explicitly identified working content and filters;
host tools read confirmed snapshots. Export does not arrange or save the model.

For concrete inputs and lightweight profile rules, see [diagram recipes](references/recipes.md). Report the model, pin, view, affected stable IDs, observed token, validation results, and any incomplete reads or missing capabilities. Distinguish preview, committed source, current projection, and rendered review.
