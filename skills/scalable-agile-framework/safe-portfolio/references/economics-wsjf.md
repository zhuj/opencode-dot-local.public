# Funding, economics, and WSJF

## Contents

- Source anchors
- Reconcile funding and capacity
- Establish investment policies
- Sequence with WSJF
- Worked example and sensitivity
- AI unit economics and financial evidence

## Source anchors

Lean Budgets fund value streams within approved portfolio funding. [P20] The funding-transition competency describes moving from temporary project requests toward persistent capacity, infrastructure, and tools. [P28] WSJF estimates relative cost of delay divided by relative job duration; the numerator considers user/business value, time criticality, and risk reduction or opportunity enablement. [P23] The procedures and numerical examples below are original application guidance.

## Reconcile funding and capacity

Choose a common currency, price basis, and time period. Separate one-time change costs, recurring operation, shared capability costs, supplier commitments, and contingency. Identify whether estimates include tax, inflation, overhead, and the cost of internal capacity. Use the organization's financial policy for these choices.

Create a reconciliation table in which allocations plus reserves equal the authorized envelope. Keep commitments, forecast spend, and cash spend distinct. An unspent amount can already be committed; an accounting charge can differ from cash timing.

Illustrative annual envelope: 1,200,000 units = customer services 550,000 + platform 300,000 + operations/security 200,000 + unallocated reserve 150,000. This is an example of reconciliation, not a recommended allocation mix. If shared platform cost is already in its own allocation, show consumer attribution separately without adding it again to portfolio totals.

Add a capacity view for scarce skills, release constraints, and supplier lead times. A portfolio that is financially affordable may still be infeasible. Forecast ranges where uncertainty is material; do not convert relative story points across teams into a common labor currency.

## Establish investment policies

Design explicit policies for:

- Balance among sustaining current products, growth, exploration, and retirement.
- Capacity reserved for reliability, maintenance, architecture, discovery, and customer features.
- Thresholds and evidence for significant initiatives or changes.
- Business-owner participation in ongoing economic decisions.

These are useful guardrail design purposes. Validate exact terminology and requirements against the adopted SAFe baseline and local policy: the dedicated Guardrails article was not retrievable. [P37] Avoid universal percentage prescriptions.

For collaborative investment planning, give participants the same envelope, options, estimates, constraints, and outcome evidence. Compare allocations, surface disagreements, reconcile feasible choices, and publish accountable decisions. The current knowledge-base label is “Strategic Investment Planning (Participatory Budgeting)”; full article detail was not accessible. [P38] Do not depend on CoFund or Collaborate: both were retired in November 2025. [P39]

Preserve legal/accounting classifications and independent financial review where applicable. A change in portfolio management does not itself authorize changing capitalization, appropriation restrictions, or contract terms.

## Sequence with WSJF

Use WSJF when several feasible jobs compete for scarce delivery capacity and relative estimates are credible. It supports a conversation about sequencing; it does not solve every allocation problem.

1. Define the comparison set and common scoring anchors.
2. Separate unavoidable constraints, prerequisites, and mutually exclusive alternatives.
3. Estimate each cost-of-delay component consistently. Record supporting evidence and confidence.
4. Estimate positive remaining duration, or explain why relative size is a useful proxy.
5. Calculate the score, show intermediate values, and retain ties.
6. Test sensitivity and discuss overrides. Record a review trigger as information changes.

Formula:

`WSJF = (user/business value + time criticality + risk reduction/opportunity enablement) / duration_or_size`

Reject missing, nonnumeric, negative, infinite, or zero denominator inputs. Do not silently replace missing values with zero. A zero numerator can be legitimate if the scoring method permits it, but clarify what that means. Do not combine scores from groups using different normalization or scoring anchors. Ignore sunk cost when evaluating future sequence, while preserving unavoidable future termination costs.

## Worked example and sensitivity

Illustrative scores using one shared relative scale:

| Job | Value | Time criticality | Risk reduction / enablement | Size | CoD total | WSJF |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Customer trial | 8 | 5 | 3 | 3 | 16 | 5.33 |
| Data migration | 8 | 8 | 5 | 5 | 21 | 4.20 |
| Platform upgrade | 5 | 3 | 8 | 8 | 16 | 2.00 |

On these estimates, Customer trial ranks first. If its size is 5 rather than 3, its score becomes 3.20 and Data migration moves ahead. The decision is sensitive to this estimate; use a short investigation if it can resolve the uncertainty economically.

If Customer trial depends on Platform upgrade, the displayed ranking is not a feasible execution schedule. Compare the dependent bundle, find a smaller enabling slice, or sequence other ready work while removing the constraint. Also check whether independent teams could execute work concurrently. Do not hide these choices in an unexplained score adjustment.

The calculations do not establish monetary ROI, statistical certainty, or a globally optimal schedule. Hard dates, lumpy capacity, multiple resources, or nonlinear benefits may require an explicit constrained model instead of a ratio ranking.

## AI unit economics and financial evidence

The AI-Native ROI guidance highlights data, infrastructure, development, licensing, and variable inference costs. It links forecast economics with actual financial outcomes. [P33]

Build an original model at the unit of value delivered:

`net_period_benefit = measured_incremental_benefit - incremental_operating_cost`

`simple_period_ROI = (period_benefit - period_total_cost) / period_total_cost`

State the time period and accounting convention; a one-period ratio is not NPV or annualized return. If costs are zero or negative, report that this ratio is undefined rather than dividing. Model timing separately when comparing multi-year investments.

For AI, count successful completed outcomes, not just requests or tokens. Include retries, tool calls, evaluation, human correction, data refresh and incidents. Model low/base/high adoption and cost. An efficiency improvement that frees 100 hours is capacity evidence; it becomes a cash saving only if an actual cost is avoided. Describe the conversion mechanism and avoid double counting the same capacity as both cash saving and added revenue.
