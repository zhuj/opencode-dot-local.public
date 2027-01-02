# Portfolio strategy and design

## Contents

- Source anchor and scope
- Read an existing portfolio
- Design boundaries and decisions
- Connect strategy, outcomes, and work
- Design funding and the portfolio view
- Core and AI-Native crosswalk

## Source anchor and scope

SAFe treats a portfolio as value streams operating under shared funding and governance. Its organization affects strategic alignment, cross-portfolio cooperation, and decentralized decisions. [P34] The Portfolio Strategy article connects themes, vision, roadmaps, and value-stream funding. [P25] The practices below are an original facilitation method for applying these concepts; they are not a reproduction of an official workshop or canvas.

## Read an existing portfolio

Choose one recently completed initiative and one stalled initiative. For each, trace customer problem → strategic objective → investment decision → delivery work → released capability → measured result. Ask for identifiers and evidence at each transition. A missing link is a diagnostic finding, not a reason to invent it.

Inspect the operating model from four views:

| View | Questions | Evidence |
| --- | --- | --- |
| Customer and product | Who receives value? What products or services persist after a project closes? | Usage, service catalog, customer research |
| Delivery | Which teams can deliver a usable change together? Where do handoffs wait? | Dependency map, integration history, flow data |
| Investment | Who pays, reallocates, and stops? Are the same costs counted twice? | Budget, approval records, supplier commitments |
| Authority | Who resolves competing requests? What can teams decide locally? | Decision logs, escalation examples, policies |

Mark facts, inferred relationships, and unresolved questions separately. An organization chart is evidence about reporting lines; it is not sufficient evidence of value-stream boundaries.

## Design boundaries and decisions

Compare at least two plausible boundaries when the choice is material: by customer segment, durable product family, mission, or tightly coupled solution. Evaluate each against strategic coherence, dependency load, funding clarity, and responsiveness. Keep shared platforms visible instead of assigning their full costs to every consumer.

Portfolio Leadership brings business, technology, and finance accountability together. It collaborates with Business Owners and Enterprise Architects on investment, with the VMO/LACE and communities on operations, and with appropriate specialists on governance. [P31]

Translate those relationships into a local decision agreement:

| Decision | Authority to name | Evidence to request | Delegation boundary |
| --- | --- | --- | --- |
| Portfolio strategy or major funding change | Portfolio Leadership | Outcomes, alternatives, affordability | Enterprise allocation and constraints |
| Significant experiment approval | Named investment authority | Hypothesis, ceiling, stop rule | Published materiality policy |
| Product sequencing within allocation | Product/ART authority | Customer evidence, dependencies, capacity | Agreed strategy, budget and quality |
| Architectural exception | Named architecture/risk authority | Options, consequences, expiry | Agreed standards and risk tolerance |
| Stop or pivot | Same level that owns continuation | Experiment results and remaining exposure | Explicit exception/escalation path |

The table is a template. It does not grant authority or override an organization's actual delegation policy.

## Connect strategy, outcomes, and work

Strategic Themes communicate portfolio business objectives and are preferably expressed as OKRs. [P26] A portfolio vision describes a desirable future state and helps identify future epics; its longer horizon informs near-term decisions. [P24]

For each proposed outcome, write a measurement contract: beneficiary, baseline and period, target or directional intent, measurement source, owner, review date, and known confounders. Include a quality or harm boundary when optimizing one metric could damage another.

Example, explicitly illustrative: “Reduce median verified onboarding time for eligible customers from 3 days to 1 day by the next strategic review, with no increase in confirmed account errors.” Treat eligibility, verification, and error definitions as part of the contract. “Launch onboarding AI” is an implementation idea, not this outcome.

Connect initiatives by contribution claims: which outcome they may affect, mechanism, evidence strength, and expected time lag. Multiple initiatives can contribute to one outcome, and one initiative can support several outcomes; avoid allocating the same realized benefit repeatedly.

Use a rolling roadmap with near-term decisions, later options, dependencies, and uncertainty. Identify genuine external deadlines separately from desired forecast dates. Record who can change the roadmap when facts change.

## Design funding and the portfolio view

Use an original portfolio context worksheet with: customers and missions; current products/solutions; value streams and capabilities; strategic outcomes; present constraints; desired future state; investment choices; and dependencies. The official Portfolio Canvas exists and is based on the Business Model Canvas, but its full current guidance was gated during this research. [P24]

Maintain separate but linked views for money, people/capacity, work, and outcomes. A monetary allocation alone cannot create scarce expertise. A roadmap without funding and capacity assumptions is incomplete.

Test a proposed structure with three cases: urgent operational work, a cross-stream strategic opportunity, and a failing experiment. Each should have a clear intake route, decision owner, funding interpretation, and stop/escalation mechanism. If every case goes to the same central committee, reconsider whether meaningful delegation exists.

## Core and AI-Native crosswalk

| Concern | Core-oriented artifact | AI-Native emphasis | Migration decision |
| --- | --- | --- | --- |
| Strategy | Themes, vision, roadmap | Portfolio Outcomes and Investment Strategy | Preserve intent; reconcile outcome definitions |
| Investment | Value-stream allocation and epic experiments | Faster learning and variable operating economics | Establish evidence and cost triggers |
| Accountability | Funding, delivery, and business results | Forecast-to-actual value and ROI feedback | Define cost and benefit attribution |
| Governance | Delegated decisions within policies | Human accountability for AI-supported decisions | Specify allowable assistance and decision rights |

The official AI-Native article explicitly couples outcomes, budget, and investment strategy. [P32] This crosswalk is a practical translation aid, not a claim that each Core artifact was officially removed or renamed. Retain a mixed model where hardware, regulatory, or supplier constraints require it; make its interfaces explicit.
