# End-to-end diagram view workflows

Use these scenarios to turn a diagram request into a bounded, verifiable result.
The connected schemas and composed profile determine supported operations; this
guide supplies orchestration, not additional MCP parameters. Use the
[short path](../SKILL.md#short-path-for-one-model) once, then select the relevant
scenario. Use [prepared changes](changes.md) for writes and the corresponding
[recipe](recipes.md) only for the operation at hand.

## Decide the effect and name one writer

Identify the requested result: review, proposed design, saved view, layout repair,
semantic model edit, or canonical source edit. A request to create, save, or fix a
diagram can already authorize that bounded change. Do not ask for another
confirmation solely because the workflow has a preview/review step. A request
for advice or a draft does not authorize an unrelated persisted change. Resolve
an actual missing destination or conflicting constraint before expanding scope.

Use one mutation owner for the model and its shared sources. The current session
can use either optional workflow within its existing authority:

- For a substantial ArchiMate design or review of model meaning: Load skill `dot-local:archimate-designer`.
- For specialized dot-local execution and evidence: Load skill `dot-local:dot-local-diagram-editor`.

These IDs use the default MCP server name. With another configured name, use
the same provider’s exact advertised ID, not a derived or substitute ID.
Loading a skill does not select or install an agent, grant authority, or lock a
model. If the current session already loaded the relevant workflow, continue
that phase rather than reentering it.

Delegate only when separately authorized and useful: choose an eligible host
worker within the same authority and instruct it to load the exact advertised
skill for its phase. In `design-only`, the designer can inspect authorized
evidence and returns the stakeholder question, semantic choices, view plan, and
acceptance criteria without preparing writes, mutating, or delegating execution
back. The caller retains mutation ownership. In `execute-approved-design`, the
assigned editor is the sole mutation owner for the bounded stages, refreshes state
before preparing changes, and does not delegate back. These labels are task-message
content, not approval or MCP arguments. No recursive delegation, concurrent writers,
or competing receipt recovery.

If optional specialization or delegation is unavailable, use the applicable
canonical guides yourself only for independently supported work within existing
authority. Report missing required guidance or effects and stop dependent work.
Never use a fallback, another worker, or an alternate provider to bypass a denial.

Use the [diagram handoff](../assets/diagram-handoff.md) to transfer intent,
authority, evidence, constraints, and identifier mappings. Pass the user's
existing authorization with its limits. Do not invent a second approval ledger,
copy tracked work into a new tracker, or automatically promote results to memory.

## Establish the observation

1. Reuse the verified project, permitted effects and mounted profile. Strict
   read-only limits still apply: a service can open even for an ordinary read.
2. Read the intended view and relevant model sources at one revision/checksum.
   Follow needed pages and disclose gaps.
3. Map canonical source IDs, semantic entity/relationship IDs, and view-local
   node/edge occurrence IDs separately. Check hidden objects before creating any.
4. Record fixed frames, pins, manual routes, labels, displayed ports, and intended
   selection. Read surrounding geometry even when only a selection may change.
   Browser filters and the saved view's membership are different scopes.

## Scenario: review an existing diagram

Read the requested view and relevant semantic sources, then answer its actual
stakeholder question. Separate incorrect or unsupported meaning from confusing
placement, missing evidence, and incomplete tool coverage. For ArchiMate view
design: Load skill `dot-local:archimate-design`. For the connected profile’s
vocabulary and layout adapter: Load skill `dot-local:dot-local-archimate`, then read `references/layout-recipes.md` from its returned base.

A review of existing content needs no prepared mutation. If the user requests a
concrete proposed edit, inspect the supported preview within that authority and
label it proposed. Do not run layout, prepare a model, refresh sources, or repair
storage merely to inspect it. Export the exact reviewed scope when supported;
report whether the artifact represents saved state or identified working content.
Return specific affected IDs and bounded remedies, not an unsupported claim that
a clean render proves semantic correctness.

## Scenario: create a saved view from existing objects

Search the canonical model before authoring new objects. Build the intended
membership from existing semantic IDs and verify the endpoints/relationships
needed to answer the view's question. Existing objects outside ordinary views
remain reusable; do not recreate them to make them visible.

Use the [existing-object recipe](recipes-creation.md#example-show-existing-objects-in-a-view)
for automatic inclusion or explicit placement. Choose a compatible view type
from the mounted profile. `@all` is not a saved membership-edit target.
Create a new model only when a separate destination is part of the task; creating
a focused view does not itself require a new model, profile pin, or source scope.

Preview and apply the exact membership batch when authorized, then read the new
saved view to obtain its actual occurrences. If the planner requires a persisted
view, complete this stage before planning layout; do not plan against an invented
future view or predicted occurrence IDs. Geometry uses the new observation.
Report membership creation and layout separately if only the first stage succeeds.

## Scenario: whole-view or selected layout

| Requested scope | Contract |
|---|---|
| Whole saved view | Omit `nodeIds` only when that entire membership may be arranged; content hidden by a temporary browser filter is still in scope. |
| Explicit selection | Supply actual occurrence IDs from this view in `nodeIds`; verify returned operations stay within the authorized placement scope. |
| Selected connection repair | Route-only on selected nodes concerns incident connections; surrounding nodes and protected routes remain collision constraints. |
| Presentation roots | `rootIds`, where advertised, chooses roots; it does not restrict the operation to those nodes. |

Discover layout options before calling `diagram_plan_layout`. Choose the
requested supported algorithm or a compatible typed recipe. For ArchiMate:
Load skill `dot-local:dot-local-archimate`, then read `references/layout-recipes.md` from its returned base.
Generic flow layout can turn unrelated relationship types into misleading
ordering. A geometry-only operation preserves semantic IDs, types,
endpoints, ports, properties, custom labels, and membership. Keep other views
unchanged. Retain unavailable/archived-source placements as the host requires;
do not erase hidden content to make a save pass.

Use `respectPins:true` when supported and pins must be fixed; do not rely on a
typed default. Preserve authorized manual routes and enclosing frames through
the discovered controls. Inspect no-fit warnings and retained regions. A plan is
a guarded proposal, not a prepared change or an applied layout. Review its exact
operations and use its original revision/checksum for preview.

## Scenario: custom geometry, then rerouting

For a process/data/component view, first define which axis represents sequence
and which represents context. Rows such as process on top, data in the middle,
and components below are a design contract; they are not invented `row`, `rank`,
or `column` arguments to the layout API. Use a compatible typed recipe when it
matches the contract, otherwise schema-discovered occurrence geometry operations.

1. Plan placement with protected pins, dimensions, frames, and semantics intact.
   Preview and apply this bounded stage when authorized. Verify the saved
   positions and dimensions before treating them as the next routing baseline.
2. Read the current revision/checksum and complete affected view again. Plan
   `preset:"route"` from that state to retain node geometry. Discover balanced
   routing support and follow its [recipe](recipes-routing.md#balanced-routing) when
   overlaps, ambiguous joins, or caption collisions require repair.
3. Preview the routing proposal against its own original guard, then apply and
   verify. A routing plan prepared before the placement commit is stale; do not
   attach the new token to old operations. If the second stage is blocked,
   report the completed placement and remaining routing work accurately.

When a supported arranging action already includes routing, prefer its audited
single proposal. Inspect whether balanced routing retained the new arrangement
or discarded it and retried at original positions. Do not describe the latter
as successful rearrangement. A valid partial repair can retain unresolved edges;
report their IDs and reasons instead of claiming the diagram is fully repaired.

## Scenario: consistent overview and detail views

Keep a small view set with explicit questions: overview, process/support,
application cooperation, and deployment only when those concerns are needed.
Reuse semantic objects across views; maintain a per-view occurrence mapping.
Repeated occurrences, where supported, still refer to the same object and should
be recognizable as aliases. Placement does not assert another instance or owner.

Read `diagram_get_object_usage` before an authorized semantic rename or relation
edit to assess effects on other views. A shared semantic change may affect every
occurrence; a local geometry repair should not. Keep common orientation, labels,
legend conventions, and stable anchors where useful, while tailoring each view's
membership to its question. Do not copy semantic objects just to vary a view.

Different views of one model can share a revision and canonical sources. Serialize
writes and reread after each commit; do not prepare independent changes against
one base and expect all of them to remain valid. Use one supported batch when
its scope and effects can be reviewed together. Otherwise report each stage's
status; multiple successful previews do not establish an atomic multi-view save.

## Scenario: dense relationships or an access matrix

When many-to-many connections obscure the answer, propose a focused graph plus a
table/matrix or separate overview and detail views. Keep canonical identities and
source relations intact. Do not delete edges, reverse endpoints, or invent
semantic junctions to reduce crossings. An omitted detail belongs in a declared
scope/filter decision, not a claim that the relationship does not exist.

For an access matrix, identify row/column semantic IDs and state what each cell
means: observed read/write mode, another recorded relation, or unknown coverage.
Distinguish absent relationships from unread/filtered evidence. Include model,
revision/checksum, scope, and any source-freshness qualification with the table.
Create a generated matrix lens only if the connected tools explicitly expose
the required operation. Otherwise return a Markdown/CSV artifact or a view plan.
No `createMatrix` operation, arbitrary SQL field, or matrix-layout parameter is
implied by this recommendation. Generated lenses have their own query membership;
freeform group/geometry operations do not turn their rows into stored graph nodes.

## Conflicts and uncertain outcomes

One designated writer reduces conflicts but cannot exclude other users or source
workflows. Guard every stage and preserve unrelated changes. Follow
[changes.md](changes.md) for the exact prepared and legacy routes.

| Observed outcome | Next action |
|---|---|
| Stale base or expired preparation, no committed outcome | Reread sources/view, reconcile the intended delta, and prepare a new exact batch. Never replace guards on the old proposal. |
| Another writer changed protected content | Stop the conflicting stage, retain their changes, and resolve the actual conflict before revising the proposal. |
| Apply response lost or timed out | Query `diagram_get_change_receipt` with the original model/request ID before another write. Do not manufacture a new ID to retry the same intent. |
| Receipt is null | It proves no completed receipt was found, not rollback. Inspect current sources and recovery requirements before considering a retry. |
| Source committed, projection blocked | Report the committed source and blocked projection separately; never reapply the source mutation as a fresh write. |
| `SOURCE_RECOVERY_REQUIRED` | Stop model writes and report the stated recovery requirement; inspection does not authorize operator repair. |
| Preparation unavailable on the advertised host | Use the documented original-guard legacy preview/apply route; do not invent receipt support for a legacy call. |

A replayed committed receipt describes that mutation, not the current model after
later edits. Request IDs identify logical mutations and must not be reused for
different operations. Design delegates return revised advice to the mutation
owner rather than attempting a competing recovery or write.

## Verify and return evidence

Use the checks appropriate to the requested effect. A preview cannot establish
persistence; a saved view does not establish projection freshness or readability.

| Claim | Evidence to inspect |
| --- | --- |
| Semantic correctness | Check IDs, types, endpoints, ports, directions and required properties against the source and mounted profile. Run `diagram_validate_model` where available. Separate diagnostics from evidence for the actual architecture or external-language conformance. |
| Persistence | After authorized apply, inspect the receipt and re-read the affected model and saved view at a consistent token. Compare actual membership, settings, occurrence IDs and geometry to the reviewed batch. Check protected frames, pins, manual routes and unrelated views. Read back even on hosts without prepared receipts. |
| Projection | If pending, blocked or needed for a claim, resolve the matching storage via `diagram_list_storages` and read `diagram_get_storage_status({storageId})` when available. Compare `status.index.modelId`, `revision` and `sourceFingerprint` with the observed model ID, revision and checksum; require `fresh:true` and `pending:false` for a current projection. Report mismatches or unavailable evidence. Never resubmit a committed edit to update an index. |
| Visual quality | Inspect planner diagnostics, unresolved edge IDs and the [complete export](recipes-export.md#svg-view-export) of the same view and token. Review at the intended reading size for text clipping, overlaps, unclear joins, endpoint direction and protected geometry. If rendering or visual inspection is unavailable, say which was not checked. |

Report model/profile/view IDs, base and observed current tokens, changed semantic
and occurrence IDs, prepared/request IDs and receipt outcome where applicable.
Separate proposed, prepared, committed, projected and visually reviewed results.
If the source advanced, reconcile before attributing the new snapshot to this
change. Name unresolved work and the next bounded action.
