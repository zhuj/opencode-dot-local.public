# Discovery, plan publication, and scoped changes

Structree keeps interviews, accepted task contracts, publication recovery, and
change reviews in the existing owning `work_item`. It does not create a new
top-level type for a question, proposal, or operation batch. Markdown remains
authoritative, including the durable mutation journal used by these operations.

These workflows implement F06, F07, and F10 of the
[workflow expansion proposal](implementation/workflow-expansion-proposal.md).
They build on [guarded writes and workflow profiles](workflow-profiles.md) and
[typed traceability and verification](traceability-verification.md).

## Ownership and supported boundaries

| Responsibility | Owner |
| --- | --- |
| Ask questions, compare options, and decide what matters | The selected brainstorming or scenario-refinement workflow |
| Decompose accepted requirements and choose dependencies | The canonical planning workflow |
| Persist discovery and its source distinctions | `work_item.discoveryEntries` |
| Publish the accepted decomposition safely | `work_item.publications` and durable per-step receipts |
| Own each task's live execution status and verification | That task's `work_item` source |
| Hold a proposed change and its review history | `work_item.changeProposals` |
| Own accepted requirements, decisions, or reusable findings | The selected PRR, criterion, ADR, memory, or other canonical object |

Publication manifests contain the accepted contract and recovery receipts. They
are not another live task ledger. Parent bodies contain links to child reports;
the parent keeps its independent acceptance conditions and verification gate.
Publishing a plan leaves newly created tasks `planned` with verification
`pending`. Revising an existing task preserves its execution status and history.

All mutation APIs require a caller `requestId`. Keep it stable when retrying the
same operation; changing its payload under the same identity is a conflict.
Publication and change steps additionally derive durable request identities from
their owner, proposal/publication ID, accepted contract, and step. Those identities
survive process restart and loss of the derived index.

Composite apply/publish/resume calls also bind the caller request ID to their
complete logical request and captured immutable contract in the source journal.
The initial owner `expectedChecksum` is checked once when that request is
accepted. An exact retry can therefore recover after its own manifest writes
change the owner checksum. Substituting a different plan or proposal contract
under the same request ID fails. Coordination credentials are excluded from
this binding so a replacement owner can resume with a current claim.

Use a current `claimToken` when mutating a claimed work item. Plan/change calls
can supply `targetClaims` for existing claimed task targets. A claim coordinates
writers; it does not authorize work. These operations use the authorization
already supplied by the user or hosting workflow and add no separate approval
ritual.

Before each fresh target write, the source writer lock protects a fresh check
of the owning manifest's accepted contract and current claim token. Replaying
an already committed target receipt does not write the target again; any new
target or manifest write still requires current coordination credentials.

The guarantees apply to supported writers using the source protocol. Arbitrary
filesystem editors can bypass it. Individual source replacements are guarded;
a batch of Markdown files is not one transaction. Reads across objects are not
a transactional snapshot.

## Material discovery and interview recovery

`discovery_capture` appends a revision to the existing owning work item. Each
entry has a stable logical `id` and an immutable `revisionId`. Entry kinds are
`question`, `answer`, `assumption`, `option`, `issue`, and `conclusion`.
Epistemic labels are separate: `user-requirement`, `observation`, `hypothesis`,
`agent-proposal`, and `accepted-decision`.

The following illustrates an interview question. Replace `phase-id` with the
actual owning work ID; the provenance reference describes its actual source
rather than inventing an unsaved transcript file.

```json
{
  "ownerId": "phase-id",
  "requestId": "capture-offline-question",
  "entry": {
    "id": "offline-question",
    "revisionId": "offline-question-1",
    "kind": "question",
    "epistemic": "agent-proposal",
    "text": "Which operations must work without network access?",
    "sources": [
      { "kind": "agent", "reference": "Current scoped planning interview" }
    ],
    "contradicts": [],
    "resolution": "unresolved"
  }
}
```

An answer names the existing question through `questionId`; it does not create
another task. A revised entry must name its current revision in `supersedes`.
The older entry remains in history. `contradicts` names preserved revision IDs
and requires `resolution: "unresolved"`; saving a contradictory answer does not
silently choose a winner. An accepted-decision assertion must cite a user or
document source. The label remains an authored assertion and does not itself
establish that a canonical ADR was approved.

Use `discovery_resume` with `ownerId` before continuing an interrupted interview.
It returns current entries, questions with their latest answers, unresolved
findings, a source checksum, and the history count. `includeHistory: true` adds
the preserved revisions. Continue from the unresolved questions and read the
work body when it contains older unstructured context. No transcript ingestion,
memory activation, or work activation occurs.

## Deliberate promotion

The promotion sequence is:

1. `promotion_preview` validates selected discovery revisions, the exact target
   snapshot, its registered schema, and its base checksum without writing.
2. `promotion_propose` stores the reviewable proposal in the owning work item.
3. `promotion_apply` publishes an authorized target and then records its receipt
   in the owner. Retry the same proposal to reconcile an interrupted backlink.
4. `promotion_reject` rejects an unstarted proposal while leaving its target
   unchanged.

Targets are `memory`, `scenario_acceptance_criteria`, `adr`, or `prr`. The request names
an explicit target ID and `mode: "create"` or `"revise"`. A revision includes
`expectedChecksum`; creation must target an absent object. The `object` field
is the complete JSON representation required by that target's schema, and
`body` is the distilled proposed content. It is validated again at publication.

Promotion creates draft memories and proposed ADRs/PRRs. PRR promotion can refine
only proposed records, preserving any existing acceptance provenance. It cannot
approve a PRR or rewrite an accepted, rejected, withdrawn or superseded record;
use an explicitly authorized change proposal for a requirements-baseline change.
See [project requirements](project-requirements.md). It preserves an existing
target's lifecycle and retirement history, and cannot confer ADR acceptance.
The body gains a relative link to the real owning source and the selected
discovery revision IDs, with their uncertainty labels. It does not copy the
entire interview log. Existing evidence, review, checkpoint, observation, and
discovery history must remain intact.

The proposal records content digests of its selected discovery revisions.
Apply rechecks their identity and provenance, the target's registered type,
and lifecycle/retirement restrictions inside the fresh target mutation. Editing
a stored proposal through an ordinary object update cannot make promotion
activate a memory or approve an ADR.

A target can be published before the owner receipt is recorded. In that case
`promotion_apply` reports `status: "partial"`, the durable target receipt,
current target revision, and recovery instructions. Reapply the same proposal;
do not choose another target ID. Once publication starts, rejection is refused
because it cannot undo an already successful target write.

## Preview and publish an accepted plan

`plan_preview` consumes one canonical decomposition; it does not produce a
competing decomposition. Every task supplies:

| Field | Contract |
| --- | --- |
| `correlationId` | Stable identity within this publication |
| `id` | Stable target `work_item` ID |
| `title`, `outcome`, `body` | Complete task brief and intended result |
| `acceptance` | One to fifty explicit acceptance conditions |
| `verification` | One to fifty planned checks, not execution evidence |
| `dependencies` | Correlation IDs of prerequisite tasks in the same plan |
| `externalDependencies` | Existing work IDs outside this publication |
| `intentRefs` | Optional typed links to canonical intent |
| `acceptanceItems` | Optional explicit stable IDs for the acceptance conditions |
| `outcomeKey` | Optional canonical outcome identity used to detect duplicate live owners |
| `expectedChecksum`, `revisionNote` | Required when revising an existing task |

The plan contains `id`, `title`, a textual `baseline`, `tasks`, and
`requiredCriteria`. At most one hundred tasks can be published at a time.
Required canonical criterion references must resolve. An uncovered criterion
is reported as a finding and is not mistaken for verified coverage. External
canonical specifications can remain in their existing system; the baseline
and task body retain their links.

The preview rejects dependency cycles, missing internal correlations, duplicate
task identities, duplicate explicit outcome owners, unresolved declared targets,
and stale revision checksums. It returns an ordered task index, observed source
revisions, findings, and a fingerprint of the accepted plan. A preview is
advisory across independent reads; each actual write is guarded again.

Call `plan_publish` with the same plan and an owning phase ID. The operation:

1. Stores the accepted contract and dependency order in
   `work_item.publications`, and adds a parent index of child report links.
2. Creates or revises each task in dependency order using a stable per-step
   request ID and durable receipt.
3. Records each receipt in the manifest, then marks publication complete.

Task body rendering includes the authored verification contract and an explicit
statement that these checks are planned. No tests or agents are launched. A
revision appends an explanatory checkpoint without resetting status or erasing
historical results. When acceptance already has stable IDs, a changed condition
must revise those identities explicitly.

### Recovering partial publication

Use `plan_inspect` with `ownerId` and publication `id` to inspect saved IDs,
pending correlations, source revisions, durable receipts, and sources whose
receipt has not yet been reconciled. Use `plan_resume` to continue.

The failure boundaries are explicit: the manifest can exist before any child;
a child can exist before its receipt is copied into the manifest; and all
children can exist before the final manifest state is recorded. Recovery uses
the authoritative request journal to distinguish those cases. It does not infer
success from a coincidentally matching filename.

Stored dependency order must match the complete canonical order of the accepted
plan. Each receipt must match its exact step, target, stable request identity,
base checksum and payload fingerprint. An unrelated receipt or a missing step
produces a source conflict instead of false publication success.

A child edited after publication is reported as `changed-after-publication` and
is left intact. A successfully published child later deleted or rendered
unreadable is reported as `unresolved`; recovery does not silently recreate it.
The manifest is a historical publication record, while the current source report
can show that reconciliation is needed.

## Cross-artifact audit

`plan_audit` reads a bounded work inventory and returns findings with their
canonical `repairOwner` and field. It checks required criteria with no observed
implementing task, outcomes without declared ownership/intent, undeclared or
missing dependencies, observed dependency cycles, duplicate live `outcomeKey`
owners, and unresolved typed specification references.

Multiple tasks may legitimately implement one criterion. The duplicate-owner
check uses an explicit canonical outcome key rather than assuming two links or
similar titles are duplicates. Missing work outside a truncated inventory is
reported as indeterminate rather than absent.

Caller-authored `candidateContradictions` receive category
`candidate-semantic`. Graph/identity checks receive category `structural`.
Semantic candidates remain hypotheses needing review. Neither category proves
implementation acceptance, and the audit never invents graph edges from prose
or wikilinks.

## Scoped changes and freshness review

`change_preview` validates a proposed list of exact target snapshots against
their base checksums. It computes bounded impact from declared object relations,
typed work references, criterion-scoped observations, and promoted findings
whose discovery owner references the changed intent. It includes source
diagnostics and explicitly reports `exhaustive: false` and `snapshot: false`.

`depth` bounds each declared graph traversal. `maxScan` bounds the work and
memory inventory pages and the affected-object inventory (also capped at 500).
A proposal has at most one hundred unique target objects. Graph traversal has
its existing edge/finding limits. Missing optional relation capability is an
explicit diagnostic, including in strict read-only hosts; it is not silently
replaced with a claim of complete impact.

`change_propose` stores the reviewable snapshots, rationale, base checksums and
impact in the owning work item. Its target list cannot replace that owner,
because doing so would destroy its recovery manifest. Accepted guidance remains
unchanged until `change_apply` is called within the existing authorization.

`change_apply` executes the explicit target order through per-target receipts.
It reports partial writes and pending targets when interrupted. Resume by
calling it again with the same owner and proposal ID. It never rolls back
successful files globally. A source edited after capture produces a checksum
conflict and remains intact. Lifecycle changes occur only when explicitly
present in the captured target snapshot; impact analysis does not add them.

Apply revalidates target uniqueness, recovery-owner exclusion, and the mandatory
captured checksum for every revision. Stored receipt associations must match
their exact immutable proposal and target. A proposal edited after a partial
apply cannot silently substitute a new target under the original outer request.

`change_reject` leaves target sources unchanged when publication has not
started. A started or partially applied proposal cannot be rejected as if no
changes occurred; inspect and reconcile its receipts, then make any reversal
an explicit new scoped proposal.

### Review queue and outcomes

`change_review_queue` returns candidate IDs, reasons and source checksums for:

- Proposed impact and source revisions changed since capture.
- Retired or superseded intent and explicitly dependent work.
- Criterion-scoped observations needing reassessment.
- Declared memory-to-memory dependencies and contradictions.
- Memory supersession inconsistencies and elapsed `reviewAfter` dates.

The queue combines scoped change impact with a separately bounded memory
maintenance scan. It exposes incomplete source coverage and result truncation.
Work and observation candidates include references to downstream criteria already
found by the bounded impact traversal. `capturedImpact` reports that traversal's
time and bounds; `CAPTURED_IMPACT_INCOMPLETE` preserves its incomplete/truncated
status. A later queue with a larger scan limit does not rerun the captured graph.
The separate memory-relation inventory retains its own completeness,
continuation, issues and diagnostics in `memoryScan.relationScan`; uncertainty
in either inventory makes overall coverage incomplete.
`asOf` can supply a reproducible calendar date; omitted dates use server UTC.
No signal automatically makes memory false, retires it, approves an ADR,
cancels work, or erases passing or failing evidence.

`change_review_record` appends a review with a stable review ID, observed
candidate ID, canonical target, exact `sourceChecksum`, outcome, and note.
Outcomes are `confirmed`, `revise`, `dismissed`, or `deferred`. Supply the queue's
`asOf` and `maxScan` when reproducing a non-default candidate set. Historical
reviews remain in the owner. A review only appears against its matching current
candidate revision; an old review cannot silently approve a changed source.

## Verification evidence

Focused tests cover the public schemas and real source-backed operations:

| Test file | Material behavior exercised |
| --- | --- |
| [workflow-discovery.test.ts](../test/workflow-discovery.test.ts) | Interview recovery, immutable revisions, visible contradictions, uncertain options, source-backed promotion, apply-time lifecycle/provenance checks on edited proposals, and exact-CAS recovery after target publication before owner receipt |
| [workflow-plans.test.ts](../test/workflow-plans.test.ts) | MCP transport, invalid preview without writes, all twelve write boundaries of a five-task publication, restart with the derived index removed, exact dependency recovery, independent parent gate, existing-task history, changed/deleted source reconciliation, claim reassignment, outer identity conflicts, exact-CAS resume, malformed order/receipt rejection, and structural/semantic audit separation |
| [workflow-changes.test.ts](../test/workflow-changes.test.ts) | Criterion/evidence impact, both bounded memory inventories, all six write boundaries of a two-object supersession, memory freshness without automatic retirement, unchanged targets after rejection, missing/stale-base conflicts, concurrent owner edits, exact-CAS recovery, and historical evidence preservation |

Failure injection occurs immediately after a successful publication write to
exercise the next recovery boundary. The generic mutation tests separately
exercise source-journal preparation/publication/receipt recovery. These tests
demonstrate supported writer behavior; they do not claim coordination with
arbitrary filesystem editors or an atomic multi-file snapshot.
