# Implemented workflow capabilities

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](../SKILL.md#load-only-the-reference-needed) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [Discover effective behavior](#discover-effective-behavior)
- [Guarded writes and retries](#guarded-writes-and-retries)
- [Typed intent and verification](#typed-intent-and-verification)
- [Bounded recovery context](#bounded-recovery-context)
- [Discovery and promotion](#discovery-and-promotion)
- [Plan publication and audit](#plan-publication-and-audit)
- [Readiness and worker claims](#readiness-and-worker-claims)
- [Checklist projection and change review](#checklist-projection-and-change-review)
- [Compatibility boundaries](#compatibility-boundaries)

This reference describes the application workflows implemented in this repository.
The running host may expose a subset. The connected tool inventory, effective
schemas and user authorization determine what can be used. These operations
persist or inspect authored work; they never execute a test or grant acceptance.

## Discover effective behavior

Call `dot_local_capabilities` when a host or profile is unfamiliar. It reports
registered/disabled operations, schema fingerprints, effective limits, source
locations, concurrency mode and optional host features. Unknown remains unknown;
a version number alone does not establish support. Inspect only the definitions
needed for the current action.

The startup profiles are `ordinary-capture`, `planning` and `strict-read-only`.
The first two enforce source checksums. The strict profile reads existing sources
without persistent source, index, lock, generated-artifact or model-cache writes;
it has no semantic search or optional relation engine. Profile selection is a
host startup choice, not a skill permission, saved configuration edit or automatic
restart. An unprofiled older host may retain compatibility checksum behavior.

When the task subsystem is registered, the capability report carries a `tasks`
block: `enabled`, the storage layout (`task_queue` queue, `work_item` task,
`task` extension), the scan bound, the typed relation semantics, the checklist
storage model, the `mutations` block and the `discovery` / `hierarchy` /
`readiness` operation availability. `mutations.tool` is advertised as
`tasks_update` only where the mutator is actually registered; strict-read-only
hosts report `available: false` with the profile reason and never advertise the
mutator. Hosts that want declared-input freshness checks pass a project root as
the host-context `projectRoot` value when they compose tools; the tasks
subsystem resolves the same value explicitly for its own readiness and
verification calls, while the generic readiness view leaves file checks
`unconfigured` unless a caller supplies one.

## Guarded writes and retries

Use a stable `requestId` for each logical mutation when the endpoint supports it.
Retry the same payload with the same ID. A replay returns its original receipt;
read the source separately for current state. A different payload with that ID
fails with `IDEMPOTENCY_CONFLICT`. After a real scope change, use a new request ID.

| Operation | Contract |
| --- | --- |
| `objects_write` | Create an absent identity, or replace/delete the exact source revision. A replacement supplies the complete object and explicit body. |
| `objects_archive`, `objects_unarchive`, `objects_undelete` | Require the exact current checksum for a new transition. Optional `requestId` opts into a durable retry. See [lifecycle recovery](#recover-an-object-lifecycle-transition). |
| `objects_history` | Append one identified checkpoint/evidence/review, or edit that entry with `expectedEntryChecksum`. Preserve unrelated entries. |
| `progress_plan`, `progress_update` | Optional `requestId` opts the compatible compact calls into durable retries; identified checkpoints retain stable IDs. |
| New workflow mutations | Required `requestId`, exact target ownership, and current `claimToken` where claimed work is changed. |

Replacement and deletion require `expectedChecksum`. Atomic entry append/merge
operations can read the latest source under the writer lock; their schema may
allow the source checksum to be omitted. Entry editing uses its own checksum,
computed by the exported `mutationFingerprint` over recursively sorted JSON
keys. Do not guess a checksum or reuse a stale replacement after a conflict.

Durable source receipts live under the configured source root in
`.object-mcp-operations/`. Request IDs share that vault-wide journal across
participating durable writers; they are not scoped to a tool, object, client or
session and are not credentials. Do not include secrets. Preserve this
authoritative recovery state with source backups, not as a disposable cache.
Index rebuilds do not remove it, but configured retention can prune committed
entries by age or count. No receipt does not prove no write. The stored snapshot
plus receipt must fit the configured journal record limit (`sync.maxFileBytes`);
an oversized record fails before publication. Recover prepared writes only
through supported writer/startup/reconciliation recovery.

Participating writers serialize under the shared source protocol. Independent
filesystem editors do not join it. One source replacement is atomic; several
Markdown files form a resumable operation group, not a multi-file transaction.

## Recover an object lifecycle transition

For lifecycle-enabled types, archive hides without deletion; unarchive restores
visibility. If deleted, undelete before collection; it preserves the prior
archive state. Use `objects_list_hidden` when exposed for current hidden
checksums. Ordinary reads omit hidden sources. These operations do not bypass
task claims or workflow guards; lifecycle tools take no claim token.

Send `{type,id,expectedChecksum,requestId?}` to the selected lifecycle tool.
`expectedChecksum` is 64 lowercase hex characters. Use a unique case-sensitive
`requestId` per logical write (1–200 characters matching
`[A-Za-z0-9][A-Za-z0-9._-]*`). Without it, the legacy stored object is returned
and there is no caller-ID receipt recovery. With it, success is
`{receipt,result}` in structured content. The receipt contains `requestId`,
`payloadHash`, `type`, normalized `id`, `checksum` and original `recordedAt`.

After an uncertain outcome, resend the **same** tool, ID, type, request ID and
original checksum. A retained journal can finish preparation or replay the
historical result even after reopening; read separately for current state.
For `IDEMPOTENCY_CONFLICT`, do not edit inputs under the old ID. For
`CHECKSUM_CONFLICT` or `LIFECYCLE_CONFLICT`, refresh source state and use a new
ID only for a genuinely new authorized write. For `RECOVERY_REQUIRED` or
`RECOVERY_CONFLICT`, preserve the journal and reconcile before another write.

## Typed intent and verification

`progress_intent_refs` replaces optional `intentRefs` using stable reference IDs,
one of `implements`, `investigates`, `verifies`, `constrains`, and an explicit
`{type,id}` target. Read the advertised role/type whitelist. The guarded endpoint
checks registered target identity, current readability, retirement and an optional
expected source checksum. Never infer edges from similar titles or wikilinks.

Use `progress_traceability` to inspect one work item and `intent_work_items` for
the reverse, source-backed lookup. Preserve missing, ambiguous, unreadable,
changed and bounded-coverage diagnostics. A structural link does not prove the
requirement is implemented or tested.

`progress_acceptance_set` explicitly converts legacy acceptance strings into
`acceptanceItems` with stable IDs, or revises those contracts. Conversion preserves
the exact strings and order. Each revision hashes the exact text; reordering
items does not change their identities or invalidate unchanged criterion scope.
Keep removed or superseded evidence in history.

`progress_record_verification` appends an immutable identified observation. Name
the exact local acceptance IDs or explicitly linked canonical criteria and their
revisions. Record observed versus asserted provenance, result, command/probe,
working-tree state, declared input checksums and result artifacts. Use actual
files beneath the host's trusted project root. A commit ID alone cannot identify
dirty tested input bytes. Planned checks and authored expectations remain plans.

`progress_verification` assesses content and contract freshness:

| Result | Meaning |
| --- | --- |
| `current` | Scoped criterion, declared complete input bytes and inspectable result artifacts still match the observation. |
| `stale` | A scoped criterion/input changed, disappeared, was retired or otherwise invalidated the observation. |
| `unknown` | Required provenance, complete scope, trusted file access, artifact fingerprint, source coverage or observation certainty is unavailable. |

Current passing support requires observed provenance and a passed result for
every current required criterion. A newer failed observation overrides an older
pass for its scope. Unrelated files outside the declared input scope do not make
the evidence stale. The backend checks authored fingerprints; it does not witness
that the command ran or prove that the declared input list was complete. Both
`executionIndependentlyVerified` and `acceptanceEstablished` remain false.

Reads are confined and bounded; authorized project/home storage links follow the
[storage layout contract](../SKILL.md#load-only-the-reference-needed). Escaping or cyclic links, oversized inputs, changing sources
and omitted observations/files remain explicit uncertainty. Do not convert an
inconclusive report into a pass. A legacy `verification.state: passed` by itself
does not provide revision-scoped current support.

## Bounded recovery context

Use `context_bundle({id,query?,maxBytes?,observedAt?})` for a bounded handoff.
`session_context` also selects this format when `maxBytes` is supplied. An omitted
query means memory was not requested, not that relevant memory is absent.

The budget measures UTF-8 bytes of the complete serialized MCP `CallToolResult`,
including structured content, diagnostics, source identities and metadata; it
excludes the SDK's outer JSON-RPC envelope. Supported budgets are 1,024 through
1,048,576 bytes, default 16,384. No duplicate JSON prose is returned in `content`.
Hosts lacking the required metadata boundary report that limitation explicitly.

The packer prioritizes source identity, next action, blockers and uncertainty,
then acceptance, evidence, dependencies, references, relevant memories and body
sections. Conditions and sections are kept whole or omitted. Follow omitted IDs,
paths and pagination for details; `work_item_get` still owns the full content.
Bounded source rechecks describe observed consistency. `snapshot` remains false.

## Discovery and promotion

Resume an interview with `discovery_resume({ownerId})` and the full work body.
`discovery_capture` records a material question, answer, assumption, option, issue
or conclusion in the existing owner. Stable logical IDs and immutable revision
IDs preserve supersession; answers name `questionId`. Preserve contradictions as
unresolved instead of silently choosing one answer.

Keep epistemic labels distinct: `user-requirement`, `observation`, `hypothesis`,
`agent-proposal`, `accepted-decision`. Source references can identify the actual
conversation context without inventing a transcript file. An accepted-decision
assertion needs a user/document source, but does not confer canonical approval.

Promote only a useful reusable conclusion or accepted canonical requirement:
`promotion_preview`, `promotion_propose`, then authorized `promotion_apply`.
Target types are `memory`, `scenario_acceptance_criteria`, `adr`, `prr`. The proposal
contains selected discovery revision IDs, exact target content and the revision
checksum when editing. New memories are draft; ADRs and PRRs are proposed. Promotion never
automatically activates memory or accepts a record. PRR promotion can refine only
proposed records while preserving acceptance provenance; use an explicit change
proposal for an accepted baseline. See [project requirements](../SKILL.md#load-only-the-reference-needed).

When a target write succeeds before its owner receipt, the result is partial.
Reapply the same proposal to reconcile the backlink; do not allocate a new
target ID. `promotion_reject` is for unstarted publication only. The owner keeps
interview history, while the target keeps a distilled result and provenance.

## Plan publication and audit

`planning`'s task-breakdown reference owns the decomposition. `planning`'s writing-plans reference renders its
accepted task contracts, then `plan_preview` validates the proposed publication.
Use `ownerId` for the phase owner and a stable plan `id`. Each task has a stable
`correlationId`, target work `id`, outcome, acceptance, planned verification,
body and explicit dependencies. Optional `outcomeKey` identifies a canonical
outcome owner; text similarity is not ownership. Revisions of existing tasks
require the current source checksum and an explanatory `revisionNote`.

`plan_publish` saves the contract/recovery manifest in the phase owner, publishes
tasks in dependency order and records per-step receipts. Newly published tasks
remain `planned` with verification `pending`. Existing task state and history
survive a contract revision. Parent bodies link child reports instead of copying
their live checklists. The phase has its own acceptance and integration gate.

After interruption, use `plan_inspect` and `plan_resume` with the original owner
and publication ID. A child may exist before its receipt is copied to the owner;
durable journal identity distinguishes that case. Post-publication edits are
reported and preserved. Deleted/unreadable published children remain unresolved;
recovery does not silently recreate them.

`plan_audit` checks bounded structural coverage, explicit outcome ownership,
dependencies/cycles and unresolved declared targets, and names the repair owner.
Caller-authored semantic contradictions are labeled candidates. Neither a clean
structural audit nor a proposed contradiction proves accepted implementation.

## Readiness and worker claims

`progress_ready` explains ready, blocked or indeterminate work. Only explicit
`dependsOn` edges block execution; a parent relationship organizes reports.
Paused work requires an explicit resume. Completed prerequisites need current
criterion-scoped passing support, not a legacy pass flag. Missing, changing or
unreadable dependencies and bounded inspection remain visible.

`progress_claim` coordinates ready work with a unique token, owner, increasing
fence and expiry. Lease duration is 1–3,600 seconds, default 300, using server UTC
wall time; expiry is exclusive. `progress_claim_renew` extends the exact current
lease; `progress_claim_release` releases it while preserving the fence counter.
After expiry/reassignment, an old token cannot write. Use token-aware operations
for all claimed work mutations; ordinary application CRUD cannot bypass fencing.

Claims do not activate work, authorize implementation, prove progress or refresh
evidence. Independent file editors and generic-library users outside the
application composition are outside claim guarantees. Explicitly approved raw
source repair is an administrative recovery path outside workflow fencing;
coordinate it with active workers and reconcile pending source publications
before continuing. Repair tools reject the internal operation-journal namespace.
Delegate actual task IDs,
inputs/outputs and disjoint writer boundaries using the host's available tools.

## Checklist projection and change review

`progress_display_set` records authored waiting/delegation/deferral/clarification
annotations. Waiting needs dependency and ETA (`unknown` is allowed), delegated
work needs an owner, and deferral needs a target. Do not infer these from a vague
body sentence or use a display annotation to manufacture completion.

`progress_projection` returns a dated, source-backed JSON/Markdown view following
`checklist-conventions`. A completed item remains `[r]` until current scoped
passing support and explicitly required review IDs are present. `[x]` still does
not establish owner acceptance. Children are links to owning reports; the phase
gate remains separate. Editing an exported checkbox does not mutate the source.

For changed requirements, use `change_preview` to inspect bounded impact, then
`change_propose` to retain exact target snapshots and base checksums. Apply the
authorized scope with `change_apply`; inspect/retry the same proposal after
partial success. `change_inspect` retains receipts and pending targets.
`change_reject` leaves targets untouched only before application starts.

`change_review_queue` proposes reviews from changed/retired intent, affected
observations, declared memory dependencies/contradictions, supersession and
elapsed review dates. Results are candidates with source checksums and coverage
limits, not truth judgments. `change_review_record` stores a scoped confirmed,
revise, dismissed or deferred outcome against the inspected revision. A review
never silently applies a new requirement, retires memory, cancels work or erases
historical evidence.

For PRR changes, candidates include work linked to downstream criteria found by
the bounded impact traversal. A review queue preserves captured-impact limits
through `capturedImpact` and `CAPTURED_IMPACT_INCOMPLETE`; increasing the later
queue's scan limit does not rerun or complete that earlier graph traversal.

## Compatibility boundaries

The new work fields are optional; existing work and legacy checkpoints remain
readable. Inspect the connected schema before sending new fields or tools. On
older hosts, preserve material context and verified reference IDs in the owning
body using supported guarded updates. Record a missing capability as a limit.
Do not simulate atomic claims, freshness assessment or response budgets with
prose. Generic arrays/bodies still replace wholesale unless an advertised
entry/update operation explicitly says otherwise.

The library remains domain-neutral. This reference describes the dot-local
application composition, not every host built on the reusable object library.
No workflow introduces background transcript capture, automatic approval,
automatic memory activation, test execution or a transactional context snapshot.
