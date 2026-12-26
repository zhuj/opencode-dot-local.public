# Governance and analysis

## Contents

- [Requirements and evidence](#requirements-and-evidence)
- [Baseline and target comparison](#baseline-and-target-comparison)
- [Transition planning](#transition-planning)
- [Impact analysis](#impact-analysis)
- [Governance decisions and exceptions](#governance-decisions-and-exceptions)
- [Review findings](#review-findings)
- [Maintain the architecture](#maintain-the-architecture)

This reference gives original working procedures for the traceability, analysis, and governance topics described in official sources [T02](sources.md#t02), [T03](sources.md#t03), and [T07](sources.md#t07). Its tables are suggested structures, not normative TOGAF artifact definitions.

## Requirements and evidence

Give each consequential requirement a stable ID, source, owner, rationale, scope, acceptance condition, priority, and revision. Make the acceptance condition observable. “Highly available” is a conversation starter; an availability target with its measurement window, exclusions, and dependency assumptions can be tested.

Use a trace table that supports traversal in both directions:

| Requirement | Business reason | Relevant architecture IDs | Delivery reference | Verification evidence | Owner | Status |
|---|---|---|---|---|---|---|
| R-01 | Preserve a critical service during cutover | Service S-1, consumer C-3, transition T-2 | Migration work item | Rehearsal result and monitored acceptance window | Service owner | Proposed |

Keep the links semantically honest. A test reference shows a verification relationship, not that the test passed. An architecture element associated with a requirement does not prove that it satisfies it. Record the claim and the evidence separately. Use valid ArchiMate relationship types only after checking the chosen version; maintain extra trace metadata outside the model when necessary.

Distinguish principles, requirements, constraints, and decisions operationally: a principle guides repeated choices; a requirement states a needed result; a constraint bounds available choices; a decision records a chosen course and its rationale. These are working distinctions for the playbook. Consult the selected source edition when exact normative wording matters.

## Baseline and target comparison

1. Fix the comparison scope and dates. Baseline means an identified state, not necessarily every current fact in every system. Target means an identified intended state, not whatever was last drawn.
2. Match stable identities before comparing labels. Preserve a canonical identity where an entity persists; use explicit replacement links where identity changes.
3. Compare both elements and relationships. The same applications may remain while responsibilities, service consumers, data ownership, or operating assumptions change substantially.
4. Classify each material difference as retain, add, modify, replace, retire, or unresolved. Include required qualities and constraints that a structural diff cannot detect.
5. Attach evidence, rationale, impacts, owner, and a proposed action. Do not turn every difference into mandatory work; some differences are harmless or intentional.
6. Check whether the target addresses each agreed problem. A target can be different without being better.

Suggested gap register:

| Gap ID | Baseline fact | Target intent | Change type | Affected IDs and consumers | Evidence/confidence | Dependency | Owner |
|---|---|---|---|---|---|---|---|
| G-01 | Two services independently own customer contact data | One ownership rule with explicit synchronization | Modify | Information I-1; services S-1/S-2 | Inventory confirmed; conflict behavior untested | Ownership decision D-2 | Data owner |

The `G-01` label is a register identifier. It does not imply a particular ArchiMate element type. When modeling in v4, consult the version reference before using legacy migration concepts. A gap register remains valid regardless of the modeling vocabulary.

## Transition planning

Represent a transition as a coherent operating state with explicit entry and exit conditions. A calendar milestone alone does not prove that the enterprise can operate in that state. Check people, processes, information, applications, technology, and external dependencies together.

For each work package, state the capability or service effect, deliverable, prerequisite, responsible owner, cost/time uncertainty, acceptance evidence, and migration consequence. Where useful, link a work package to model elements using the selected language's valid relationships. Do not force project-management semantics into an unsupported relationship.

Sequence by dependencies and viable states, then consider value, urgency, capacity, and uncertainty. Treat schedules generated from estimates as scenarios until owners accept them. Separate an optimization recommendation from an authorized commitment of money or resources.

Typical dependencies include:

- Information ownership before synchronization design.
- Consumer discovery before interface removal.
- Capacity and resilience evidence before traffic cutover.
- Operational support and incident handling before service handover.
- Data reconciliation and retention decisions before retiring the source.
- Rollback feasibility before making the change irreversible.

Identify what can coexist during migration and what must switch together. For every cutover, name the observation window, success signals, failure signals, decision owner, rollback mechanism, and data reconciliation approach. If rollback cannot restore state, call that out and design a recovery path. Avoid invented numerical thresholds; use supplied requirements or mark proposed thresholds for decision.

## Impact analysis

Define the change first: removal, modification, failure, ownership transfer, policy change, or dependency change. Then define which relationships may propagate an effect and in which direction. An arbitrary graph reachability result is not a business impact assessment.

For each candidate impacted item, retain the path, its relationship meanings, intermediate assumptions, and evidence. Distinguish direct dependence from inferred dependence. Reuse already-known constraints about redundancy, optional behavior, alternate providers, caching, and transition state. An application connected through an association is not automatically an outage victim.

Report three classes:

| Class | Meaning | Next step |
|---|---|---|
| Confirmed impact | Dependency and failure/change condition are evidenced | Plan mitigation and verification |
| Plausible impact | There is a meaningful path but a condition is unresolved | Ask the responsible owner or test the condition |
| No impact established | Current evidence does not establish propagation | Explain scope and missing evidence; do not claim immunity |

For large models, start with the service or capability being changed, use a bounded neighborhood, and expand only where meaningful paths require it. Provide a compact decision view and a separate path/evidence table. Keep model completeness and observation date visible.

## Governance decisions and exceptions

Make decision rights explicit. A reviewer can recommend, an accountable owner can accept a risk within their remit, and an implementation team can provide evidence; these roles may be different people. Do not invent approvals or send messages on the user's behalf without authorization.

Record decisions with context, alternatives, chosen option, rationale, consequences, owner, date, status, and revisit trigger. If the `architecture-decision-records` skill is available and the user needs a maintained ADR, load it; otherwise use this minimal structure. An ADR is an optional documentation aid, not a prerequisite for all architecture work.

For an exception, record:

- The exact requirement or principle affected and the deviation.
- Business reason and alternatives considered.
- Scope and duration of the exception.
- Consequences, compensating measures, and evidence.
- Accountable accepting owner and approval status.
- Expiry/review trigger and a remediation or retirement path.

Do not quietly alter a requirement to make a failing design appear compliant. Preserve the original requirement and the decision that changes it, if such a decision is authorized. Keep accepted deviations visible to downstream consumers.

## Review findings

Use findings that another person can act on:

| Field | Required meaning |
|---|---|
| ID and severity | Stable reference and consequence-based priority |
| Affected scope | Model IDs, view, state, requirement, or delivery item |
| Observation | What the evidence actually shows |
| Consequence | Why the issue matters to the stated decision |
| Evidence | Source and date; separate inference from observation |
| Recommendation | Smallest useful correction or investigation |
| Owner and status | Who can resolve it and whether it is accepted |

Separate syntactic defects, semantic ambiguity, unsupported claims, missing evidence, and business trade-offs. Prioritize a reversed service dependency affecting an impact decision above cosmetic alignment. Do not invent a universal compliance percentage from heterogeneous findings.

## Maintain the architecture

Define when evidence expires and which changes trigger review: new service consumers, changed information ownership, a material incident, a vendor lifecycle event, new business strategy, or an invalidated assumption. Maintain accepted decisions and operational observations alongside the model.

Compare intended outcomes with observed outcomes. When benefits fail to appear, revisit the causal assumptions and operational adoption; do not merely mark the implementation complete. Update or retire views that no longer support a real decision.
