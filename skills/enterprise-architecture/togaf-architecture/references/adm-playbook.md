# ADM playbook

## Contents

- [Working contract](#working-contract)
- [Use the ADM to organize decisions](#use-the-adm-to-organize-decisions)
- [Tailor the practice](#tailor-the-practice)
- [Stakeholders and viewpoints](#stakeholders-and-viewpoints)
- [Business architecture entry points](#business-architecture-entry-points)
- [Avoid common failures](#avoid-common-failures)

## Working contract

The table below is an original implementation aid. Its questions, suggested outputs, and gates are tailored recommendations, not a prescribed TOGAF conformance checklist. Phase names and broad coverage align with the official TOGAF/ArchiMate explanation [T02](sources.md#t02); tailoring, iteration, requirements, and the architecture landscape are supported by the official practitioner competency description [T03](sources.md#t03).

Write the architecture assignment in one sentence: “For **decision maker**, compare **choices** within **scope**, using **criteria**, by **decision date**.” If nobody can complete that sentence, begin with discovery and keep the model provisional.

## Use the ADM to organize decisions

| Area | Decision question | Suggested evidence | Exit question |
|---|---|---|---|
| Preliminary | How will architecture work be governed here? | Decision rights, vocabulary, repository ownership, principles, tailoring rationale | Can people identify who decides and where accepted decisions live? |
| A — Architecture Vision | What worthwhile change are we considering? | Problem statement, stakeholders, measurable outcomes, scope, constraints, high-level options | Is there a shared reason to continue, with a bounded assignment? |
| B — Business Architecture | What operating arrangements must change? | Capabilities, value delivery, organization, services, behavior, business information | Do affected business owners agree what success would require? |
| C — Information Systems Architectures | What data and application arrangements support that operation? | Information ownership, application responsibilities, service/interface dependencies, lifecycle and quality requirements | Are information and application responsibilities coherent and sufficient? |
| D — Technology Architecture | What technical environment can support the required behavior? | Platform responsibilities, deployment constraints, connectivity, operations and quality assumptions | Have capacity, failure, security, and support assumptions been made explicit? |
| E — Opportunities and Solutions | What implementable increments could close the gaps? | Candidate changes, dependencies, transition states, reuse opportunities, feasibility evidence | Can each proposed increment produce useful and supportable change? |
| F — Migration Planning | What sequence deserves investment? | Priorities, cost/risk ranges, capacity constraints, migration dependencies, benefit timing | Is the sequence feasible, owned, and aligned with available resources? |
| G — Implementation Governance | Does delivery honor the accepted architectural intent? | Requirements-to-evidence links, design reviews, exceptions, tests, operational readiness | Are discrepancies resolved or explicitly accepted by the right owner? |
| H — Architecture Change Management | What changed enough to revisit the architecture? | Outcome measures, new constraints, incidents, obsolete assumptions, change requests | Is the change handled locally or does it warrant a wider architecture cycle? |
| Requirements Management | What must remain true across these decisions? | Stable requirement IDs, source, owner, rationale, priority, version, acceptance evidence | Can a change be traced to affected architecture and verification work? |

Activities can overlap. A discovery in technology may reopen the target business arrangement. A narrow review can enter at governance with an already-approved baseline. A portfolio decision may remain at a high level and delegate detailed architecture to later work. Explain which loops are being used instead of implying that the lettered phases are a project schedule.

## Tailor the practice

Choose the smallest practice that can make reliable decisions at the necessary scale.

| Dimension | Choices to settle | Practical consequence |
|---|---|---|
| Scope | Enterprise, portfolio/segment, product, or a bounded change | Sets the level of abstraction and ownership boundaries |
| Horizon | Current state, near-term increment, longer-term direction | Keeps uncertain distant assumptions from masquerading as committed designs |
| Governance | Who recommends, approves, funds, implements, and accepts exceptions | Prevents architecture review from becoming an unowned advisory queue |
| Delivery | Project, product, program, continuous operation, or mixed | Determines review cadence and links to delivery work |
| Evidence | Inventory, interviews, contracts, code, telemetry, tests, financial estimates | Reveals what can be treated as observed and what needs validation |
| Modeling | Language version, allowed extensions, naming, identity, temporal conventions | Makes models comparable and reusable |
| Assurance | Consequence of error, reversibility, uncertainty, relevant obligations | Determines depth of analysis and required decision evidence |

Do not introduce heavyweight deliverables because a template contains a field. Retain an artifact when someone uses it to decide, implement, assure, or learn. Define freshness and maintenance expectations alongside repository ownership. An unmaintained repository is evidence about a past understanding, not automatically the current estate.

Use a small set of architecture services, such as option analysis, dependency discovery, design review, and transition planning. For each, state its inputs, output, expected turnaround, decision owner, and completion evidence. Review the practice using outcome measures: decision delay, unresolved dependencies, recurring exceptions, rework caused by invalid assumptions, and adoption of accepted decisions. Choose measures for the organization; do not present these examples as required TOGAF metrics.

## Stakeholders and viewpoints

The community ArchiMate 101 guide emphasizes stakeholder concerns and selective views; it is advisory community material, not normative specification text [T09](sources.md#t09). Apply that idea with a viewpoint contract:

| Field | Example |
|---|---|
| Decision | Approve the next migration increment |
| Stakeholders | Product owner, operations owner, dependent service owners |
| Concern | Preserve service while moving responsibility to the replacement |
| Scope and time | One service and its consumers; baseline and proposed transition |
| Questions | Who depends on it? What must change first? How will we detect failure? |
| Model content | Service responsibilities, consuming behavior, interfaces, information, deployment constraints |
| Representation | Dependency diagram plus cutover table |
| Conventions | Stable IDs; distinct state labels; explicit meaning of nesting and colors |
| Evidence | Consumer inventory, interface tests, operational rehearsal, rollback conditions |
| Exclusions | Internal code structure unless it changes the decision |

Choose a diagram to explain relationships, a catalog to enumerate owned facts, a matrix to compare coverage, and a timeline to explain sequencing. Multiple representations can come from the same model. Define visual conventions explicitly, particularly when using accessible colors, informal views, or specialized tool shapes.

## Business architecture entry points

The official Business Architecture guide set covers business models, capabilities, value streams, information, organization, and business scenarios [T04](sources.md#t04). Use each to answer a different question:

| Entry point | Working question | Avoid |
|---|---|---|
| Business model | What value is offered, to whom, and how is the arrangement sustained? | Treating a revenue hypothesis as an established architectural fact |
| Capability | What ability does the enterprise need? | Renaming a department or application and calling it a capability |
| Value stream | Through what major stages does a stakeholder obtain value? | Confusing value stages with every detailed process task |
| Information | What business meaning must be understood and governed? | Starting with database tables before agreeing ownership and meaning |
| Organization | Who participates, owns, and is accountable? | Assuming the organization chart is the complete operating model |
| Business scenario | What concrete situation exposes the requirements? | A solution description that never explains the original problem |

For a scenario, capture trigger, context, actors, desired outcome, constraints, normal course, exception course, current pain, and measurable acceptance. Test the scenario with the people who operate it. Only then decide which elements and relationships belong in the architecture model.

For capability prioritization, separate business importance, current adequacy, change urgency, and confidence. A heat map is a view of agreed measurements; it is not evidence by itself. Preserve the underlying observations and scoring rules. For value-stream analysis, separate customer/stakeholder value from internal efficiency measures, and explain any tension between them.

## Avoid common failures

- **ADM as mandatory waterfall:** replace phase completion theater with explicit decisions and feedback loops.
- **Everything modeled before any decision:** bound the question and investigate only material dependencies first.
- **A new diagram for each meeting:** maintain common identities and generate audience-specific views.
- **Capability map as application inventory:** test whether each capability name describes an ability independent of a specific implementation.
- **Baseline copied from opinion:** preserve provenance and date; mark unresolved contradictions.
- **Target presented as committed:** label proposal, accepted decision, and operational reality separately.
- **Benefits asserted from structural cleanup:** explain the causal hypothesis and define how outcomes will be observed.
