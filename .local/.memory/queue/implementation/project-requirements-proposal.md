# Project Requirements Record: design and expansion plan

**Prepared:** 9 November 2026  
**Base repository:** [zhuj/opencode-structree](https://github.com/zhuj/opencode-structree)  
**Scope:** a project-owned requirements entity, its workflow integration, and
research-backed choices about later expansion.

This document records the PRR extension's implementation scope and separates it
from future proposals. It is not an execution receipt for tests. The operational
contract and an example are in [Project Requirements Records](../project-requirements.md).
The portable research index is [prr-sources.json](references/prr-sources.json).
Observed checks and baseline failures are recorded separately in the
[verification report](project-requirements-verification.md).

## 1. Problem and recommendation

Structree already distinguishes project goals, behavior, decisions, executable
work, memory, and evidence. Requirements that explain a project's problem,
audience, desired outcomes, and scope need a durable owner between those objects.
Keeping that material only in an interview or a task body makes it difficult to
resume planning or identify which agreed scope a later implementation follows.

Add `prr`, **Project Requirements Record**, as a project-owned Markdown object.
Borrow the record-oriented naming and explicit agreement state familiar from
ADRs while keeping the two responsibilities distinct. A PRR records what is
required and why; an ADR records an architectural choice and its consequences.

Use a small structured header for scope, status, acceptance provenance, and typed
relations. Keep the problem, stakeholders, success measures, stable local
requirement IDs, exclusions, assumptions, and questions in the Markdown body.
This fits the current entity model and avoids creating an unsupported structured
requirements database inside a single record.

The term PRR, its fields, its states, and the choice of Markdown narrative are
Structree design decisions. The research sources below inform them; none
prescribes this exact schema or claims that this implementation is a standard.

## 2. Research and adopted principles

All sources were inspected on **2026-11-09**. These are concise paraphrases of
primary sources, not copied templates.

| ID and source | Evidence from the source | Structree design choice |
| --- | --- | --- |
| P1 — [Atlassian: Product requirements][P1] | A PRD communicates product purpose and behavior, with goals, assumptions, questions, and scope boundaries. It should evolve collaboratively. | Keep explicit goals and uncertainty alongside agreed requirements; allow proportional updates. |
| P2 — [Atlassian: Product requirements template][P2] | Requirements documentation can connect objectives to measurable success and link design and issue tracking. | Link existing canonical objects; retain measurement method and unresolved targets in the body. |
| P3 — [GitLab: Requirements management][P3] | Requirements are long-lived artifacts within projects, with archiving and requirement-associated results. | Give PRRs project ownership and traceability, while keeping agreement separate from executed verification. |
| P4 — [Basecamp: Write the Pitch][P4] | A shaped proposal makes the problem, investment bounds, risks, and exclusions explicit. | Include bounded scope and open risks without imposing Shape Up's planning cadence. |
| P5 — [SVPG: Discovery vs. Documentation][P5] | A document can communicate discovery; drafting it does not establish that a proposed solution solves a real problem. | Preserve the distinction between sourced requirements, hypotheses, and accepted scope. |
| P6 — [NASA: Requirements Management][P6] | Requirements management uses baselines, provenance, traceability, and assessment of proposed changes. | Capture observed revisions and review affected artifacts; leave immutable baseline machinery as a separate future capability. |
| P7 — [NASA: Technical Requirements Definition][P7] | Useful requirements are traceable, necessary, feasible, and verifiable against stakeholder expectations. | Use these as review questions; do not claim schema validation can prove them. |

The NASA sources describe a substantially more formal engineering setting.
Structree adopts the relevant traceability and change principles without making
formal boards or repeated approval ceremonies a condition of routine authorized
work. Likewise, the PRD sources do not justify treating every agent-generated
feature list as accepted project scope. [P1] [P5] [P6]

## 3. Chosen contract

### Structured fields

| Concern | Implemented shape and meaning |
| --- | --- |
| Identity and storage | Type `prr`, directory `prrs`, ordinary object identity and bookkeeping |
| Ownership | Required `relations.project` |
| Scope | Required nonblank `requirements.scope`, maximum 2,000 characters |
| Agreement | Required `requirements.status`: `proposed`, `accepted`, `rejected`, `superseded`, `withdrawn` |
| Acceptance provenance | `requirements.acceptedAt` and `requirements.source` required for `accepted`; source uses the existing project-relative `EvidenceSource` |
| Hierarchy and dependencies | `relations.partOf: PRR ID or null`, `relations.dependsOn: PRR ID[]` |
| Historical replacement | Optional `relations.supersedes: PRR ID[]`; graph kind `relates` |
| Goal commitments | Optional `relations.commitment.goals: ProjectGoal ID[]` |
| Shared evidence | Existing `fileBindings`, `evidences`, and `reviews`; no change to ADR-only `decision` fields |

The schema validates shape and acceptance-field presence, not external authority,
target existence, project consistency, or a lifecycle transition history.
`requirements.source` is a reference to acceptance evidence, not a mechanism for
contacting or authenticating an approver.

### Narrative convention

Keep the problem, audience, intended outcomes, measurable success, inclusions and
exclusions, constraints, requirements, rationale, open questions, and change
notes in the body. Use stable local requirement IDs and identify their sources.
Explain how each important requirement can be assessed; link canonical criteria
when they exist.

This convention is intentionally compatible with the current ADR approach:
machine-readable agreement metadata plus readable narrative. Local `REQ-*` IDs
are not entity IDs, are not parsed by the runtime, and do not have independently
computed revisions. The whole record's checksum identifies the observed source.

### Cardinality and accepted scope

Allow multiple PRRs per project. Use one record when a project has one coherent
scope; split when a capability or release needs its own lifecycle or independent
retrieval. `scope` remains descriptive rather than unique.

This avoids an artificial global singleton and supports gradual adoption.
The tradeoff is that scope overlap and competing accepted records need explicit
review. No tool currently resolves them automatically or chooses a baseline by
timestamp. A future uniqueness or lineage policy should be introduced only with
a precise rule for overlap, branching, and supersession.

## 4. Workflow integration in this extension

| Surface | Current extension | Boundary |
| --- | --- | --- |
| Generic objects | PRR schema, definitions, CRUD, listing, and search | Full-object writes retain their existing replacement and host-guard semantics |
| Typed relations | PRR ownership/hierarchy/dependency/supersession/goals; requirement links from features, scenarios, criteria, and ADRs | Recorded edges do not prove satisfaction or complete project coverage |
| Work references | `prr` is allowed for `implements`, `investigates`, `verifies`, and `constrains` | Roles express intent; body requirement IDs remain conventional |
| Context and planning | Existing bounded context and plan operations can use explicit PRR intent references | Omitted context is reported; plan publication does not certify PRR completeness or acceptance |
| Discovery promotion | Create or refine a proposed PRR from explicit discovery revisions | Promotion cannot confer acceptance or rewrite an accepted/closed PRR |
| Scoped changes | Existing captured target snapshots, checksums, impact candidates, reviews, and partial-apply receipts | No automatic semantic diff or cross-object transaction |
| Progress and verification | Link work and criteria to requirements while preserving existing observations and projections | No PRR-wide pass state, completion percentage, or automatic user-outcome measurement |
| Skills and documentation | Route brainstorming, planning, progress, and memory through the PRR owner | Companions retain their reasoning roles and actual authorization rules |

Downstream links are optional additions. Existing feature, scenario, criterion,
and ADR records remain valid without them. `relations.commitment.requirements`
is used by features, scenarios, and ADRs; criteria use `relations.requirements`.
Both declare `justifies` edges toward PRRs.

Verification observations continue to target supported work acceptance items or
canonical scenario acceptance criteria. An intent reference with role `verifies`
does not add a new observation criterion type. This keeps evidence tied to a
specific assessable condition rather than treating a document-wide flag as proof.

## 5. Scenario walkthroughs

### Brainstorming and an interrupted interview

Read the existing work owner and current PRRs before asking new questions.
Recover saved answers through `discovery_resume`; distinguish user requirements,
observations, hypotheses, proposals, and accepted decisions. Capture unresolved
questions without pretending they are answers. Distill coherent requirements
into a proposed PRR and retain source revisions through deliberate promotion.

On resumption, the PRR supplies the current problem and scope; the work item
supplies the unfinished conversation and next action. A bounded context view
must not be presented as all known project requirements.

### Agreed requirements to a published plan

Record the actual requirements agreement and provenance when available. Refine
behavior into scenarios and acceptance criteria, and link significant design
choices through ADRs. Use one accepted decomposition, rendered by the selected
planning workflow. Put the PRR ID, observed checksum, relevant local requirement
IDs, and decisions in the plan baseline and task briefs.

`plan_preview` checks the declared contract, and `plan_publish` persists its
tasks and recovery receipts. Neither operation invents approval of the PRR or
infers that every narrative requirement has a task. New tasks retain planned
execution and pending verification until actual work and checks occur.

### Progress, evidence, and a requirements change

Use each work item's state and observations for its actual progress. A checklist
view follows `checklist-conventions`: `[x]` requires completed work plus applicable
verification/review; `[r]` can show implementation awaiting that evidence. PRR
acceptance does not complete a task, and task completion does not accept a PRR.

When a finding changes scope, capture a scoped proposal with the exact PRR and
criterion snapshots. Review impact candidates, preserve existing observations,
and reassess affected conditions. For a separately preserved baseline, create a
successor PRR with a supersession link and explicitly update the prior state.
Inspect partial-apply receipts and continue the same operation when recovering.

### Delivery findings to project memory

Leave reusable lessons in memory with provenance and applicability. Keep the
current requirement obligation in the PRR and the implementation outcome in its
work owner. Link these records deliberately rather than promoting the entire
task log. A saved memory retains its own lifecycle; capture alone does not make
it active guidance.

## 6. Accepted edits and honest baseline limits

Substantive accepted edits should be explicit reviewable changes, or a new
superseding record when preserving an earlier baseline matters. Reuse the user's
existing authorization; do not request approval again merely because the data
is now being persisted.

The current implementation does not enforce this convention on every generic
write. An accepted PRR can be edited through ordinary authorized object updates.
Its checksum will change, but that checksum neither archives the previous body
nor distinguishes a typo correction from a changed obligation. Retain required
history through the project's record/version-control process.

The existing change workflow supplies captured revisions and bounded impact;
it cannot determine all consequences of prose. Changes to PRR text do not
automatically rewrite criteria, invalidate every old observation, or cancel work.
Exact criterion and input revisions continue to govern scoped verification.
These limits avoid promising baseline management that generic CRUD does not
provide.

## 7. Expansion candidates after this increment

These features are **not implemented by the PRR extension**. Sequence them only
when a concrete project need justifies the additional model and maintenance cost.

| Candidate | Why consider it | Required design and verification before adoption |
| --- | --- | --- |
| Requirement-item entities or structured entries | Independently query and trace large sets of obligations | Stable identity, parser/migration contract, source ownership, semantic revision boundaries, and duplicate handling |
| Immutable accepted baselines and candidate revisions | Preserve exact governing content while a change is under review | Snapshot storage, current-baseline selection, explicit acceptance provenance, concurrent update behavior, and recovery |
| Scoped baseline lineage and overlap diagnostics | Resolve several records covering related capabilities or releases | Define overlap and supersession semantics; report ambiguity before introducing automatic selection |
| Requirements coverage review | Find obligations without criteria or implementation work | Deterministic checks for declared links plus separately labelled semantic findings; no claim that links prove satisfaction |
| Requirements-aware context selection | Retrieve the applicable project scope without manually listing every record | Bounded selection rules, visible omissions, precedence/overlap handling, and source diagnostics |
| Success-measure observations | Track real product/user outcomes independently of task completion | Metric definitions, data provenance, observation periods, missing data, and measures that cannot be reduced to a binary test |
| A separate requirements-writing skill | Reuse requirements interviewing and review beyond Structree | Clear triggers distinct from brainstorming/planning, one selected persistence backend, and evidence of repeated demand |

The immediate skill recommendation is to expand Structree's targeted PRR recipe
and reuse `brainstorming`, `planning-and-task-breakdown`, `writing-plans`,
`architecture-decision-records`, `rfc2119-wording`, and `checklist-conventions`.
Do not make every companion a new mandatory step. A separate requirements skill
is useful only if its responsibility becomes independently reusable.

## 8. Focused verification contract

The implementation should be checked against these observable behaviors; this
table is a verification contract, not a statement that the checks have run.

| Area | Expected behavior |
| --- | --- |
| Schema | Accept valid proposed/accepted records; reject blank scope, invalid status, and accepted records missing time or source |
| Compatibility | Old intent objects remain valid; PRR receives common fields without adding ADR decision fields to other types |
| Relations | Correct target types and graph kinds; invalid or unavailable targets remain diagnostics within normal traversal limits |
| Work references | All four roles permit PRR targets and retain existing checksum/conflict behavior |
| Promotion | Proposed creation/refinement works; acceptance, accepted-body rewrites, closed-record rewrites, and proposal tampering cannot bypass promotion restrictions |
| Context and plan | Linked PRR context respects bounds; publication retains explicit references and does not change requirement agreement |
| Change handling | Captured PRR revisions participate in scoped changes; stale targets conflict; successful partial writes retain recovery receipts |
| Documentation | Examples match actual schemas and distinguish agreement, execution, evidence, and unsupported baseline features |

Use focused tests and the repository's required gates. Do not generate a fake
test receipt from this plan, and do not add tests that merely repeat prose.

## 9. Licensing and reference handling

The implementation and original documentation follow the requested
[MIT license](../../LICENSE). External sources are linked and paraphrased; the
repository license does not relicense their text, templates, branding, or other
materials. The reference JSON records source identity, inspection date, relevant
findings, and the limits of their application to this design.

[P1]: https://www.atlassian.com/agile/product-management/requirements
[P2]: https://www.atlassian.com/software/confluence/templates/product-requirements
[P3]: https://docs.gitlab.com/user/project/requirements/
[P4]: https://basecamp.com/shapeup/1.5-chapter-06
[P5]: https://www.svpg.com/discovery-vs-documentation/
[P6]: https://www.nasa.gov/reference/6-2-requirements-management/
[P7]: https://www.nasa.gov/reference/4-2-technical-requirements-definition/
