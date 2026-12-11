# Cross-subsystem workflows

[Subsystem index](../subsystem-reference.md) · **36 MCP tools**. Discovery, plans, claims, verification, context and change workflows over existing records; no object type of its own.

## Tools

### `dot_local_capabilities`

Describe dot-local's effective workflow profile, schemas, registered operations, file backends, side effects, limits, source locations and concurrency guarantees. Missing host declarations remain explicitly unknown. Read-only; does not initialize models, reconcile files, restart the server or change permissions.

```text
dot_local_capabilities({})
```

### `structree_capabilities`

Deprecated alias of dot_local_capabilities. Describe dot-local's effective workflow profile, schemas, registered operations, file backends, side effects, limits, source locations and concurrency guarantees. Missing host declarations remain explicitly unknown. Read-only; does not initialize models, reconcile files, restart the server or change permissions.

```text
structree_capabilities({})
```

### `progress_traceability`

Inspect a work item's explicit typed intent references against source records. Report missing, partial, ambiguous, retired and changed targets. Links never establish implementation or verification; prose and wikilinks are not inferred relations.

```text
progress_traceability({
  id: string
})
```

- `id`: Stable, portable workflow object identifier.; minLength: 1

### `intent_work_items`

Reverse lookup from a canonical intent object to explicitly linked work items. Scan one bounded source page (100 default, 200 maximum), with source continuation and uncertainty diagnostics. A partial or empty filtered page does not establish total coverage or absence of other owners.

```text
intent_work_items({
  target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }
  role?: "implements" | "investigates" | "verifies" | "constrains"
  limit?: integer
  offset?: integer
})
```

- `target.id`: Stable, portable workflow object identifier.; minLength: 1
- `limit`: minimum: 1; maximum: 200
- `offset`: minimum: 0; maximum: 9007199254740991

### `progress_verification`

Assess criterion-scoped evidence as current, stale or unknown using exact declared input SHA-256 and contract revisions. Reads at most 200 project files (5 MB each), rechecks their bytes, and inspects the latest 100 observations by default (200 maximum). Commit identity alone never proves dirty-tree freshness. Reports authored versus observed provenance, gaps and source revisions; does not run tests, grant approval, change history, or establish owner acceptance.

```text
progress_verification({
  id: string
  observationLimit?: integer
})
```

- `id`: Stable, portable workflow object identifier.; minLength: 1
- `observationLimit`: minimum: 1; maximum: 200

### `objects_write`

Durable idempotent source create, full replacement or deletion. Required requestId identifies caller intent; replays return the original receipt, conflicting payloads fail. Replace/delete always enforce expectedChecksum even in legacy compatibility mode. Full replacements preserve id and createdAt; claimed work also requires the current claimToken. No multi-file transaction or arbitrary-editor protection is implied.

```text
objects_write({
  requestId: string
  operation: "create" | "replace" | "delete"
  type: string
  id: string
  expectedChecksum?: string
  object?: object
  body?: string
  claimToken?: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `type`: minLength: 1; maxLength: 100
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200

### `objects_history`

Atomically append a stable checkpoint/evidence/review entry or update one entry by identity and expectedEntryChecksum. Preserve unrelated entries; distinct concurrent appends rebase under the writer lock. Entry checksum is SHA-256 of recursively key-sorted JSON. History is authored provenance, not proof. Idempotent request receipts survive index rebuilds.

```text
objects_history({
  requestId: string
  type: string
  id: string
  field: "checkpoints" | "evidences" | "reviews"
  operation: "append" | "update"
  entry: object
  expectedEntryChecksum?: string
  expectedChecksum?: string
  claimToken?: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `type`: minLength: 1; maxLength: 100
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `expectedEntryChecksum`: pattern: "^[a-f0-9]{64}$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200

### `progress_intent_refs`

Guardedly replace optional typed work-to-intent references after validating allowed roles, stable reference identities and current source targets. Explicit links do not establish coverage or passing verification.

```text
progress_intent_refs({
  requestId: string
  id: string
  expectedChecksum: string
  claimToken?: string
  refs: Array<{ id: string, role: "implements" | "investigates" | "verifies" | "constrains", target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }, expectedChecksum?: string }>
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `refs`: maxItems: 100
- `refs[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `refs[].target.id`: Stable, portable workflow object identifier.; minLength: 1
- `refs[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"

### `progress_acceptance_set`

Explicitly convert legacy acceptance text to stable item IDs, or revise identified criteria. Conversion preserves existing wording and order; revision preserves supplied identities and computes exact-text contract revisions. Append a revision checkpoint; retain all verification history without inferring fresh support.

```text
progress_acceptance_set({
  requestId: string
  id: string
  expectedChecksum: string
  claimToken?: string
  mode: "convert" | "revise"
  items: Array<{ id: string, text: string }>
  note: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `items`: maxItems: 50
- `items[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `items[].text`: minLength: 1; maxLength: 2000
- `note`: minLength: 1; maxLength: 2000

### `progress_record_verification`

Append an idempotent criterion-scoped verification observation with asserted/observed provenance and declared source input hashes. Validate criterion identities and contract revisions. This records supplied evidence; it never executes tests, independently witnesses execution, completes work or approves acceptance.

```text
progress_record_verification({
  requestId: string
  id: string
  expectedChecksum?: string
  claimToken?: string
  observation: { id: string, recordedAt: string, kind: "observed" | "asserted", state: "passed" | "failed" | "not-run", criteria: Array<{ type: "work_acceptance", id: string, revision: string } | { type: "scenario_acceptance_criteria", id: string, revision: string }>, provenance: { command?: string, probe?: string, workingTree: "clean" | "dirty" | "unknown", commit?: string, inputsComplete: boolean, inputs: Array<{ root: "project", path: string, checksum: string }> }, artifacts: Array<{ root: "project", path: string, checksum?: string, locator?: string }>, note?: string }
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `observation.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `observation.recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `observation.criteria`: minItems: 1; maxItems: 100
- `observation.criteria[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `observation.criteria[].revision`: pattern: "^[a-f0-9]{64}$"
- `observation.criteria[].id`: Stable, portable workflow object identifier.; minLength: 1
- `observation.provenance.command`: minLength: 1; maxLength: 4000
- `observation.provenance.probe`: minLength: 1; maxLength: 4000
- `observation.provenance.commit`: minLength: 1; maxLength: 200
- `observation.provenance.inputs`: maxItems: 100
- `observation.provenance.inputs[].path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `observation.provenance.inputs[].checksum`: pattern: "^[a-f0-9]{64}$"
- `observation.artifacts`: maxItems: 100
- `observation.artifacts[].path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `observation.artifacts[].checksum`: pattern: "^[a-f0-9]{64}$"
- `observation.artifacts[].locator`: minLength: 1; maxLength: 1000
- `observation.note`: minLength: 1; maxLength: 4000

### `progress_display_set`

Record structured waiting, delegated, deferred or other display context for read-only projections. Require waiting dependency/ETA, delegated owner and deferred target as applicable. This does not change lifecycle, verification or authorization.

```text
progress_display_set({
  requestId: string
  id: string
  expectedChecksum: string
  claimToken?: string
  display: { kind: "waiting" | "delegated" | "deferred" | "clarification" | "priority" | "added" | "na", note?: string, owner?: string, target?: string, dependency?: string, eta?: string } | null
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `display.note`: minLength: 1; maxLength: 2000
- `display.owner`: minLength: 1; maxLength: 200
- `display.target`: minLength: 1; maxLength: 200
- `display.dependency`: minLength: 1; maxLength: 2000
- `display.eta`: minLength: 1; maxLength: 200

### `progress_ready`

Read one work item's readiness or a bounded source page. Blocking dependsOn edges require completed prerequisites with current passing criterion support. Missing, changed, partial or stale evidence never means ready; parent links are organizational. Claims, explicit holds and blockers prevent dispatch. No authorization or execution is inferred.

```text
progress_ready({
  id?: string
  limit?: integer
  offset?: integer
  state?: "ready" | "blocked" | "indeterminate"
})
```

- `id`: Stable, portable workflow object identifier.; minLength: 1
- `limit`: minimum: 1; maximum: 100
- `offset`: minimum: 0; maximum: 9007199254740991

### `progress_claim`

Atomically claim ready work for one owner for 1..3600 seconds (default 300). Server UTC wall time determines expiry; clock jumps may affect lease duration. Return a unique token and monotonic fence in the work source. Existing supported write routes reject missing, expired or superseded tokens. Does not activate work or grant execution permission.

```text
progress_claim({
  requestId: string
  id: string
  owner: string
  leaseSeconds?: integer
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `owner`: minLength: 1; maxLength: 200
- `leaseSeconds`: minimum: 1; maximum: 3600

### `progress_claim_renew`

Renew only the current unexpired claim. Preserve status, checkpoints, evidence and acceptance; lease renewal is not progress or verification.

```text
progress_claim_renew({
  requestId: string
  id: string
  claimToken: string
  leaseSeconds?: integer
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `claimToken`: minLength: 1; maxLength: 200
- `leaseSeconds`: minimum: 1; maximum: 3600

### `progress_claim_release`

Release the exact current claim token without completing work; retain the monotonically increasing claim fence. A superseded token cannot release a replacement owner.

```text
progress_claim_release({
  requestId: string
  id: string
  claimToken: string
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `id`: Stable, portable workflow object identifier.; minLength: 1
- `claimToken`: minLength: 1; maxLength: 200

### `discovery_capture`

Append material discovery to its existing owning work item with stable entry/revision ids, epistemic kind and provenance. Answers identify existing questions; revisions supersede the current same-entry revision; contradictions preserve both sources and stay unresolved. A request id replays one durable result. No new task, raw transcript, inferred acceptance or memory activation.

```text
discovery_capture({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  entry: { id: string, revisionId: string, kind: "question" | "answer" | "assumption" | "option" | "issue" | "conclusion", epistemic: "user-requirement" | "observation" | "hypothesis" | "agent-proposal" | "accepted-decision", text: string, sources: Array<{ kind: "user" | "document" | "tool" | "agent", reference: string, checksum?: string, locator?: string }>, questionId?: string, supersedes?: string, contradicts: Array<string>, resolution: "unresolved" | "answered" | "resolved" }
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `entry.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `entry.revisionId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `entry.text`: minLength: 1; maxLength: 12000
- `entry.sources`: minItems: 1; maxItems: 30
- `entry.sources[].reference`: minLength: 1; maxLength: 2000
- `entry.sources[].checksum`: pattern: "^[a-f0-9]{64}$"
- `entry.sources[].locator`: minLength: 1; maxLength: 1000
- `entry.questionId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `entry.supersedes`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `entry.contradicts`: maxItems: 30
- `entry.contradicts[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"

### `discovery_resume`

Read current questions, answers, unresolved findings and optional preserved discovery history from one work item. Does not activate work, re-interview already answered questions, or treat authored epistemic labels as independently verified truth.

```text
discovery_resume({
  ownerId: string
  includeHistory?: boolean
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1

### `promotion_preview`

Preview a distilled discovery promotion into a memory, criterion, ADR or project requirements record (PRR). Validate the target's registered schema, base revision and selected discovery sources without writing. Creates only draft memory/proposed ADR/PRR semantics; existing lifecycle and historical evidence are preserved. Only proposed PRRs can be refined; accepted or closed requirements records require an explicit change proposal. A preview grants no new authorization.

```text
promotion_preview({
  ownerId: string
  id: string
  discoveryRevisionIds: Array<string>
  rationale: string
  target: { type: string, id: string, mode: "create" | "revise", expectedChecksum?: string, object: object, body: string }
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `discoveryRevisionIds`: minItems: 1; maxItems: 100
- `discoveryRevisionIds[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `rationale`: minLength: 1; maxLength: 4000
- `target.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `target.id`: Stable, portable workflow object identifier.; minLength: 1
- `target.expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `target.body`: maxLength: 200000

### `promotion_propose`

Capture an explicit promotion proposal in its owning work item with source links and the exact target snapshot. Does not publish that target. Preserve uncertainty and use the existing scoped user authorization for a later apply.

```text
promotion_propose({
  ownerId: string
  id: string
  discoveryRevisionIds: Array<string>
  rationale: string
  target: { type: string, id: string, mode: "create" | "revise", expectedChecksum?: string, object: object, body: string }
  requestId: string
  expectedChecksum?: string
  claimToken?: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `discoveryRevisionIds`: minItems: 1; maxItems: 100
- `discoveryRevisionIds[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `rationale`: minLength: 1; maxLength: 4000
- `target.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `target.id`: Stable, portable workflow object identifier.; minLength: 1
- `target.expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `target.body`: maxLength: 200000
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200

### `promotion_apply`

Apply an authorized captured promotion through its stable durable target receipt, then reconcile the owner backlink. Partial outcomes identify saved targets and recovery steps; retry the same proposal instead of creating another object. Does not activate memory, approve an ADR, accept a PRR or copy the whole interview log.

```text
promotion_apply({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  id: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"

### `promotion_reject`

Record rejection of an unstarted promotion while leaving its target unchanged. A started publication must be reconciled rather than presented as if its successful writes never happened.

```text
promotion_reject({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  id: string
  reason: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `reason`: minLength: 1; maxLength: 4000

### `plan_preview`

Read-only validation of a canonical accepted decomposition: stable correlations, one owner per task/outcome, task acceptance and verification contracts, source-backed references, dependency ordering and cycles. At most 100 tasks. Does not decompose the design, create records or start implementation.

```text
plan_preview({
  ownerId: string
  plan: { id: string, title: string, baseline: string, tasks: Array<{ correlationId: string, id: string, title: string, outcome: string, outcomeKey?: string, acceptance: Array<string>, acceptanceItems?: Array<{ id: string, text: string }>, verification: Array<string>, body: string, owner?: string, dependencies: Array<string>, externalDependencies: Array<string>, intentRefs?: Array<{ id: string, role: "implements" | "investigates" | "verifies" | "constrains", target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }, expectedChecksum?: string }>, expectedChecksum?: string, revisionNote?: string }>, requiredCriteria: Array<{ type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }> }
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `plan.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.title`: minLength: 1; maxLength: 200
- `plan.baseline`: minLength: 1; maxLength: 4000
- `plan.tasks`: minItems: 1; maxItems: 100
- `plan.tasks[].correlationId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].title`: minLength: 1; maxLength: 200
- `plan.tasks[].outcome`: minLength: 1; maxLength: 4000
- `plan.tasks[].outcomeKey`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptance`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptance[]`: minLength: 1; maxLength: 2000
- `plan.tasks[].acceptanceItems`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptanceItems[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptanceItems[].text`: minLength: 1; maxLength: 2000
- `plan.tasks[].verification`: minItems: 1; maxItems: 50
- `plan.tasks[].verification[]`: minLength: 1; maxLength: 4000
- `plan.tasks[].body`: maxLength: 100000
- `plan.tasks[].owner`: minLength: 1; maxLength: 200
- `plan.tasks[].dependencies`: maxItems: 100
- `plan.tasks[].dependencies[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].externalDependencies`: maxItems: 100
- `plan.tasks[].externalDependencies[]`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs`: maxItems: 100
- `plan.tasks[].intentRefs[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].intentRefs[].target.id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].revisionNote`: minLength: 1; maxLength: 2000
- `plan.requiredCriteria`: maxItems: 200
- `plan.requiredCriteria[].id`: Stable, portable workflow object identifier.; minLength: 1

### `plan_publish`

Publish a validated plan in dependency order with an authoritative work-owned recovery manifest and durable per-task receipts. New tasks remain planned and unverified; revisions preserve lifecycle and history. Parent body holds report links and an independent gate, not duplicate child status. Partial success is explicit; no multi-file transaction or rollback is claimed.

```text
plan_publish({
  ownerId: string
  plan: { id: string, title: string, baseline: string, tasks: Array<{ correlationId: string, id: string, title: string, outcome: string, outcomeKey?: string, acceptance: Array<string>, acceptanceItems?: Array<{ id: string, text: string }>, verification: Array<string>, body: string, owner?: string, dependencies: Array<string>, externalDependencies: Array<string>, intentRefs?: Array<{ id: string, role: "implements" | "investigates" | "verifies" | "constrains", target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }, expectedChecksum?: string }>, expectedChecksum?: string, revisionNote?: string }>, requiredCriteria: Array<{ type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }> }
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  targetClaims?: Array<{ type: string, id: string, claimToken: string }>
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `plan.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.title`: minLength: 1; maxLength: 200
- `plan.baseline`: minLength: 1; maxLength: 4000
- `plan.tasks`: minItems: 1; maxItems: 100
- `plan.tasks[].correlationId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].title`: minLength: 1; maxLength: 200
- `plan.tasks[].outcome`: minLength: 1; maxLength: 4000
- `plan.tasks[].outcomeKey`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptance`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptance[]`: minLength: 1; maxLength: 2000
- `plan.tasks[].acceptanceItems`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptanceItems[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptanceItems[].text`: minLength: 1; maxLength: 2000
- `plan.tasks[].verification`: minItems: 1; maxItems: 50
- `plan.tasks[].verification[]`: minLength: 1; maxLength: 4000
- `plan.tasks[].body`: maxLength: 100000
- `plan.tasks[].owner`: minLength: 1; maxLength: 200
- `plan.tasks[].dependencies`: maxItems: 100
- `plan.tasks[].dependencies[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].externalDependencies`: maxItems: 100
- `plan.tasks[].externalDependencies[]`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs`: maxItems: 100
- `plan.tasks[].intentRefs[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].intentRefs[].target.id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].revisionNote`: minLength: 1; maxLength: 2000
- `plan.requiredCriteria`: maxItems: 200
- `plan.requiredCriteria[].id`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `targetClaims`: maxItems: 100
- `targetClaims[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `targetClaims[].id`: Stable, portable workflow object identifier.; minLength: 1
- `targetClaims[].claimToken`: minLength: 1; maxLength: 200

### `plan_resume`

Resume a captured publication by reconciling stable per-step receipts and actual source revisions. Do not blindly recreate successful children or overwrite sources changed after publication. The manifest owns publication recovery only; child records own execution status.

```text
plan_resume({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  id: string
  targetClaims?: Array<{ type: string, id: string, claimToken: string }>
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `targetClaims`: maxItems: 100
- `targetClaims[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `targetClaims[].id`: Stable, portable workflow object identifier.; minLength: 1
- `targetClaims[].claimToken`: minLength: 1; maxLength: 200

### `plan_inspect`

Inspect a publication's saved ids, pending steps, durable receipts, subsequently changed or unresolved sources and recovery instructions without writes.

```text
plan_inspect({
  ownerId: string
  id: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"

### `plan_audit`

Audit a bounded source inventory for uncovered required criteria, orphan outcomes, undeclared/missing dependencies, cycles, duplicate explicit live outcome ownership and unresolved intent references. Structural findings and caller-authored candidate semantic contradictions remain separately labeled, with canonical repair owners. No inferred body relations or acceptance.

```text
plan_audit({
  ownerId: string
  id?: string
  requiredCriteria?: Array<{ type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }>
  maxScan?: integer
  candidateContradictions?: Array<{ description: string, repairOwner: { type: string, id: string }, field?: string }>
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `requiredCriteria`: maxItems: 200
- `requiredCriteria[].id`: Stable, portable workflow object identifier.; minLength: 1
- `maxScan`: minimum: 1; maximum: 1000
- `candidateContradictions`: maxItems: 100
- `candidateContradictions[].description`: minLength: 1; maxLength: 4000
- `candidateContradictions[].repairOwner.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `candidateContradictions[].repairOwner.id`: Stable, portable workflow object identifier.; minLength: 1
- `candidateContradictions[].field`: minLength: 1; maxLength: 200

### `change_preview`

Preview exact scoped object changes against source base checksums and compute bounded declared impact, including typed work references and criterion-scoped evidence. Report truncation and unreadable sources; never claim exhaustive impact or a cross-object snapshot. No accepted guidance changes.

```text
change_preview({
  ownerId: string
  id: string
  rationale: string
  changes: Array<{ type: string, id: string, mode: "create" | "revise", expectedChecksum?: string, object: object, body: string }>
  depth?: integer
  maxScan?: integer
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `rationale`: minLength: 1; maxLength: 4000
- `changes`: minItems: 1; maxItems: 100
- `changes[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `changes[].id`: Stable, portable workflow object identifier.; minLength: 1
- `changes[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `changes[].body`: maxLength: 200000
- `depth`: minimum: 1; maximum: 10
- `maxScan`: minimum: 1; maximum: 1000

### `change_propose`

Capture reviewable scoped changes, rationale, base checksums and bounded impact within an existing owner. Preserve historical evidence and current accepted guidance until an authorized apply. Each target appears once; the proposal cannot replace its own recovery record.

```text
change_propose({
  ownerId: string
  id: string
  rationale: string
  changes: Array<{ type: string, id: string, mode: "create" | "revise", expectedChecksum?: string, object: object, body: string }>
  depth?: integer
  maxScan?: integer
  requestId: string
  expectedChecksum?: string
  claimToken?: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `rationale`: minLength: 1; maxLength: 4000
- `changes`: minItems: 1; maxItems: 100
- `changes[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `changes[].id`: Stable, portable workflow object identifier.; minLength: 1
- `changes[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `changes[].body`: maxLength: 200000
- `depth`: minimum: 1; maximum: 10
- `maxScan`: minimum: 1; maximum: 1000
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200

### `change_apply`

Apply or resume an authorized captured change sequentially through guarded per-target receipts. Report partial writes and remaining targets; reconcile actual sources instead of replaying blindly. Historical evidence survives, no global rollback is implied, and lifecycle changes occur only when explicitly present in the captured target snapshot.

```text
change_apply({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  id: string
  targetClaims?: Array<{ type: string, id: string, claimToken: string }>
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `targetClaims`: maxItems: 100
- `targetClaims[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `targetClaims[].id`: Stable, portable workflow object identifier.; minLength: 1
- `targetClaims[].claimToken`: minLength: 1; maxLength: 200

### `change_inspect`

Inspect a scoped change's receipts, saved target identities, pending steps, unreconciled source changes and recovery instructions without mutating guidance.

```text
change_inspect({
  ownerId: string
  id: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"

### `change_reject`

Reject an unstarted scoped change, preserving current guidance byte-for-byte. Started or partially applied changes require receipt reconciliation and an explicit follow-up, not a fictitious rollback.

```text
change_reject({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  id: string
  reason: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `reason`: minLength: 1; maxLength: 4000

### `change_review_queue`

Build review nominations with source revisions for proposed/changed/superseded intent, dependent work evidence, declared memory contradictions/supersession and elapsed review dates. Date and graph signals do not establish falsehood, retire memories, approve decisions or cancel work. Source and result bounds are explicit.

```text
change_review_queue({
  ownerId: string
  id: string
  asOf?: string
  maxScan?: integer
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `asOf`: pattern: "^\\d{4}-\\d{2}-\\d{2}$"
- `maxScan`: minimum: 1; maximum: 1000

### `change_review_record`

Append an outcome for an observed review candidate at its exact source checksum. Preserve older review/evidence records. This records scoped review reasoning without changing target truth, lifecycle or implementation acceptance.

```text
change_review_record({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  id: string
  asOf?: string
  maxScan?: integer
  review: { id: string, candidateId: string, target: { type: string, id: string }, sourceChecksum?: string, outcome: "confirmed" | "revise" | "dismissed" | "deferred", note: string }
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `asOf`: pattern: "^\\d{4}-\\d{2}-\\d{2}$"
- `maxScan`: minimum: 1; maximum: 1000
- `review.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `review.candidateId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `review.target.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `review.target.id`: Stable, portable workflow object identifier.; minLength: 1
- `review.sourceChecksum`: pattern: "^[a-f0-9]{64}$"
- `review.note`: minLength: 1; maxLength: 4000

### `context_bundle`

Assemble a known work item, explicit intent references, criterion evidence and optional narrow memory recall within an exact UTF-8 byte budget for the complete CallToolResult, excluding the SDK JSON-RPC envelope. Minimum 1024, default 16384, maximum 1048576 bytes. Returns no duplicate text content. Whole text sections are included or counted as omitted; source revisions are rechecked once and snapshot isolation is never claimed. No writes, models, activation or tests.

```text
context_bundle({
  id: string
  query?: string
  maxBytes?: integer
  observedAt?: string
})
```

- `id`: Stable work-item identifier within work_item.; minLength: 1
- `query`: minLength: 1; maxLength: 2000
- `maxBytes`: minimum: -9007199254740991; maximum: 9007199254740991
- `observedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"

### `progress_projection`

Render a read-only checklist and direct-child report index with source revisions and supplied observation time. Completed work needs current criterion-scoped observed support and any explicitly required review IDs before [x]; otherwise [r]. Parent acceptance is independent. Extended symbols include blocker/wait/delegation/defer details and a legend. Bounded source pagination is explicit. Does not persist or round-trip checkbox edits.

```text
progress_projection({
  id: string
  observedAt?: string
  limit?: integer
  offset?: integer
  requiredReviews?: Array<{ workId: string, ids: Array<string> }>
})
```

- `id`: Stable work-item identifier within work_item.; minLength: 1
- `observedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `limit`: minimum: 1; maximum: 100
- `offset`: minimum: 0; maximum: 9007199254740991
- `requiredReviews`: maxItems: 101
- `requiredReviews[].workId`: Stable work-item identifier within work_item.; minLength: 1
- `requiredReviews[].ids`: maxItems: 50
- `requiredReviews[].ids[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"

### `session_context`

Read a known work-item handoff by required id, without activating it. Without maxBytes, preserve the existing work/knowledge response. Optional maxBytes selects the bounded context format (1024..1048576 UTF-8 bytes for the complete CallToolResult including repair metadata, excluding the SDK JSON-RPC envelope); optional observedAt makes that observation time explicit. Supply query only when narrow source memory recall is wanted. An omitted query is not-requested, never evidence of absence. No writes, models, tests or automatic acceptance.

```text
session_context({
  id: string
  query?: string
  maxBytes?: integer
  observedAt?: string
})
```

- `id`: Stable work-item identifier within work_item.; minLength: 1
- `query`: minLength: 1; maxLength: 2000
- `maxBytes`: minimum: -9007199254740991; maximum: 9007199254740991
- `observedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
