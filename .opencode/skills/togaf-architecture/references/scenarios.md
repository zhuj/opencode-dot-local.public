# Practical architecture scenarios

## Contents

- [How to use these scenarios](#how-to-use-these-scenarios)
- [Application portfolio rationalization](#application-portfolio-rationalization)
- [Cloud or platform migration](#cloud-or-platform-migration)
- [Merger and operating-model integration](#merger-and-operating-model-integration)
- [Digital product and API change](#digital-product-and-api-change)
- [Data ownership and master data](#data-ownership-and-master-data)
- [Resilience and critical-service review](#resilience-and-critical-service-review)
- [Security-driven architecture change](#security-driven-architecture-change)
- [Capability investment and modernization](#capability-investment-and-modernization)
- [AI-enabled service introduction](#ai-enabled-service-introduction)
- [Read and challenge an existing architecture](#read-and-challenge-an-existing-architecture)

## How to use these scenarios

These are original reusable exercises and practice patterns. They are not reported case-study outcomes or mandatory TOGAF workflows. The official ArchiSurance example is a separate, fictional teaching case about an insurance-company merger and subsequent change [T10](sources.md#t10); do not treat its assumptions as facts about a user's organization.

Start with the decision and evidence. Select ArchiMate concepts only after pinning the language version and consulting the language skill. Use the ADM areas as a navigation aid: A for framing; B/C/D for relevant architecture; E/F for transition choices; G/H for implementation evidence and change. Do not produce every possible view.

## Application portfolio rationalization

**Question:** Which overlapping applications can be consolidated without losing business value or creating unacceptable dependency risk?

**Inputs:** Application/service inventory, business capability and process coverage, consumers, data ownership, operating cost ranges, lifecycle constraints, incidents, and known obligations.

**Work:** Establish what each application actually provides, who relies on it, and which capabilities require distinct treatment. Compare retain, improve, consolidate, replace, and retire options using explicit criteria. Verify whether superficially duplicate applications differ in regulation, geography, workflow, latency, or data ownership. Build a transition that preserves consumers and information.

**Views:** Capability-to-application coverage matrix; service-consumer dependency view; target responsibilities; migration sequence.

**Decision output:** Candidate dispositions with evidence, confidence, affected owners, transition cost/risk, and prerequisites. Avoid scoring an application “redundant” merely because another application has the same name or vendor category.

## Cloud or platform migration

**Question:** Which responsibilities should move, and which transition preserves service quality and operational control?

**Inputs:** Service and consumer contracts, current deployment, information classifications, quality requirements, capacity and cost evidence, operational ownership, and platform constraints.

**Work:** Separate a platform choice from the business-service responsibility it supports. Compare plausible deployment and migration options. Investigate identity, connectivity, data movement, shared dependencies, support processes, and failure behavior. Model intermediate operation, cutover, and rollback/recovery.

**Views:** Service-to-application-to-technology chain; deployment and external dependencies; transition-state matrix; quality requirement evidence.

**Decision output:** An option recommendation with conditional assumptions, migration gates, operating ownership, and verification expectations. A target technology diagram alone is insufficient evidence of successful migration.

## Merger and operating-model integration

**Question:** What should become shared across the combined enterprise, and what should remain deliberately different?

**Inputs:** Both organizations' services, capabilities, organizational responsibilities, terminology, information ownership, applications, contracts, and target business outcomes.

**Work:** Reconcile meanings before merging identifiers. A shared label may hide different responsibilities; different labels may refer to the same business concept. Compare centralized, federated, and staged options. Identify temporary coexistence, cross-organization dependencies, and conflicting constraints.

**Views:** Common capability map with ownership overlays; business-service comparison; information responsibility matrix; target and transition arrangements.

**Decision output:** Explicit decisions about harmonization, retained variation, sequencing, and unresolved ownership. Preserve source identities until equivalence is evidenced. Do not copy a case-study merger pattern as a universal solution.

## Digital product and API change

**Question:** How can the product add a new customer outcome while preserving clear responsibilities and consumer compatibility?

**Inputs:** User/business scenario, service outcomes, consumers, business information, application responsibilities, contracts, security assumptions, and operational measures.

**Work:** Trace the outcome to the needed capabilities and behaviors. Locate the boundary between business service, application behavior, exposed interface, and technical deployment. Identify which consumers change and which can continue unchanged. Hand detailed contracts and interaction sequences to an appropriate design notation or specification.

**Views:** Outcome and capability context; application/service cooperation; information exchange; delivery dependency view.

**Decision output:** Responsibility allocation, affected interfaces, compatibility strategy, quality constraints, implementation slices, and acceptance evidence. Do not use an unlabeled arrow as a substitute for a defined interaction or information flow.

## Data ownership and master data

**Question:** Who can assert, change, and distribute a business fact, and how should disagreements be resolved?

**Inputs:** Business definitions, authoritative sources, stewardship, consumer uses, lifecycle, data quality evidence, and current synchronization behavior.

**Work:** Separate business meaning from application data representations and physical storage. Establish ownership and decision rights before selecting a technical platform. Explore centralized authority, domain ownership with published contracts, or controlled synchronization where justified. Model conflict, correction, and retirement scenarios.

**Views:** Information ownership matrix; application access/flow view; lifecycle and stewardship responsibilities; target synchronization dependencies.

**Decision output:** An ownership and distribution policy with explicit exceptions, expected quality, migration/reconciliation steps, and evidence. A “single source of truth” label does not prove authority, consistency, or quality.

## Resilience and critical-service review

**Question:** Which dependencies can prevent delivery of a critical business outcome, and which changes reduce the material risk?

**Inputs:** Critical services, operating context, failure scenarios, dependency inventory, recovery expectations, incident evidence, and tested recovery behavior.

**Work:** Trace meaningful dependencies across people, information, applications, technology, suppliers, and facilities where relevant. Distinguish a shared component from a shared failure cause. Investigate redundancy conditions and operating procedures. Test plausible failures and recovery paths; do not infer resilience solely from duplicate boxes.

**Views:** Critical-service support chain; dependency evidence table; failure/recovery scenario; proposed mitigation and transition.

**Decision output:** Confirmed and plausible impacts, evidence gaps, mitigation options, owner decisions, and verification needs. ArchiMate can structure the dependency argument; quantitative reliability claims require appropriate supporting analysis.

## Security-driven architecture change

**Question:** What architectural change addresses an identified threat, exposure, or control requirement with acceptable operational consequences?

**Inputs:** Assets and business effects, trust boundaries, information handling, relevant requirements, known threats, control evidence, and accountable risk owners.

**Work:** Connect the business concern to the affected service and information, then to the control objective and architectural changes. Keep threat assumptions, likelihood estimates, and impact estimates explicit. Use specialist risk or threat-modeling methods when needed. Record residual risk and acceptance authority.

**Views:** Requirement-to-architecture trace; information and trust-boundary view; control responsibility matrix; implementation and evidence plan.

**Decision output:** Options, residual consequences, compensating measures, owner, and verification. Do not represent a security tool's presence as proof that a control objective is met. The official TOGAF guide catalog includes risk/security integration [T01](sources.md#t01), but this playbook does not substitute for its full text or organization-specific controls.

## Capability investment and modernization

**Question:** Which capabilities deserve investment first, given business goals, current adequacy, constraints, and uncertainty?

**Inputs:** Business outcomes, capability definitions, current performance evidence, demand, dependencies, initiative proposals, resources, and measurement confidence.

**Work:** Agree capability boundaries and measurement meaning. Assess business importance separately from current adequacy and implementation quality. Compare options with sensitivity to uncertain assumptions. Connect selected investment to changes in behavior, people, information, and enabling technology.

**Views:** Capability heat map backed by a measurement table; value-stage support; initiative-to-capability coverage; dependency-constrained roadmap.

**Decision output:** Investment recommendation, evidence quality, expected effects, trade-offs, and benefit measures. Do not combine arbitrary scales into a precise total without explaining the scoring and uncertainty.

## AI-enabled service introduction

**Question:** Where should a probabilistic component participate in a service, and who remains responsible for its outputs and failure modes?

**Inputs:** Business outcome, intended users, information sources, decision consequences, human responsibilities, evaluation evidence, operating constraints, and fallback needs.

**Work:** Model the responsibility and interaction at the architecture level. Separate proposed benefit from demonstrated performance. Identify data authority, review/override responsibilities, failure handling, monitoring, supplier dependencies, and change controls. Use ordinary valid language concepts with documented properties instead of inventing an “AI element” in a standard version that lacks one.

**Views:** Service/responsibility context; information and application dependencies; requirement/evaluation trace; transition and fallback arrangement.

**Decision output:** Bounded use case, operating ownership, evaluation gates, fallback behavior, and a reversible pilot where practical. Quantitative quality or risk conclusions need evidence beyond a diagram.

## Read and challenge an existing architecture

**Question:** What does the supplied model establish, and is it sufficient for the requested decision?

**Inputs:** Source model or image, legend, intended audience, version, state/date, requirement context, and supporting evidence.

**Work:** Read purpose and scope first; identify the actual concepts and relationship directions; translate meaningful paths into plain-language claims. Record ambiguous or missing information without silently filling it in. Compare claims with requirements and supplied evidence. Distinguish rendering problems, language errors, semantic ambiguity, and unresolved business choices.

**Views:** Annotated issue table, corrected minimal view if possible, and a requirement/evidence matrix.

**Decision output:** A faithful explanation, material findings, confidence limits, and prioritized next evidence. If only a screenshot is available, do not claim that invisible properties, IDs, or off-view relationships were validated.
