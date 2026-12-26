# Task queues and tasks

[Subsystem index](../subsystem-reference.md) · **16 MCP tools**. Project-owned `task_queue` objects and the `work_item.task` extension.

## Objects

### `task_queue`

A project-owned queue of workflow tasks. Archiving requires all tasks to be closed. Directory: `task-queues/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. Stable project-owned task queue identifier.
- `title` (required): `string`. Human-readable title.
- `status` (required): `"active" | "archived"`. Authored lifecycle state.
- `relations` (required): `{ project: string }`. Typed references to related records.
  - `title`: minLength: 1; maxLength: 200
  - `relations.project`: Project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `work_item.task` extension

Stored on the canonical [`work_item`](progress.md#work_item), not as a separate object. The parent and start-gating links use the work item’s `relations.parent` and `relations.dependsOn`.

- `version` (required): `1`. Version of the task extension.
- `queueId` (required): `string`. Owning queue ID; immutable.
- `kind` (required): `"task" | "epic" | "feature" | "story" | "bug" | "issue" | "improvement" | "chore" | "spike"`. Work classification, separate from object type.
- `deadline` (required): `string | null`. Authored due timestamp, not a timer.
- `scheduledAt` (required): `string | null`. Earliest intended start; a future value holds readiness.
- `startedAt` (required): `string | null`. Server-maintained first activation timestamp.
- `completedAt` (required): `string | null`. Server-maintained completion timestamp.
- `stages` (required): `Array<{ id: string, text: string, revision: string, status: "pending" | "active" | "blocked" | "review" | "done" | "skipped", required: boolean, note?: string, evidence?: string }>`. Authored checklist stages and their revision-scoped state and evidence.
- `requiresToFinish` (required): `Array<string>`. Task IDs whose supported completion gates only finishing.
- `relatesTo` (required): `Array<string>`. Informational task IDs; no readiness gate.

- `queueId`: Owning task queue identifier.; minLength: 1
- `deadline`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `scheduledAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `startedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `completedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `stages`: maxItems: 100
- `stages[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `stages[].text`: minLength: 1; maxLength: 2000
- `stages[].revision`: pattern: "^[a-f0-9]{64}$"
- `stages[].note`: minLength: 1; maxLength: 2000
- `stages[].evidence`: minLength: 1; maxLength: 4000
- `requiresToFinish`: maxItems: 100
- `requiresToFinish[]`: Canonical task identifier within work_item.; minLength: 1
- `relatesTo`: maxItems: 100
- `relatesTo[]`: Canonical task identifier within work_item.; minLength: 1

## Per-type CRUD tools

All five tools for each type use the [shared CRUD arguments](object-framework.md#shared-crud-arguments).

- `task_queue_create`, `task_queue_get`, `task_queue_update`, `task_queue_delete`, `task_queue_list`

## Tools

### `tasks_queue_create`

Create an active task queue owned by one existing project. Required requestId makes retries return the original source and receipt. Optional name is a descriptive stable slug; otherwise the server derives an ID from requestId. Project ownership is immutable. Returns receipt and encoded task_queue source, including checksum.

```text
tasks_queue_create({
  requestId: string
  projectId: string
  name?: string
  title: string
  description?: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `projectId`: Project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
- `name`: Descriptive slug for the stable id and filename, for example source-evidence. Letters, digits and single hyphens only; lowercased on creation.
- `title`: minLength: 1; maxLength: 200
- `description`: maxLength: 4000

### `tasks_queue_update`

Revise queue title/description or archive/unarchive it with requestId, latest expectedChecksum and explanatory note. Omitted fields are preserved; description:'' clears it. Archiving requires a complete source observation with no open member tasks. Project ownership cannot change. Returns receipt and encoded source.

```text
tasks_queue_update({
  requestId: string
  id: string
  expectedChecksum: string
  note: string
  title?: string
  description?: string
  status?: "active" | "archived"
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable project-owned task queue identifier.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `note`: minLength: 1; maxLength: 2000
- `title`: minLength: 1; maxLength: 200
- `description`: maxLength: 4000

### `tasks_create`

Create a planned task in an active project queue using the existing work_item source and workflow engine. Required requestId is retry-safe; optional name sets the stable slug. Defaults: kind task, pending verification, null scheduling/start/completion dates, no parent, empty checklists/relations, required stages. description is also the intended outcome; body accepts Markdown. Stages use stable IDs; DoD uses existing identified acceptance criteria and criterion-scoped verification. Parent must be in the same queue; dependencies and finish prerequisites must be tasks in the same project. Empty DoD is allowed for planning but cannot pass completion. Returns receipt and encoded work_item source with checksum.

```text
tasks_create({
  requestId: string
  queueId: string
  name?: string
  title: string
  description: string
  kind?: "task" | "epic" | "feature" | "story" | "bug" | "issue" | "improvement" | "chore" | "spike"
  parentId?: string
  owner?: string
  nextAction?: string
  body?: string
  deadline?: string | null
  scheduledAt?: string | null
  stages?: Array<{ id: string, text: string, required?: boolean }>
  dod?: Array<{ id: string, text: string }>
  dependencies?: Array<string>
  requiresToFinish?: Array<string>
  relatesTo?: Array<string>
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `queueId`: Stable project-owned task queue identifier.; minLength: 1
- `name`: Descriptive slug for the stable id and filename, for example source-evidence. Letters, digits and single hyphens only; lowercased on creation.
- `title`: minLength: 1; maxLength: 200
- `description`: minLength: 1; maxLength: 4000
- `parentId`: Stable work-item identifier within work_item.; minLength: 1
- `owner`: minLength: 1; maxLength: 200
- `nextAction`: minLength: 1; maxLength: 4000
- `deadline`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `scheduledAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `stages`: maxItems: 100
- `stages[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `stages[].text`: minLength: 1; maxLength: 2000
- `dod`: maxItems: 50
- `dod[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `dod[].text`: minLength: 1; maxLength: 2000
- `dependencies`: maxItems: 100
- `dependencies[]`: Stable work-item identifier within work_item.; minLength: 1
- `requiresToFinish`: maxItems: 100
- `requiresToFinish[]`: Stable work-item identifier within work_item.; minLength: 1
- `relatesTo`: maxItems: 100
- `relatesTo[]`: Stable work-item identifier within work_item.; minLength: 1

### `tasks_get`

Read one task with source checksum/path, project/queue context, typed relations, dates, stage checklist and DoD criteria with verification guidance. Use tasks_ready or progress_verification to assess current evidence. Body is omitted by default; includeBody returns bounded Markdown with explicit truncation. Partial, ambiguous or missing source findings remain explicit. Does not activate work or run checks.

```text
tasks_get({
  id: string
  includeBody?: boolean
})
```

- `id`: Stable work-item identifier within work_item.; minLength: 1

### `tasks_query`

Discover tasks using intersected project, queue, parent, exact status/kind/owner and overdue filters. parentId:null selects top-level tasks. Results are deterministic and paged after filtering: limit 50 default/200 max, offset 0 default/20000 max. Source scan defaults to 20000 and may be lowered with maxScan. complete/total/issues report observed coverage; total:null means incomplete and an empty page never proves absence then. Read-only non-transactional source observation.

```text
tasks_query({
  queueId?: string
  projectId?: string
  parentId?: string | null
  status?: "planned" | "active" | "paused" | "blocked" | "completed" | "cancelled"
  kind?: "task" | "epic" | "feature" | "story" | "bug" | "issue" | "improvement" | "chore" | "spike"
  owner?: string
  overdue?: boolean
  limit?: integer
  offset?: integer
  maxScan?: integer
})
```

- `queueId`: Stable project-owned task queue identifier.; minLength: 1
- `projectId`: Project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
- `parentId`: Stable work-item identifier within work_item.; minLength: 1
- `owner`: minLength: 1; maxLength: 200
- `limit`: minimum: 1; maximum: 200
- `offset`: minimum: 0; maximum: 20000
- `maxScan`: minimum: 1; maximum: 20000

### `tasks_tree`

Read a bounded project/queue/task hierarchy and explicit typed edges. Optionally select at most one root: projectId, queueId or task id. Defaults depth 5 and limit 200; maximum depth 20 and nodes 2000. maxScan can lower the 20000-source ceiling. Returns nodes/edges/roots plus limits, truncation, coverage and integrity findings. Incomplete or hidden subtrees are not inferred closed. Does not update parent status.

```text
tasks_tree({
  projectId?: string
  queueId?: string
  id?: string
  depth?: integer
  limit?: integer
  maxScan?: integer
})
```

- `projectId`: Project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
- `queueId`: Stable project-owned task queue identifier.; minLength: 1
- `id`: Stable work-item identifier within work_item.; minLength: 1
- `depth`: minimum: 0; maximum: 20
- `limit`: minimum: 1; maximum: 2000
- `maxScan`: minimum: 1; maximum: 20000

### `tasks_ready`

Assess whether a task can start or finish from current sources and declared evidence. Reports ready/blocked/indeterminate separately for start and finish, with explicit reasons. Checks queue/project membership, scheduling, gating task prerequisites, open children, required stages and current DoD evidence. maxScan defaults to the 20000-source ceiling. Informational relates edges never gate work; cancellation is not verified completion. Does not transition, execute tests or grant owner acceptance.

```text
tasks_ready({
  id: string
  maxScan?: integer
})
```

- `id`: Stable work-item identifier within work_item.; minLength: 1
- `maxScan`: minimum: 1; maximum: 20000

### `tasks_update`

Revise task metadata with requestId, current expectedChecksum and note; supply claimToken when claimed. Supports title, description/outcome, body, kind, deadline, scheduledAt, owner, parentId and nextAction. Omitted fields are preserved; null clears owner/date/parent, body:'' clears Markdown. Queue is immutable; parent must stay in that queue. Every change appends a checkpoint. Use tasks_transition for status, tasks_checklist for stages/DoD and tasks_relation for typed edges. Returns receipt and encoded source.

```text
tasks_update({
  requestId: string
  id: string
  expectedChecksum: string
  note: string
  claimToken?: string
  title?: string
  description?: string
  body?: string
  kind?: "task" | "epic" | "feature" | "story" | "bug" | "issue" | "improvement" | "chore" | "spike"
  deadline?: string | null
  scheduledAt?: string | null
  owner?: string | null
  parentId?: string | null
  nextAction?: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable work-item identifier within work_item.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `note`: minLength: 1; maxLength: 2000
- `claimToken`: minLength: 1; maxLength: 200
- `title`: minLength: 1; maxLength: 200
- `description`: minLength: 1; maxLength: 4000
- `deadline`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `scheduledAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `owner`: minLength: 1; maxLength: 200
- `parentId`: Stable work-item identifier within work_item.; minLength: 1
- `nextAction`: minLength: 1; maxLength: 4000

### `tasks_transition`

Transition task workflow status with requestId, current expectedChecksum, note and optional claimToken. Statuses: planned/active/paused/blocked/completed/cancelled. Server owns startedAt/completedAt and appends a checkpoint; reopen clears completedAt while preserving the first start. Blocked requires explicit blockers and a next action; leaving blocked clears blockers unless explicitly supplied. Activation and completion use current source gates. Completion requires supported prerequisites, closed children, required stages done and nonempty current verified DoD; it never checks off a parent. Cancellation is explicit and is not passing evidence. Returns receipt and encoded source.

```text
tasks_transition({
  requestId: string
  id: string
  expectedChecksum: string
  note: string
  claimToken?: string
  status: "planned" | "active" | "paused" | "blocked" | "completed" | "cancelled"
  blockers?: Array<string>
  nextAction?: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable work-item identifier within work_item.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `note`: minLength: 1; maxLength: 2000
- `claimToken`: minLength: 1; maxLength: 200
- `blockers`: maxItems: 50
- `blockers[]`: minLength: 1; maxLength: 2000
- `nextAction`: minLength: 1; maxLength: 4000

### `tasks_checklist`

Edit list stages or dod with requestId, current expectedChecksum, note and optional claimToken. add requires entryId/text (stage required defaults true); revise requires entryId and text and/or stage required; remove requires entryId; reorder requires the complete order array. Stage set-status requires entryId/status; done needs explicit evidence, blocked/skipped use note. Changing stage text/required resets pending and clears previous evidence. DoD status is derived, so set-status is rejected: record scoped evidence with progress_record_verification and assess with progress_verification. DoD edits preserve verification history and update canonical acceptance revisions. Every edit checkpoints; returns receipt and encoded source.

```text
tasks_checklist({
  requestId: string
  id: string
  expectedChecksum: string
  note: string
  claimToken?: string
  list: "stages" | "dod"
  action: "add" | "revise" | "remove" | "reorder" | "set-status"
  entryId?: string
  text?: string
  required?: boolean
  status?: "pending" | "active" | "blocked" | "review" | "done" | "skipped"
  evidence?: string
  order?: Array<string>
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable work-item identifier within work_item.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `note`: minLength: 1; maxLength: 2000
- `claimToken`: minLength: 1; maxLength: 200
- `entryId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `text`: minLength: 1; maxLength: 2000
- `evidence`: minLength: 1; maxLength: 4000
- `order`: maxItems: 100
- `order[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"

### `tasks_relation`

Add/remove one outgoing typed task relation with requestId, current expectedChecksum, note, targetId and optional claimToken. is-blocked-by means this task waits to start for target's supported completion; requires-to-finish gates finishing; relates is informational. Cross-queue targets are allowed only within the same project. Self-links and gating cycles fail. Only the source is modified, with an appended checkpoint; inverse relationships are derived from source reads. Returns receipt and encoded source.

```text
tasks_relation({
  requestId: string
  id: string
  expectedChecksum: string
  note: string
  claimToken?: string
  action: "add" | "remove"
  kind: "is-blocked-by" | "requires-to-finish" | "relates"
  targetId: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable work-item identifier within work_item.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `note`: minLength: 1; maxLength: 2000
- `claimToken`: minLength: 1; maxLength: 200
- `targetId`: Stable work-item identifier within work_item.; minLength: 1
