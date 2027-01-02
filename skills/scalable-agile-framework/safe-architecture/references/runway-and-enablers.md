# Runway and enablers

## Contents

- Official anchor
- Identify the next architectural need
- Shape an enabler
- Balance intentional architecture and emergent design
- Make investment decisions visible
- Inspect runway health

## Official anchor

Current runway guidance combines intentional architecture with emergent design and emphasizes ongoing collaborative investment. The technical foundation evolves with near-term needs and implementation feedback. Sources: [A06](sources.md#a06), [A01](sources.md#a01).

The methods below are practical synthesis. No universal runway percentage, number of PIs, or dedicated architecture team is prescribed here.

## Identify the next architectural need

Start from a delivery or operational constraint. A useful runway item explains which upcoming behavior, quality requirement, or integration cannot be achieved economically with the current foundation.

Inspect the actual system before assuming a gap. Existing capabilities may be reusable, while a seemingly small feature may expose a costly data or interface constraint. Ask which consumers need the change and when its absence begins to block them.

Classify the need by purpose: reduce uncertainty, establish an interface, improve a quality, prepare an environment, retire a harmful dependency, or enable repeatable operation. Use the smallest useful intervention. An investigation can be the right next item when evidence is missing.

## Shape an enabler

| Field | Useful content |
| --- | --- |
| Need | The product or engineering constraint addressed |
| Consumer | Team, feature, capability, or operation that benefits |
| Scope | Smallest coherent technical or learning result |
| Evidence | Demonstration, measurement, contract, or resolved decision |
| Dependencies | Required people, environments, suppliers, and inputs |
| Timing | Needed-by date and effect of delay |
| Exit | Acceptance condition or stopping rule |
| Review | Who assesses usefulness and when |

Enablers can exist at several backlog sizes. Do not promote routine local work to portfolio governance simply because it is technical. Conversely, a major cross-portfolio investment needs the appropriate investment discussion rather than hiding inside a team story. Source anchor: [A11](sources.md#a11).

A research enabler needs a question and decision. A platform enabler needs consumers and a usable adoption path. A migration enabler needs compatibility and recovery plans. An assurance enabler needs the claim and evidence it supports.

## Balance intentional architecture and emergent design

Intentional architecture establishes enough direction to avoid expensive contradictions. Emergent design contributes learning from actual implementation and use. They work together when teams can challenge assumptions and changes remain connected to system goals.

Identify which choices are cheap to change and which become expensive through data, contracts, hardware, or organizational commitments. Delay commitment when waiting produces useful information at acceptable cost. Decide earlier when dependent work or an irreversible purchase makes delay more expensive.

For uncertain alternatives, define bounded experiments and comparison criteria. Preserve multiple viable options while the expected learning justifies their cost. Retire an option when evidence or constraints make it uncompetitive. Source anchors: [A06](sources.md#a06), [A09](sources.md#a09).

Do not make architecture “agile” by refusing to decide. A repeatedly postponed interface decision can impose rework on many teams. Equally, do not freeze an entire target design when only one near-term constraint requires resolution.

## Make investment decisions visible

Discuss enabling work alongside customer-facing work in terms of benefit, risk, cost of delay, and capacity. Explain the consequences of postponement. Avoid forcing every technical improvement into invented immediate revenue claims.

Keep technical debt concrete: symptom, affected consumers, observed cost or exposure, proposed intervention, and evidence of improvement. A label such as “cleanup” rarely supports a meaningful trade-off.

When a shared capability serves several value streams, identify who funds, owns, supports, and evolves it. A shared service without an operating owner can shift cost into every consuming team. Portfolio architectural collaboration provides a place to reconcile such cross-cutting concerns. Source: [A07](sources.md#a07).

## Inspect runway health

Look for repeated redesign, delayed integration, incompatible interfaces, recurring operational incidents, or teams bypassing a difficult platform. These signals can reveal a missing or poorly matched foundation.

Also look for unused capability, speculative abstraction, and architecture work disconnected from delivery. Runway can be excessive as well as insufficient.

Judge an enabler by the constraint it removed or the learning it produced. A completed technical component with no useful consumer may not represent the intended benefit. Feed that evidence into the next investment decision rather than maintaining a permanent architecture backlog by habit.
