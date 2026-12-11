---
name: safe-portfolio
description: Design, operate, plan, and review SAFe Lean Portfolio Management, value-stream funding, portfolio strategy, epics, MVP experiments, WSJF, investment guardrails, governance, VMO, and portfolio flow. Use for portfolio charters, strategic themes and OKRs, investment briefs, funding and prioritization decisions, portfolio reviews, or Core SAFe to AI-Native portfolio changes.
metadata:
  cross-skill-refs/optional: "safe-ai-native"
---

# SAFe Portfolio

Turn strategic intent into explicit investment decisions, bounded work, and evidence of customer and business outcomes.

## Establish the context

Read the user's artifacts before asking questions. Identify the operating model, portfolio boundary, decision authority, available capacity, funding period, and decision being requested. If information is absent, make a provisional assumption and label it; ask only when it changes the decision materially.

The reference baseline was checked on **2026-11-27**. Distinguish current Core SAFe, AI-Native SAFe, and an organization's retained SAFe 6.0 vocabulary. Do not silently rename historical records or infer AI-Native adoption from the presence of AI tools. Public documentation is partly gated; the source register identifies what was actually accessible.

## Select the work

| User need | Read | Produce |
| --- | --- | --- |
| Understand a portfolio or design its structure | [Strategy and design](references/strategy-design.md) | Annotated model or portfolio charter |
| Prioritize or allocate funding | [Economics and WSJF](references/economics-wsjf.md) | Feasible options, assumptions, sensitivity, decision |
| Shape or review an epic | [Epics and experiments](references/epics-experiments.md) | Investment brief and testable MVP |
| Run a review, diagnose overload, define governance | [Operations and flow](references/operations-governance.md) | Decision agenda, evidence, actions and review dates |
| Check a framework claim or source freshness | [Sources and limits](references/sources.md) | Exact source, version and access qualification |

Use these original templates when an artifact will help:

- [Portfolio charter](assets/portfolio-charter.md).
- [Investment brief](assets/investment-brief.md).
- [Portfolio review and funding worksheet](assets/portfolio-review.md).

## Workflow

### 1. Read the existing model

Identify customers, products, solutions, value streams, ARTs, and shared capabilities. Follow one real initiative from strategic intent to observed outcome. Record missing links, competing intake routes, duplicate budgets, and decisions waiting for an owner.

Keep different concepts separate:

- A strategic theme states a business objective.
- A vision describes a desired future state.
- A roadmap forecasts change over time.
- An epic frames a significant investment hypothesis.
- An ART backlog makes delivery work actionable.
- A budget authorizes spending within defined boundaries.

Verify the first four meanings against the selected baseline. [P21, P24–P26]

### 2. Define the portfolio boundary and authority

Describe which value streams share funding and governance and why. Document the relationship to enterprise strategy and neighboring portfolios. Do not create a new portfolio simply because an organizational chart has another management layer. [P34]

Name who can approve, stop, redirect, or resize investments. Identify Finance, Enterprise Architecture, Business Owners, the VMO, and Epic Owners. Specify which decisions teams and ARTs can make within their allocation. Treat the responsibility map as a working agreement, not a job-title conversion exercise.

### 3. Express the intended outcomes

Write a small set of measurable outcomes with a baseline, target or direction, time horizon, owner, measurement source, and interpretation rule. Explain how each supports strategy. Distinguish a desired result from delivery of a feature, number of AI agents, or completion of training.

Use strategic themes and a future vision for Core SAFe. For AI-Native work, make the Portfolio Outcomes and Investment Strategy relationship explicit and preserve the link to investment economics. [P25, P26, P32]

### 4. Establish the funding envelope

Reconcile the total available budget with persistent value-stream capacity, operating costs, shared services, supplier commitments, and reserves. Separate money, calendar capacity, and scarce skills; these are different constraints.

Define allocation policies, material-investment thresholds, review triggers, and business engagement. Preserve statutory, contractual, and accounting obligations. Funding a value stream does not remove financial controls. [P20, P28]

### 5. Shape investment options

For each candidate, record the problem, beneficiary, expected outcome, smallest useful test, alternatives, cost range, affected value streams, dependencies, uncertainty, and decision owner. Distinguish business and enabler epics without forcing every local feature through portfolio approval. [P21]

Include doing less, reusing an existing capability, retiring a service, and stopping as genuine options. Write a continuation rule before the MVP starts; identify the evidence that would change the decision. [P27]

### 6. Sequence feasible work

First identify hard constraints and prerequisites. Compare discretionary jobs within a consistent scoring context. If WSJF fits, calculate relative cost of delay divided by positive relative duration or a defensible size proxy. Preserve the components and assumptions. [P23]

Never treat a relative score as money, combine independently normalized lists, divide by zero, or describe a ranked list as an optimal constrained schedule. Examine how plausible input changes affect the leading candidates. Explain any override with an owner and review date.

### 7. Limit work and release investment incrementally

Use an explicit portfolio workflow with decision criteria, WIP limits, aging visibility, and a named owner for each initiative. Match state names to the adopted baseline or label them as a local design. Remove, defer, or stop work that no longer supports the strategy. [P22, P36]

Distinguish approval to test an MVP from approval to scale. Reserve delivery and validation capacity together. An approved backlog is not evidence that the organization can implement every item simultaneously.

### 8. Operate the feedback loop

Prepare reviews around decisions: continue, change, stop, resolve, or reallocate. Show outcome evidence, spend, forecast changes, flow constraints, and risks. Keep operational portfolio syncs distinct from strategic investment reviews. The official LPM overview offers monthly syncs and quarterly strategic reviews as typical cadences; adapt the actual rhythm to the decision latency and context. [P19]

Publish decision rationale, accountable owner, consequences, affected artifacts, next evidence, and next review date. Do not replace accountable human decisions with an AI-generated ranking or summary.

### 9. Close and learn

Define closure as a meaningful decision: hypothesis validated, investment stopped, work transitioned to routine evolution, or outcome measured. Retain negative findings and disconfirming evidence. Compare forecast assumptions with actual performance; do not rewrite the original forecast to erase learning.

## AI portfolio branch

When AI is material, include variable inference and tool costs, evaluation, data maintenance, human review, failure remediation, and supplier/model changes in the cost model. Separate saved time from cash savings. Use low/base/high scenarios and measure cost per successful outcome. [P32, P33]

Keep risk tolerance, evidence acceptance, investment limits, and escalation ownership explicit. If installed, load the optional `safe-ai-native` skill by its discovered name for AI-Native operating-model design and AI assurance. This skill remains usable without it.

## Quality review before delivery

Check that the proposed structure fits the actual value streams; the outcome measures can be observed; allocations reconcile; constraints are visible; decisions have owners; and the next learning step is affordable.

Reject false precision, overloaded intake, unbounded MVPs, repeated double counting of benefits, and performance comparisons based on unlike teams' story points. Keep official guidance, an organization's policy, and your proposed adaptation visibly distinguishable.

For a review, classify findings by business consequence and confidence. For a plan, provide the smallest coherent next decision and the evidence needed to make it. For an explanation, connect every artifact to its purpose, owner, and feedback loop.

## Output contract

Deliver the requested artifact plus:

1. Operating-model baseline, scope, and assumptions.
2. Decisions and alternatives, with economic or strategic rationale.
3. Funding/capacity reconciliation and outstanding constraints.
4. Outcome evidence, owners, review triggers, and unresolved questions.
5. Sources for framework-specific claims and clear labels for original templates or adaptations.

Use source dates where known. Do not claim that a tool mapping, certificate, ceremony count, or filled template proves organizational conformance or business success.
