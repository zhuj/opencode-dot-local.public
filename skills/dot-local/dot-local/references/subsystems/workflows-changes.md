# Change proposals, application and review

[Historical inventory](workflows.md) · [Current signatures](../tool-schemas.md). Check the live schema.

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
