# Bounded context and progress projections

The workflow views read existing owners. They do not activate work, run tests,
promote memories, infer owner acceptance or create another writable tracker.

## Bounded context

Use `context_bundle` for a task-local handoff:

```json
{
  "id": "implement-checkout",
  "query": "checkout retry",
  "maxBytes": 16384,
  "observedAt": "2026-11-06T15:00:00.000Z"
}
```

The existing `session_context` MCP tool accepts the same optional `maxBytes`
switch. Without it, its original work/knowledge response and direct
`sessionContext()` function remain compatible. With it, the MCP callback returns
the bounded format. `boundedSessionContext()` is the direct API for that complete
tool result.

### Exact budget boundary

The minimum supported budget is **1,024 bytes**, the default is **16,384 bytes**,
and the maximum is **1,048,576 bytes**. The unit is UTF-8 bytes in
`JSON.stringify(CallToolResult)`. The result includes `content: []`, the complete
`structuredContent`, omission counts, diagnostics, timestamps, source revisions,
budget metadata and any `_meta` entries. It excludes the outer JSON-RPC envelope
and transport framing, which the SDK owns. It is not a token budget or a bound
on the total files read to assemble the result.

The SDK's server-identity metadata is populated before measurement so the modern
MCP encoder does not enlarge the result afterwards. The application host registers
that identity through `registerWorkflowServerInfo(server, info)`; a custom host
that has not done so receives an explicit unsupported-host error for bounded
MCP requests. The raw API measures exactly the result it returns, including any
host-supplied `ContextOptions.meta`.

`context_bundle` uses strict input validation and adds no input-repair metadata.
The compatible `session_context` adapter retains input repair and includes its
repair metadata in the measured result. If required metadata and source identity
cannot fit, the request fails with a small explicit error and directs the caller
to a canonical request or larger budget. An unsupported budget also fails
explicitly; no claim is made that an error itself can fit a one-byte request.

Successful responses report their measured size in `budget.usedBytes` and never
exceed the supported requested budget. The result carries no duplicate JSON text
in its `content` array.

### Selection and omission policy

The owning work ID, source path, checksum, status, consistency summary and
omission metadata are retained first. The next action and blocker statements
have highest content priority. Uncertainty diagnostics precede optional prose;
the remaining order is title/outcome/owner, display notes, verification summary,
acceptance, criterion evidence, dependencies, typed intent/decision references,
PRR agreement headers, memory coverage and memories, checkpoints, referenced body sections and the
owning work body.

An explicitly linked, complete `prr` can contribute a `kind: "requirements"`
section with its project, requirements header and exact source revision. It is
packed after intent references and retains omission counts when the budget
cannot hold it. Its agreement state does not establish implementation or passing
verification. Project-wide PRR discovery and automatic baseline selection are
not part of this task-local projection.

Individual acceptance conditions, blocker statements and Markdown sections are
included whole or omitted. The assembler does not cut a sentence in a way that
could lose its exception or negation. Oversized sections remain available from
their original source; `omissions` gives counts by group. A compact memory excerpt
retains the recall layer's explicit `contentTruncated` and applicability fields.
Such an excerpt is not a replacement for reading the complete memory before
acting on a qualified rule.

Source reads are bounded independently of the response budget: at most 24
explicit intent references and 24 direct dependencies are expanded, memory
recall scans at most 100 sources and selects at most five memories, and at most
128 observed source identities are rechecked. Up to five recent checkpoints, 32
owning body sections and eight sections per inspected intent source are eligible
for packing. Limits and omitted counts remain visible. The full record is
retrievable with `work_item_get` using `work.id`; source paths identify other
records, and memory pagination is returned when available.

An omitted query produces `knowledgeStatus: "not-requested"` and performs no
memory scan. It does not establish that relevant knowledge is absent. A supplied
query uses narrow source-backed lexical recall, not semantic-model startup.
Recall errors produce `unavailable` with diagnostics; partial results do not
become a claim of exhaustive knowledge.

### Consistency

The assembler remembers the first observed checksum for each source, notices
conflicting repeated observations during assembly, and rereads the bounded set
once. `consistency` distinguishes rechecked, changed and unverified observations,
including changed, uncertain and unchecked counts. Detailed findings are included
when they fit; omission counts remain even when the details do not fit.

`snapshot` is always false. A successful recheck establishes agreement only at
the observed reads, not a multi-file transaction or a promise that a later edit
cannot occur. Verification input files are separately assessed by the declared
content-checksum policy. The context never runs the reported check itself.

## Checklist and plan projections

Use `progress_projection` with an owning work ID:

```json
{
  "id": "release-phase",
  "observedAt": "2026-11-06T15:00:00.000Z",
  "limit": 100,
  "offset": 0,
  "requiredReviews": [
    { "workId": "release-phase", "ids": ["release-acceptance-review"] }
  ]
}
```

The output contains a JSON projection and Markdown. The parent has its own
acceptance gate. Direct children appear as an ordered index of links to their
owning reports, not copied child acceptance checklists. Source identities,
checksums and the observation timestamp identify the snapshot's basis.

### Status rules

| Facts at the owning record | Marker | Required accompanying detail |
| --- | --- | --- |
| Planned, or paused without a more specific display declaration | `[ ]` | A paused note where applicable |
| Active, including active remediation after a failed check | `[•]` | Preserve the next action |
| Internal blocker | `[!]` | Dedicated Blockers section with the recorded cause and next action |
| Explicit external wait | `[w]` | Dependency and ETA, including explicit `unknown` |
| Explicit delegation | `[d]` | Named owner |
| Explicit deferral | `[>]` | Target date or cycle |
| Needs clarification | `[?]` | Outstanding question or decision note |
| Priority or added work that has not become active | `[#]` or `[+]` | Authored display note where present |
| Recorded nonapplicability | `[-]` | Scope note where present |
| Cancelled | `[c]` | Removed-from-scope note |
| Completed with outstanding current evidence or required review | `[r]` | Remaining verification/review reason |
| Completed with current scoped observed passing support and required reviews recorded | `[x]` | Evidence basis remains in the source |

One marker appears per item. An active priority task stays `[•]` with a priority
note. Completed status or the legacy `verification.state: "passed"` alone never
produces `[x]`. The projection uses `assessVerification`, so changed criteria,
dirty input content that no longer matches, missing provenance and asserted-only
observations cannot supply current observed support.

Applicable review gates are explicit `requiredReviews` IDs for the named work
owners. Missing reviews or reviews with recorded limitations keep completed work
at `[r]`. Historical generic review entries do not invent an unstated approval
requirement. A recorded review and `[x]` still do not infer owner acceptance;
`acceptanceEstablished` remains false.

An active claim contributes owner/expiry information but never completes work or
refreshes evidence. Claim tokens are excluded from these views. Claim expiry is
evaluated against the supplied `observedAt`, so the same inspected record and
verification-input bytes with the same observation time produce identical output.

### Counts, pagination and stale exports

When children are present in the inspected page, the progress denominator counts
those children and excludes the parent. Otherwise the explicitly named root is
the counted scope. IDs, counts and the scope description are returned, so neither
case silently claims a complete descendant tree.

The child query is a bounded work-source page, not a filtered-result refill.
`source.complete`, source diagnostics and continuation identify missing coverage.
Every extended symbol used has a legend; unused symbols are omitted.

The projection is a dated, derived artifact. A later change to a source or tested
input can make it stale. Editing an exported checkbox never updates lifecycle,
verification, approval or another task. Children passing their own checks never
complete the parent's independent integration or acceptance gate.

## Verification

The context tests measure actual serialized raw and MCP results, including
multibyte text, JSON escaping, SDK identity metadata and input-repair metadata.
They cover omitted-query behavior, narrow recall, source changes during assembly,
unsupported budgets and explicit omission counts. Existing session-context tests
continue to exercise the legacy response.

The projection tests exercise the five-task progress scenario, independent parent
gates, current versus stale evidence, explicitly required reviews, blocker/wait/
delegation/defer annotations, deterministic rendering, bounded child coverage,
claim-token exclusion and read-only MCP behavior.
