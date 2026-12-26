# Scenario and use-case catalog

Use these original recipes to choose a useful model boundary. The listed concepts are candidates; resolve their exact names and legal relationships through the selected edition. The recipes do not assert universal modeling requirements. Source keys resolve in [sources.md](sources.md).

## Contents

- [Capabilities](#1-capability-and-value-stream-investment)
- [Applications](#2-application-rationalization)
- [Integration](#3-api-and-event-integration)
- [Information](#4-information-ownership-and-data-lineage)
- [Platforms](#5-cloud-platform-and-operational-resilience)
- [Controls](#6-security-control-traceability)
- [Human and AI work](#7-human-and-ai-collaboration)
- [Organizational integration](#8-merger-acquisition-or-organizational-integration)
- [Transformation](#9-transformation-and-roadmap-planning)
- [Architecture discovery](#10-reverse-engineer-an-architecture-from-code)

## 1. Capability and value-stream investment

**Decision:** Where should the organization improve its ability to deliver value?

Start with a recipient, desired value, relevant stages, and capabilities needed at each stage. Add an owner, current evidence, target performance, and supporting operating resources. Keep capability meaning independent of the current organization chart. A capability's existence, maturity, performance, and strategic importance are different attributes.

Use a capability map and a stage-to-capability matrix. A flat map can improve comparability; a hierarchy can support decomposition when each level has a clear meaning. BOC's flat-capability pattern is one vendor approach, not a universal ArchiMate rule. [BOC-CAP]

Exercise a demand change: which capability becomes insufficient, which supporting behavior must change, and who funds it? Deliver a prioritization rationale, evidence gaps, and candidate work rather than a heatmap whose colors lack a scale.

## 2. Application rationalization

**Decision:** Which applications should be retained, replaced, consolidated, or retired?

Agree what counts as an application in this portfolio. Inventory business purpose, users, owner, lifecycle, criticality, data responsibilities, integrations, support dependencies, and costs with dates. Keep business overlap separate from technical duplication. Two systems can look redundant while serving different jurisdictions or availability needs.

Use capability coverage, application cooperation, and dependency views. Compare retirement options against data retention, consumer migration, replacement coverage, and operational exit criteria. BOC's application pattern provides a useful portfolio perspective; its `Responsible` and `Informed` relations are vendor-specific and require explicit mapping elsewhere. [BOC-APM]

Exercise removal of one candidate. Deliver affected consumers, preserved capabilities, migration prerequisites, and the evidence needed to authorize retirement.

## 3. API and event integration

**Decision:** How should participants expose behavior and exchange information without unwanted coupling?

Record providers, consumers, interfaces, services or behaviors, exchanged information, ownership, version policy, and communication style. Capture request, response, publication, subscription, and retry semantics where they affect the architecture. A declared consumer dependency does not establish the direction of every message.

Use an integration inventory and focused cooperation views; attach OpenAPI, AsyncAPI, sequence, or BPMN detail through stable identifiers when needed. BOC's API pattern intentionally infers predominant business data movement from a provider/consumer convention; that shortcut is unsuitable for actual request/response or event-flow analysis. [BOC-API]

Exercise a provider outage and a contract change. Deliver the affected consumers, compatibility strategy, retry/idempotency requirements, and unresolved runtime evidence. Do not infer resilience from the presence of a queue symbol.

## 4. Information ownership and data lineage

**Decision:** Which information can be trusted, where does it originate, and what changes if its meaning changes?

Separate business meaning from system representations and deployed storage artifacts. Record source of authority, producing and consuming behavior, transformations, stewardship, retention, and relevant provenance. The same business concept can have multiple system representations without becoming multiple business concepts.

Use a business-information view plus a representation/usage view. BOC's enterprise-data pattern emphasizes business concepts while leaving physical schema detail elsewhere; adopt that boundary only when it answers the question. [BOC-DATA]

For column-level lineage, link to lineage records and transformations rather than implying a coarse enterprise diagram proves the exact path. Exercise a field-definition change and a correction of a false source record. Deliver affected decisions, mappings, authoritative sources, and confidence limits.

## 5. Cloud, platform, and operational resilience

**Decision:** What hosting and platform arrangement preserves the required service under realistic failures?

Identify business commitments before choosing cloud components. Inventory services, application artifacts, runtime nodes, platform functions, infrastructure dependencies, failure domains, operational owners, and recovery assumptions. Distinguish a logical cluster from its instances, and a proposed deployment from an observed one.

Build deployment and service-support views, with a separate table for recovery objectives, evidence, and failure assumptions. Confirm the chosen element type for managed services rather than classifying every cloud product by its marketing name.

Exercise loss of a zone, identity provider, database, or external API. Trace shared dependencies and recovery actions. Deliver dependency and recovery decisions; reserve quantitative availability, performance, and cost conclusions for actual calculations and measurements.

## 6. Security-control traceability

**Decision:** Which architecture decisions address a stated security concern, and what demonstrates their implementation?

Capture the concern, threat or risk statement, requirement, affected assets and behaviors, control design, implementation owner, evidence, and residual uncertainty. Identify trust and authorization boundaries through explicit conventions. Keep a control catalog identifier distinct from an ArchiMate element type.

Use a requirement-to-design-to-evidence trace table and selected access/dependency views. Describe concrete acceptance scenarios: an unauthorized actor requests an export; a credential is revoked; an audit record is missing.

Deliver traceability, exceptions, and evidence gaps. A modeled control is a design claim, not proof of effectiveness or compliance. Link to threat models, tests, operational evidence, and the applicable specialist review when the question requires them.

## 7. Human and AI collaboration

**Decision:** Which work may be automated, which decisions remain with people, and how is the result inspected?

Model the outcome and shared behavior first. Allocate participation, decision authority, execution permissions, escalation, and fallback independently. A language model, its hosting service, an agent application, a human role, and the behavior they jointly perform are different entities.

For v4, explore generic behavior and roles with an allocation table; validate proposed formal edges against the correct rules. For 3.2, use explicit human activity and supporting application behavior where appropriate. Keep provenance, model/prompt versions, context visibility, and external-action permissions in the evidence and control records.

Exercise incorrect output, unavailable model service, edited history, and attempted external action. Deliver review and approval boundaries, recoverability, and evidence preservation. See the fictional worked example.

## 8. Merger, acquisition, or organizational integration

**Decision:** What should be integrated, retained, or separated to achieve the intended operating model?

Maintain distinct baseline identities and vocabularies for each organization. Align business meanings before equating similarly named systems or processes. Compare capabilities, responsibilities, information ownership, contracts, technology dependencies, and change constraints.

Use a vocabulary crosswalk, capability comparison, and coexistence views. Model the transitional operation explicitly: which users see which records, which organization is authoritative, and which integration is temporary?

Exercise a customer or order crossing the organizational boundary and the failure of a temporary bridge. Deliver integration options, dependencies, conflict resolutions, and staged acceptance criteria. Do not let a visually merged target imply that identifiers, policies, or data have already converged.

## 9. Transformation and roadmap planning

**Decision:** Which sequence of changes reaches a target while preserving essential operations?

Define states by usable architectural outcomes, not calendar labels alone. Record differences, candidate work packages, deliverables, prerequisites, benefit assumptions, owners, and exit evidence. Separate a project completing from the target capability actually becoming available.

Use state comparisons and a dependency-backed roadmap. Keep dates and resource constraints in a planning model when detailed scheduling is needed. Use the language edition's supported implementation/migration concepts; do not insert a removed type merely because a historical example used it.

Exercise a delayed dependency and a failed transition. Deliver the feasible next increment, temporary costs or constraints, rollback options, and a rationale for parallel versus sequential work.

## 10. Reverse-engineer an architecture from code

**Decision:** What does the implementation establish about the architecture, and what must still be confirmed?

Begin with repository boundaries, build manifests, entry points, routes, modules, data definitions, deployment manifests, and integration clients. Build an evidence-backed candidate inventory. Keep repository file, module, deployable unit, runtime process, application component, and business capability distinct.

Annotate each claim as observed, inferred, proposed, or unresolved, with an exact revision and location. Prefer small traced slices such as an incoming request, persistence step, and outbound dependency. A library import proves code dependency; it does not by itself prove runtime use, production exposure, ownership, or business purpose.

Deliver an implementation view, evidence register, and questions for owners. Use external/runtime observations only when available and authorized. Preserve the distinction between discovered baseline and recommended target.
