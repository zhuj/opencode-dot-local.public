---
name: safe-portfolio
description: Guide SAFe Lean Portfolio Management, value-stream funding, epics, MVPs, WSJF, guardrails, VMO and investment reviews. Distinguish Core and AI-Native portfolio decisions.
metadata:
  cross-skill-refs/optional: "dot-local:safe-ai-native"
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

:
For a full portfolio design or investment review, follow the relevant [decision steps](references/investment-decisions.md) and their source keys. For a single question:

1. Trace one initiative from strategy to observed customer outcome. Define the value streams sharing governance, who can approve or stop investment and what teams can decide. A roadmap is not a budget.
2. Name the beneficiary, baseline, target, horizon, measurement source and owner. Compare the smallest test against genuine alternatives, including doing less or stopping. Decide what evidence would justify scaling before the MVP starts.
3. Reconcile financial commitments, reserves, delivery and validation capacity, scarce skills and dependencies separately. Preserve accounting, contractual and statutory controls. Rank only comparable discretionary work. WSJF divides relative cost of delay by positive relative duration or a defensible size proxy. Keep assumptions and sensitivity visible; never combine independently normalized scores, treat them as cash or claim an optimal schedule.
4. Limit work in progress. Separate permission to test from permission to scale. Review actual outcomes against the original forecast, retaining negative evidence. Name the accountable human decision maker, next review date and conditions for continuing, changing, reallocating or stopping.

## AI portfolio branch

When AI is material, include variable inference and tool costs, evaluation, data maintenance, human review, failure remediation, and supplier/model changes in the cost model. Separate saved time from cash savings. Use low/base/high scenarios and measure cost per successful outcome. [P32, P33]

Keep risk tolerance, evidence acceptance, investment limits, and escalation ownership explicit. If installed, load the optional `dot-local:safe-ai-native` skill by its discovered name for AI-Native operating-model design and AI assurance. This skill remains usable without it.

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
