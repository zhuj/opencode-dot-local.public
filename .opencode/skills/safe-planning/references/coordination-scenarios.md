# Coordination scenarios

## Contents

- Official anchor
- Multiple ARTs and suppliers
- Distributed planning
- Mixed software and hardware
- Operations and urgent work
- Choosing the deliverable

## Official anchor

Solution Trains coordinate large solutions involving multiple ARTs and suppliers. Current large-solution guidance distinguishes nested and networked development value streams and stresses shared content, technical, and delivery leadership. Core PI Planning can include remote participants when collaboration remains effective. Sources: [P18](sources.md#p18), [P20](sources.md#p20), [P02](sources.md#p02).

The scenarios below are original application patterns.

## Multiple ARTs and suppliers

Start from the integrated solution and its customer, not the number of projects. Identify which ARTs can deliver independently and which need coordinated evidence. Name solution-level content, architecture, and delivery responsibilities even if local job titles differ.

Before ART planning, align major capabilities, interfaces, supplier assumptions, milestones, integration environments, and nonfunctional constraints. After local planning, reconcile contradictions in dates, capacity, and end-to-end scope. During execution, maintain solution coordination and a Solution Demo that tests the shared purpose.

A supplier promise is an external dependency until the relevant evidence and authority support it. Capture commercial or contractual constraints as given facts; do not improvise legal interpretations. Identify acceptance evidence, review windows, escalation routes, substitute options, and the cost of late change.

**Fictional scenario:** Two ARTs need a supplier authentication service. One requires the interface in iteration 2; the supplier forecasts iteration 4. Options include a contract-tested stub, a smaller supported interface, postponing the dependent customer slice, or choosing another integration path. The plan should show the selected option and residual risk, not simply draw an arrow.

## Distributed planning

Separate asynchronous preparation from decisions requiring real-time discussion. Distribute context and candidate work in advance, but keep uncertainty visible. Prepare a common vocabulary and one authoritative board.

Choose working sessions with meaningful time-zone overlap and rotate inconvenient hours across cycles. Offer written participation paths for people who cannot attend a specific slot. A missing key contributor or decision maker creates a planning risk; record how their input will be obtained.

Use explicit handoffs between time zones: changed items, decisions, unresolved questions, and the next owner. Limit parallel edits that create divergent versions. Capture confidence concerns individually where group dynamics may suppress them. These are facilitation recommendations, not official timing rules.

## Mixed software and hardware

Synchronize learning and integration without pretending physical lead times disappear. Plan simulation, prototypes, interface checks, manufacturing constraints, and hardware availability as distinct evidence stages.

Use irreversible decisions and long-lead orders to identify when evidence is needed. A hardware milestone may be fixed while the implementation options remain open. Keep alternatives alive where their learning cost is justified.

Avoid scheduling integration only after every component is “complete.” Choose progressively realistic integration points. Source anchor for differing engineering constraints: [P03](sources.md#p03); systems coordination: [P20](sources.md#p20).

## Operations and urgent work

Classify demand by source and urgency, then choose explicit intake and capacity policies. If interrupts consume a large share of a team's work, a fixed detailed iteration commitment may be misleading. Team Kanban or a mixed method can preserve transparency while maintaining ART alignment. Source: [P03](sources.md#p03).

Define who can authorize urgent work, how limits are set, which planned outcome is displaced, and when the impact is reviewed. “Expedite” should explain a decision, not bypass all prioritization.

Record incident learning and preventive work. Do not turn every operational task into a portfolio epic or hide it outside capacity.

## Choosing the deliverable

| Situation | Deliverable |
| --- | --- |
| First ART planning event | Readiness brief, facilitation design, objective/dependency templates |
| Two ARTs delivering one customer journey | Integrated capability map, interface agreements, joint evidence plan |
| External supplier uncertainty | Dependency record, acceptance signals, fallback decision |
| Global distributed ART | Participation map, asynchronous inputs, decision and handoff schedule |
| Hardware/software product | Evidence ladder, lead-time constraints, integration milestones |
| Operational team joining an ART | Intake policy, capacity model, ART alignment points |
| Slipping PI | Evidence-based options, revised scope/forecast, stakeholder decisions |

Tailor the output to the decision. A larger board is not automatically more useful. Maintain enough traceability to answer why the work matters, who depends on it, and how progress will be demonstrated.
