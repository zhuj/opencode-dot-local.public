# Delivery and operations

## Contents

- Official and complementary anchors
- Design the delivery path
- Build quality into small changes
- Integrate across boundaries
- Separate deployment, release, and value
- Close the operational loop

## Official and complementary anchors

SAFe's delivery guidance connects exploration, integration, deployment, and release on demand, with quality built into work. DORA's continuous-delivery material is complementary guidance on keeping changes deployable through technical practices and collaboration. Sources: [A01](sources.md#a01), [A18](sources.md#a18), [A17](sources.md#a17).

The pipeline design and evidence table below are original recommendations. Do not infer that buying a CI product implements the operating model.

## Design the delivery path

Map one representative change from idea to observed use. Identify queues, handoffs, environments, manual decisions, and failure recovery. Use this map to choose an improvement with a measurable effect.

Keep the pipeline's architecture connected to the system's architecture. Independently deployable components need compatible contracts and ownership. A release that always requires every team to coordinate may indicate genuine system constraints or avoidable coupling; investigate before prescribing a tool.

| Stage or concern | Design question | Evidence to retain |
| --- | --- | --- |
| Exploration | What useful hypothesis or need justifies the change? | Decision, experiment, or accepted behavior |
| Build and integration | Can the intended components work together? | Reproducible artifact and relevant checks |
| Deployment | Can this configuration reach the intended environment safely? | Configuration identity and deployment result |
| Release | Who receives the behavior and under which constraints? | Exposure decision and support readiness |
| Operation | Does actual behavior meet expectations? | User-relevant observations and incidents |

Use the organization's names and boundaries. A pipeline can share infrastructure while teams retain clear responsibility for the changes they introduce.

## Build quality into small changes

Choose checks that address the change's material risks. Keep fast deterministic feedback close to development. Run broader integration, performance, resilience, or hardware tests where they provide necessary evidence.

Make test environments and data maintainable. A flaky test suite weakens trust; failures need diagnosis rather than routine ignoring. Record limitations when test conditions differ materially from operation.

Version the production artifacts needed to reproduce a release, including configuration and migration information. Protect credentials and sensitive data through the established delivery controls. These recommendations follow the complementary continuous-delivery capabilities in [A17](sources.md#a17); exact implementations are contextual.

Do not defer required quality work simply to maintain a feature forecast. If a check is expensive, improve how it supplies evidence or reduce unnecessary repetitions; do not silently remove the underlying requirement.

## Integrate across boundaries

Agree contracts, compatibility policy, ownership, and realistic test doubles before dependent work relies on an interface. Exercise failure behavior as well as the happy path.

Use representative end-to-end slices early. A set of passing component tests does not establish that the combined system works. Record which dependencies are real, simulated, or unavailable so stakeholders understand what the demonstration supports.

For shared environments, make contention and setup delay visible as delivery constraints. Treat integration tooling as supported product capability when many teams depend on it. System demonstrations provide integrated progress evidence; they are not substitutes for all required engineering verification. Sources: [A08](sources.md#a08), [A20](sources.md#a20).

## Separate deployment, release, and value

A deployed artifact may remain unexposed to users. A released capability may still fail to produce the intended outcome. Name these different states in planning and reporting.

Choose release exposure, monitoring, and recovery based on the product context. Feature controls, limited cohorts, and staged rollout are possible techniques, not universal mandates. For data changes, consider compatibility and forward recovery as well as code rollback; reverting a binary may not undo a state transformation.

For a physical product or externally controlled environment, delivery constraints can make release timing different from software build cadence. Preserve the ability to learn and prepare evidence even when installation is infrequent. Sources: [A05](sources.md#a05), [A18](sources.md#a18).

## Close the operational loop

Identify who owns service health, incidents, support knowledge, and improvement. Connect operational observations to the relevant version and design decisions.

Use incidents and user feedback to revisit assumptions, quality targets, and runway priorities. Distinguish a one-time defect from a structural weakness that repeatedly generates work.

Measure actual user-relevant behavior rather than only infrastructure activity. Appropriate service indicators and objectives can help, but they do not replace customer outcome measures. Source: [A15](sources.md#a15).

When the evidence supports release under the supplied policy, proceed through that policy. Do not add speculative approval gates. When a known requirement lacks evidence, state the concrete gap and the smallest useful action to resolve it.
