# Select and design the operating model

Original decision procedure informed by configuration and value-stream guidance. Sources: [F01](sources.md#f01), [F04](sources.md#f04), [F12](sources.md#f12), [F13](sources.md#f13).

## Contents

- [Diagnose the problem](#diagnose-the-problem)
- [Select scope](#select-scope)
- [Choose an AI posture](#choose-an-ai-posture)
- [Design around value](#design-around-value)
- [Allocate authority](#allocate-authority)
- [Make tailoring reviewable](#make-tailoring-reviewable)

## Diagnose the problem

Write: **For [customer], improve [result] from [baseline] toward [target], preserving [constraints], by [review horizon].** If no baseline exists, make obtaining one the first task. Do not substitute "roll out SAFe" for the desired result.

Trace at least one work item through discovery, queues, implementation, integration, approval, release, and adoption. Interview the people performing handoffs. Separate lack of demand from inability to deliver. Faster implementation cannot make an unwanted product useful.

| Condition | First intervention to examine | Expansion concern |
| --- | --- | --- |
| One small autonomous team | Discovery, quality, team flow | ART/portfolio machinery may not address its bottleneck |
| Several teams repeatedly integrate one product | Shared intent, integration, ART alignment | Meetings alone do not remove technical coupling |
| Independent products compete for funding | Portfolio boundaries and investment policy | A Solution Train may add no useful integration |
| Multiple ARTs/suppliers build one system | Solution intent, interfaces, coordination | Portfolio governance alone cannot integrate the product |
| Many initiatives start, few outcomes arrive | WIP limits and evidence-based stop decisions | More capacity may increase unfinished work |
| One expert/platform blocks everyone | Capability growth and service design | Redrawn reporting lines may preserve the queue |
| Releases fail frequently | Engineering quality and operational feedback | Planning detail cannot repair unreliable integration |

Treat each intervention as a hypothesis. Favor a change that exposes useful evidence soon at tolerable cost.

## Select scope

The four established configurations include different concerns; they are not maturity grades. [F04](sources.md#f04)

| Configuration | Concern | Design question |
| --- | --- | --- |
| Essential | Team/ART alignment | Can this scope deliver and validate coherent increments? |
| Large Solution | Complex integrated delivery | Which cross-ART/supplier decisions need shared intent and integration? |
| Portfolio | Strategy, funding, value streams, governance | Who allocates funds and stops/reshapes initiatives? |
| Full | Combined portfolio and large-solution concerns | Which concerns exist and who owns their decisions? |

Use current Core guidance even when a stakeholder uses configuration language. Explain the mapping. Do not add roles/events just because "Full" appears in a tool template.

Evaluate suitability with evidence for product coupling, scale, integration, funding complexity, leadership commitment, engineering readiness, and change capacity. Mark unknowns separately from weaknesses. Do not invent universal numerical thresholds. A valid decision can be to improve the existing model or pilot one ART first.

## Choose an AI posture

Keep three questions separate:

1. **AI in work:** Which human tasks benefit from approved assistance, and how will outputs be checked?
2. **AI in the product:** Does the solution include models/agents needing data, evaluation, operation, and risk management?
3. **AI in the operating model:** Will strategy, roles, workflows, planning, and governance change under AI-Native SAFe?

A Core ART can use assistants or deliver AI products. Neither fact alone establishes AI-Native adoption. Before changing events, examine outcome measurement, curated data, evaluation capacity, accountable people, and change readiness. Use `dot-local:safe-ai-native` when installed for the detailed transition. Core remains supported alongside AI-Native. [F02](sources.md#f02)

## Design around value

Official organizing guidance prioritizes discovering value flow before forming or reforming teams and ARTs. [F12](sources.md#f12) Apply it with these original steps:

1. Map the **operational value stream** from customer trigger to achieved result, including business operations.
2. Identify enabling products/platforms/services, their customers, and lifecycle owners.
3. Map **development value streams** that create/evolve them. Do not equate a cost center or temporary project with a value stream without evidence.
4. Propose boundaries for coherent increments. Mark specialists, platforms, suppliers, and unavoidable interfaces.
5. Estimate residual dependency burden: decisions, handoffs, waiting, release coupling, and expertise bottlenecks.
6. Check discovery, implementation, integration, evaluation, release, support, and learning capability within each unit or its reliable service relationships.
7. Compare at least two feasible boundaries by autonomy, expertise, integration, staffing, and transition cost.
8. Pilot and revisit with evidence. Avoid repeated reorganization without a material reason.

Give platforms explicit consumers, service contracts, reliability expectations, and feedback. Identify temporary collaboration, ongoing service consumption, and capability-building assistance. These are practical design aids, not additional mandatory SAFe roles.

## Allocate authority

For each decision document **decider, contributors, evidence, trigger, guardrails, escalation, and record location**. Separate priorities, technical choices, coordination, release, funding, and personnel management. One person may hold several responsibilities; record them explicitly.

Delegate frequent reversible decisions close to relevant knowledge. Coordinate decisions with broad coupling, long-term consequences, or externally prescribed authority. Give exception queues an aging/escalation policy. This operationalizes the principles; it is not a prescribed universal RACI. [F06](sources.md#f06)

## Make tailoring reviewable

| Field | Useful record |
| --- | --- |
| Practice/edition | Exact practice and source being adapted |
| Problem | Concrete mismatch with circumstances |
| Preserved purpose | Alignment, learning, flow, assurance, or another intended effect |
| Local mechanism | How the purpose will be achieved |
| Consequences | New queues, gaps, cost, and failure modes |
| Authority | Who agreed and may revise it |
| Review | Date/trigger and observable success/failure signal |

If customer attendance is difficult, redesign access to feedback. If integration is difficult, address the technical constraint and expose the remaining risk. Treat deviations as reviewable experiments. Finish with the smallest coherent model that addresses the diagnosed constraint and can learn from implementation.
