# Structree: workflow integration and feature expansion plan

> Historical proposal snapshot. Implementation status, evidence and remaining delivery work are maintained in [workflow-expansion-status.md](workflow-expansion-status.md). Checkboxes in this snapshot retain the original proposed acceptance contracts.

**Prepared:** 6 November 2026
**Scope:** revised Structree skill; progress and project-memory scenarios; brainstorming and planning integration; proposed companion skills and backend expansion.
**Status when prepared:** the revised skill was delivered with the proposal export; backend features and companion edits below were still proposals. Current implementation evidence is maintained in the status document above.
**Revised skill:** [Open the revised Structree skill](../../.opencode/skills/structree/SKILL.md)

## Contents

- [1. Recommendation](#1-recommendation)
- [2. Findings in the supplied package](#2-findings-in-the-supplied-package)
- [3. Responsibility and source ownership](#3-responsibility-and-source-ownership)
- [4. Public development patterns worth adopting](#4-public-development-patterns-worth-adopting)
- [5. Which skills to retain or add](#5-which-skills-to-retain-or-add)
- [6. Runtime scenarios included in the revised package](#6-runtime-scenarios-included-in-the-revised-package)
- [7. Companion changes needed for native integration](#7-companion-changes-needed-for-native-integration)
- [8. Implementation roadmap overview](#8-implementation-roadmap-overview)
- [9. Proposed backend work packages](#9-proposed-backend-work-packages)
- [10. Adoption and implementation checkpoints](#10-adoption-and-implementation-checkpoints)
- [11. Verification performed for this delivery](#11-verification-performed-for-this-delivery)
- [12. Sources and provenance](#12-sources-and-provenance)

## 1. Recommendation

Keep Structree as the shared persistence and retrieval layer for development
work. Let specialized skills own inquiry, decomposition, decision quality and
verification. Use one authoritative owner for each task, requirement, decision
and reusable finding. Give agents a short entry skill and load detailed recipes
only when the active task needs them.

This recommendation follows the supplied model: Markdown remains authoritative;
the search index and materialized graph are derived; memory, work items and
project-intent objects have different responsibilities. The proposed expansion
strengthens that design with reliable writes, typed traceability, scoped evidence
and useful context assembly. It does not require a new database or another live
tracker. [A1] [A2] [A3] [A4]

The revised package implements the workflow improvements that can be expressed
truthfully with the documented surface now. It includes eighteen scenarios,
brainstorming and planning recipes, a selected-backend adapter, checklist
mapping, and distinct spec/plan/implementation review prompts. Features that
need backend changes are isolated in F01–F10.

### Alternatives considered

| Option | Benefit | Cost or limitation | Decision |
| --- | --- | --- | --- |
| Merge all development workflows into one large Structree skill | One name to invoke | Repeats planning policy, creates routing ambiguity, and increases every invocation's context | Reject as the default |
| Keep legacy memory/progress and add Structree alongside them | Minimal changes to old instructions | Conflicting owners and duplicated task state; harder handoff and reconciliation | Retain only where an existing tracker remains authoritative |
| Short Structree core plus explicit workflow adapters and references | Preserves specialized reasoning while sharing durable context and evidence | Requires a clear backend selector and careful distinction between documented and proposed capabilities | Recommended |

This is a proposed architecture direction for the skill ecosystem. It is not an
accepted project ADR or authorization to implement the backend roadmap.

## 2. Findings in the supplied package

The starting material is already substantial. It includes Structree-specific
adaptations of progress tracking and project memory, filesystem guidance and
continuous session capture. The main missing piece is how those adapters
interact with the older brainstorming and writing-plans contracts. [A1] [A2] [A3] [A4] [A5] [A6]

| Finding | Consequence | Correction in the revised skill |
| --- | --- | --- |
| Brainstorming requires the legacy helper/template; writing-plans requires timestamped `.local/.progress` phase/task records | Loading both workflows and Structree can instruct the agent to maintain incompatible backends | Add an explicit selected-backend substitution while preserving substantive workflow responsibilities |
| The generic planner and attached writing-plans use different versioned default paths | An agent may create two artifact layouts | Resolve through one selected artifact contract; under Structree, returned work records own live state |
| Structree `completed` and checklist `[x]` have different meanings | Finished implementation can be falsely shown as verified | Derive display from the represented outcome, verification and applicable review; use `[r]` when checks/review remain |
| Resume includes five recent checkpoints, while earlier interview context can be in the body | Restarted brainstorming can ask the same questions again | Explicitly read the full owning work body before re-interviewing |
| Current work relations establish parent/dependency links to work; memory relations target memories | Invented cross-type fields would fail or misrepresent traceability | Use real body links today; propose typed work-to-intent references in F03 |
| Required checksum arguments do not mean enforcement is enabled | Parallel authors can lose updates | Preserve the default-off warning and writer coordination; propose enforced guarded writes in F02 |
| “Exact impact” obscures depth and response bounds | A partial graph can be described as total impact | Always qualify traversal by depth, filters, truncation and source diagnostics |
| Object model says no later warning for missing targets, despite relation diagnostics | Guidance contradicts itself | Say writes do not validate target existence; explicit bounded traversal can report defects |
| Coverage example uses text search for a relation question | Coverage becomes approximate and can be mistaken for passing verification | Use incoming criterion `justifies` edges, then inspect actual result evidence |
| Main skill repeats detailed search/model/CLI behavior and links outside the package | Unnecessary context and broken standalone references | Move detail to targeted references; remove unavailable repository-relative citations and scope CLI examples to inspected checkouts |

These are documentation findings. No Structree implementation repository or
running server was supplied. “Current” in this document means documented in the
attachments, subject to the connected server's advertised schema. The absence
of an advertised feature here is not proof that no unreleased implementation
exists elsewhere.

## 3. Responsibility and source ownership

| Concern | Workflow owner | Persistent owner |
| --- | --- | --- |
| Clarify intent and compare viable approaches | `brainstorming` | Work body for interviews and uncertainty; canonical spec/ADR for accepted outcomes |
| Define behavior with concrete examples | Proposed `scenario-refinement`, initially an included recipe | Existing `scenario` and `scenario_acceptance_criteria`, or an external canonical spec |
| Decompose accepted requirements | `planning-and-task-breakdown` | One accepted decomposition rendered in selected task owners |
| Render detailed plans | `writing-plans` with selected adapter | Structree phase/task work items, or explicitly selected external owners |
| Track activity, blockers and next actions | Structree progress recipe | One owning `work_item` per independently resumable outcome |
| Preserve reusable knowledge | Structree project-memory recipe | `memory`, with scope, evidence, lifecycle and uncertainty |
| Record significant architectural choices | `architecture-decision-records` | Canonical ADR |
| Render status markers | `checklist-conventions` | Owner's item checklist or a clearly derived/dated view |
| Establish behavior and acceptance | Appropriate checks and scoped review | Actual artifacts/results, with criterion/revision references |

An implementation task can cite a criterion and ADR without owning their
approval state. A memory can explain a decision without becoming another ADR.
A phase can link child reports without duplicating their checklists. An
external specification remains canonical when that is the project's choice.

The current schema does not require a dedicated object type for every idea,
question, interview, option or experiment. Use a concise work body first. Add
new schema concepts only when independent lifecycle, querying or integrity
requirements justify them.

### Authoring discipline

Distinguish user requirements, observed facts, hypotheses, agent proposals and
accepted choices. A saved result is not automatic activation, approval or
verification. Reuse the actual user's authorization for routine in-scope work;
do not add repetitive confirmation simply because another skill has a storage
step. A planning request remains a planning request when execution is outside
its scope. Existing accepted constraints remain authoritative until changed.

Preserve requirement strength, exceptions and conditions when converting prose
to tasks or checks. Use the existing `rfc2119-wording` skill for normative
requirements. Use `checklist-conventions`, the actual supplied plural skill
name, for every status checklist. [A7]

## 4. Public development patterns worth adopting

The following are primary project sources inspected on 6 November 2026.
The adaptations are design recommendations, not measured productivity claims.

| Pattern and primary source | What the source contributes | Structree adaptation |
| --- | --- | --- |
| Superpowers brainstorming [W1] | Inspect existing context before questioning; distinguish supplied intent from assumptions | Recover interview answers, constraints and decisions before asking new questions |
| Superpowers writing-plans [W2] | Give a new implementer concrete decisions, interfaces and verification contracts; use reviewable task boundaries | Provide a complete task brief linked to its baseline, dependencies and acceptance |
| Cucumber Example Mapping [W3] | Separate the story, rules, concrete examples and unanswered questions | Refine scenarios/criteria while retaining unresolved questions explicitly in work |
| MADR [W4] | Record decision drivers, options, rationale, consequences and confirmation | Keep architectural reasoning in canonical ADRs with meaningful evidence links |
| GitHub Spec Kit analysis [W5] | Read-only consistency checking across specification, plan and tasks | Report unassigned criteria, orphan tasks, contradictory choices and missing inputs; fix the owning artifact |
| OpenSpec concepts [W6] | Distinguish current specifications from proposed changes; represent artifact dependencies | Introduce scoped change proposals without overwriting accepted guidance or imposing another directory tree |
| Superpowers verification [W7] | Support completion claims with inspected verification evidence | Preserve actual check scope/revision and distinguish planned tests from executed results |
| Superpowers subagent execution [W8] | Give agents focused briefs and scope reviews to the work they assess | Export task-local context and return findings to the same owner; preserve required integration review |
| Beads work coordination [W9] [W10] | Compute available work from dependencies; document atomic claiming for self-selecting workers | Extend existing readiness diagnostics with a query and a guarded claim protocol |

Adopt the ideas selectively. These upstream workflows have their own path,
review, execution and commit conventions; copying them wholesale would change
the user's customized process. Structree should expose context and reliable
state operations, while the selected workflow controls how much ceremony the
task needs. Beads is a source for coordination patterns, not a recommendation
to replace Markdown with its storage backend.

## 5. Which skills to retain or add

### Core skills to retain and integrate

| Skill | Recommendation | Integration contract |
| --- | --- | --- |
| `structree` | Use the revised package | Persist and retrieve project knowledge/work; route to relevant recipes |
| `checklist-conventions` | Always apply for status checklists | Own notation, legends and required blocker/wait/delegation/defer details |
| `brainstorming` | Retain; make persistence selectable | Own inquiry, alternatives and scope; recover/save outcomes through the selected backend |
| `planning-and-task-breakdown` | Retain as the single decomposition policy | Own dependencies, task boundaries, ordering and verification criteria |
| `writing-plans` | Retain as the detailed rendering adapter | Reuse accepted decomposition; render into the selected records without a second live ledger |
| `architecture-decision-records` | Reuse when decisions are significant | Record drivers/options/consequences and confirmation in the canonical ADR |
| `rfc2119-wording` | Reuse when interpreting requirements | Preserve obligation strength, scope, conditions and exceptions |

The standalone legacy `progress-tracking` and `project-memory` skills can remain
available for projects that still select those stores. When Structree owns the
work, use the included Structree recipes for those responsibilities. Loading the
legacy backend contracts as additional mandatory instructions would recreate
the conflict this revision fixes.

### Recommended additions, in order

| Priority | Skill | Trigger and output | Why it earns a separate skill |
| --- | --- | --- | --- |
| First | `scenario-refinement` | Ambiguous behavior, business rules, boundary cases or acceptance examples → coherent scenarios, criteria, concrete examples and explicit open questions | It fills the gap between broad brainstorming and implementation tasks; the current recipe can serve until it is used often |
| First | Adapted `verification-before-completion` | A claim that work is complete/fixed/passing → scoped evidence assessment and remaining acceptance gaps | Reusable across coding, documentation and operations; adapt checks to the deliverable rather than require unnecessary reruns |
| Next | `cross-artifact-review` | Before execution or after a material requirement change → findings tying requirements, decisions, tasks and evidence to their owners | Provides an independent consistency lens; deterministic graph checks and semantic judgment remain distinct |
| Conditional | `systematic-debugging` | Reproducible defect or uncertain failure cause → hypothesis/experiment/result trail and supported conclusion | Valuable when investigation is common; hypotheses stay in work and only reusable supported findings become memory |
| Conditional | One execution adapter: `subagent-driven-development` or `executing-plans` | Execute an accepted plan → task-local briefs, coordinated ownership, reports and applicable review | Choose according to the actual work/host; both resume the same work owners |

Do not add independent mandatory skills for session capture, memory promotion,
checklist rendering, handoff, or memory freshness. Those are already natural
Structree references. Promote a reference to a separate skill only when it has
distinct triggers, stable responsibility and repeated use outside Structree.

These additions are proposals. The current delivery creates the revised
Structree skill, not every recommended companion skill.

## 6. Runtime scenarios included in the revised package

| Scenario | Required behavior |
| --- | --- |
| Resume known work | Inspect actual next action, blockers, dependencies and verification; do not activate paused work merely by reading it |
| Find earlier work | Follow source continuation and diagnostics; empty bounded pages do not establish absence |
| Resume an interview | Read the body containing old answers and options; ask only unresolved material questions |
| Run a feasibility spike | Preserve the learning question, observations and limits with proportional records |
| Plan a bounded change | Reuse the requirement and concise acceptance; avoid artificial phase hierarchies |
| Brainstorm a substantial design | Retain drivers, alternatives, examples, uncertainty and real acceptance provenance |
| Move design into planning | Carry the exact baseline into one accepted decomposition and selected backend |
| Plan a multi-task phase | Children own their state; parent owns integration criteria and links reports |
| Delegate independent work | Provide task-local context and coordinate writers; do not claim unsupported atomic ownership |
| Record blocker/failure | Preserve the actual result and scope, distinguish external waiting, give a recovery action |
| Change a requirement | Revise its canonical owner and reassess affected contracts/evidence |
| Reconcile memory conflict | Compare applicability and support; avoid newest-wins or automatic truth judgments |
| Finish and retain a lesson | Verify the represented outcome; promote a distilled conclusion separately |
| Work without normal tools | Use permitted source/fulltext fallback and disclose validation/completeness limits |
| Handle concurrent changes | Re-read and reconcile with current evidence; never blindly replay stale replacements |
| Present progress | Apply checklist meaning to actual outcome/evidence/review state |
| Inspect criterion coverage | Traverse typed test links and distinguish coverage from execution |
| Continue an externally tracked task | Preserve its current owner; adoption is not an implicit migration |

### Critical checklist distinction

| Facts | Appropriate interpretation |
| --- | --- |
| Implementation `completed`, verification `not-run` | Awaiting relevant verification, commonly `[r]`; not `[x]` |
| Yesterday's check passed, today's criterion changed | Historical pass; current acceptance needs reassessment |
| Targeted check failed and remediation is active | `[•]` with a concrete next action; `[!]` only if actually blocked |
| External dependency unavailable | `[w]` with Waiting-on detail and known ETA or explicit unknown |
| Current deliverable inspected, all applicable criteria met | `[x]` is justified for that scope |
| Parent marked completed, integration evidence missing | Parent acceptance remains unsupported even if children are done |

The extended symbols remain display meanings. They do not become new Structree
status enum values. Summaries count a clearly identified scope and avoid
double-counting parent phases and child deliverables. [A7]

## 7. Companion changes needed for native integration

The revised Structree adapter already makes its backend selection explicit.
The following proposed edits would make the existing companion skills behave
the same way when invoked independently. They have not been silently applied
to the supplied standalone originals.

### Brainstorming: replace unconditional legacy tracking

Suggested replacement for the storage-specific part of **Progress Tracking**:

> Reuse the work's selected progress owner. When Structree is selected, use its
> brainstorming and progress recipes: recover the owning work body, retain
> material answers/options/uncertainty, and checkpoint through advertised
> Structree tools. Otherwise use the selected legacy or external adapter.
> Preserve accepted scope and applicable review requirements. Do not initialize
> a second backend or migrate existing work as a side effect of brainstorming.

Keep the useful discovery content and proportional spike/bounded/substantial
paths. Replace path/helper/index requirements only when the selected adapter
changes those mechanics.

### Writing-plans: render the selected owner

Suggested replacement for its backend-specific contract:

> Reuse the canonical decomposition from planning-and-task-breakdown. Render
> phase and task contracts into the selected progress backend. With Structree,
> use returned work IDs/paths, work-to-work dependencies and complete task
> bodies; parents link child reports and own their integration gates. With the
> legacy backend, retain its helper and record format. Use checklist-conventions
> throughout. A plan review establishes planning readiness, while execution
> and implemented-phase acceptance remain separate.

Apply that selector consistently to **Shared Tracking**, **Plan Location**,
**Output Structure**, **Ready-to-Use Handoff**, self-review and execution handoff.
Changing only the opening paragraph would leave contradictory later mandates.
Preserve the detailed task contracts, meaningful test definitions and final
implemented-phase acceptance task where that workflow is selected.

### Canonical planner: make artifact paths adapter-owned

Keep decomposition policy in one place. Replace competing hardcoded versioned
paths with the selected adapter's returned owner IDs/paths. A requested standalone
plan may remain a baseline or dated projection, with detailed contracts stored
once and live task state kept in its selected owner.

### Legacy memory/progress: declare routing, not dual writes

Add a short routing statement: use the legacy implementation only when that
backend owns the work or knowledge; use Structree recipes when Structree is
selected. Continue to support reading historical records in place. Import,
cutover, retirement and deletion are separate operations.

## 8. Implementation roadmap overview

Every backend package below is proposed. The recommended order prioritizes
reliable state and provenance before agent automation. It is not necessary to
wait for backend work to use the revised workflow recipes.

| Priority | Package | User-visible result | Dependencies |
| --- | --- | --- | --- |
| P0 | F01 Capabilities and profiles | Agents know which operations and guarantees exist, including strict read-only behavior | None |
| P0 | F02 Guarded/idempotent writes | Concurrent changes and retries preserve work/history | F01 |
| P1 | F03 Typed work-to-intent links | Ask which tasks implement a criterion or depend on a decision | F01–F02 |
| P1 | F04 Criterion/revision evidence | Know which acceptance claims are supported, stale or unknown | F02–F03 |
| P1 | F05 Bounded session context | Resume with relevant tasks, decisions and memory under an explicit response budget | F01, F03; F04 when freshness is included |
| P1 | F06 Discovery capture/promotion | Recover answered questions and deliberately promote conclusions | F02–F03 |
| P1 | F07 Resumable plan creation/audit | Create task graphs safely and find gaps before execution | F02–F03; F04 for evidence-aware review |
| P2 | F08 Ready work and claims | Dispatch one eligible task to one supported worker with clear ownership | F02–F04 |
| P2 | F09 Checklist/plan projections | Produce accurate views from canonical work records | F03–F04; optional F08 |
| P2 | F10 Change impact/memory review | Identify what needs reconsideration when intent or sources change | F03–F04; F02/F07 for applied changes |

```mermaid
flowchart TD
  F01["F01 Capabilities"] --> F02["F02 Safe writes"]
  F02 --> F03["F03 Intent links"]
  F03 --> F04["F04 Evidence"]
  F03 --> F06["F06 Discovery"]
  F03 --> F07["F07 Plan creation and audit"]
  F04 --> F05["F05 Context bundles"]
  F04 --> F08["F08 Work claims"]
  F04 --> F09["F09 Projections"]
  F04 --> F10["F10 Impact review"]
  F07 --> F10
```

The diagram shows the main dependency paths; the table and package descriptions
govern conditional dependencies. Establish exact repository modules, schema
names and test commands in a bounded orientation step before assigning a code
slice. The user has supplied documentation, so naming imaginary implementation
files here would make delegation less reliable.

## 9. Proposed backend work packages

### Scope and planning basis

These are proposed backend capabilities, not claims about the current server. The baseline comes from the supplied Structree skill and references; no implementation repository or live Structree runtime was inspected. Exact API names, schema fields, repository locations, and performance targets must be selected after repository discovery. Names below describe work packages rather than callable tools.

The current documentation already supports memory capture, work-item planning and checkpoints, source-backed reads, relation traversal, and separate verification records. The expansion should make those workflows safer and easier to compose without replacing Markdown as the source of truth or introducing a second writable tracker.

All implementation slices are pending. Size estimates are relative: **small** means a bounded schema/service change; **medium** crosses storage, service, and tests; **large** requires several independently reviewable slices. They are estimates, not delivery commitments. Each package has a review checkpoint that supplies its time boundary: acceptance is evaluated before that package is merged or the stated dependent package begins. Calendar deadlines require an assigned implementer and inspected codebase.

<!-- Status legend: [ ] Pending. In explanatory tables: [x] Done and verified; [•] In progress; [!] Blocked; [w] External wait; [r] Awaiting verification or review. -->

### F01 — Advertise capabilities and workflow profiles

**Baseline:** Agents discover tools and schemas, but important behavior is spread across documentation: checksum enforcement is configurable, optional host tools vary, and startup reconciliation can rename source files. A tool advertised as read-only does not establish that starting its host has no side effects.

**New capability:** A read-only capability descriptor and explicit workflow profiles report effective behavior, with separate declarations for source mutation, derived-state writes, model downloads, and inference. A strict read-only profile performs no persistent writes or downloads. A profile selects persistence behavior; it does not grant permissions.

**Dependencies:** None. **Estimate:** Medium. **Review checkpoint:** Before other packages rely on capability negotiation.

Deliverable slices:

- [ ] Publish effective schema versions, available operations, lifecycle vocabulary, limits, concurrency policy, and configured source locations.
- [ ] Describe profile compatibility for ordinary capture, planning, and strict read-only inspection, including unavailable operations.
- [ ] Implement and exercise strict read-only startup and query behavior without silently downgrading the requested profile.

**Acceptance tests:** An older/minimal host reports unsupported features explicitly. A supported profile can be selected without modifying configuration. A strict read-only session leaves source bytes, persisted indexes, generated artifacts, and model caches unchanged. Invalid or unknown profile requests return a diagnostic before work begins.

**Non-goals:** Automatic server restart, installation, dependency upgrades, permission changes, or claiming compatibility from a version string alone.

### F02 — Guard writes, deduplicate retries, and append safely

**Baseline:** Updates require checksums, but documented enforcement defaults to false. Evidence and review arrays replace complete arrays, and retrying a checkpoint may create another history entry. Uncoordinated filesystem editors do not participate in the server's lock.

**New capability:** Enforced optimistic concurrency within the supported writer protocol, idempotent requests, and targeted history operations. Document which writers participate and the limits of protection against arbitrary external editors. Persist request identity and recovery information in authoritative source records or a documented recoverable source journal; a disposable derived index must not become the only source of idempotency history.

**Dependencies:** F01. **Estimate:** Large. **Review checkpoint:** Before multi-object or multi-agent mutation features are enabled.

Deliverable slices:

- [ ] Make guarded writes the safe advertised mode, retaining an explicit compatibility policy for existing deployments.
- [ ] Associate mutations with caller request identifiers and durable receipts; reject reuse with a different payload.
- [ ] Add guarded append/update-by-entry-identity operations for checkpoints, evidence, and reviews, preserving unrelated history.

**Acceptance tests:** Twenty supported writers starting from the same revision produce one accepted conflicting replacement and nineteen conflicts. Replaying one request one hundred times produces one mutation and the same receipt. Reusing its identifier with different content fails. A failed write does not truncate the original file. Distinct history entries survive concurrent supported appends. Rebuilding the derived index and retrying a successful request does not repeat its mutation.

**Non-goals:** Claiming atomic compare-and-swap with arbitrary editors, inventing a lockfile convention agents must manage, or treating several Markdown replacements as a filesystem transaction. Recovery of receipts interrupted by process failure must be explicit and tested.

### F03 — Link work to project intent with typed references

**Baseline:** Work items document parent/dependency relations to other work items. Memory relations target memories. Tasks can cite specifications, criteria, ADRs, and tests in their bodies, but the supplied work schema does not establish typed cross-intent traceability.

**New capability:** Optional typed references connect a work item to the intent it implements, investigates, verifies, or uses as a constraint. These are proposed schema additions, not parameters accepted by today's documented progress calls.

**Dependencies:** F01–F02. **Estimate:** Medium. **Review checkpoint:** Before evidence freshness and requirement-to-plan auditing use these references.

Deliverable slices:

- [ ] Define a small role vocabulary, allowed source/target type combinations, and stable reference identity.
- [ ] Add guarded read/write support and source validation without changing existing record identities.
- [ ] Extend relation reports with reverse queries from a criterion or decision to its owning work items.

**Acceptance tests:** A task can link to a real criterion and appear in its reverse report. Wrong target types, duplicate references, and ambiguous identity produce explicit diagnostics. Missing or unreadable targets remain uncertain rather than satisfying coverage. Existing records without the optional references continue to load unchanged.

**Non-goals:** Automatically deriving relations from prose or wikilinks, inventing missing criteria, creating new object types for every workflow stage, or treating a link as implementation evidence.

### F04 — Bind verification to criteria and inspected revisions

**Baseline:** Work status and verification are separate. A new checkpoint preserves an omitted verification result and its recorded time. Passing evidence is authored; Structree neither executes the check nor proves that it remains applicable after scope or source changes.

**New capability:** Verification observations record their criterion scope, observed source state, execution provenance, and result artifacts. Freshness is a separate derived assessment: current, stale, or unknown under an explicit policy. Historical results remain intact.

**Dependencies:** F02–F03. **Estimate:** Large. **Review checkpoint:** Before readiness or checklist projections use current verification.

Deliverable slices:

- [ ] Define stable acceptance-item identity where criteria lack canonical object IDs, plus optional verification provenance and contract/source revisions; distinguish asserted from observed execution. Keep legacy string acceptance readable and make conversion explicit.
- [ ] Evaluate applicability against changed criteria, dirty working-tree content, and declared input scope.
- [ ] Expose criterion-level verification gaps and the reason for each freshness assessment.

**Acceptance tests:** Changing a tested acceptance condition makes the older result inapplicable. An unchanged commit cannot establish freshness for an unrecorded dirty tree. Incomplete input provenance yields unknown. An unrelated file change does not invalidate a precisely scoped check merely because its timestamp is newer. Historical passing and failing observations remain retrievable. Reordering criteria preserves their identities; changing a criterion updates its contract revision without rebinding unrelated evidence.

**Non-goals:** Automatically running tests, inferring owner acceptance from a pass, globally invalidating all evidence after every edit, or treating an author's claim as independently verified execution.

### F05 — Assemble bounded, explicit session context

**Baseline:** Session context combines a known work item with optional memory retrieval. The memory character bound does not cover the entire response; progress has no total response budget, and independent reads have no cross-object snapshot guarantee.

**New capability:** A context assembler returns the next action, blockers, relevant criteria and decisions, and applicable memories within an advertised whole-response budget. It exposes omitted content, source revisions, and consistency limitations.

**Dependencies:** F01, F03; use F04 when verification freshness is included. **Estimate:** Medium. **Review checkpoint:** Before enabling the bundle as the default planning handoff.

Deliverable slices:

- [ ] Define an exact budget unit, minimum response size, prioritization policy, and machine-readable omissions.
- [ ] Assemble context using known IDs, typed references, and narrow memory queries, preserving important qualifiers.
- [ ] Detect source revisions changing during assembly and mark or retry the affected portion within a bounded policy.

**Acceptance tests:** Every successful serialized response fits its requested supported budget, including metadata and diagnostics. An impossibly small budget returns a small explicit error rather than silently dropping identity. A truncated result exposes omitted counts or continuation. An absent memory query is reported as not requested. A changed source cannot be presented as part of a guaranteed consistent snapshot.

**Non-goals:** Unlimited vault loading, hidden semantic-model initialization, describing character counts as exact token counts, or a transactional snapshot guarantee that the storage protocol cannot provide.

### F06 — Capture discovery and promote findings deliberately

**Baseline:** Interview answers, options, hypotheses, and plan rationale fit in work-item bodies and checkpoints. Reusable supported findings can be written separately to memory. Much of the classification and provenance discipline is currently an agent instruction.

**New capability:** Structured discovery capture within the existing owning work record, plus an explicit promotion workflow that proposes updates to the correct canonical owner. Capture preserves uncertainty and the distinction between a user requirement, observation, recommendation, and accepted decision.

**Dependencies:** F02–F03. **Estimate:** Medium. **Review checkpoint:** Before brainstorming sessions depend on the new capture representation.

Deliverable slices:

- [ ] Represent material questions, answers, assumptions, options, and unresolved issues without requiring transcript storage.
- [ ] Generate a reviewable promotion proposal targeting an existing memory, criterion, ADR, or new record when justified.
- [ ] Apply approved or otherwise authorized scoped promotions with idempotent receipts and source links.

**Acceptance tests:** A hypothetical option remains a proposal after capture. An interview answer updates its existing question context without duplicating the task. Retrying an authorized promotion creates no duplicate. Contradictory findings retain both sources and a visible unresolved state. A reusable conclusion can be promoted without copying the whole task log.

**Non-goals:** Automatic activation of memories, automatic acceptance of ADRs, raw transcript ingestion, new permission gates where authorization already exists, or creating dedicated object types before their independent lifecycle is needed.

### F07 — Create plans resumably and audit their contracts

**Baseline:** Agents can create phase and child work items, preserve returned IDs, and add dependencies. No supplied contract guarantees an atomic multi-record plan creation. Links to specifications and task reports require deliberate maintenance.

**New capability:** A validated decomposition becomes a resumable operation group with a preview, per-record receipts, and cross-artifact checks. The group may partially succeed; its recovery behavior is explicit rather than described as an all-or-nothing transaction.

**Dependencies:** F02–F03; F04 supports evidence-aware audits. **Estimate:** Large. **Review checkpoint:** Before using this operation for a real multi-task implementation plan.

Deliverable slices:

- [ ] Validate task contracts, dependency ordering, stable correlation identifiers, and references in a read-only preview.
- [ ] Create or revise records in dependency order with a recoverable operation manifest and per-step receipts. The manifest tracks publication recovery, not a competing live task ledger.
- [ ] Resume interrupted groups by reconciling saved receipts and actual sources; never recreate successful children blindly.
- [ ] Audit requirement coverage, undeclared dependencies, duplicate live ownership, and unresolved specification references.

**Acceptance tests:** Inject a failure after each write in a five-task plan; retry creates exactly the intended records and links. A dependency cycle fails preview. A failed group reports saved IDs, pending steps, and recovery instructions. A required criterion with no implementing task is reported. Deterministic structural findings and agent-authored candidate contradictions are labeled separately and identify the canonical repair owner. A parent links child reports without copying their mutable checklists.

**Non-goals:** Decomposing the design independently of the canonical planning skill, automatically starting implementation, erasing successful writes in a global rollback, or migrating an existing tracker.

### F08 — Query ready work and claim it safely

**Baseline:** Progress summaries expose dependency findings; agents reconstruct readiness and ownership. Recorded completion and passing verification can support readiness, but incomplete traversal or invalid sources leave uncertainty. The supplied surface does not establish atomic worker claims.

**New capability:** A readiness query explains why work is ready, blocked, or indeterminate. An optional claim protocol coordinates supported workers using guarded ownership, expiry, and stale-worker rejection independently of task completion.

**Dependencies:** F02–F04. **Estimate:** Large. **Review checkpoint:** Before more than one worker dispatches from the ready-work queue.

Deliverable slices:

- [ ] Define readiness predicates using dependencies, blockers, applicable verification, and explicit uncertainty.
- [ ] Implement guarded claim, renewal, release, and expiry behavior with an advertised clock policy.
- [ ] Reject stale worker updates after reassignment using claim identity or equivalent fencing within the supported protocol.

**Acceptance tests:** Two workers racing for one unclaimed task produce one valid owner. An expired claim cannot overwrite a replacement worker's progress. Missing dependencies and stale evidence yield indeterminate or blocked results, never ready. Renewing a claim does not mark a task complete or refresh verification. A crashed worker's item becomes reclaimable under the declared expiry rule.

**Non-goals:** Distributed consensus across arbitrary editors, launching agents automatically, equating a claim with implementation approval, or concealing external writes that bypass the supported claim protocol.

### F09 — Render checklist and plan views from one owner

**Baseline:** Markdown bodies can contain checklists, but extended checklist symbols do not map one-to-one to work states. `completed` does not necessarily mean verified, and memory/progress tools do not supply a universal synchronized plan view.

**New capability:** Read-only checklist and plan projections use `checklist-conventions`, stable source identities, and explicit verification rules. Exported views remain derived artifacts; task records retain ownership of live state.

**Dependencies:** F03–F04; F08 supplies claim/wait detail when enabled. **Estimate:** Medium. **Review checkpoint:** Before replacing hand-authored aggregate status summaries.

Deliverable slices:

- [ ] Specify projection rules for pending, active, blocked, waiting, delegated, deferred, cancelled, and review-needed items.
- [ ] Render parent task indexes, their own acceptance gates, and child report links without duplicating mutable child checklists.
- [ ] Include source revisions and projection time so readers can identify stale exported views.

**Acceptance tests:** Completed work with outstanding relevant checks renders as needing review rather than `[x]`. Blocked items have a Blockers section; delegated items name an owner; external waits name their dependency and record an unknown ETA honestly. Extended symbols have a legend. With identical source revisions and the same supplied observation timestamp, regenerating a view is deterministic. Child completion never automatically completes a parent's independent acceptance gate.

**Non-goals:** A second writable tracker, automatic checkbox-to-lifecycle round trips, treating projections as current after their source changes, or inferring approvals from display symbols.

### F10 — Review change impact and memory freshness

**Baseline:** Source-backed relation traversal reports bounded impact and defects. Memory review reports declared contradictions, review dates, duplicate-title candidates, and supersession inconsistencies. These signals do not resolve truth or automatically update lifecycle.

**New capability:** A scoped change proposal collects affected tasks, criteria, decisions, and reusable findings, then produces a review queue with reasons and source revisions. Applying authorized changes remains a separate guarded operation with explicit partial outcomes.

**Dependencies:** F03–F04; F02 for applied changes; F07 recovery conventions where several records change. **Estimate:** Medium to large. **Review checkpoint:** Before adopting change-driven review in an active project.

Deliverable slices:

- [ ] Capture a proposed intent change and compute bounded impact with visible traversal and source diagnostics.
- [ ] Generate review candidates for changed referenced artifacts, superseded intent, conflicting findings, and elapsed review dates.
- [ ] Record review outcomes without erasing old evidence; reconcile multi-record changes through receipts and resumable steps.

**Acceptance tests:** A criterion change identifies linked tasks and evidence requiring reassessment. Truncated impact never becomes an exhaustive claim. An elapsed review date creates a review candidate without making the memory automatically false or obsolete. A rejected proposal leaves current guidance unchanged. An interrupted supersession update reports which records changed and what remains inconsistent.

**Non-goals:** Automatic truth judgments, automatic retirement, mass rewriting of history, cancellation of authorized work without a decision, or adding/removing typed relations by interpreting body wikilinks.

### Integration sequence and release evidence

Implement F01–F02 first. F03 enables most traceability work; F04 establishes trustworthy freshness semantics. F05 and F06 can then proceed independently, while F07 develops plan application and auditing. F08 depends on safe writes and usable verification; F09 depends on explicit projection semantics. F10 combines the earlier primitives for change management.

At each package review, retain the inspected baseline, schema delta, representative request/response fixtures, failure-injection results where applicable, and remaining limitations. A package passes when its observable acceptance conditions hold for the supported deployment profile. A saved proposal, valid schema, clean graph, or passing unit test alone is not evidence that the complete workflow works.

## 10. Adoption and implementation checkpoints

### Adopt the delivered skill

Use the revised Structree skill for projects that select Structree. Its workflow
adapter is explicit, so brainstorming and detailed planning have a coherent
storage path immediately. Keep existing project trackers where they already own
unfinished work. Apply the proposed companion edits when those skills must select
their backend correctly even without Structree being invoked first.

The delivered runtime package contains:

| File or group | Purpose |
| --- | --- |
| `SKILL.md` | Short ownership, retrieval, operation, routing and evidence contract |
| `references/workflow-integration.md` | Backend substitution and responsibility boundaries |
| `references/brainstorming.md` | Interview recovery, options, examples and handoff |
| `references/planning.md` | Complete task contracts, dependency ownership, delegation and phase review |
| `references/checklist-integration.md` | Faithful status meanings and verification-aware display |
| `references/scenarios.md` | Eighteen end-to-end scenarios and worked walkthroughs |
| `references/review-prompts.md` | Separate specification, plan and implemented-phase reviews |
| `references/project-memory.md`, `progress-tracking.md`, `agent-workflows.md`, `session-capture.md` | Adapted memory/progress and material capture discipline |
| `references/object-model.md`, `tool-reference.md`, `object-operations.md` | Detailed fields, tools, authoring, relations and coverage |
| `references/memory-filesystem.md`, `progress-filesystem.md`, `materialized-graph.md` | Offline authoring and optional CLI/snapshot use |
| `agents/openai.yaml` | Skill discovery metadata |

### Before backend implementation

Complete a bounded repository-orientation task. Its output should identify the
actual schema registry, source writer, locking/checksum logic, progress service,
relation engine, evidence representation, CLI host startup and relevant test
commands. Map each selected package to those real modules. Confirm which
capabilities are already implemented so the roadmap can remove redundant work.

That orientation is a prerequisite to detailed coding delegation, not a reason
to postpone the delivered workflow guidance. A useful coding task must name
real files and interfaces from the repository; this documentation-only proposal
does not invent them.

### Suggested delivery gates

| Gate | Evidence needed before advancing |
| --- | --- |
| G0 — Workflow integration | One owner per task; no unwanted legacy writes; interrupted discovery recovers prior answers; planning does not complete implementation |
| G1 — Reliable operations | Advertised capabilities match behavior; guarded writes and retries preserve source/history; process-failure recovery is demonstrated |
| G2 — Traceability and evidence | Work-to-intent queries resolve correctly; criterion/revision evidence distinguishes current, stale and unknown support |
| G3 — Resumable planning | Partial plan creation can be resumed; audits identify missing coverage and incomplete inputs; handoffs fit the supported budget |
| G4 — Coordinated execution | Claims exclude competing supported workers; stale owners cannot overwrite replacements; readiness explains uncertainty |
| G5 — Derived views and change review | Checklists reflect actual scope/evidence; proposals and freshness review do not silently change accepted guidance |

These are recommended acceptance checkpoints, not a new permission system or
calendar commitment. An authorized implementer can carry work through the
applicable checkpoints without repeated confirmations. Assign dates only after
capacity, deployment profile and repository scope are known.

### Rollout and compatibility

Prefer optional schema additions and explicit capability negotiation. Preserve
stable IDs, creation times, source histories and user-authored content. A stricter
write policy needs a documented compatibility mode and tests against current
clients; do not silently claim that old unguarded writes became protected.

Keep multi-object operation receipts and resumable recovery explicit. Atomic
replacement of one Markdown file is not an all-files transaction. Supported
writer coordination also does not prevent arbitrary external editors from
bypassing it. The advertised guarantee must name that boundary.

### Defer until justified

Defer a legacy importer until a real migration is requested. Its eventual first
step should be a read-only preview mapping identities, lifecycle differences,
provenance and ambiguous links. Import, cutover and deleting old records remain
distinct operations.

Also defer automatic raw-session ingestion, mandatory semantic model setup,
automatic lifecycle/approval changes, bidirectional checklist editing, and a new
top-level object type for every discovery artifact. The present body-based
recipes already support those conversations without adding schema and state
reconciliation costs.

## 11. Verification performed for this delivery

The revised skill was checked as an instruction package, not as a running
Structree implementation. The distinction matters because no live Structree API
or implementation repository was available in this task.

| Check | Observed result | Practical limit |
| --- | --- | --- |
| Standard skill validation | Passed for frontmatter, naming and skill structure | Does not validate a Structree backend |
| Package links and JSON examples | Independent static review found no missing relative Markdown targets or invalid JSON examples | Does not establish live optional fields or executable CLI availability |
| Interrupted-interview walkthrough | Preserved earlier answers, accepted A/B/C decomposition and canonical spec; reported missing real paths/commands; drafted one selected backend | Used an exported fixture, no persistence or API integration run |
| Five-task status walkthrough | Rendered one verified completion, one active failure-remediation task, one external wait and two awaiting verification; excluded parent from leaf count | Based on supplied task facts, no fresh product verification |
| Independent package review | PASS for document-level standalone readiness, no material findings | Reviewed instructions and references, not server code |

The entry skill is 189 lines and approximately 1,577 whitespace-delimited words,
compared with 541 lines in the uploaded base. Detailed technical material remains
available in sixteen targeted references. This reduces the initial instruction
load; it is not a measured token, latency or productivity benchmark.

Backend packages F01–F10, their proposed API/schema changes, and the standalone
companion edits remain unimplemented. Their acceptance tests describe future
verification, not tests claimed to have passed here.

## 12. Sources and provenance

### Supplied materials

| ID | Input | Used for |
| --- | --- | --- |
| A1 | [Uploaded Structree skill][A1] — `SKILL(20261106-090728).md` | Baseline behavior, workflow routing, current tools and constraints |
| A2 | [object-model.md][A2] | Types, relations, structured fields and lifecycle distinctions |
| A3 | [tool-reference.md][A3] | Tool contracts, bounds, search and replacement semantics |
| A4 | [Structree progress-tracking.md][A4] and [project-memory.md][A11] | Adapted workflow discipline |
| A5 | [Uploaded brainstorming skill][A5] — `SKILL(20261106-090826).md` | Discovery, risk-scaled workflow and legacy storage conflict |
| A6 | [Uploaded writing-plans skill][A6] — `SKILL(20261106-091012).md` | Detailed task contracts, phase review and legacy storage conflict |
| A7 | [Uploaded checklist-conventions][A7] — `SKILL(20261106-090646).md` | Checklist semantics and required annotations |
| A8 | [Original progress-tracking skill][A8] — `SKILL(20261106-090901).md` | Scenarios, interviews, restart and legacy lifecycle differences |
| A9 | [Original project-memory skill][A9] — `SKILL(20261106-090846).md` | Recall, supported findings, reconciliation and promotion |
| A10 | [session-capture.md][A10] | Material capture and provenance distinctions |
| A12 | [agent-workflows.md][A12] | Compact operation contracts and continuation rules |
| A13 | [memory-filesystem.md][A13] and [progress-filesystem.md][A14] | Same-source offline access and publication limits |
| A15 | [spec-document-reviewer-prompt.md][A15] | Scoped specification-readiness review |

The available `planning-and-task-breakdown`, `skill-creator` and
`rfc2119-wording` skills also informed decomposition, packaging and requirement
handling. The delivered package preserves live-schema discovery rather than
claiming these documents establish the installed backend's exact version.

### Public primary sources

| ID | Source | Relevant practice |
| --- | --- | --- |
| W1 | [Superpowers: brainstorming][W1] | Context before questions and explicit assumptions |
| W2 | [Superpowers: writing-plans][W2] | Task-local implementation contracts |
| W3 | [Cucumber: Example Mapping][W3] | Rules, examples and unresolved questions |
| W4 | [MADR: ADR template][W4] | Drivers, alternatives, consequences and confirmation |
| W5 | [GitHub Spec Kit: Agentic SDD][W5] | Read-only specification/plan/task consistency analysis |
| W6 | [OpenSpec: concepts][W6] | Change proposals, deltas and artifact dependencies |
| W7 | [Superpowers: verification-before-completion][W7] | Evidence for completion claims |
| W8 | [Superpowers: subagent-driven-development][W8] | Focused task briefs and scoped review |
| W9 | [Beads: core concepts][W9] | Dependency-aware work selection |
| W10 | [Beads: agent coordination][W10] | Explicit ownership and documented atomic claims |

Public sources were inspected on 6 November 2026. Upstream branches can change;
the recommendations above describe the practices observed during this review.
They do not establish that every upstream default is suitable for this project.

[A1]: references/inputs/structree-original-SKILL.md
[A2]: references/inputs/object-model.md
[A3]: references/inputs/tool-reference.md
[A4]: references/inputs/structree-progress-tracking.md
[A5]: references/inputs/brainstorming-SKILL.md
[A6]: references/inputs/writing-plans-SKILL.md
[A7]: references/inputs/checklist-conventions-SKILL.md
[A8]: references/inputs/progress-tracking-original-SKILL.md
[A9]: references/inputs/project-memory-original-SKILL.md
[A10]: references/inputs/session-capture.md
[A11]: references/inputs/structree-project-memory.md
[A12]: references/inputs/agent-workflows.md
[A13]: references/inputs/memory-filesystem.md
[A14]: references/inputs/progress-filesystem.md
[A15]: references/inputs/spec-document-reviewer-prompt.md
[W1]: https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md
[W2]: https://github.com/obra/superpowers/blob/main/skills/writing-plans/SKILL.md
[W3]: https://cucumber.io/docs/bdd/example-mapping/
[W4]: https://adr.github.io/madr/decisions/adr-template
[W5]: https://github.com/github/spec-kit/blob/main/docs/reference/agentic-sdd.md
[W6]: https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md
[W7]: https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md
[W8]: https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md
[W9]: https://github.com/gastownhall/beads/blob/main/docs/core-concepts/index.md
[W10]: https://github.com/gastownhall/beads/blob/main/docs/multi-agent/coordination.md
