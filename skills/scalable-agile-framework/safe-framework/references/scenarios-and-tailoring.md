# Scenarios and tailoring

The following are original application scenarios. They use official and empirical material as context, not promises that a particular design will work. Record the adopted model and local constraints for each case.

## Contents

- [Small product organization](#small-product-organization)
- [Several software teams](#several-software-teams)
- [Shared platform](#shared-platform)
- [Hardware and cyber-physical systems](#hardware-and-cyber-physical-systems)
- [Regulated and government delivery](#regulated-and-government-delivery)
- [Distributed and supplier-heavy work](#distributed-and-supplier-heavy-work)
- [AI product and AI-native transition](#ai-product-and-ai-native-transition)
- [Mixed and legacy organizations](#mixed-and-legacy-organizations)

## Small product organization

**Situation:** Two autonomous teams, limited cross-team integration, one product sponsor.

**Approach:** First improve shared product intent, discovery, quality, and team flow. Identify the actual cost of coordination before adding ART roles and ceremonies. Borrow a useful practice only with its purpose and owner explicit; do not claim complete SAFe adoption from selected techniques.

**Outputs:** A product outcome, shared dependency policy, release/evidence path, and a review date. Evaluate a larger model only if coupling or investment complexity justifies it. SME research provides contextual cases, not a universal size threshold. [F27](sources.md#f27)

## Several software teams

**Situation:** Multiple teams can finish local work, but a customer capability requires coordinated changes.

**Approach:** Map the end-to-end customer capability, give content/technical/flow decisions clear ownership, integrate continuously, and synchronize planning around demonstrable increments. Use Core ART-level alignment when it addresses real coupling.

**Outputs:** ART boundary, feature/story traceability, dependency board, NFR evidence, usable System Demo, and a feedback decision. Measure integrated lead time and customer task success, not only team completion. The Core team/ART discipline describes this coordination and engineering concern. [F07](sources.md#f07)

## Shared platform

**Situation:** Several product ARTs depend on a platform team with competing requests.

**Approach:** Treat consuming teams as customers. Define services, interfaces, compatibility policy, reliability expectations, and a transparent prioritization mechanism. Create self-service where it removes repeated waiting. Fund platform enablers in relation to consumption and risk rather than hiding them as miscellaneous technical work.

**Outputs:** Consumer map, service contract, platform roadmap, adoption/migration plan, dependency classes, and an exception path. Inspect consumer delivery time and platform reliability together. Do not use a shared platform as an all-purpose approval authority.

## Hardware and cyber-physical systems

**Situation:** Software, electronics, mechanics, production equipment, and suppliers have different lead times.

**Approach:** Coordinate learning and integration points while acknowledging physical constraints. Use simulation, prototypes, test rigs, and progressive interface validation to retire uncertainty before irreversible tooling or procurement decisions. Preserve alternative designs until evidence or lead-time economics justify selection.

**Outputs:** System context, evolving solution intent, supplier/interface map, long-lead register, integration schedule, verification evidence, and explicit release constraints. Track model, bench, hardware-in-loop, and field evidence separately; a simulated result is not a physical qualification result.

Large-solution guidance and hardware offerings address these domains, but course descriptions do not provide the licensed engineering workbook. [F10](sources.md#f10), [F47](sources.md#f47), [F48](sources.md#f48)

## Regulated and government delivery

**Situation:** Assurance, procurement, budget law, or external authorization constrains release.

**Approach:** Identify applicable obligations with qualified domain owners. Put required evidence and decisions into the work flow early. Build traceability from requirement/constraint to implementation and evaluation. Use risk-based evidence frequency without claiming SAFe removes statutory authority.

**Outputs:** Obligation/evidence matrix, assurance owner, approval boundary, incremental review points, procurement dependencies, and auditable decisions. Preserve externally fixed dates as constraints; expose flexible scope and delivery options around them.

The Dutch Tax and Customs Administration case is a publisher-hosted implementation account. It illustrates a government context and reported experience; it is not an independent guarantee of outcomes. [F29](sources.md#f29)

## Distributed and supplier-heavy work

**Situation:** Participants span time zones and external organizations.

**Approach:** Publish intent and draft questions asynchronously; reserve live overlap for negotiations and decisions. Rotate inconvenience where feasible. Provide an accessible common board and record decisions, unresolved dissent, owners, and next actions. A supplier commitment needs explicit acceptance evidence and contractual context.

**Outputs:** Decision windows, asynchronous pre-read, owner/consumer dependency records, interface contracts, integration evidence, and escalation expectations. Do not turn another team's unconfirmed draft into a committed dependency.

If a supplier cannot change its cadence, map the interface and learn earlier with substitutes/test doubles where justified. Keep the limitation visible. Use cross-ART/solution coordination when a common integrated product requires it. [F10](sources.md#f10), [F25](sources.md#f25)

## AI product and AI-native transition

**Situation A:** A Core ART adds a retrieval assistant to a product. Retain the Core operating model if appropriate, add data rights, representative evaluation, monitored rollout, and accountable human decisions. An AI feature does not by itself justify changing every planning event.

**Situation B:** An organization deliberately changes how humans and agents discover, specify, build, validate, and release. Assess AI-Native readiness, outcome measurement, evaluation capacity, governed context, and human responsibilities. Pilot one measurable slice, then decide whether to expand.

**Outputs:** Model decision, outcome hypothesis, authorized workflow, evaluation dataset/thresholds, operating cost and review capacity, release gate, monitoring, and rollback. Use `dot-local:safe-ai-native` if installed; keep its event and role definitions separate from Core. [F02](sources.md#f02)

## Mixed and legacy organizations

**Situation:** Stable teams coexist with project contracts, shared departments, and legacy planning.

**Approach:** Make the coexistence explicit. Identify which authority sets priorities when project and product demands conflict. Define minimum interface agreements between operating models, then reduce duplicated controls as evidence permits. An organization-wide vocabulary migration cannot remove an unresolved financial or contractual constraint.

**Outputs:** Boundary contract, priority arbitration, capacity policy, migration horizon, and evidence for the next change. A financial-corporation study documents the costs of ART/value-stream misalignment and competing project structures; use it to inspect similar risks. [F26](sources.md#f26)
