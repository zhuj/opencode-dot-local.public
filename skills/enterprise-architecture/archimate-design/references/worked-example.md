# Worked example: collaborative evidence workspace

This fictional exercise is original illustrative material. The 3.2 walkthrough uses the pinned implementation-supported tuples from the patterns reference; no native import or execution is claimed. The v4 proposal requires edition-matched relationship validation.

## Contents

- [Decision and scope](#decision-and-scope)
- [Requirements and alternatives](#requirements-and-alternatives)
- [A concrete 3.2 interpretation](#a-concrete-32-interpretation)
- [A v4 design path](#a-v4-design-path)
- [Views and analysis](#views-and-analysis)
- [Transition and acceptance](#transition-and-acceptance)
- [Deliverable and limits](#deliverable-and-limits)

## Decision and scope

A team wants analysts and a software assistant to inspect evidence together. Analysts can edit earlier conversation content and regenerate a draft. The team must preserve the basis of each reviewed conclusion and control actions that send information to external systems.

The decision is whether to add drafting assistance while keeping review authority and evidence history understandable. Scope includes assessment, draft generation, evidence records, human review, and the workspace runtime. It excludes model training, detailed user-interface behavior, vendor selection, and legal conclusions.

Stakeholders need usefulness, reviewability, manual fallback, and evidence provenance.

## Requirements and alternatives

Treat the following as fictional requirements supplied for the exercise:

| ID | Requirement | Acceptance evidence |
|---|---|---|
| R1 | Identify the evidence and history revision behind every reviewed conclusion | Inspect the recorded identifiers for a chosen conclusion |
| R2 | Require human review before marking a conclusion approved | Attempt to approve through the assistant's permissions |
| R3 | Obtain explicit authorization before an external transmission | Exercise an unapproved send and inspect enforcement |
| R4 | Preserve prior evidence when history is edited | Reconstruct an older reviewed result after an edit |
| R5 | Support manual assessment when assistance is unavailable | Complete a task with the assistant dependency disabled |

Compare manual work, assisted drafts with human review, and autonomous publication. Propose assisted drafts to meet the requested assistance while preserving R2. Autonomous publication fails R2 unless that requirement is explicitly changed.

Measure review effort, correction rate, provenance completeness, and task completion in a pilot. Keep productivity claims contingent on observations.

## A concrete 3.2 interpretation

Use the following stable identifiers. These names describe instances, not new standard element types.

| ID | ArchiMate 3.2 type | Name |
|---|---|---|
| actor-analyst | Business Actor | Analyst |
| role-reviewer | Business Role | Evidence reviewer |
| process-assess | Business Process | Assess evidence |
| service-conclusion | Business Service | Reviewed conclusion |
| capability-assess | Capability | Evidence assessment |
| component-workspace | Application Component | Evidence workspace |
| function-draft | Application Function | Generate reviewable draft |
| service-assistance | Application Service | Assisted evidence synthesis |
| data-evidence | Data Object | Versioned evidence record |
| object-basis | Business Object | Decision basis |
| artifact-workspace | Artifact | Workspace deployment package |
| node-runtime | Node | Workspace execution environment |

Create only relationships supported by their intended meaning:

| Source ID | Relationship | Target ID | Interpretation |
|---|---|---|---|
| actor-analyst | Assignment | role-reviewer | The analyst takes the reviewer role |
| role-reviewer | Assignment | process-assess | The reviewer performs assessment |
| process-assess | Realization | service-conclusion | Assessment implements the offered reviewed result |
| process-assess | Realization | capability-assess | Assessment behavior implements the ability |
| component-workspace | Assignment | function-draft | The workspace performs drafting |
| function-draft | Realization | service-assistance | Drafting implements assistance offered to the workflow |
| service-assistance | Serving | process-assess | Assistance supports assessment |
| function-draft | Access | data-evidence | Drafting reads and writes the evidence record |
| data-evidence | Realization | object-basis | The record represents the business decision basis |
| artifact-workspace | Realization | component-workspace | The package implements the software component |
| node-runtime | Assignment | artifact-workspace | The environment hosts the package |

Record the Access intent as read/write using the selected format's actual representation. Do not infer its wire encoding from this table. These tuples are compatible with the inspected Archi 3.2 rule source; contextual truth and full language conformance still require review. [ARCHI-RULES in sources.md]

Represent R1–R5 in a requirements trace table initially. Link each to a design decision, owner, and acceptance result. Select formal Requirement relationships only after checking their source/target rules; traceability does not require inventing edges to fill the diagram.

## A v4 design path

Reconsider behavior and allocation before changing type names. The important question is which parts of the assessment are shared and which require distinct authority.

Use a generic Process candidate for “Prepare evidence assessment,” with two meaningful behavioral steps: draft preparation and review. Keep those steps distinct because their outputs and permissions differ. A shared process does not imply that software can perform the human approval step.

Use generic Role candidates for “Evidence contributor” and “Decision reviewer.” Record allocation as follows:

| Behavior or role candidate | Human participation | Software participation | Authority and evidence |
|---|---|---|---|
| Prepare evidence assessment | Inspect and correct inputs | Retrieve, organize, and suggest | Record input revision and participants |
| Draft assessment | Add observations | Produce proposed text and citations | Draft status; no approval authority |
| Decision reviewer | Review and approve | Present evidence and inconsistencies | Human identity attached to approval |
| External transmission | Authorize the concrete action | Execute only through permitted path | Record payload/scope and authorization |

Create Service candidates for externally offered behavior and Event candidates only where state changes matter to the architectural question. Preserve Application Component, Data Object, and Business Object distinctions when they continue to express useful meanings. Refer to the core element-selection guidance for their edition-specific treatment.

Before formalizing edges, write the target assertions: “The assistant participates in draft preparation”; “a reviewer accepts or rejects the draft”; “editing history changes the evidence revision”; “external transmission depends on authorization.” Classify the relationship intended by each statement, then check the v4 rule source. These statements are not a claim that any arbitrary participant can connect to any behavior.

This target is more than a glossary rename. It exposes allocation choices while keeping authority explicit, allows partial automation without duplicating the same behavior solely by domain, and preserves genuinely different steps. Merge old elements only after confirming they had the same identity and meaning.

## Views and analysis

Produce four focused views or tables:

| View | Concern | Selected information | Completion condition |
|---|---|---|---|
| Assessment support | What does assistance contribute? | Human role, assessment, assistance, workspace | Reader can distinguish support from approval |
| Evidence provenance | What produced this result? | Business meaning, record revisions, processing, trace IDs | A chosen conclusion has a reconstructable basis |
| Operational dependency | What stops when assistance fails? | Workspace and relevant external/runtime support | Manual path and unavailable features are explicit |
| Authority trace | Who may cause an external effect? | R2/R3, boundary, enforcement point, evidence | Unapproved actions have an identified rejection path |

Use a separate provenance ledger for revision-level detail. A coarse Data Object named “Versioned evidence record” does not itself prove immutable storage, correct lineage, or retention. Similarly, the model's approval boundary documents intended control; implementation and tests establish whether it is enforced.

Analyze the most consequential changes. Replacing the assistant should affect drafting support without changing the reviewer identity or meaning of the evidence record. Editing a source should mark dependent conclusions for re-evaluation while preserving their historical basis. Loss of an external dependency should leave the manual assessment path available if R5 is satisfied.

Treat these as desired behaviors until observed. Attach evidence to the claims rather than presenting a dependency diagram as proof that they already hold.

## Transition and acceptance

Define an initial manual state, a restricted pilot, and the target assisted state. In the pilot, allow draft creation while retaining the established review process. Introduce external actions only after their authorization path has been verified. Keep rollback possible by disabling assistance without deleting historical records.

| Scenario | Expected design behavior | Evidence needed |
|---|---|---|
| Assistant invents a source | Reviewer sees unsupported claim and withholds approval | Trace inspection and review outcome |
| Earlier history is edited | New draft references the new revision; old result remains attributable | Before/after revision and lineage records |
| Assistant requests an external send | Missing authorization blocks the effect | Enforced permission test and action record |
| Authorized payload changes before send | Authorization is re-evaluated for the changed action | Bound-action or equivalent control test |
| Assistant dependency is unavailable | Analyst can continue manual assessment | Successful manual task walkthrough |
| An older conclusion is audited | Original basis can be reconstructed | Retrieval of historical evidence and approval |

## Deliverable and limits

Deliver the model, decision, requirements trace, state plan, and evidence gaps. Distinguish proposed, implemented, and tested behavior.

For executable 3.2 serialization and rendering support, use the optional `dot-local:archimate-tooling` skill and its separately validated examples. Do not relabel this walkthrough as a native export. For the v4 target, retain the semantic proposal until the exact relationship rules and chosen tool/schema path are checked.
