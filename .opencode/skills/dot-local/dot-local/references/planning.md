# Planning and task handoffs

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](../SKILL.md#load-only-the-reference-needed) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [Inputs and decomposition](#inputs-and-decomposition)
- [Render into dot-local](#render-into-dot-local)
- [One task's contract](#one-tasks-contract)
- [Parent/phase contract](#parentphase-contract)
- [Review readiness](#review-readiness)
- [Delegate and resume](#delegate-and-resume)
- [Revise a plan](#revise-a-plan)

## Inputs and decomposition

Read the accepted scope, requirement baseline and relevant source before
rendering a plan. Use `planning`'s task-breakdown reference as the single decomposition
owner. Preserve its vertical slices, dependencies, task boundaries and acceptance
criteria; do not generate a competing graph while changing the storage adapter.

When project requirements use `prr`, follow [project requirements](../SKILL.md#load-only-the-reference-needed).
Select the applicable accepted scope, retain its source checksum and local
requirement IDs, and attach an explicit PRR intent reference. Link canonical
criteria separately for scoped verification. Keep a newly proposed requirement
change visible instead of silently treating it as accepted plan scope.

Use [workflow integration](../SKILL.md#load-only-the-reference-needed) to select exactly one backend
and artifact contract. A version identifier matters only when the chosen
contract needs it. Use the established identifier; do not fabricate one or
require a versioned hierarchy for every small task.

## Render into dot-local

When the workflow capabilities are advertised, use `plan_preview` and
`plan_publish` for an accepted multi-task decomposition; recover through
`plan_inspect`/`plan_resume`. Stable task/correlation IDs and per-step receipts
prevent duplicate publication. See [backend workflows](../SKILL.md#load-only-the-reference-needed).
The compact recipe below remains useful for one item or an older host.

`plan_preview` and `plan_publish` reject plans whose owner or any plan task is
a queued task: the preview reports `TASK_QUEUED_PLAN_UNSUPPORTED`, and
`plan_publish` refuses with `PLAN_INVALID` before writing any manifest or
children. Revise queued tasks through the task tools instead.

For one coherent task, use one work item. Create a parent/phase only when it has
an independent outcome, integration criterion or review gate. Create child work
items for independently assignable and resumable deliverables.

Use `progress_plan` for the minimal outcome/acceptance contract. Where supported,
use `parentId` and `dependencies` with actual returned work IDs. Create needed
parents/dependencies before their dependents, or attach relations afterwards
through advertised updates. Do not invent future IDs, reuse scenario IDs as work
dependencies or assume a multi-object transaction.

Then read the current body/checksum and add the detailed contract through
`progress_update` with `body` and an explicit `checkpoint.note`. Preserve omitted
fields and earlier history. Inspect each receipt. If a batch partially fails,
retain successful IDs and reconcile the remaining tasks before retrying.

## One task's contract

Keep the task's detailed contract in its owner, or link an already canonical
external contract. Use the selected `planning`'s writing-plans reference level of detail:

```markdown
## Outcome and baseline

Observable deliverable; exact requirement/spec revision; origin work ID.

## Constraints and scope

Applicable global constraints; exclusions; actual scope authorization.

## Inputs, dependencies and outputs

Real dependency work IDs; required artifacts/interfaces; what this task provides.

## Files and interfaces

Inspected repository paths; public/key signatures; ownership boundaries.

## Acceptance and verification

Criterion IDs/anchors; checks and expected outcomes; evidence to retain.

## Planned steps

Dependency-ordered actions with checkable results and relevant rationale.

## Report

Actual changes; check outcomes; revision/environment; acceptance mapping;
remaining gaps; next action. Leave execution unperformed while planning.
```

For the supplied detailed writing-plans contract, preserve concrete signatures,
behavioral constraints, spec references and executable test definitions in the
plan where the inspected repository supports them. Keep production bodies as
planning skeletons. Comments explain constraints, decisions and non-obvious
behavior; do not narrate each implementation step.

An expected failing test in a plan is not an observed failing run. A planner
does not create passing verification by writing tests. If essential repository
facts are missing, identify the unresolved planning input and do useful remaining
planning; never invent a path, command, signature or claimed check result.

## Parent/phase contract

Keep an ordered index of task IDs, dependency outputs and the parent's own
integration/acceptance criteria. Link children and their reports instead of
copying their live checklists. Child completion does not establish parent
acceptance, and parent completion does not update children automatically.

Preserve the supplied versioned workflow's final implemented-phase acceptance
task when that workflow is selected. It depends on the actual phase deliverables
and reviews their artifacts and evidence against the accepted baseline. A plan
review checks readiness; this later review checks delivered behavior. Use
[separate review prompts](../SKILL.md#load-only-the-reference-needed).

## Review readiness

Check every assigned requirement against its task owner; every task against an
outcome; each dependency against a real provider; and every acceptance criterion
against a meaningful verification method. Inspect interface/name consistency,
material failure cases, unresolved questions and required review gates.

Use `plan_audit`, typed `intentRefs` and `progress_traceability` where advertised;
work dependencies alone do not express requirement coverage. On older hosts,
inspect actual body links/contracts and available graph diagnostics. Qualify
incomplete scans. A clean structural report cannot establish semantic consistency
or implemented behavior by itself.

Leave implementation work `planned` after successful plan review. A separate
planning-only record can complete when its own deliverable is verified. A task
that already includes execution remains pending for that outcome.

## Delegate and resume

Give the executor the actual work ID, acceptance contract, scope/constraints,
relevant spec/ADR/criterion references, dependency outputs, necessary memories,
allowed write boundaries and concrete next action. Include what is unknown and
which checks remain required. Use the available host's delegation tool.

Coordinate shared records and files. When advertised, use `progress_ready` and
the claim/renew/release workflow to coordinate supported writers, preserving the
current token and fence. An authored owner alone does not prevent races; older
hosts and independent filesystem editors do not gain claim guarantees. Parallelize
independent slices after shared contracts and writer ownership are settled. Return
outcomes, evidence, blockers and the next action to the same owner. Do not trust an
agent's “done” summary in place of required verification.

Use `context_bundle` or the `session_context.maxBytes` option for an advertised
whole-tool-result byte budget. Legacy `session_context` has only component bounds
and may omit earlier body content. Follow omission/source references and select
required task/spec sections. No transactional cross-object snapshot is implied.

## Revise a plan

Revise the canonical owner of a changed requirement or decision first, within
the actual requested scope. Record why and inspect affected tasks/tests/ADRs.
Preserve historic evidence and identify which claims need rechecking. Use
`progress_verification` for declared scope/revision freshness and the scoped
change/review queue tools when advertised. These reports do not execute checks
or infer semantic truth. Update the affected accepted decomposition and its
selected rendering.

Do not overwrite another unfinished plan or silently reinterpret an accepted
requirement. Preserve relevant approvals for unchanged scope. Report a specific
material conflict rather than restarting the entire design process.
