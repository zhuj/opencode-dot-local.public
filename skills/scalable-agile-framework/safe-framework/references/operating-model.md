# Read and manage the operating model

Use the tables as an original cross-scope aid. Role descriptions are summarized from the current discipline and role articles; they do not define line-management reporting. Sources: [F07](sources.md#f07), [F10](sources.md#f10), [F11](sources.md#f11), [F21](sources.md#f21)–[F25](sources.md#f25).

## Contents

- [Responsibilities by scope](#responsibilities-by-scope)
- [Trace work without imposing a false hierarchy](#trace-work-without-imposing-a-false-hierarchy)
- [Manage cadence and evidence](#manage-cadence-and-evidence)
- [Define useful status](#define-useful-status)
- [Distinguish management from coordination](#distinguish-management-from-coordination)

## Responsibilities by scope

| Scope | Content/customer direction | Technical direction | Flow support | Questions to resolve locally |
| --- | --- | --- | --- | --- |
| Team | Product Owner with team and stakeholders | Team with architecture collaboration | Scrum Master/Team Coach | Who prioritizes, accepts work, and resolves impediments? |
| ART | Product Management with Business Owners | System Architect | Release Train Engineer | How do product choices, NFRs, capacity, and dependencies converge? |
| Solution Train | Solution Management | Solution Architect | Solution Train Engineer | Who resolves cross-ART interfaces, suppliers, and integrated evidence? |
| Portfolio | Portfolio Leadership with Epic Owners | Enterprise Architect | VMO/portfolio operations | Who funds, prioritizes, continues, pivots, and stops investments? |

Business Owners connect business/technical fitness and investment intent to delivery. An RTE facilitates effective flow and alignment; do not use that role as a default task assigner for every team member. A VMO needs a defined service and decision support purpose rather than a renamed reporting office.

Use headcount as context, not a compliance test. Official Core guidance describes ARTs commonly around 50–125 people and teams of ten or fewer; product boundaries and capability still require judgment. [F07](sources.md#f07)

## Trace work without imposing a false hierarchy

| Object | Scope/intent | Useful evidence fields |
| --- | --- | --- |
| Strategy/theme | Direction and intended change | Beneficiary, metric, baseline, target, guardrails |
| Epic | Significant investment hypothesis | Expected benefit, MVP/test, owner, budget/time boundary, decision |
| Capability | Larger integrated behavior across ARTs | Acceptance evidence, participating ARTs, integration dependencies |
| Feature | Valuable behavior an ART can deliver within a PI | Benefit, acceptance criteria, NFRs, owner |
| Story | Small team-deliverable behavior/work | Testable acceptance, refinement state, dependencies |
| Enabler | Exploration, architecture, infrastructure, compliance work | Risk/learning/technical outcome, evidence, consuming work |
| NFR | Constraint on solution qualities | Measurement context, threshold, validation method, authority |
| Objective | Intended result for an alignment horizon | Outcome statement, related work, evidence, uncertainty |

Features, capabilities, and stories are bounded by their relevant delivery horizons. An epic may span PIs. Not every story needs a portfolio epic ancestor: local improvement, support, and discovered customer needs also create work. Do not invent meaningless parents to satisfy a tool schema. [F18](sources.md#f18), [F44](sources.md#f44), [F45](sources.md#f45)

Use typed relationships: **contributes to**, **tests hypothesis**, **implements**, **depends on**, **constrained by**, **validated by**, and **supersedes**. Keep relation meaning explicit. A shared feature's outcome should not be counted once per contributing team.

Trace a sample both ways: from an outcome to current work/evidence, and from a work item to its customer, technical, or operational purpose. Missing traceability is an information gap, not proof the work has no value.

## Manage cadence and evidence

Core PI guidance commonly uses an 8–12-week interval. The frequently used development-iterations-plus-IP pattern is guidance, not a universal calendar. Deployment/release can occur within the interval. [F20](sources.md#f20)

| Review/event concern | Decision it should enable | Evidence/output |
| --- | --- | --- |
| Portfolio strategy/investment review | Continue, shift, or stop investment | Outcomes, costs, risk, portfolio WIP |
| Portfolio coordination | Resolve aging decisions and cross-stream issues | Decision log, owners, budget exceptions |
| PI Planning | Align feasible objectives and dependencies | Capacity-aware plan, objectives, risks, board |
| ART Sync | Respond to delivery/content coordination needs | Updated dependency and impediment decisions |
| System Demo | Evaluate integrated behavior and learn | Working increment, acceptance/quality evidence, feedback |
| Inspect and Adapt | Select systemic improvement | Problem analysis and funded improvement work |
| Team iteration events | Plan, inspect, adapt, refine | Iteration goal, current work, tested increment, learning |
| Cross-ART planning/Solution Demo | Align and validate integrated solution | Interface/supplier decisions and system evidence |

This table describes purposes, not an official fixed agenda. Use `dot-local:safe-planning` for detailed Core facilitation. Current ART Sync includes PO Sync and Coach Sync. Use the separate AI-Native event model only after choosing that operating model. [F19](sources.md#f19)

Write an event contract: purpose, owner, participants, cadence/trigger, pre-read, decision authority, outputs, record location, and follow-through. Cancel or combine duplicate status meetings after confirming decision and evidence needs remain covered.

## Define useful status

Avoid percentage-complete reporting without an observable denominator. Report:

- Intended outcome and current evidence, including a lack of evidence.
- Work completed, integrated, released, adopted, and evaluated as separate states.
- Forecast range and assumptions, not unexplained false precision.
- Aging dependencies, decision needed, accountable owner, and needed-by date.
- Quality, operations, and people constraints affecting the plan.
- Change since the previous review and the resulting decision.

For risks, record cause, possible event, impact, signal, treatment, owner, and review date. A risk marked "owned" is not thereby resolved. A dependency needs a provider, consumer, contract, needed-by time, and fallback.

## Distinguish management from coordination

Management creates conditions for effective work: capability development, staffing stability, budget, decision rights, and sustainable capacity. Product responsibilities determine desired value. Architecture responsibilities guide technical coherence. Facilitation supports coordination and learning. These concerns interact, but collapsing them into one universal approver creates a queue.

Escalate conflicts with options: scope change, sequencing, boundary redesign, different technical approach, deliberate risk acceptance, or revised funding/time. Show consequences and name the authority. Avoid quietly transferring overload to overtime or treating low confidence as disobedience.

Treat metrics as a conversation about the system. Inspect context and definitions before comparing periods; do not rank teams with independently estimated points or treat activity output as business value.
