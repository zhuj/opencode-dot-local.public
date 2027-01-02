# Capabilities, traceability, object writes and history

[Historical inventory](workflows.md) · [Current signatures](../tool-schemas.md). Check the live schema.

### `dot_local_capabilities`

Discover effective host capability metadata or route a supported intent to an
owning workflow. See [discovery and recommendation behavior](../access-and-effects.md#route-a-workflow-by-intent).
Read-only; does not initialize models, reconcile files or grant permissions.

```text
dot_local_capabilities({detail?: "summary" | "full" | "recommended", intent?: string, subsystem?: string, maxBytes?: integer})
```

### `structree_capabilities`

Deprecated alias of `dot_local_capabilities`; accepts the same arguments when
advertised. Prefer the canonical name.

```text
structree_capabilities({detail?: "summary" | "full" | "recommended", intent?: string, subsystem?: string, maxBytes?: integer})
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
