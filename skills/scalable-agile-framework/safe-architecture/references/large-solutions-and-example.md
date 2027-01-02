# Large solutions and worked example

## Contents

- Official anchors
- Coordinate system behavior
- Integrate hardware and suppliers
- Use models purposefully
- Original end-to-end example
- Review the example's evidence

## Official anchors

Large-solution guidance covers multiple value streams, ARTs, suppliers, and engineering disciplines. It distinguishes nested streams contributing to one integrated solution from networked streams delivering related solutions. Lean systems engineering emphasizes incremental learning and evidence, including assurance throughout development. Sources: [A10](sources.md#a10), [A08](sources.md#a08), [A09](sources.md#a09).

The methods and example below are original application guidance.

## Coordinate system behavior

Start from shared behavior, interfaces, quality constraints, and the operational customer. Assign content, technical, and delivery responsibilities without making every local decision traverse all levels.

Define integration milestones by the evidence they produce. A date with no tested behavior is weak evidence of progress. Keep critical interfaces and assumptions visible across ART plans, and reconcile incompatible local decisions early.

A large solution may contain independently evolving parts. Establish compatibility boundaries that allow this independence while preserving required whole-system behavior. Avoid both extremes: forcing unrelated components to release together, or declaring independence where customers depend on their combined behavior.

## Integrate hardware and suppliers

Account for prototypes, manufacturing, certification where explicitly applicable, long-lead components, field installation, and replacement costs. Synchronize engineering learning without claiming all technologies can change at the same speed.

Use progressively realistic integration: models, simulated interfaces, representative devices, controlled pilots, and operational observation. Identify what each stage cannot establish. A simulated radio link, for example, cannot prove behavior under every physical interference condition.

For suppliers, agree the interface, evidence, version compatibility, change notice, acceptance responsibility, and escalation route. Preserve a fallback where economically reasonable. Distinguish contractual obligations from forecast assumptions and from independently verified results. Sources: [A08](sources.md#a08), [A10](sources.md#a10).

## Use models purposefully

Use a system model when it helps answer a question that prose or a simple view cannot answer efficiently. Record its purpose, scope, assumptions, parameter sources, baseline, owner, and validation evidence.

A model may support interfaces, behavior, physical constraints, simulation, or impact analysis. Keep links to the implemented configuration. Do not treat model completeness or diagram count as proof of system correctness.

For MBSE work, follow the organization's chosen notation and toolchain. The detailed official SAFe MBSE article was not accessible during this review; this skill does not claim an exact prescribed model taxonomy. Modeling here is complementary engineering practice consistent with the public solution-intent and systems-engineering anchors. Sources: [A02](sources.md#a02), [A09](sources.md#a09), [G01](sources.md#g01).

## Original end-to-end example

**Beacon is fictional. All identifiers, targets, timing, and design choices are illustrative. No tests or business results are claimed to have occurred.**

Beacon helps operators see whether remote equipment is reachable. A device ART develops gateway software; a cloud ART develops ingestion and an operator console. A supplier provides a radio module. Connectivity is intermittent, and installed gateways cannot all be upgraded at once.

The business hypothesis is that trustworthy connectivity status will reduce unnecessary dispatches. A pilot will establish the baseline and test that hypothesis. The immediate capability is reliable status visibility for a limited device cohort.

### Context and intent

Fixed for the proposed pilot: existing device identities and supported radio-module interfaces must remain compatible, as supplied by the fictional product constraints. Variable: buffering strategy, heartbeat interval, and storage design remain open until evidence supports a decision.

The architecture question is how to distinguish an unreachable device from delayed telemetry. Compare direct cloud polling with gateway-originated heartbeat events carrying explicit time and sequence information. Evaluate connectivity assumptions, battery cost, operator interpretation, and rollout compatibility.

A proposed decision selects the heartbeat approach for an experiment, accepting extra ordering/deduplication complexity. It remains proposed until the fictional decision owners accept it.

### Delivery and traceability

| ID | Item | Link and intended evidence |
| --- | --- | --- |
| N-01 | Operators need trustworthy reachability information | Connect to pilot outcome measurement |
| C-01 | Device-to-console reachability status | Implement through both ARTs |
| F-01 | Console shows last confirmed status and uncertainty | Verify end-to-end user behavior |
| F-02 | Gateway emits compatible heartbeat events | Verify protocol and device behavior |
| Q-01 | A missing heartbeat changes status within the agreed observation window | Verify controlled disconnection cases |
| D-01 | Proposed event-time heartbeat design | Link alternatives, assumptions, and experiment |
| E-01 | Versioned contract, simulator, and deduplication support | Enable F-01/F-02 and failure tests |
| T-01 | Disconnect, reconnect, duplicate, delayed, and clock-error scenarios | Record actual result against a configuration |
| R-01 | Pilot device/cloud configuration manifest | Identify exactly what was deployed |
| M-01 | Operator actions and unnecessary dispatch rate | Test the business hypothesis after release |

Relationships are many-to-many. Q-01 constrains both ARTs; T-01 examines their interaction. Neither ART can prove C-01 solely with a local unit test.

### Sequencing and feedback

First agree the protocol and uncertainty semantics, then test them with a simulator. Introduce a small compatible gateway slice and integrate the cloud display. Use representative devices before broad pilot exposure.

If clock uncertainty makes the proposed interpretation unreliable, revisit D-01 before investing in scale. If the pilot works technically but does not reduce unnecessary dispatches, revisit the product hypothesis rather than declaring success from completed features.

## Review the example's evidence

Ask whether context assumptions were tested, the supplier interface was actually verified, quality thresholds were accepted, and results refer to the deployed configuration. Distinguish planned tests from completed evidence.

The architecture is useful when it makes these questions answerable and supports the next decision. It is not complete merely because all rows have identifiers. Sources for underlying traceability and integrated evidence concepts: [A02](sources.md#a02), [A11](sources.md#a11), [A20](sources.md#a20).
