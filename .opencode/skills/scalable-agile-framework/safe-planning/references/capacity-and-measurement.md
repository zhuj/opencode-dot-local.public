# Capacity and measurement

## Contents

- Official anchor
- Build a capacity forecast
- Choose useful flow measures
- Report predictability with an explicit convention
- Read measurements critically
- Original capacity example

## Official anchor

Core SAFe uses PI cadence while supporting continuous value delivery. Its flow measures cover work distribution, throughput, elapsed time, WIP, efficiency, and predictability. WSJF compares relative delay cost with relative duration. Sources: [P01](sources.md#p01), [P25](sources.md#p25), [P15](sources.md#p15).

The forecasting and reporting methods below are practical synthesis. They do not define a new official metric.

## Build a capacity forecast

Choose units that the team understands and can maintain. Historical throughput may support a forecast when item classes are reasonably comparable. Team-specific story points can support local planning when calibration is stable. Neither method creates comparability between unrelated teams.

Record availability, ongoing work, operational demand, shared specialists, learning, and uncertainty. Capacity is constrained by skills and dependencies as well as total effort. A team with spare hours cannot necessarily replace a scarce specialist.

Use a plausible range when uncertainty is substantial. Explain the observation window and changes since the history was collected. New teams, new technology, large shifts in work mix, and altered Definition of Done weaken historical extrapolation.

Include uncommitted objectives in demand. Preserve innovation and planning time as intentional capacity. Do not count the same person's availability in several team plans. Sources for underlying principles: [P03](sources.md#p03), [P21](sources.md#p21), [P27](sources.md#p27).

## Choose useful flow measures

| Measure | Useful operational question | Definition to publish |
| --- | --- | --- |
| Distribution | Is the mix of work consistent with intent? | Categories, period, unit, and treatment of split items |
| Velocity / throughput | How much comparable work finishes? | Item class, completion rule, and interval |
| Time | Where does delivery wait? | Start/end boundaries and elapsed-time treatment |
| Load | How much work is underway? | Included states and blocked-work handling |
| Efficiency | How much elapsed time is active work? | Active-time collection method and exclusions |
| Predictability | How does achieved value compare with the declared plan? | Scoring authority, baseline, aggregation, uncommitted treatment |

Official metric vocabulary: [P25](sources.md#p25). Table questions and definition safeguards are original.

Add outcome, quality, and human-system measures where necessary. Faster completion can coexist with poor adoption, defects, or unsustainable work. State what decision each metric will inform; remove a metric that creates reporting effort without useful action.

## Report predictability with an explicit convention

Before calculating, record:

1. The framework edition or local reporting policy.
2. Which objectives were committed at the baseline.
3. Who assigned planned and achieved business value.
4. How changed, cancelled, shared, and uncommitted objectives are handled.
5. Whether aggregation is a mean of team ratios or a ratio of totals.
6. The treatment of missing data and a zero planned denominator.

These choices change the result. Do not publish a percentage without them.

The publicly accessible 2023 objectives article says uncommitted objectives do not count toward predictability but does not fully specify the arithmetic. The current detailed PI Objectives page was fetch-blocked during this review. Therefore this skill does not certify a current universal formula. Source and access note: [P26](sources.md#p26), [P30](sources.md#p30).

If the user's approved reporting convention excludes planned uncommitted value and includes its delivered value, implement that convention and label it explicitly. If a different rule is used, document it and avoid comparing the resulting percentages as if identical. Do not silently clamp results or invent missing scores. Keep achieved customer outcomes separate from these relative business-value scores.

## Read measurements critically

Look for changing item sizes, moving start/end boundaries, excluding blocked work, and rebaselining after failure. Improvements in a metric may reflect a definition change rather than a system change.

Inspect distributions and aging work rather than only averages. Pair quantitative signals with direct observation of bottlenecks. Use a small improvement experiment and evaluate its effect before prescribing broad organizational change.

Do not rank individuals or teams by velocity. Do not equate utilization with value flow. The economic and systems principles favor whole-system outcomes over optimizing a local activity score. Source: [P27](sources.md#p27).

## Original capacity example

**Fictional illustration, not a recommended allocation.**

A team has 100 available effort units after known leave. It expects 20 units of operational work, reserves 10 for learning and improvement, and carries 15 of already-started work. That leaves 55 units for additional planned delivery before any further uncertainty adjustment.

A proposed objective set needs 70 units, including 12 for an uncommitted objective. The plan is overloaded by 15 units. Removing “uncommitted” from the arithmetic would conceal 12 units of real work. Options include reducing scope, changing sequence, revisiting an operational assumption with evidence, or altering a milestone.

The arithmetic is only an initial screen. A scarce testing environment or specialist may lower feasible delivery further. Explain that constraint before claiming the plan fits.
