# Architecture workflow

## Contents

- Official anchors
- Establish scope and decision drivers
- Work across responsibility levels
- Choose views for questions
- Compare options and record decisions
- Review and evolve

## Official anchors

System Architects align technical direction within an ART. Enterprise Architects connect portfolio technology direction to its strategy and collaborate with System and Solution Architects. Current large-solution guidance describes collaboration among content, technical, and delivery responsibilities. Sources: [A03](sources.md#a03), [A04](sources.md#a04), [A08](sources.md#a08).

The following workflow is original synthesis. It does not prescribe extra SAFe roles or governance layers.

## Establish scope and decision drivers

Begin with one decision question. Examples include whether a shared service should own a capability, how a field device behaves without connectivity, or how several ARTs can integrate without synchronized deployments.

Identify the customer problem, affected users, business consequences, system boundary, existing assets, and constraints. Separate constraints with an explicit authority from preferences or untested assumptions. A statement such as “all services must use the same database” needs a source and rationale before it governs the design.

Collect evidence from the current implementation, production behavior, incidents, delivery bottlenecks, and stakeholders. Mark when the design is reconstructed from code rather than documented intent. Do not attribute historical rationale to people without evidence.

Select the criteria that actually differentiate options: quality, changeability, cost, skills, dependencies, deployment, migration, or failure consequences. Avoid large generic scorecards whose weights nobody can justify.

## Work across responsibility levels

| Scope | Architecture question | Typical useful artifact |
| --- | --- | --- |
| Product | What solution behavior satisfies the need in its real environment? | Context and customer-journey constraints |
| Team / ART | How can the system evolve and integrate while meeting important qualities? | Interfaces, deployment view, technical decisions, enablers |
| Large solution | How do ARTs, engineering disciplines, and suppliers produce coherent system behavior? | Shared intent, integration strategy, evidence plan |
| Portfolio | Which technology direction and shared investments enable strategy? | Technology roadmap, constraints, investment hypotheses |

The product row describes a concern, not a new mandatory role. Architecture remains a collaborative engineering activity. Product roles bring value priorities; teams bring implementation and operational learning; architects help reconcile systemic constraints. Sources: [A01](sources.md#a01), [A07](sources.md#a07), [A08](sources.md#a08).

When responsibility is unclear, identify the decision that is waiting and resolve ownership for that decision. Creating a large committee is rarely the first useful response. Escalate only where authority, cross-system effects, or an explicit policy requires it.

## Choose views for questions

A context view explains users, neighboring systems, and the solution boundary. A structural view explains responsibilities and interfaces. A dynamic view explains an important interaction, including failure paths. A deployment view connects software and infrastructure to operational constraints.

Create only the views that change a decision or help a reader understand a significant fact. C4 is one complementary, notation-independent way to structure software views. It is not required by SAFe. Source: [A13](sources.md#a13).

If the organization already uses ArchiMate, TOGAF, UML, or another modeling approach, preserve its established conventions where useful. Do not assert a particular version or pretend those methods are mandatory SAFe components. Obtain the relevant modeling guidance when producing formal notation.

For each view, include purpose, scope, legend, date/baseline, and what is omitted. Label an aspirational structure as intended rather than implemented. Link nodes to authoritative identifiers where possible.

## Compare options and record decisions

For a significant choice, compare at least two viable options when they exist. Include the status quo when realistic. If a hard constraint leaves only one option, document the constraint and the search for alternatives rather than inventing a weak option.

Evaluate consequences over the useful lifetime of the decision. Consider migration, rollback, operation, training, and dependency costs as well as initial implementation. Record uncertainty and the experiment that could resolve it.

Use a short ADR for a consequential decision. Preserve context, rationale, trade-offs, status, and confirmation. A proposed record remains proposed until acceptance is evidenced. ADRs are complementary architecture practice, not a SAFe-mandated file format. Sources: [A12](sources.md#a12), [A16](sources.md#a16).

Follow existing repository conventions. For a changed accepted decision, create a superseding record and link both directions while preserving the previous context. Avoid rewriting history to make the latest choice appear inevitable.

## Review and evolve

Evaluate an architecture against the stated drivers and evidence, not personal technology preference. A review finding should identify the artifact, the observed problem, its consequence, and a useful correction or experiment.

Distinguish a design disagreement from a violation of a known constraint. Record accepted downsides explicitly. A sensible design may choose higher operational complexity in exchange for a meaningful customer or delivery benefit; the decision needs a plausible owner and evidence plan.

Revisit decisions when a trigger occurs: workload change, a failed quality scenario, a new supplier limit, repeated coordination delay, or an invalidated assumption. Continuous architecture does not mean continuous redesign without cause. Source anchor: [A06](sources.md#a06).
