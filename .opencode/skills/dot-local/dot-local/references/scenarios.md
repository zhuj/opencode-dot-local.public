# Workflow scenarios

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](../SKILL.md#load-only-the-reference-needed) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

These recipes use documented capabilities. Real tool payloads follow the
connected schema. IDs and illustrative topics below are not existing records.

## Scenario matrix

| ID and trigger | Read and reason | Persist or report |
| --- | --- | --- |
| S01 — “Continue this task” with a known ID | Resume the owner; inspect blockers, dependencies, next action and verification gaps; recall relevant topics | Checkpoint material new work in the same owner; a read-only resume does not activate paused work |
| S02 — “What were we working on?” | Review a small source page; follow continuation even after an empty filtered page; distinguish diagnostic sources | Report known work and completeness; do not create a replacement task from incomplete discovery |
| S03 — Resume an interrupted interview | Read the full body for answered questions, assumptions and alternatives; resume summary may omit them | Ask the next material unresolved question; merge new answers into the existing body with a reason |
| S04 — Investigate feasibility | Recall related lessons and inspect the real constraints; distinguish observation from hypothesis | Keep the question, probe findings, uncertainty and recommendation in lightweight work; no mandatory full spec hierarchy |
| S05 — Plan a bounded change | Reuse the existing requirement and concise acceptance check | Use inline steps/one work owner as selected; avoid a phase tree with no independent outcomes |
| S06 — Brainstorm a substantial design | Recover goals, examples, prior decisions and viable alternatives | Save material interview context; record significant candidates in ADRs as proposed until actually accepted |
| S07 — Move from accepted design to tasks | Read the exact baseline and canonical decomposition | Render one selected backend; each task owns its contract; link origin/spec/ADRs; execution remains pending |
| S08 — Plan a multi-task phase | Inspect independent deliverables, dependency outputs and phase integration criteria | Use a parent only for a real phase outcome; link child reports and a required final acceptance task without duplicating live checklists |
| S09 — Delegate independent work | Inspect task contracts, shared interfaces, writer boundaries and readiness findings | Give task-local briefs and actual IDs; use advertised ready/claim workflows for supported writers; preserve limits for older hosts and filesystem edits |
| S10 — Hit a blocker or failed check | Read the actual result and affected scope; separate external waiting from an internal blocker | Record failed/not-run honestly, name blockers/owners where known, preserve evidence and a concrete recovery action |
| S11 — Revise an accepted requirement | Read the canonical requirement, its prior rationale and bounded impact graph | Update the owner with provenance; reconcile affected task contracts; flag relevant historical evidence for reassessment |
| S12 — Find conflicting memories | Compare scope, provenance, applicability, lifecycle and supporting sources | Preserve uncertainty; revise the true owner or deliberate supersession; timestamps alone do not decide truth |
| S13 — Finish and retain a lesson | Inspect actual acceptance and applicable evidence | Close only the satisfied scope; separately distill supported reusable knowledge; do not copy the task log |
| S14 — Tools or embeddings are unavailable | Use advertised fulltext fallback or authorized source reads; inspect validation limits | Report authored-but-unvalidated/incomplete context where applicable; do not silently initialize, repair or switch backend |
| S15 — Another author changed the record | Read current source and the conflicting revision; determine the intended delta | Reconcile, preserve unrelated history and inspect the receipt; checksum enforcement is configurable |
| S16 — “Show current progress” | Read selected owners and assess task/verification/review state separately | Render `checklist-conventions` markers and completeness; `completed` alone never becomes `[x]` |
| S17 — “Which tests cover this criterion?” | Traverse incoming `justifies` edges, then inspect returned tests and evidence | Report recorded coverage separately from execution/acceptance, with bounds and diagnostics |
| S18 — Existing work lives in another tracker | Read that owner and relevant dot-local knowledge if useful | Continue the selected tracker; no implicit copy, migration, cutover or dual-write |

## Interrupted interview walkthrough

Suppose resume returns five recent checkpoints but the work body holds the
earlier answers about offline behavior and cancellation. Read `work_item_get`
before asking those questions again. Fetch relevant memory with short separate
topic queries instead of a paragraph-shaped AND query. Check whether new code
or requirements changed the applicability of earlier answers.

After a material answer, retain the prior body, update only the intended section,
and send `progress_update` with the current checksum, replacement body,
`checkpoint.note` explaining the change, and the next action. Do not create a
new memory for each answer. Promote a reusable conclusion only when justified.

## Discovery to plan walkthrough

Suppose a selected design requires resumable imports with no duplicate records.
Keep the accepted behavior in its existing spec or canonical scenario/criteria.
Keep the ADR only for a significant architecture choice. The planner decomposes
the work into independently verifiable delivery slices and necessary integration
review; dot-local does not invent an alternative decomposition.

Create each real work owner using returned IDs. Use work-to-work dependencies
for execution ordering; cite criterion and ADR paths in the bodies. If the first
two creations succeed and the third fails, retain those receipts and inspect
existing work before resuming. Do not replay the whole batch blindly.

Finish planning by reviewing coverage, dependencies, interface contracts and
verification methods. Mark a planning-only deliverable complete if its own
checks passed, leaving the implementation tasks planned.

## Changed requirement walkthrough

Suppose a limit changes from 10 to 20 after the owner explicitly changes the
requirement. Revise the existing criterion; preserve why and when the old limit
was superseded. Traverse affected recorded relations within explicit bounds and
inspect task body references where typed work links do not exist.

Yesterday's test result remains historical. Record that the changed boundary
needs relevant rechecking; neither a new checkpoint nor edited expected output
establishes a pass. Update only affected tasks/decisions within actual scope.

## Memory reconciliation walkthrough

Suppose one memory says an index can be rebuilt offline, while another says a
model download is needed. Inspect their environment, cached-model assumptions
and evidence. They may both apply under different conditions. Prefer explicit
scope correction to an unsupported “newest wins” decision.

If one genuinely supersedes the other, update the intended memory relation and
the older lifecycle deliberately using current checksums. The current tools do
not make that pair transactional or update both lifecycles automatically.
Inspect both receipts and retain a repairable partial-outcome note if needed.

## Completion walkthrough

Suppose implementation is finished but checks are not run. Preserve that actual
state and use `[r]` for an item awaiting verification rather than claiming done
and verified. If a relevant check fails, track the remediation with its real
active/blocked state. If checks pass but a required acceptance review remains,
report both facts without treating the pass as that review.

When the represented outcome and its applicable checks are satisfied, `[x]` is
appropriate. A parent phase still needs its own integration/acceptance evidence.
A reusable lesson can be recorded separately with its supporting work/result
reference and limitations; completion never activates memory automatically.
