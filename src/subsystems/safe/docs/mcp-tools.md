# SAFe MCP tools

Inspect the connected schema and `dot_local_capabilities` before invoking a
custom host. The built-in subsystem contributes eleven registered object
types, with generated object tools, five aggregate readers and one dedicated
writer. It reuses existing task, progress, evidence, graph and storage tools.

## Shared aggregate contract

All five readers accept `limit` (50 by default, range 1–100), `offset` (0 by
default, any nonnegative safe integer), and `maxScan` (20000 by default, range 1–20000).
Identifiers accept the framework's portable input-ID domain and are normalized
to lowercase for reads. Stored relation IDs must be lowercase. Cohorts are exact
case-sensitive text.

`maxScan` bounds inspected source objects. A source-graph host acquires its
configured source observation before applying that inspection budget; it does
not make `maxScan` a filesystem read budget. Source acquisition still obeys the
host's configured scan limits. Relationship inspection is capped at 100000
references. Output pages and source/diagnostic previews have separate bounds.

Each call reads a fresh, non-transactional observation. Offset pages are not a
retained snapshot, and concurrent writers can change results between calls.
`page` reports `offset`, `limit`, `observedCount`, and `hasMore`; continue only
with the same intended scope and recognize the freshness boundary. `complete`
requires an observed root, complete source/relationship inspection, and no
applicable findings. It does not mean all pages were returned. Inspect
`sourceIssues`, `omittedSourceIssues`, `findingCount`, `findings`, and
`omittedFindings` where present. References and dependencies have bounded previews
with total counts. Use exact per-type gets to read the full current records.

All five tools are read-only and available in `strict-read-only` when the full
canonical dependency set is registered. They do not initialize models, execute
checks, change priorities, claim work, or invoke cloud services. Custom registries
with conflicting or missing canonical definitions do not acquire SAFe readers
merely by using a `safe_*` type name.

### `safe_context`

Required: `projectId`. Also accepts the shared `limit`, `offset`, `maxScan`.
Returns the selected canonical project and a page of related planning `records`:
portfolios, value streams, ARTs, teams, PIs, iterations, objectives, risks,
assignments, observations and capabilities. Records carry source paths/checksums, derived
scope, typed reference previews and relevant authored fields. A missing project
is explicit rather than an empty successful plan.

### `safe_pi_board`

Required: `piId`. Also accepts `limit`, `offset`, `maxScan`.
Returns the selected PI, ART and project plus a mixed page of teams, iterations,
objectives/outcomes, observations, risks and assignments in its context. Assignment work
summaries read the canonical work item's status, kind, queue and declared
start/finish dependencies. They omit claim bearer tokens. Core business value
and outcome metrics are authored observations; no result is inferred from task
completion. This is a structured board projection, not a browser drag-and-drop
board or an automatic planning scheduler.

### `safe_wsjf`

Required: `piId`, `cohort`. Also accepts `limit`, `offset`, `maxScan`.
Ranks active assignments for the PI whose explicit cohort matches. Other
explicit cohorts are excluded. Missing cohort/inputs, retired targets, or
unresolved assignment scope produce an unscored result with a `reason`.

The formula is
`(businessValue + timeCriticality + riskReductionOpportunityEnablement) / jobSize`.
Scores sort descending with stable target/type/assignment ID tie-breaking.
`rank` is null for unscored records. `provisional` identifies incomplete or
inconsistent observed context. An unscored estimate remains unknown; a supplied
zero numerator is a valid score. Ranking changes no canonical work or assignment.

### `safe_outcome_history`

Supply `objectiveId` and optionally `limit`, `offset` and `maxScan`. Read
the selected objective, its current `metric`, any `legacyAssessment` and
a page of dated observation `records`. Readings are ordered by time newest
first, with stable source IDs breaking ties. Each record carries its measured
value, author, evidence, target snapshot and the objective checksum used at
creation. Follow-up links carry current canonical work status when available.

### `safe_record_observation`

Supply `requestId`, `objectiveId`, `expectedObjectiveChecksum`, finite
`measuredValue`, timezone-bearing RFC3339 `observedAt`, `author` and
`evidences`. The evidence list requires 1–10 unique IDs and a project-relative
source for each citation. Optionally supply `note` and up to ten existing
`followUpWorkItemIds`. Use an active objective that has a planned metric.

The writer checks the objective revision under the source lock and copies its
target, unit and direction into a new Markdown source. It returns the saved
`observation` and its durable `receipt`. Retry unchanged input with the same
`requestId`. A new reading preserves the objective and earlier readings. Use
the existing task/progress tools to create authorized follow-up work first.

### `safe_validate`

Optional: either `projectId` or `piId`, never both. Omitting both inspects the
observed SAFe collection. Also accepts `limit`, `offset`, `maxScan`.
Returns paged `findings`, `errors`, `unknown`, source/inspection coverage and
`valid`: `false` when an observed error exists, `true` only for complete clean
inspection, and `null` when validity remains uncertain. It does not repair
sources. Use `objects_validate` for general structured-source validation and
`tasks_ready` / `progress_verification` for execution and DoD gates.

## Generated object CRUD

| Type | Exact tool names |
| --- | --- |
| Portfolio | `safe_portfolio_create`, `safe_portfolio_get`, `safe_portfolio_list`, `safe_portfolio_update`, `safe_portfolio_delete` |
| Value stream | `safe_value_stream_create`, `safe_value_stream_get`, `safe_value_stream_list`, `safe_value_stream_update`, `safe_value_stream_delete` |
| ART | `safe_art_create`, `safe_art_get`, `safe_art_list`, `safe_art_update`, `safe_art_delete` |
| Team | `safe_team_create`, `safe_team_get`, `safe_team_list`, `safe_team_update`, `safe_team_delete` |
| PI | `safe_pi_create`, `safe_pi_get`, `safe_pi_list`, `safe_pi_update`, `safe_pi_delete` |
| Iteration | `safe_iteration_create`, `safe_iteration_get`, `safe_iteration_list`, `safe_iteration_update`, `safe_iteration_delete` |
| Objective | `safe_objective_create`, `safe_objective_get`, `safe_objective_list`, `safe_objective_update`, `safe_objective_delete` |
| Dated observation | `safe_observation_get`, `safe_observation_list`, `safe_observation_create`, `safe_observation_delete` |
| Risk | `safe_risk_create`, `safe_risk_get`, `safe_risk_list`, `safe_risk_update`, `safe_risk_delete` |
| Assignment | `safe_assignment_create`, `safe_assignment_get`, `safe_assignment_list`, `safe_assignment_update`, `safe_assignment_delete` |
| Capability | `safe_capability_create`, `safe_capability_get`, `safe_capability_list`, `safe_capability_update`, `safe_capability_delete` |

Use the existing [object operation contract](../../../../.opencode/skills/dot-local/dot-local/references/object-operations.md).
Creation takes `object` and optional `body`; get takes `id`. Update takes `id`,
replacement `object`, optional `body`, and the current `expectedChecksum` when
guarded. Delete follows the host's existing checksum policy. Standard native
lists use their own cursor/pagination contract, not the aggregate offset contract.
The strict read-only profile omits generated mutators. Preserve authored fields
and inspect the current source before replacement. Use `objects_fields_get` /
`objects_fields_update` for existing typed evidence/review/file-binding fields.
For a dated observation use `safe_record_observation` to capture the target
automatically. Direct `safe_observation_create` requires the full source
including `objectiveChecksum` and the matching target snapshot. Published
observation content is append-only through the application tools. The generic
object lifecycle can hide or restore an observation without changing its measurement.

## Examples

```json
{"name":"safe_context","arguments":{"projectId":"checkout","limit":50}}
```

```json
{"name":"safe_pi_board","arguments":{"piId":"pi-2027-01","limit":100}}
```

```json
{"name":"safe_wsjf","arguments":{"piId":"pi-2027-01","cohort":"art-alpha-features"}}
```

```json
{"name":"safe_validate","arguments":{"piId":"pi-2027-01"}}
```

Replace example IDs with existing identities. See the [SAFe planning guide](../../../../docs/safe-subsystem.md) for record ownership and workflow.
