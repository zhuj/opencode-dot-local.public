# Adopt, manage, and improve SAFe

This is an original implementation playbook, informed by the official implementation roadmap, leadership guidance, and competence-based improvement approach. It is not a reproduction of a training workbook. [F14](sources.md#f14), [F09](sources.md#f09), [F46](sources.md#f46)

## Contents

- [Build the change hypothesis](#build-the-change-hypothesis)
- [Prepare a first coherent slice](#prepare-a-first-coherent-slice)
- [Run and learn](#run-and-learn)
- [Improve an existing implementation](#improve-an-existing-implementation)
- [Measure without gaming](#measure-without-gaming)
- [Handle resistance and recovery](#handle-resistance-and-recovery)

## Build the change hypothesis

State which business constraint the change addresses, which population/product is in scope, what evidence could falsify the diagnosis, and what authority/resources exist. Interview customers, business leaders, engineering, operations, finance, and affected teams. Include those who own major dependencies.

The official roadmap sequences leadership/change capability, value-oriented organization, preparation, launches, coaching, and expansion. Adapt the sequence to actual readiness rather than declaring a fixed transformation deadline. [F14](sources.md#f14)

Original adoption stages and decision gates:

| Stage | Deliverable | Decision evidence |
| --- | --- | --- |
| Diagnose | Problem, baseline, value-flow map, alternatives | A known constraint and credible change hypothesis |
| Align | Sponsor, guiding group, authority, funding, communication | Leaders can resolve the constraints the pilot will expose |
| Design | Boundaries, responsibilities, cadence, work taxonomy | A coherent unit can deliver and learn |
| Prepare | Skills, prioritized work, integration, logistics | A real planning/review cycle can operate |
| Launch | First plan and usable increments | People can coordinate, integrate, evaluate, and adjust |
| Stabilize | Evidence-based improvements | Repeated delivery and feedback without hidden overload |
| Expand or adapt | Revised investment/boundary decision | Demonstrated benefit, known limits, next constraint |

Do not equate training completion with readiness or certification count with improved performance. Training can address capability gaps; it cannot by itself resolve conflicting funding or authority.

## Prepare a first coherent slice

Select a product/value stream with a meaningful problem, engaged sponsor, accessible customers, and manageable dependencies. Avoid choosing only a showcase with no representativeness or the most entangled system with no support.

Prepare these original artifacts:

- A charter describing purpose, boundaries, authority, and explicit exclusions.
- A team/ART capability map including operations, testing, design, security, and architecture.
- A prioritized near-term backlog with evidence of customer/technical intent.
- An integrated environment and a demonstrated path from change to evaluated increment.
- A capacity forecast that includes operational demand, holidays, learning, and specialist constraints.
- A decision log for unresolved funding, supplier, release, or staffing issues.
- A communication map explaining what changes for teams, managers, customers, and partners.
- Baseline measures and a scheduled review with continue/adjust/stop criteria.

If an essential capability is missing, show the gap and a bounded workaround. Do not mark readiness complete based only on a booked planning meeting.

## Run and learn

Facilitate the first planning and delivery cycle with the people doing the work. Keep the plan visible and revisable. Inspect integrated behavior frequently. Make change agents/coaches available for real problems; avoid parallel reporting systems that duplicate team work.

At the review, compare expected and observed effects. Ask whether apparent gains came from the operating-model change, temporary extra staffing, scope reduction, reduced quality, or another cause. Capture what worked, what failed, and what was not measured.

Choose one of four explicit outcomes: continue the experiment, adapt it, expand a demonstrated mechanism, or stop/reverse an ineffective change. State costs and consequences. Scaling an untested ceremony reproduces uncertainty at larger scale.

## Improve an existing implementation

The current competency-journey guidance connects business problems to focused competence development. It supports both organizational and local improvement. [F46](sources.md#f46) Use this original problem-to-change record:

| Record | Example, fictional |
| --- | --- |
| Problem | Features wait a median 18 days for integrated testing |
| Hypothesis | Shared test data and manual environment approval create the queue |
| Competence area | Technical agility and product flow |
| Intervention | Versioned test data plus delegated bounded environment approval |
| Owner/capacity | Named platform and ART owners; explicit allocation |
| Evidence | Queue age, failed tests, escaped defects, team feedback |
| Review | After three representative integration cycles |
| Stop/adjust | Rework or data exposure worsens, or waiting shifts downstream |

Avoid launching every competency improvement at once. Limit transformation WIP and integrate improvement work into ordinary backlogs. A change office may coordinate, but teams and decision owners need capacity to carry out the changes.

## Measure without gaming

| Perspective | Example measure | Interpretation limit |
| --- | --- | --- |
| Customer/business outcome | Adoption, task success, avoided loss, cost per completed service | Establish baseline, population, timing, attribution |
| Flow | Lead-time distribution, throughput, WIP, aging | Keep work type and start/finish definitions stable |
| Quality/operations | Escaped defects, reliability, recovery, rework | Pair speed with consequence measures |
| People | Sustainable load, trust, learning access | Avoid surveillance or individual productivity rankings |
| Competence | Assessment plus observed practice | Self-reported maturity is not outcome proof |

For every metric write owner, purpose, definition, unit, denominator, data source, frequency, segmentation, and action threshold. Report missing data. Use distributions where averages hide long waits. Show adverse signals alongside favorable ones.

DORA's current public guide describes five software delivery performance measures. Use the current guide and local data definitions rather than assuming the older four-metric set is complete. These complement SAFe flow/outcome measures; they are not a SAFe certification score. [F35](sources.md#f35)

## Handle resistance and recovery

Treat objections as information. A team may resist because authority remains centralized, staffing is unstable, tooling duplicates work, or commitments are imposed. Examine the incentive and constraint before diagnosing a mindset problem.

Common recovery patterns:

- **Ceremonies without delivery:** inspect integration and the release path; fund the missing engineering capability.
- **ARTs over existing project silos:** remap real value flow and remove conflicting priority systems.
- **Portfolio overload:** reduce starts and make stopping decisions explicit.
- **Green dashboards, unhappy customers:** add customer evidence and inspect the reporting incentives.
- **Permanent transformation program:** connect remaining work to specific business constraints and stop activities without a current purpose.

Independent empirical studies identify coordination and contextual challenges; they support examining these risks, not assuming every SAFe implementation will fail or succeed. [F26](sources.md#f26), [F27](sources.md#f27)
