# Planning MCP and HTTP

Planning writes take `modelId`, `expectedRevision` and `expectedChecksum`
from the same original model snapshot. Native relation writes also require
real filesystem-backed Progress sources; the tool derives the source identity
and checksum preconditions from the projection. Native source commits and
diagram changes are not one atomic transaction. A successful write returns
the resulting revision, checksum and snapshot. An unchanged schedule/node update
returns the current snapshot without advancing the revision. Reread after a
conflict or uncertain outcome.

| Tool | Operation-specific input |
| --- | --- |
| `diagram_planning_create` | Legacy diagram scope and Gantt view: `scopeId`, `label`, `viewId`; optional `viewName`, scope `properties` |
| `diagram_planning_get` | `modelId`; optional `scopeId`; read-only |
| `diagram_planning_add_node` | Legacy diagram node: `id`, `kind` (`scope`, `phase`, `milestone`, `syncpoint`), `label`; optional `parentId` + `relationshipId`, `properties`, `viewId` |
| `diagram_planning_attach_task` | Canonical graph `taskId`, `parentId`, `relationshipId`; optional `viewId` |
| `diagram_planning_set_schedule` | `taskId`, `startDate`, `finishDate`; first schedule also needs `scopeId`, `relationshipId`; optional `viewId` |
| `diagram_planning_update_node` | `nodeId`; optional `label`, merging `properties`, `unsetProperties` |
| `diagram_planning_reparent` | `nodeId`, `parentId`, `relationshipId`; optional `viewId` |
| `diagram_planning_remove_from_scope` | `relationshipId` of a `contains` edge |
| `diagram_planning_include_scope` | `scopeId`, `viewId` |
| `diagram_planning_link` | `id`, `kind` (`precedes`, `requires`, `relates`), `sourceId`, `targetId`; optional `action` (defaults to `create`), `dependency`, `lagDays`, `required`, `viewId`. `delete` is native-only. |
| `diagram_planning_decide` | Clause `relationshipId` from `diagram_planning_get`, `decision` (`pending`, `accepted`, `rejected`); `evidence` for accepted/rejected |
| `diagram_planning_calculate` | `modelId`; optional `scopeId`; read-only summary, diagnostics and planning rows |
| `diagram_planning_validate` | Same read-only inputs; structural validity plus schedule/readiness diagnostics |
| `diagram_planning_export` | `modelId`, `format` (`json`, `yaml`); optional `scopeId`, `maxBytes`; read-only |
| `diagram_planning_convert_preview` | `modelId`; read-only review of legacy diagram artifacts |
| `diagram_planning_convert_apply` | Same-preview model guards, selected candidate IDs in `select`, candidate `preimages`, relevant `placementPreimages`; optional `acceptLossyPresentation` |

## Reuse existing tasks

Progress owns `task_queue` and queued `work_item` sources. Use
`tasks_queue_create` and `tasks_create` for new sources. Planning's `taskId`
is the **graph entity ID**: find the entity whose `properties.sourceType` is
`work_item` and `properties.sourceId` equals the native task ID. It must be a
complete queued task; an ordinary work item is not a planning task. Use the task
APIs for creation, ownership, status, checklists, deadlines and lifecycle.

For example, after reading the model and resolving the task graph entity:

```json
{
  "modelId": "delivery",
  "expectedRevision": 7,
  "expectedChecksum": "<checksum from revision 7>",
  "taskId": "<canonical task graph entity ID>",
  "parentId": "phase-build",
  "relationshipId": "build-membership",
  "viewId": "release-gantt"
}
```

Pass this to `diagram_planning_attach_task`, then use its returned revision and
checksum for `diagram_planning_set_schedule`. The first schedule requires that
the task is included in its owning scope. Later membership removal preserves the
window. There is at most one incoming `schedules` relationship per canonical task
in the model; editing it from another scope retains the original owning scope.

Use both `startDate` and `finishDate` as real `YYYY-MM-DD` strings, or both `null`
to clear the window. Missing dates are unknown, never a zero-duration task. Native
task timestamps and SP values are not scheduling inputs.

## Relationships and evidence

The diagram owns `contains` grouping, `schedules` windows, view placement and
`relates`. For `relates`, `id` and optional `viewId` identify the authored
edge and its placement; use an ordinary graph change to delete that edge.
For native `precedes` and `requires`, the schema still requires `id`, but it
and `viewId` do not set the projected edge ID or placement.

A projected `precedes` runs **predecessor → successor** (`sourceId` → `targetId`).
The typed entry lives on the successor in `relations.dependencies` and names
the predecessor. `create` adds or replaces the entry for that predecessor and
type; `delete` removes it. `dependency` defaults to `FS` (also `SS`, `FF`,
`SF`). `lagDays` defaults to zero and accepts whole days from -36500 to
36500; it is not part of the delete match.

A projected `requires` runs from a synchronization point to a task or
milestone. `create` sets the native `readinessInputs` entry to pending;
`required` defaults to true on a new entry and is retained on existing ones.
`delete` removes the input. For decisions, use the clause's `relationshipId`
from `diagram_planning_get`. Accepted/rejected require an evidence or reason
note; the backend pins them to the target's current source checksum. A changed
target makes the decision stale; empty or unresolved gates are indeterminate.
Do not author synthesized `precedes` or `requires` through generic graph edits.
These links do not auto-reschedule work or authorize task execution.

## Explicit legacy conversion

Use `diagram_planning_convert_preview` for retired Dependencies vocabulary or
legacy planning diagram nodes and edges. Review `plan.candidates`, incident
edge mappings (`plan.incidents`), retained edges (`plan.keptEdges`), and affected
saved views and All-view placements. Leave unconvertible artifacts (`plan.invalid`)
alone. Select only reviewed candidate IDs, including any needed incident
conversions. Do not submit replacement content or apply the entire plan blindly.

For authorized `diagram_planning_convert_apply`, pass the preview's `modelId`,
`revision` and `checksum` as the model ID and expected guards, selected IDs
in `select`, and each selected candidate's `preimage` keyed by its ID in
`preimages`. Echo relevant entries from `plan.placementPreimages` unchanged
in `placementPreimages`, including affected node/edge placements and hints.
If `plan.lossyPresentation.relationshipIds` lists edges whose placements cannot
be reattached, leave `acceptLossyPresentation` off unless the loss is explicitly
authorized.
Native writes are verified before diagram cleanup/repointing; the cleanup is a
separate diagram commit, not a transaction spanning both stores. Inspect
per-candidate results and reread the sources and placements. Re-preview after
stale guards or preimages; do not retry against an unreviewed base.

Old native work-item files with string-array `relations.dependsOn` are a
separate migration. Use `progress_convert_preview` and `progress_convert_apply`
with only selected candidate IDs from that preview. Native candidate IDs bind
source checksums and apply re-derives candidates; model and placement guards do
not apply. See [Storage doctor](../storage-doctor.md) for operator repair.

## HTTP

```text
GET /api/models/{modelId}/planning?scopeId={scopeId}
GET /api/models/{modelId}/planning/export?format=json&scopeId={scopeId}
GET /api/models/{modelId}/planning/export?format=yaml&scopeId={scopeId}
POST /api/storages/{storageId}/planning/tasks
```

GET responses read one committed source observation. Unknown scopes return 404.
Repeated or unknown query parameters are rejected. Downloads include
`X-Planning-Revision` and `X-Planning-Checksum` headers and disable HTTP caching.
Scope omission exports the planning forest.

The native creation POST uses exactly the existing `TaskCreateRequest` contract:
`requestId`, `queueId`, `title`, `description`, plus its optional task fields. It
requires the standard JSON content type and `X-Diagram-Client: 1` header. It
returns the durable native mutation receipt plus the source/snapshot, or an
explicit committed-but-projection-blocked receipt. Retry an uncertain result with
the same request ID **and exact payload**; the native writer resolves its receipt
before running a new projection-capacity preflight. Grouping is a separate graph
mutation after a successful source receipt.

MCP export defaults to 262144 bytes, configurable up to 8388608. Oversized output
fails without truncation; select a smaller scope or use the HTTP/editor download.
The standard strict-read-only host omits diagram tools entirely. A directly
composed diagram adapter filters mutations while retaining read tool annotations;
this does not change the host-level boundary.
