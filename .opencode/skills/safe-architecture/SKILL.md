---
name: safe-architecture
description: Design, read, review, and evolve architecture in Core SAFe across teams, Agile Release Trains, Solution Trains, and portfolios. Use for architectural runway, enablers, intentional architecture and emergent design, solution context and intent, NFRs, quality scenarios, technical decisions, traceability, continuous delivery, built-in quality, large solutions, hardware, suppliers, or engineering assurance.
metadata:
  cross-skill-refs/optional: "safe-ai-native"
---

# SAFe architecture and engineering

Connect architecture to customer value, delivery flow, and inspectable evidence.
Use enough design to make the next important decisions well, then evolve it with feedback.
This skill works independently of other installed skills.

## Establish the task

1. Identify the requested decision or artifact and who will use it.
2. Determine the product, system boundary, deployment context, and operating model.
3. Read existing architecture, requirements, decisions, code, tests, incidents, and local conventions.
4. Separate observed facts, stakeholder constraints, assumptions, and proposals.
5. Identify the uncertainty that most affects value, feasibility, quality, or reversibility.
6. Deliver a useful proposal with explicit gaps; ask only for missing information that blocks a material decision.

For a reading task, explain the existing design before recommending changes.
For a review, rank findings by consequence and cite the evidence.
For a design task, produce alternatives, rationale, implementation slices, and confirmation evidence.

## Version and authority guard

Verified against public sources on 2026-11-27:

- Core SAFe and AI-Native SAFe are distinct current operating-model paths.
- Architecture operates through collaboration across teams and portfolio/ART/solution responsibilities.
- Current architecture guidance combines intentional architecture and emergent design.
- Runway is an evolving technical foundation; it is not a completed upfront design phase.
- Solution intent can contain fixed and variable information, tests, decisions, and traceability.
- Detailed authenticated articles were not all accessible.

See [sources and limits](references/sources.md).
Official anchors in the references are distinguished from original engineering procedures.
Do not label a local template or preferred design technique as mandatory SAFe.

For AI product architecture or AI-Native operating-model specifics, optionally use `safe-ai-native`.
If unavailable, preserve the relevant AI questions as explicit scope and consult current primary guidance.
Do not invent AI roles, assurance rules, or model-specific architecture from this Core skill.

## Route the work

| Need | Read |
| --- | --- |
| Choose architecture scope, roles, views, or decisions | [Architecture workflow](references/architecture-workflow.md) |
| Understand context, fixed/variable intent, or traceability | [Context, intent, and traceability](references/context-intent-traceability.md) |
| Express NFRs, quality scenarios, or assurance evidence | [Quality and assurance](references/quality-and-assurance.md) |
| Plan enabling work and architecture evolution | [Runway and enablers](references/runway-and-enablers.md) |
| Design delivery, testing, integration, release, and operation | [Delivery and operations](references/delivery-and-operations.md) |
| Coordinate large systems, suppliers, hardware, models; inspect an example | [Large solutions and worked example](references/large-solutions-and-example.md) |
| Verify provenance or access | [Source register](references/sources.md) |

Original templates:

- [Architecture brief](assets/architecture-brief.md)
- [Decision and runway record](assets/decision-and-runway.md)
- [Quality and evidence record](assets/quality-and-evidence.md)

## Read an architecture

Identify the view's purpose, scope, abstraction, and legend before interpreting its shapes.
Find actors, boundaries, components, interfaces, data ownership, deployment, and failure behavior.
Distinguish the intended design from the implemented system and observed operation.
Ask what evidence supports an important arrow, constraint, or claimed quality.
Mark absent evidence as unknown rather than treating a diagram as proof.

For a framework Big Picture, distinguish organizational coordination from runtime architecture.
An ART is not automatically a service, repository, deployment unit, or bounded context.
A Solution Train is not a mandatory software layer.

## Design in six moves

1. **Frame:** connect the customer problem to the operating context and constraints.
2. **Model:** create the smallest views that expose boundaries, interactions, and important risks.
3. **Compare:** evaluate viable alternatives against decision drivers and reversal costs.
4. **Decide:** preserve rationale, trade-offs, status, owner, and confirmation evidence.
5. **Enable:** put necessary runway, integration, and quality work into delivery plans.
6. **Learn:** compare test and operational evidence with intent; adapt the design.

Use current official anchors A01–A11 and complementary methods A12–A16 in the source register.
The sequence above is an original working method, not a prescribed SAFe lifecycle.

## Maintain decision rights

| Concern | Collaborate with |
| --- | --- |
| Customer need, desirability, priority | Product roles and customer representatives |
| ART technical direction and interfaces | System Architect and Agile Teams |
| Multi-ART solution coherence | Solution Architect, Solution Management, and delivery leadership |
| Portfolio technical direction and cross-cutting investment | Enterprise Architect and Portfolio Leadership |
| Implementation, verification, and operation | Teams and relevant engineering/operations specialists |
| Acceptance of explicit constraints | The accountable owner named by the organization |

These are responsibility guides, not a chain of approval gates.
Do not invent a formal “Product Architect” role from the phrase product architecture.
Keep routine local decisions with the people doing the work.

## Make quality testable

Replace vague qualities with scenarios containing a stimulus, operating conditions,
affected system, expected behavior, and a measurable assessment.
State the source and authority of each threshold.
Include degraded operation, security/privacy boundaries, recovery, and maintainability where relevant.
Treat example values as illustrative until the organization accepts them.

Record which evidence demonstrates conformance and which demonstrates usefulness.
A passing build does not establish that a customer outcome improved.
A simulation result does not establish behavior outside its validated assumptions.

## Plan architecture as delivery work

Connect every significant enabler to a near-term need, risk, or reusable capability with known consumers.
State its smallest useful slice, owner, acceptance evidence, and review point.
Make technical debt and architectural constraints visible in capacity discussions.
Avoid speculative platforms whose users and value are unknown.

Preserve options when learning is cheaper than committing.
Resolve irreversible or expensive decisions before they block dependent work.
Use integration evidence early enough to change the design economically.

## Review the result

Look for these material defects:

- A solution ignores its actual operating context.
- A diagram has no stated purpose, boundary, or legend.
- Architecture authority is confused with task assignment.
- Fixed requirements and exploratory choices are mixed together.
- NFRs have no rationale, threshold, or evidence method.
- Enablers have no consumer, acceptance signal, or decision they enable.
- Cross-team interfaces lack ownership or compatibility rules.
- Integration and required assurance are postponed to the end.
- Deployment is equated with release or customer value.
- A supplier assertion is treated as verified system evidence.
- A model's assumptions or applicability are undocumented.
- A proposed decision is recorded as accepted without evidence.
- Framework adoption is presented as proof of regulatory compliance.

Preserve valid existing conventions and explain meaningful trade-offs.
Follow supplied delivery and assurance policies; do not create extra gates merely to appear rigorous.

## Output contract

Return the requested artifact, then summarize:

1. Scope, operating model, and evidence inspected.
2. Decisions, alternatives, and accepted or proposed trade-offs.
3. Fixed constraints, variable assumptions, and unresolved questions.
4. Enablers, integration responsibilities, and delivery consequences.
5. Confirmation evidence and review triggers.
6. Sources, dates, and access limitations.

Use diagrams when relationships are clearer visually; use tables for exact mappings.
Keep model notation appropriate to the audience and maintainable by the team.
