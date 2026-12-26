# Adoption, application and review

## Contents

- Five-phase adoption map
- Choose a pilot and coexistence boundary
- Worked product scenario
- Workflow and portfolio scenarios
- Failure diagnosis
- Learning and refresh path

## Five-phase adoption map

The official implementation roadmap contains five phases: Align to Outcomes, Set Priorities, Launch AI-Native ARTs, Measure Performance and Amplify ROI. The public release explanation applies the outcome orientation to the transformation itself. Completing training or announcing a new model is not the business result. [A18](sources.md#a18), [A25](sources.md#a25)

The deliverables and decision criteria below are original implementation recommendations.

| Phase | Concrete local deliverable | Decision evidence |
| --- | --- | --- |
| Align to Outcomes | Transformation intent, sponsor, affected products and baseline | A measurable business problem and a reason operating-model change could help |
| Set Priorities | Ranked candidate ARTs/workflows and investment limits | Value, readiness, learning potential and dependencies compared |
| Launch AI-Native ARTs | Pilot operating agreement, capability coverage, workflow contracts and first PI outcomes | People can perform the work and obtain evidence without uncontrolled actions |
| Measure Performance | Outcome and guardrail review with an explicit continue/change/stop decision | Observed value, risk, cost and human effects compared with baseline |
| Amplify ROI | Reusable proven capabilities and sequenced expansion | Benefits survive wider usage, dependencies and operating costs |

## Choose a pilot and coexistence boundary

Choose a product area with accessible users, a real problem, named data ownership, technical support and enough autonomy to learn. A glamorous use case with inaccessible evidence is a poor first pilot. Do not choose exclusively trivial demonstrations; the pilot should teach something about the actual path to operational value.

A mixed organization needs an explicit boundary record. List Core and AI-Native ARTs, planning dates, shared product dependencies, interfaces, acceptance criteria and decision owners. Map milestones across the two planning systems without forcing every team to adopt identical work-item labels. Preserve the existing release, supplier and assurance obligations until a deliberate change replaces them.

For rollout, define the first user group, evaluation environment, allowed actions and maximum exposure. Expand after evidence supports it. For recovery, identify the previous workflow, data reconciliation, feature/configuration switch, responsible operator and communication need. Test recovery appropriate to the consequence before relying on it.

## Worked product scenario

**Illustrative example, not a reported customer case.** An internal-service ART wants employees to find correct policy answers faster. Assume a measured median of 12 minutes and a desired 5-minute median within one PI. The organization has chosen an AI-Native pilot; a Core ART could deliver the same product using its existing events.

1. Define the outcome population: eligible policy questions in an agreed employee cohort. Measure correctness independently of speed. Establish how uncertainty and unanswerable questions are handled.
2. Link the PI outcome to the ART's service-efficiency outcome. Product and domain specialists select the policy areas; the data owner approves authoritative sources and access rules.
3. Run a retrieval experiment before building broad automation. Compare search-only, retrieval-assisted answers and the current human workflow on a held-out set. Record error severity and end-to-end time, including review.
4. Use an enabler to repair source ownership and freshness if conflicting policies dominate failures. Do not respond to a data problem merely by changing models.
5. Plan a feature for a restricted user group only after the experiment supports it. Keep the tool read-only initially because the intended value is answers, not record mutation.
6. At the next Sense and Respond, review accepted task success, customer feedback, correction time and total cost. Suppose speed improves but errors cluster in one policy area: narrow that area or route it to experts while preserving useful scope elsewhere.
7. Expand only with operational monitoring, source-change handling, a named service owner and a practiced fallback. Compare actual value with the initial hypothesis.

The figures are assumptions for illustrating artifact design. They are not SAFe thresholds, productivity promises or evidence of real performance.

## Workflow and portfolio scenarios

**Use AI in existing work.** A Core ART asks for help drafting PI objectives from workshop notes. Retain Core terminology. Restrict the input to authorized notes, generate candidate objectives, identify missing evidence and let the appropriate humans validate them. Measure editing effort and misunderstanding, not just drafting speed. Do not replace the ART's planning model without a separate decision.

**Move from pilots to an investment system.** Portfolio leaders have many AI demonstrations but few adopted products. Build an inventory connecting each pilot to customer, outcome, owner, cost, adoption barrier and next evidence decision. Consolidate duplicate enabling needs where justified. Allocate bounded funding to the most informative or valuable next slice; stop work with no credible path to value. A vendor demo does not establish benefit attribution.

**Connect release to adoption.** Go-to-market guidance distinguishes durable market choices from recurring cycles that activate value, enable use and observe results. Pair release readiness with intended audience, onboarding/support, communications and measurement. A product can be technically released while its intended users cannot benefit from it. [A14](sources.md#a14)

## Failure diagnosis

| Observed behavior | Likely problem to investigate | Next bounded intervention |
| --- | --- | --- |
| More generated work, slower completion | Validation, integration or review bottleneck | Limit incoming work and measure the constrained stage |
| High evaluation score, poor customer result | Wrong task/population or weak evaluation | Add representative real cases and independently assess outcomes |
| Many proofs of concept, no sustained use | Missing ownership, operations or adoption | Assign an operational owner and validate one full path to use |
| AI spend rises faster than value | Usage growth, retries or low acceptance | Attribute cost by workflow and compare successful-task economics |
| All decisions escalated to an AI committee | Unclear delegation or disproportionate control | Clarify bounded decision rights and automate narrow checks |
| New team labels, unchanged behavior | Structural theater or missing capability | Observe one workflow and address the actual decision/skill gap |
| Model replacement breaks a working product | Inadequate regression and change control | Restore a known configuration and test the changed behavior |

Treat these as diagnostic hypotheses. Gather evidence before prescribing reorganization.

## Learning and refresh path

Start with the operating-model distinction, then outcomes, teams/roles, planning events, pipeline/governance and adoption. The six-session release resource hub provides official recordings and associated articles. The skill uses its index and accessible articles; it does not claim the recordings were watched. [A26](sources.md#a26)

Use the official poster page for current publisher-provided graphics; this package does not reproduce them. Refresh the current knowledge-base list and follow-on Activating series before relying on newer course or implementation details. [A29](sources.md#a29), [A30](sources.md#a30), [A31](sources.md#a31), [A32](sources.md#a32), [A33](sources.md#a33)
