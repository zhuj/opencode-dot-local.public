---
name: safe-planning
description: Plan, facilitate, execute, and review Core SAFe work at team, Agile Release Train, and Solution Train scope. Use for PI Planning, iteration planning, backlog decomposition, PI objectives, capacity forecasts, dependencies, ROAM risks, ART Sync, System Demos, Inspect and Adapt, distributed planning, or recovery of an overloaded or slipping plan.
metadata:
  cross-skill-refs/optional: "safe-ai-native"
---

# SAFe planning and delivery

Turn a business purpose into a feasible, inspectable plan, then keep it useful as evidence changes.
Use this skill for Core SAFe delivery. It is independently usable; no sibling skill is required.

## Establish the frame

1. Identify the requested artifact, decision, audience, product, and planning horizon.
2. Identify whether the organization uses Core SAFe, a historical SAFe configuration, or AI-Native SAFe.
3. Capture available dates, teams, dependencies, operational load, and current commitments.
4. Separate supplied facts, assumptions, unresolved decisions, and proposals.
5. Produce useful drafts with explicit assumptions; ask only for information that blocks a material decision.

Use the smallest coordination scope that fits the work.
An iteration plan, an ART plan, and an integrated solution plan answer different questions.

## Dated vocabulary guard

Verified against public official guidance on 2026-11-27:

- Core SAFe and AI-Native SAFe coexist. Never silently blend their events.
- In current Core guidance, PI means Planning Interval.
- A Core PI commonly spans 8–12 weeks; its iteration pattern is contextual.
- Core PI Planning commonly takes two days and is facilitated by the RTE.
- Current ART Sync combines PO Sync and Coach Sync.
- System Demo shows integrated ART evidence; Iteration Review is team-scoped.
- AI-Native PI Outcome Planning and Sense and Respond belong to a distinct model.

These are public-source facts, not a claim that all authenticated training was accessed.
See [source register](references/sources.md), especially P01–P08 and P22.
If asked for AI-Native planning, optionally use the separately installed skill `safe-ai-native`.
If unavailable, use the official AI-Native sources in P22, state the access limits, and avoid inventing event rules.

## Route the task

| Need | Read |
| --- | --- |
| Prepare a PI, facilitate planning, recover an infeasible plan | [PI preparation and facilitation](references/pi-facilitation.md) |
| Split epics, capabilities, features, stories, and enablers | [Backlog and acceptance](references/backlog-and-acceptance.md) |
| Write objectives, expose uncertainty, manage dependencies and ROAM | [Objectives, risks, and dependencies](references/objectives-risks-dependencies.md) |
| Run iterations, ART Sync, demonstrations, and improvement | [Execution and feedback](references/execution-and-feedback.md) |
| Coordinate multiple ARTs, suppliers, distributed participants, or mixed cadences | [Coordination scenarios](references/coordination-scenarios.md) |
| Forecast capacity, interpret flow, or review predictability | [Capacity and measurement](references/capacity-and-measurement.md) |
| Verify a term, date, official practice, or access limit | [Source register](references/sources.md) |

Read only the references relevant to the task.
Templates are original working aids, not official Scaled Agile forms:

- [PI planning brief](assets/pi-planning-brief.md)
- [Objective and uncertainty record](assets/objective-and-uncertainty.md)
- [Integrated execution review](assets/integrated-execution-review.md)
- [Feature and story record](assets/feature-and-story.md)

## Build the planning contract

State these fields before detailed scheduling:

| Field | Required content |
| --- | --- |
| Purpose | Customer/business change the plan supports |
| Boundary | Product, ARTs/teams, interfaces, and excluded work |
| Time | Dates, time zones, cadence, fixed milestones, forecast horizons |
| Evidence | What will demonstrate progress and what will demonstrate value |
| Capacity | Available people/skills, operational demand, leave, learning, constraints |
| Authority | Who prioritizes, who accepts evidence, who resolves cross-team trade-offs |
| Uncertainty | Assumptions, external dependencies, experiments, risk treatment |
| Adaptation | Review points and conditions that trigger replanning |

Treat this table as an authoring contract for the artifact, not a new mandatory SAFe ceremony.
Ground roles and scale in P03, P09–P12, P18, and P20.

## Produce the plan

1. Translate intent into observable objectives and explicit acceptance evidence.
2. Choose the next valuable slices; expose enabling and nonfunctional work.
3. Compare demand with capacity in each team's own units.
4. Resolve critical dependencies by sequencing, decoupling, or changing scope.
5. Show remaining uncertainty and capacity consumed by uncommitted work.
6. Let teams and accountable stakeholders review feasibility and confidence.
7. Publish the plan with owners, review dates, and change rules.

If the requested plan cannot fit, present concrete alternatives with their effects:
reduce scope, change the milestone, remove a dependency, or secure a specific scarce capability.
Do not manufacture feasibility through optimistic estimates.

## Execute and adapt

Use integrated evidence to learn whether objectives remain attainable.
Make a change when evidence warrants it; record its effect on outcomes, capacity, and dependencies.
Separate an approved plan change from an unexplained miss.
Keep stakeholders involved in material trade-offs.

Reserve capacity for improvement and learning.
An IP iteration is not a standing promise to finish everything that overflowed.
Do not postpone quality, integration, or required evidence until the PI ends.

For a blocked dependency, identify provider, consumer, interface, needed-by date,
acceptance signal, fallback, and escalation owner.
For an action item, record one status, an owner, and the next review date.
Use `[ ]` for pending and `[x]` only for completed and verified work in simple Markdown checklists.
Keep unfamiliar status schemes explicit.

## Review quality

Check the artifact for these failure modes:

- A feature list is labeled as an outcome plan.
- Every team is booked to theoretical maximum capacity.
- Uncommitted objectives are treated as free or optional work.
- The IP iteration hides routine planned overflow.
- Story-point totals compare teams or evaluate individuals.
- The ART board omits integration and external dependencies.
- Risks are named without a treatment, owner, or review point.
- A System Demo consists only of disconnected team demonstrations.
- A supplier promise is represented as a confirmed internal commitment.
- A numeric score is used as a substitute for an accountable decision.
- Every story is forced into a portfolio epic.
- Detailed task assignment prevents teams from adapting their work.
- Historical terminology is presented as the verified current framework.

When reviewing an existing plan, preserve its valid content.
Report concrete defects with evidence and a suggested correction.

## Output contract

Return the artifact first, followed by:

1. Decisions made and their rationale.
2. Assumptions and unresolved decisions that materially affect feasibility.
3. Capacity and dependency consequences.
4. Evidence and review points.
5. Relevant sources and their access limits.

For a short request, return a compact artifact and only material caveats.
For a workshop, include preparation, participants, sequence, decisions, outputs, and follow-up.
For an audit, distinguish official public guidance from the practical judgment used in the review.

## Authority and sourcing

The references contain two kinds of material:
**official anchors**, summarized briefly from cited primary sources, and
**practical synthesis**, original procedures and examples for applying those concepts.
Do not present the synthesis as required certification wording.
Dates and the organization’s declared operating model take precedence over old diagrams.
Recheck source guidance when a current edition or exact official calculation matters.
