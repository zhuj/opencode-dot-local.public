# Bundles, projections and session context

[Historical inventory](workflows.md) · [Current signatures](../tool-schemas.md). Check the live schema.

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
