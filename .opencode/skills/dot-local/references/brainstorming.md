# Brainstorming, interviews and scenarios

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](../SKILL.md#load-only-the-reference-needed) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

## Contents

- [Recover before questioning](#recover-before-questioning)
- [Scale the record](#scale-the-record)
- [Capture the interview in one work body](#capture-the-interview-in-one-work-body)
- [Refine behavior with examples](#refine-behavior-with-examples)
- [Record decisions and promote deliberately](#record-decisions-and-promote-deliberately)
- [Handoff to planning](#handoff-to-planning)

Use this recipe with the selected brainstorming workflow. dot-local recovers
and preserves its context; the workflow still owns inquiry and design choices.

## Recover before questioning

When advertised, read `discovery_resume({ ownerId })` for current structured
questions, answers, preserved revisions and contradictions. Use
`discovery_capture` for material entry revisions; the full body can still hold
older or more detailed context. [Backend workflows](../SKILL.md#load-only-the-reference-needed) describes
provenance labels, stable identities and deliberate promotion.

Resume the owning work item and read its body when prior answers/options matter.
Recall a few relevant memories, then inspect applicable specs, scenarios,
decisions, contracts and source. Check applicability and currency. Do not reopen
an answered question or settled decision merely because it is absent from the
latest five checkpoints.

For project scope, recover the applicable `prr` records and their explicit
questions before repeating an interview. Follow [project requirements](../SKILL.md#load-only-the-reference-needed)
to distinguish agreed requirements, candidate changes and unsupported assumptions.
Promote a distilled outcome to a proposed PRR only when that is the selected
canonical owner; preserve the original discovery revisions and provenance.

Distinguish what the user supplied, what inspection established, what the agent
proposes and what remains uncertain. Reuse the accepted goal and constraints.
Ask the next question only when its answer changes scope, design or acceptance.
Use a stated reasonable assumption for a routine choice the agent can own.

## Scale the record

| Work shape | Durable content |
| --- | --- |
| Feasibility spike | Learning question, probe scope, observations, uncertainty, recommendation and review checkpoint |
| Bounded existing-flow change | Goal, affected behavior, constraints, concise options if meaningful, acceptance and next action |
| Architectural/substantial change | Goals/non-goals, drivers, viable alternatives, scenario examples, decisions, risks, accepted baseline and handoff |

Use the selected `discovery`'s brainstorming reference skill's applicable review process. Missing a
calendar deadline is not automatically a blocker. Record proposed metrics and
dates as proposals, and use an agreed learning/review checkpoint where that is
the actual timing contract. `smart-goals` can help if available; do not invent a
mandatory extra tracker or measurements.

## Capture the interview in one work body

Use only the sections that carry useful context:

```markdown
## Goal and success

Observable outcome; accepted target or explicitly proposed assumption.

## Scope and constraints

In scope, excluded scope, constraints and their sources.

## Confirmed answers

Question ID; answer; who/what supplied it; applicability; known date/context.

## Open questions and assumptions

Question/assumption ID; why it matters; current uncertainty; next resolution step.

## Options and tradeoffs

Viable option; benefits/costs; constraints; proposed or selected; rationale.

## Scenarios and decision references

Actual source IDs/paths, with candidate versus accepted status stated precisely.

## Handoff

Exact baseline, accepted scope, unresolved limits and concrete next action.
```

Question IDs in prose are local interview anchors, not a new dot-local object
type. The optional discovery history also lives on the existing work owner.
Preserve prior answers when they change; explain what superseded them.
Batch material answers into a checkpoint. `progress_update.body` replaces the
whole body: retrieve and retain earlier content and provide `checkpoint.note`.

## Refine behavior with examples

Separate the actor's desired outcome, governing rules, concrete examples and
open questions. For each meaningful behavior, consider the successful case and
relevant boundary/failure/cancellation cases. Avoid creating ceremonial objects
for every sentence or forcing Gherkin on a simple prose requirement.

Use existing `scenario` and `scenario_acceptance_criteria` objects when they are
the selected requirement owners. Put Given/When/Then examples in their bodies
when useful; no new `example` or `question` API is assumed. Preserve normative
strength and qualifiers when translating requirements into criteria.

Illustrative behavior: an interrupted local import resumes without duplicating
previously committed entries. A scenario body can state the initial interrupted
state, the resume action and the observable result. Criteria can distinguish
duplicate prevention, incomplete-entry recovery and visible error reporting.
Unresolved crash semantics remain questions until decided; an attractive example
does not approve the contract.

## Record decisions and promote deliberately

Keep significant architecture choices in the canonical ADR with drivers,
alternatives, rationale, consequences and confirmation approach. Link the real
scenario IDs using supported ADR relations. Keep minor local choices in the work
body unless they warrant an independent decision record.

Use accepted status only for actual accepted decisions. Do not turn “consider
SQLite” into “SQLite is approved.” A reusable discovery may become a scoped
memory, usually draft until its support and activation are justified; the
interview transcript itself remains outside memory.

## Handoff to planning

Pass the goal, exact accepted spec/decision revisions, relevant scenarios and
criteria, constraints, unresolved questions, and origin work ID to the canonical
planner. Reuse any existing accepted decomposition. Keep work-to-intent links in
the body until the live schema advertises typed links.

Close a brainstorming-only owner when its own acceptance criteria are met.
Leave planned implementation pending. If the same broader work owner spans
discovery and implementation, checkpoint the phase change without closing that
broader outcome prematurely.
