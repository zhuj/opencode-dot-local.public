# Intent links, verification, readiness and claims

[Historical inventory](workflows.md) · [Current signatures](../tool-schemas.md). Check the live schema.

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
