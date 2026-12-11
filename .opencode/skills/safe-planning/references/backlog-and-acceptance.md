# Backlog and acceptance

## Contents

- Official anchor and sizing
- Decompose around value and learning
- Original worked example
- Write acceptance evidence
- Prioritize and refine
- Review the backlog structure

## Official anchor and sizing

Features fit an ART's PI. Capabilities describe larger solution behavior, frequently spanning ARTs, while also fitting a PI. Stories fit a team's iteration. Epics represent substantial investment hypotheses and may span PIs; they need learning and investment governance. Enablers can appear at multiple sizes, and nonfunctional requirements constrain relevant work across backlogs. Sources: [P13](sources.md#p13), [P14](sources.md#p14), [P17](sources.md#p17).

Treat these as semantic boundaries. If a tool uses the word “epic” for a feature-sized container, document the mapping instead of assuming the tool's hierarchy is the framework's model. A feature can arise locally without a portfolio epic.

## Decompose around value and learning

Begin with the stakeholder problem and the riskiest assumption. Identify a slice that can produce useful evidence soon. Decide whether the next step should deliver production value, validate desirability, test a technical constraint, or prepare a necessary foundation.

Split by customer segment, workflow step, supported scenario, operating environment, data range, or quality level where appropriate. Keep the end-to-end path visible. If a slice consists only of internal infrastructure, label its enabling purpose and connect it to a near-term need.

Do not fill the backlog with speculative implementation tasks before validating the problem. Use a bounded exploration item when uncertainty dominates. Give it a question, time or effort boundary, evidence artifact, and decision to enable. A spike without a question becomes unbounded analysis.

Progressive refinement is supported by the current requirements competency and team refinement guidance. The specific procedure here is practical synthesis. Sources: [P14](sources.md#p14), [P16](sources.md#p16).

## Original worked example

**All names, IDs, measures, and dates below are fictional.**

A service organization wants customers to resolve routine delivery-status questions without contacting support.

| Object | Example | Evidence and boundary |
| --- | --- | --- |
| Investment hypothesis | E-14: self-service tracking may reduce avoidable contacts | Pilot with a defined customer segment; measure contacts per delivered order and failure reports |
| ART feature | F-31: customers can view a trustworthy delivery estimate for one carrier | One carrier and authenticated users; timestamp and unavailable-data behavior included |
| Enabler feature | EF-08: establish a supported carrier data interface | Contract, rate limits, observability, fallback, integration test |
| Team story | S-101: show the latest estimate for an eligible order | Correct order/customer authorization and source timestamp |
| Team story | S-102: explain when the carrier feed is delayed | Staleness threshold and honest user-visible state |
| Exploration story | ES-11: establish whether carrier data covers the pilot cohort | Coverage report and proceed/narrow/stop recommendation |

The labels do not dictate ownership. Teams jointly decide how to deliver the integrated behavior. A single feature may involve several teams while retaining one clear value proposition.

## Write acceptance evidence

Separate item-specific acceptance from shared quality policy. A story's acceptance criteria express behavior and boundaries; the Definition of Done captures shared completeness expectations. Nonfunctional constraints need explicit verification where they apply.

For the fictional S-102:

- Given carrier information exceeds the agreed freshness limit, the customer sees the last known update time and an unavailable estimate.
- When the carrier service fails, the application preserves authorization and provides the agreed fallback.
- The telemetry identifies freshness failures without retaining unnecessary customer data.
- A stakeholder can inspect automated examples and an integrated demonstration.

The exact syntax is optional. Use examples, tables, or executable checks according to the audience. Do not confuse a test implementation with the entire acceptance decision. A business outcome such as contact reduction requires production measurement beyond passing story tests.

When regulated evidence matters, record its owner and required traceability explicitly. This skill plans the work; it does not certify compliance.

## Prioritize and refine

Use relative economic comparison to order competing work, and expose mandatory constraints separately. WSJF uses relative delay cost against relative duration; common inputs consider business/user value, time sensitivity, and risk/opportunity. Source: [P15](sources.md#p15).

Do not mix unrelated scales or treat a close numerical difference as decisive evidence. Rerun the discussion when assumptions change. Document why a dependency, fixed obligation, or scarce resource changes the feasible sequence.

Refinement should remove obsolete requests as well as add detail. Prepare the next decision and nearest execution window. Keep acceptance examples connected to the intended outcome rather than expanding every item into lengthy prose.

## Review the backlog structure

Check that each candidate has understandable value or enabling purpose, a feasible boundary, an owner for clarification, and observable evidence. Verify that the item can be delivered at its stated scope; split it when the answer is no.

Look for missing NFR work, orphan dependencies, duplicated requests, and requirements whose only rationale is “someone asked.” Confirm that the smallest viable delivery slice can be demonstrated and measured. Preserve links to strategy where they help decisions; avoid administrative parent items added solely to satisfy a rigid hierarchy. Sources: [P13](sources.md#p13), [P14](sources.md#p14), [P16](sources.md#p16).
