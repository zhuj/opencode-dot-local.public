# Continuous Session Capture

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](file-adapters.md) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [Scope And Permission](#scope-and-permission)
- [The Checkpoint Loop](#the-checkpoint-loop)
- [Extraction Targets](#extraction-targets)
- [Status And Evidence Discipline](#status-and-evidence-discipline)
- [Examples](#examples)

Keep the graph aligned with material session outcomes as they happen. Capture
durable knowledge from the conversation available to you, user/agent interviews,
inspected source, and actual verification results. This is a checkpoint workflow
while the skill is active, not an autonomous transcript monitor or runtime job.

## Scope And Permission

Use this workflow when project knowledge capture is authorized, including a
standing request to keep dot-local current. Do not ask again for each routine
in-scope create/update. Read-only, no-write and restricted scopes override
that default. Respect session capture controls before extraction or delegation;
never retain or forward excluded content, even as a pending proposal.
Saving knowledge never authorizes implementation, tests, deployment, deletion,
source repair, resync, materialization writes, or changing an owner's decision.
Do not capture secrets, credentials, private interview details, or raw chat logs.

## The Checkpoint Loop

Run after a material interview answer or requirement change, a decision outcome,
an implementation/verification milestone, before handoff/compaction when
possible, and before the final response. Batch related changes rather than
writing after every sentence or postponing everything until session end.

1. **Extract the delta.** Identify new requirements, rationale, owner decisions,
   changed guarantees, implementation mappings, evidence, reviews, and explicit
   status changes since the last reconciled checkpoint. Separate direct user
   intent, observations, agent recommendations, hypotheses, and unknowns.
2. **Find the owner.** Reuse known IDs. For reusable findings use `memory_recall`;
   for work use the selected tracker's resume/review tools. For native intent
   follow [Structree routing](../SKILL.md#structree-project-intent). If indexed
   reads are allowed, search narrowly and verify candidates at source. A capped
   empty search is not proof of absence; use narrower terms or complete relevant
   pagination when a duplicate/coverage claim depends on it. Do not enumerate
   the whole vault at every checkpoint.
3. **Choose the object.** Map intent to the existing type and relation contract;
   use the table below. One conceptual owner is better than a new object for
   every turn. Do not create placeholder objects merely to complete the graph.
4. **Reconcile status and provenance.** Apply only justified status changes.
   Preserve prior rationale/history, stable IDs, and known limitations. Cite a
   real source when available; otherwise record a concise attributed statement
   in the body with known date/context, not an invented path or approval.
5. **Persist through the selected owner.** Use `memory_remember/revise` for
   structured knowledge and `progress_plan/update` for structured work. For
   native intent follow the authorized publication workflow, not a parallel
   per-type write. Preserve all metadata, immutable fields, body,
   unrelated relations, and earlier evidence/reviews. On checksum conflict,
   reread and reconcile; never force overwrite. Compact tools supply mechanical
   timestamps; full-object and focused-field writes need actual caller timestamps.
6. **Reconcile the receipt.** Confirm the response names the intended object and
   revision, and report tool errors/partial success rather than claiming all
   changes saved. For changed relations use `objects_relations` to inspect
   relevant defects/impact. Verify saved intent against the current source.
   A recorded relation is not proof of implementation.
7. **Close the checkpoint.** Briefly report materially changed IDs/statuses,
   verification limits, and any unsaved candidates. When nothing durable changed,
   make no write and do not create a review just to log that the skill ran.

## Extraction Targets

| Session outcome | Object or field |
| --- | --- |
| New or changed project obligation, decision, design, investigation or test definition | [Structree project intent](../SKILL.md#structree-project-intent): choose the holder by the question answered, compare the baseline, then use the guarded workflow. |
| Inspected implementation/test/doc attachment | Top-level `fileBindings` for current files, not historical citations. |
| Supporting source, documented owner decision, or actual test-result artifact | Top-level `evidences`, with a real project-relative source path. |
| A completed scoped review | Top-level `reviews`, with limitations and known revision/working-tree state. |
| Reusable verified finding, lesson or scoped guidance | Memory intent tools; preserve evidence, confidence and lifecycle explicitly. |
| Task activity, retries, blockers, or temporary hypotheses | The existing progress owner; use dot-local progress when selected, without duplicating local/external tracking. |

## Status And Evidence Discipline

Decision statuses are only `proposed`, `accepted`, `rejected`, `superseded`, and
`withdrawn`. A suggestion is not accepted because an agent prefers it. An
interview answer can clarify a requirement without approving a whole plan.
Record concrete alternatives as proposed only when worth retaining. Preserve
the owner's exact acceptance/cancellation scope; ask when ambiguity materially
changes it. Do not change a previous status merely because new work started.

Memory and work items have their own lifecycles; follow
[agent workflows](agent-workflows.md), not ADR decision statuses.
PRRs use `requirements.status` for agreement. There is no universal intent
status. Follow an existing verified tag convention or describe state in the body.
Distinguish requested, planned,
implemented, inspected, tested, and verified. Do not infer completion from an
agent summary or coverage link. A passing run applies only to its actual
revision, selector, environment, and limitations; stale historical results stay
historical. A failed/not-run check does not invalidate unrelated evidence, but
cannot support a current pass claim.

Evidence/review arrays are replacements, not append operations. Read and retain
earlier entries; update an existing entry only to correct its same observation,
not to erase an earlier result with a later one. Use new stable entry IDs for
distinct observations. If no durable result file exists, record the exact known
command, outcome, scope, and limitations in the body or an authorized progress
record. Do not invent an evidence artifact or use review time as execution time.

Metadata is general-purpose JSON. Do not reserve its keys, infer statuses or
attachments from them, or automatically promote legacy values into structured
fields. Confirm the connected definitions/tools before writing: an older server
may not yet support the top-level fields or `objects_fields_get/update`. Report
that mismatch rather than falling back to the old metadata interpretation.

Maintain typed relations and body wikilinks deliberately. Extracting meaning
from conversation does not authorize the canceled automatic wikilink-to-relation
feature: never scan body links to derive/add/prune frontmatter references.

## Examples

- **“Consider SQLite, but do not implement it yet.”** Find the relevant ADR;
  record a worthwhile candidate as proposed, preserving that implementation is
  unapproved. Do not mark it accepted or implemented.
- **“Yes, accept option B; cancel A.”** Update the actual decisions and rationale
  according to whether A was rejected, withdrawn, or displaced by B. Do not
  choose between those meanings if the distinction is unresolved.
- **“Tests passed yesterday; we changed the parser today.”** Preserve yesterday's
  result as historical. Record today's changed implementation mapping; do not
  claim the new parser passed without a relevant run.
- **“This interview changes the limit from 10 to 20.”** Compare with the accepted
  baseline before revising the existing
  scenario/criterion and identify affected tests/contracts. Record the owner's
  changed requirement, not a fabricated test result or duplicate criterion.
- **Read-only interview.** Report requested proposals as unsaved only within
  scope. Do not trigger automatic saving or widen permission.
