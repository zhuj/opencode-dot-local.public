# Reusable design patterns

Use these original recipes as starting points. The typed 3.2 tuples below match the inspected Archi rule source [ARCHI-RULES in sources.md]; that demonstrates compatibility with the pinned implementation, not exhaustive normative conformance. For v4, consult the core version reference and validate target relationships separately.

## Human service supported by an application

For 3.2, use these assertions when their meaning fits:

| Source type | Relationship | Target type | Intended statement |
|---|---|---|---|
| Business Actor | Assignment | Business Role | The actor performs this role |
| Business Role | Assignment | Business Process | The role carries out this process |
| Business Process | Realization | Business Service | The internal process implements the offered behavior |
| Application Component | Assignment | Application Function | The component performs this behavior |
| Application Function | Realization | Application Service | The behavior implements the exposed service |
| Application Service | Serving | Business Process | The service supports the business process |

Use this pattern for a meaningful distinction between human work and software support. Do not duplicate behavior solely to fill a diagram band. In v4, begin with behavior and allocation; retain separate steps when responsibility or outcomes differ.

## Information meaning and representation

Separate “Decision basis” as business meaning from “Evidence record” as a system representation. In the pinned 3.2 implementation, `DataObject Realization BusinessObject` and `ApplicationFunction Access DataObject` are supported tuples. Record read, write, or read/write intent, and keep access semantics distinct from ownership.

Add transformation and provenance evidence when lineage matters. An Access edge alone does not explain which record was copied, what transformation ran, or why a result is trustworthy. Store evidence identifiers and version lineage outside the coarse diagram when appropriate.

## Deployment realization

Use a logical software component to describe architectural modularity, an artifact for deployable content, and a runtime environment for execution. The inspected 3.2 pairs include `Artifact Realization ApplicationComponent`, `Artifact Realization DataObject`, and `Node Assignment Artifact`.

Record whether the deployment is planned or observed. Keep physical instances separate when placement, failure domain, or scaling changes the decision. Do not infer a specific vendor service or machine size from a generic Node.

## Capability support and investment

Start with an ability and the behavior/resources that make it achievable. The pinned 3.2 source permits `BusinessProcess Realization Capability` and `Resource Assignment Capability`. Use assessments and measurements to explain quality or maturity; the presence of a realization edge does not show that the capability meets a target.

Keep a map's decomposition policy explicit. Hierarchical and flat capability inventories support different questions; adopt one intentionally and maintain consistent levels of abstraction.

## Change states and deliverables

Describe a usable architectural state and the work that produces its enabling result. The pinned 3.2 tuples include `WorkPackage Realization Deliverable` and `Deliverable Realization Plateau`. It also permits `Gap Association Plateau`; identify both compared states and describe the actual difference.

For v4, keep the gap-analysis result while selecting the edition-appropriate representation through the core reference. Record acceptance and transition dependencies independently of dates. Completing a work package is not sufficient evidence that a state is operationally achieved.

## Pattern misuse to catch

| Temptation | Correction |
|---|---|
| Use Serving to mean “sends every message to” | Model the actual exchange separately when its direction matters |
| Use Access to mean “owns this information” | Record stewardship and authority independently |
| Use Realization to mean “is related to” | State what implementation or refinement relationship is intended |
| Use a vendor responsibility edge as a standard relation | Declare the extension and its export behavior |
| Convert every code module into an Application Component | Choose the architecture boundary from lifecycle and purpose |
| Use one diagram for all audiences | Keep one model with a small, purposeful view set |
| Treat a valid edge as a true fact | Attach evidence and architecture state |
