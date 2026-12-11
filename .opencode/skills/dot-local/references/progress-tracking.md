# Progress Tracking

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](../SKILL.md#load-only-the-reference-needed) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [One Work Owner](#one-work-owner)
- [Start Or Resume Without Setup Ceremony](#start-or-resume-without-setup-ceremony)
- [Continue Source Pages Explicitly](#continue-source-pages-explicitly)
- [Choose The Operation](#choose-the-operation)
- [Checkpoints And Lifecycle](#checkpoints-and-lifecycle)
- [Revise A Plan Without Full-Object CRUD](#revise-a-plan-without-full-object-crud)
- [Completion Is Not Verification](#completion-is-not-verification)
- [Filesystem, Diagnostics And Boundaries](#filesystem-diagnostics-and-boundaries)
- [Promote Deliberately](#promote-deliberately)

Progress owns objectives, task state, intermediate reasoning, checkpoints and
handoffs. Preserve enough context for another session to continue without
repeating interviews or mistaking hypotheses for confirmed findings. Adapt the
progress-tracking discipline to dot-local's selected structured `work_item`
backend. PG files under `.local/.progress` use the separate
[file adapter](../SKILL.md#load-only-the-reference-needed). Do not substitute obsolete helper names or
copy one backend's fields into the other.
For advertised durable writes, acceptance IDs, observations, claims and plan
publication, also read [backend workflows](../SKILL.md#load-only-the-reference-needed). The compact
contracts below remain available for older records and compatible hosts.

## One Work Owner

Use one dot-local `work_item` for a coherent task, not a timestamped file and
index plus a second live tool ledger. Tool calls and filesystem access operate on
the same source. The included default is
`.local/.structree/objects/work-items/<id>.md`; discover the actual source root
and registered directory before filesystem operations.

Preserve the existing selected tracker for already-tracked work. Do not copy an
unfinished legacy task or external issue into dot-local automatically. Migration,
dual writes, deletion and harness reconfiguration need separate authorization.
Plans/specifications may link the work owner; do not mirror its live checklist.

## Start Or Resume Without Setup Ceremony

Use a known ID with `progress_resume({ id })`. Otherwise use a small
`progress_review({ limit: 5 })` page and follow its source continuation to locate
the owner. Default review includes planned, active, paused and blocked work;
completed/cancelled work needs an explicit status filter. Retired work is excluded.
Do not assume an empty filtered page means no work exists, and do not enumerate
the whole vault or load every schema at every session start.

Confirm the outcome, next action, recent checkpoints, blockers, dependency
findings and verification gaps before continuing. Resume is read-only and does
not activate paused work. It includes the latest five checkpoints and their
total count; use `work_item_get` or the source when older history matters.

`session_context({ id, query: "topic words" })` adds relevant active/nonretired
memory. Without query, knowledge is **not requested**, not found absent. Choose
the query deliberately; token-AND recall can miss a paragraph-shaped objective.
Work and knowledge are independent reads, not a cross-object snapshot.

## Continue Source Pages Explicitly

Inspect the connected schema before supplying `cursor`. Native generated
`<type>_list` tools and `progress_review` support bounded in-memory source
observations. Start without a cursor for fresh discovery. When the response
contains `continuation.cursor` (or `source.continuation.cursor` for review), pass
that exact token to the same operation with the same filters. Omit `offset` and
`limit` to preserve the cursor's position and original page size. If supplying
them, keep the exact continuation offset and original limit; mismatches fail.

For example, start `progress_review({ owner: "team-a", limit: 5 })`, then call
`progress_review({ owner: "team-a", cursor: returnedCursor })`. Repeat the
original `status` filter if one was selected. Never reuse a generic list cursor
for review, change the type/owner/status, fabricate a token, or infer its contents.
Generic lists allow up to 1,000 objects per page; review allows up to 100.

Interpret the result fields separately:

| Field | Meaning |
| --- | --- |
| `source.scanned` | Candidates in this review page; not the number of filesystem reads |
| `matchedCount` | Matching items returned by this page |
| `hasMore` | Another candidate page remains; false does not establish source completeness |
| `source.complete` | Source-discovery coverage for this observation |
| `nonExhaustiveReasons` | `later-page`, `more-source-pages`, `source-incomplete`, `source-issues`, or `unverified-records` |
| `source.observation` | Observation time, reuse, retention, and optional snapshot identity/expiry |

Generic lists put `observation` and `page: { offset, limit, hasMore }` at the top
level. A terminal later review page still reports `exhaustive: false` and
`later-page`: it contains only that page. Inspect earlier pages and all diagnostics
before interpreting an empty filtered result. `matchingTotal` remains unknown.

Native snapshots retain up to two collections per facade for two minutes, with
50,000 objects per collection and a combined 64 MiB of serialized UTF-8 payload
accounting. This is not a JavaScript heap bound. Reuse does not reread the sources;
`consistency: "non-transactional-source-observation"` means the initial scan was
not an atomic filesystem snapshot. External edits may make retained records old.
Read the current object again before a mutation or a claim about its latest state.

On `SNAPSHOT_UNAVAILABLE` (expiry, eviction, or another server session), restart
without the cursor; do not silently append a new observation to the old result
set. `CURSOR_MISMATCH` requires restoring the original query or starting fresh;
`INVALID_CURSOR` requires a valid returned token. A new request without a cursor,
including an offset-only request, performs fresh discovery. Closing the facade
clears retained data; snapshots never create persistent files or caches.

If a page has more results but its observation reports `item-limit` or
`byte-limit`, no snapshot cursor was retained: use the returned offset, accounting
for a new scan and potentially changed sources. `not-needed` means no continuation
was needed. For older/custom hosts, use their offset-only contracts; a cursor
request against a host without advertised support fails explicitly. Other
workflow and file-adapter tools retain their own advertised pagination contracts.

## Choose The Operation

Use only advertised dot-local tools; these calls have no legacy `root` argument.
The connected server selects its vault. There is no start/init/index ritual.

| Intent | Tool | Effect |
| --- | --- | --- |
| Find current work | `progress_review({ limit, offset, cursor, status, owner })` | Source candidates with explicit continuation, match counts, and coverage |
| Resume known work | `progress_resume({ id })` | Summary, revision and dependency findings |
| Start authorized work | `progress_plan({ title, outcome })` | Planned/pending work with generated bookkeeping |
| Checkpoint or change state | `progress_update({ id, expectedChecksum, checkpoint: { note }, nextAction })` | Change with appended checkpoint; checksum enforcement is configurable |
| Revise the plan or rationale | `progress_update({ id, expectedChecksum, title, outcome, acceptance, body, checkpoint: { note } })` | Supply only intended replacements and the reason |
| Read full history/body | `work_item_get({ id })` | Complete source and checksum |
| Combine work and knowledge | `session_context({ id, query })` | Explicit bounded handoff |
| Validate records | `objects_validate({})` | Read-only source schema diagnostics |

Supply optional `acceptance`, `nextAction` and `owner` to planning when known.
Small work needs no hierarchy. Independently owned subtasks may use `parentId`
and `dependencies`; parents link children rather than copy their activity.
Use actual returned IDs, not invented references. A plan is not permission to
execute its implementation or verification steps.

## Checkpoints And Lifecycle

States are `planned`, `active`, `paused`, `blocked`, `completed`, `cancelled`.
The separate file adapter uses active/blocked/completed/abandoned transitions.
Use the latest checksum, not a `from` field. `writes.checksumGuard` defaults to
false, so coordinate concurrent writers unless enforcement is enabled. Do not infer a stricter transition
graph than the current schema/tools enforce. `retiredAt` is separate from state.

At a material decision, discovery, failed verification, pause, phase gate or
handoff, record a concise checkpoint and concrete next action. Preserve scope,
user approval, rationale/alternatives, confirmed observations, uncertainty and
verification limits. Do not log every command, copy raw output or invent phase
history. Put longer acceptance reasoning and interview outcomes in the work
body through `progress_update`; retain prior history and explain the revision.

An update preserves omitted fields and appends exactly one checkpoint. Supplying
`title`, `outcome`, `acceptance` or `body` requires an explicit `checkpoint.note`
explaining why the plan or content changes. Ordinary state changes can still use
generated notes. Supplied arrays replace the list. `blockers: []` clears blockers;
`parentId: null` removes a parent. For blocked work, record an explicit blocker
and retain or supply a meaningful next action. Never mark acceptance done from
an agent summary alone.

On checksum conflict, reread the latest work item and reconcile the intended
delta. Do not blindly replay a stale update or fabricate a checksum. Review
diagnostics and partial outcomes before claiming a save. Record an extra resume
checkpoint only when it preserves material new context.

## Revise A Plan Without Full-Object CRUD

Read the latest owner, then send only intended replacements:

```json
{
  "id": "<returned work id>",
  "expectedChecksum": "<latest checksum>",
  "acceptance": ["Cancellation stops before the next source read."],
  "body": "## Scope\n\nCover cancellation between reads; model setup is excluded.\n",
  "checkpoint": {"note": "Owner narrowed the scope to cancellation between reads."}
}
```

Use real rationale and approval provenance, not the illustrative claim above.
`title` is at most 200 characters, `outcome` 4000, and `acceptance` at most 50
nonblank strings of 2000 characters each. `body` replaces the whole Markdown body,
not an append or patch: retrieve and retain earlier context when adding a section.
`body: ""` and `acceptance: []` are intentional clears, not omission. They still
require a checkpoint reason. Title changes do not rename `id`, `name` or the
file; outcome changes do not rewrite the separate `description`. Other fields,
stored history and verification survive unless deliberately changed. A saved
revision is not approval or a fresh passing check. Read full body/history with
`work_item_get`; update responses remain summaries.

When `acceptanceItems` already exists, use `progress_acceptance_set` for an explicit
criterion revision; do not independently change legacy strings and stable IDs.
Keep criterion IDs through reordering and preserve historical observations.

Use this path only when the connected schema advertises the new fields. With an
older server, keep an explicit proposal or use an authorized guarded full update;
do not silently lose changes, restart the server or bypass a tool denial.

## Completion Is Not Verification

Verification is separately `pending`, `not-run`, `passed` or `failed`. Mark work
completed only for the implementation scope actually finished; record unresolved
checks honestly. An explicit passed update requires evidence or a test result
in that update. Describe the real command/probe, revision, scope and limitations;
the tool stores authored evidence, it does not execute tests or prove acceptance.
`acceptanceEstablished: false` remains explicit even with recorded passed checks.

Omitted verification retains the earlier result and `recordedAt`. A later
checkpoint is not a fresh run. Reassess affected evidence when implementation or
inputs change, without inventing automatic invalidation. Record the final outcome,
checks, remaining limitations and next action at handoff; finishing a task does
not automatically approve a decision, create memory or satisfy a parent's criteria.

Expanded `progress_ready` requires completed prerequisites with current scoped
passing support; a legacy `verification.state: passed` alone does not supply it.
The legacy resume summary retains its compatible authored verification view.
Neither view independently executes checks. Missing, partial or unverified
targets and bounded traversal can leave readiness uncertain. The tools reject
observed cycles, but do not guarantee cross-object transactional graph integrity
against concurrent/external writers. Inspect findings instead of overriding them.

## Filesystem, Diagnostics And Boundaries

Use [filesystem access](../SKILL.md#load-only-the-reference-needed) for offline source reads and
authoring. Missing tools do not authorize server startup, installation, model
setup or configuration changes. Do not bypass a denied write through files.
Source repair, resync, generated-output writes and deletion are separate actions.

Partial/identity-unverified sources remain diagnostics, not ordinary task
summaries. Targeted resume/session refuses an unverified root; do not invent its
objective or silently repair it. Source-page exhaustion is not exhaustive matching
when diagnostics remain. Inspect `source.complete`, `issues`, `continuation`,
`nonExhaustiveReasons` and `exhaustive`. Ordinary progress fields/pages are finite, without a total character
or token budget. Use advertised `context_bundle` or `session_context.maxBytes` for
the bounded whole-tool-result byte format; follow its omissions when more is needed.

## Promote Deliberately

Use [project memory](../SKILL.md#load-only-the-reference-needed) for reusable, supported lessons within memory-write
authorization. Search for the existing knowledge owner, distill the conclusion,
and cite the work ID/path and evidence with freshness limits. Do not copy the
whole checkpoint log, promote on completion automatically, or turn an uncertain
task hypothesis into current guidance. Use the main dot-local guidance for canonical
requirements, decisions, tests and their traceability rather than duplicating
those approvals inside a progress record.
