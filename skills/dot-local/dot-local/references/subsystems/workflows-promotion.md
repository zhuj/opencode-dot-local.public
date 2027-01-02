# Discovery and promotion

[Historical inventory](workflows.md) · [Current signatures](../tool-schemas.md). Check the live schema.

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
