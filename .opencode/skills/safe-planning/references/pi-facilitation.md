# PI preparation and facilitation

## Contents

- Official anchor
- Prepare the decision environment
- Prepare content and capacity
- A practical two-day agenda
- Recover an infeasible plan
- Publish and maintain the result

## Official anchor

Core PI Planning brings an ART and its stakeholders together to align their work. Public guidance describes a usual two-day event, preparation across organizational/content/logistics concerns, and outputs including team objectives and a shared planning board. It explicitly supports remote participation when the people doing the work can plan together. Detailed facilitation content is authenticated. Source: [P02](sources.md#p02).

Everything below is an original facilitation pattern. Adapt timings, sequencing, and artifacts to the organization rather than describing the pattern as an official agenda.

## Prepare the decision environment

Start with the reason this PI matters. Ask what customer problem, business exposure, or opportunity the ART is addressing, and what evidence can change the plan. A list of requests from departments is insufficient context for trade-offs.

Name the people able to make those trade-offs during planning. Product Management handles content priorities, the System Architect handles technical coherence with teams, and the RTE facilitates flow and resolution. Business Owners provide business context and value judgment. Avoid a workshop where everyone present can discuss but nobody can decide. Sources for role boundaries: [P09–P12](sources.md).

For each decision class, record an owner and an escalation route: feature scope, technical approach, external dependency, spending beyond a guardrail, release exposure, and a fixed external milestone. Give teams freedom within these boundaries. A decision map should shorten waiting, not add signatures.

Confirm participants, time zones, accessibility, collaboration spaces, version ownership, and a fallback for outages. Ask remote participants to test access before the event. Preserve dedicated team work time; do not let presentations consume the whole workshop.

## Prepare content and capacity

Bring a coherent candidate set of features and enabling work, enough technical direction to expose constraints, and known nonfunctional requirements. Each candidate needs a user or customer, expected value, useful boundaries, acceptance evidence, and unresolved assumptions. Prioritization should be understandable before detailed allocation begins. Sources: [P13](sources.md#p13), [P14](sources.md#p14).

Do not preassign all stories to every iteration. Refine near-term work enough to support decisions, and keep later detail appropriately uncertain. If a feature is too large for the planning horizon, split the customer journey, deployment audience, operational scope, or learning question. A technical layer alone may be an enabler, but explain the value it enables.

Build a capacity picture per team. Include leave, on-call duty, mandatory learning, planned maintenance, existing work, and scarce skills. Keep estimates in each team's units. Include all planned uncommitted work. Record confidence ranges when historical evidence is thin. Capacity preparation method: [capacity and measurement](capacity-and-measurement.md), grounded in [P01](sources.md#p01), [P15](sources.md#p15), and [P21](sources.md#p21).

## A practical two-day agenda

| Segment | Facilitation purpose | Inspectable output |
| --- | --- | --- |
| Day 1: common context | Align on the business purpose, product direction, constraints, and evidence | Shared context with explicit open questions |
| Day 1: team planning | Build initial capacity-aware slices and objective candidates | Draft team plan, objective candidates, dependency requests |
| Day 1: cross-team review | Find contradictory dates, missing integration, overloaded teams | Visible issues and alternative solutions |
| Day 1: decision session | Resolve scope and system-level conflicts | Decisions, remaining questions, owners |
| Day 2: revised team planning | Incorporate decisions and validate interactions | Revised plans and measurable objectives |
| Day 2: integrated review | Assess whether the whole plan can deliver coherent value | ART board, shared milestones, integration evidence plan |
| Day 2: uncertainty and confidence | Review risk treatment and hear feasibility concerns | Risk records, confidence concerns, rework if needed |
| Day 2: close | Establish stewardship and immediate follow-up | Published plan, owners, review cadence, first actions |

Keep most time available for collaboration. Use optional office hours or short clarification slots instead of repeating long presentations. Capture a confidence vote after participants understand the plan, then discuss low confidence openly. The vote is an information mechanism; it does not create missing capacity or cancel a valid concern. Confidence voting and ROAM appear in official practice examples, but thresholds and durations here remain contextual. Sources: [P19](sources.md#p19), [P21](sources.md#p21).

## Recover an infeasible plan

Choose a concrete conflict and make it visible. For example, a consumer team needs an interface before the provider can complete it. Compare options: agree an earlier contract/mock, deliver a smaller interface, move the consuming slice, replace the dependency, or change the objective. Name which option preserves the highest-value outcome.

If the entire ART is overloaded, remove or defer a coherent slice rather than spreading underfunding across every objective. A plan with fewer credible objectives is more usable than a longer list whose assumptions contradict the capacity table.

If a decision cannot be made during the workshop, publish it as unresolved with an owner and deadline. State the affected objective and the last responsible decision date. Do not quietly mark the objective committed simply to finish the event.

## Publish and maintain the result

Use a single authoritative location for the plan and its change record. Summarize the objective, owner, supporting work, dependency confidence, planned evidence, and review date. Connect detailed team boards through stable identifiers rather than maintaining multiple manually synchronized copies.

Within the first execution cycle, confirm external handshakes and close planning follow-ups. During execution, update the board when evidence changes. Preserve the original baseline for learning; do not overwrite it to manufacture apparent predictability. Use [P04](sources.md#p04) for coordination and [P06](sources.md#p06) for the improvement loop.
