# Project resume and discovery

`context_bundle` supports a project selector alongside the existing work-item
handoff. Both forms are read-only and use the same exact UTF-8 response budget.

```json
{
  "projectId": "route-speaker",
  "maxBytes": 16384
}
```

Supply exactly one `projectId` or legacy work `id`. Project requests also accept
`includeDescendants` (default `true`), `query`, `observedAt`, and `maxBytes`.
The work selector and `session_context` retain their existing response formats.

## Project scope

Project context follows `project.relations.partOf` to include descendants.
It discovers work through these explicit relationships:

| Source relationship | Meaning in the response |
| --- | --- |
| `work_item.task.queueId` → `task_queue.relations.project` | `owned`: the task belongs to that project's queue. |
| A work item's `intentRefs` targeting the project or an included descendant | `related`: the work has an authored purpose involving the project. |

Informational links, dependencies, generic work parents, titles, and paths do not
establish project membership. Retired work is excluded. The bundle identifies the
relationship that included each owner. Set `includeDescendants:false` to restrict
scope to the requested project.

Sections include project identities, work owners, next actions and blockers,
current discovery questions and findings, accepted discovery assertions, accepted
ADRs explicitly referenced by those owners, and saved view references. Each
assertion retains its owning source revision and authored provenance. Answered
questions are excluded from the open-question projection; contradictory answers
remain unresolved. Superseded discovery revisions and nonaccepted ADRs are not
presented as current accepted decisions. Missing ADR provenance remains explicit.

Accepted assertions do not establish independently verified approval, execution,
task acceptance, or permission for future writes. The bundle does not infer typed
questions or decisions from Markdown. Existing prose can be read through
`objects_get` and explicitly recorded with `discovery_capture` when authorized.

Optional `query` performs narrow workspace memory recall. Those results are
identified as workspace retrieval rather than project ownership. Without `query`,
no memory scan is performed and `knowledgeStatus` is `not-requested`.

## Budgets, observations, and drill-down

The default is 16,384 bytes; supported requests are 1,024–1,048,576 bytes. The
boundary is the complete serialized MCP `CallToolResult`, including metadata and
excluding the JSON-RPC envelope. Text content is not duplicated. Whole sections
are included or counted as omitted. If identity, coverage, and omission metadata
cannot fit, the response is a small `CONTEXT_IDENTITY_EXCEEDS_BUDGET` error.

Project, queue, and work inventories each inspect at most 200 records. Descendant
traversal stops after 32 levels, discovery projection inspects at most 1,000
historical entries per owner, and at most 32 distinct explicit ADR references are
read. Limits, invalid sources, missing domains, and cycles produce incomplete
coverage rather than an assertion that no relevant records exist. Source coverage
sections include inventory continuation metadata; use `objects_list` for source
inventory and `objects_get` for identified records. Larger output budgets do not
remove source scan limits.

The inventories are read again once to detect membership and source changes.
Direct references are also rechecked. Independent reads remain
`consistency.snapshot:false`; the recheck is not a transaction or reservation.

`workspaceId` hashes the configured source-root path supplied by the trusted
host. A missing host declaration yields `null`. `observation.id` fingerprints
the requested scope and observed source revisions, including collection
membership. It is not the root project checksum and is not a global project
revision. Diagram contents are not opened during project resume: view coverage
is references only. An incomplete observation cannot establish that nothing else
changed.

A harness can retain `workspaceId`, the project ID, an optional explicitly chosen
work-item ID, and `observation.id` as lookup hints. On resume or compaction it
should request fresh context and check workspace and work membership. These
values do not contain or restore claims, approval, write permission, or authority
to select another filesystem root. Resolve current capabilities from the host.

## Typed project view references

Projects can store an optional `viewLinks` array:

```json
{
  "viewLinks": [
    {
      "id": "architecture",
      "modelId": "routing",
      "viewId": "overview",
      "label": "Routing architecture"
    }
  ]
}
```

The link `id` is unique within the project; at most 100 links are allowed.
`modelId` and `viewId` identify registered objects in the owner's current
workspace. `@all` identifies the virtual complete view. Labels and filesystem
paths do not identify a view. A link does not grant model ownership or establish
validation.

Project context returns the stored identity and a `diagram_get_view` drill-down,
plus a `diagram_resolve_view` reference when the host exposes diagram tools.
Resolution is explicitly `not-checked` until requested. Hosts without diagram
tools report `unavailable`, including strict-read-only hosts. Resume does not open
diagram services or render views. A text or rich resolver should return the same
model/view identity and the revision it actually observed.

## Discovery batches

`discovery_capture` accepts the original single `entry` or an ordered `entries`
batch. Supply exactly one. A batch has 1–50 entries and the entire serialized
input is limited to 131,072 UTF-8 bytes.

```json
{
  "ownerId": "architecture-discovery",
  "requestId": "interview-round-4",
  "entries": [
    {
      "id": "placement",
      "revisionId": "placement-1",
      "kind": "question",
      "epistemic": "agent-proposal",
      "text": "Where should the control plane run?",
      "sources": [{"kind": "agent", "reference": "Interview question"}],
      "contradicts": [],
      "resolution": "unresolved"
    },
    {
      "id": "placement-answer",
      "revisionId": "placement-answer-1",
      "kind": "answer",
      "epistemic": "user-requirement",
      "text": "Keep it local.",
      "sources": [{"kind": "user", "reference": "Interview message 2"}],
      "questionId": "placement",
      "contradicts": [],
      "resolution": "answered"
    }
  ]
}
```

Validation proceeds in order against a temporary owner value. Later entries can
reference earlier questions and revisions in the batch; forward references are
rejected. Stable entry IDs, immutable revision IDs, explicit current-revision
`supersedes`, contradictions, and provenance retain their existing rules. An
invalid entry prevents publication of the entire batch. All entries append in
one owner mutation; no other source or lifecycle is changed.

The optional `expectedChecksum` guards the owner revision when supplied. Omitting
it retains the existing atomic append behavior. Current claims fence fresh
mutations. Retry the exact request ID, content, ordering, and checksum to retrieve
the original durable receipt after a lost response or restart, even if the owner
has since changed. Reusing a request ID for different content is an idempotency
conflict. Interrupted publication uses the existing mutation journal recovery
protocol. Source and journal byte limits still apply.

Batch responses return the receipt, owner ID, count, and ordered entry/revision
IDs. Single-entry responses retain their original shape. `discovery_resume`
returns derived `openQuestions`; an originally unresolved question with a current
noncontradictory answer is no longer an unresolved question.
