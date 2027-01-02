# Repository workflow skills

The revised Structree skill and its companions use the existing
[repository skill directory](../.opencode/skills/). They connect discovery,
canonical planning, execution, progress, memory
and review to one selected set of owners. They do not install personal skills,
start an MCP server, migrate an existing tracker or grant permission to act.

The [Structree entrypoint](../.opencode/skills/structree/SKILL.md) is a short router.
It loads focused references for the current workflow, including
[implemented backend capabilities](../.opencode/skills/structree/references/backend-workflows.md).
Its [project requirements workflow](../.opencode/skills/structree/references/project-requirements.md)
carries project scope from discovery into PRRs, exact plan references, progress
reports, requirement-change reviews and scoped project memory. The
[PRR guide](project-requirements.md) documents the implemented schema and limits.
An older or restricted host uses its advertised subset and reports missing
capabilities instead of treating this repository's implementation as a promise
about every running server.

## Responsibilities and selected companions

| Skill | Responsibility | Handoff or owning record |
| --- | --- | --- |
| [structree](../.opencode/skills/structree/SKILL.md) | Retrieve project context; persist and inspect owned knowledge, progress, references and evidence | Existing work/memory/intent source; advertised tools and receipts |
| [brainstorming](../.opencode/skills/brainstorming/SKILL.md) | Risk-scaled inquiry, alternatives, design rationale, interview continuity and material unresolved choices | Existing discovery owner and accepted specification |
| [scenario-refinement](../.opencode/skills/scenario-refinement/SKILL.md) | Separate behavior, rules, concrete examples and unanswered questions | Canonical scenario/criterion or existing external specification |
| [planning-and-task-breakdown](../.opencode/skills/planning-and-task-breakdown/SKILL.md) | The single task decomposition, dependency graph, vertical slices and verification contracts | Canonical accepted task graph |
| [writing-plans](../.opencode/skills/writing-plans/SKILL.md) | Detailed rendering of that graph into phase/task briefs, interfaces, examples, checks and reports | Selected phase/task owners and exact baseline links |
| [architecture-decision-records](../.opencode/skills/architecture-decision-records/SKILL.md) | Significant choices, viable alternatives, rationale, consequences and confirmation | Selected Structree ADR or existing repository/external decision owner |
| [rfc2119-wording](../.opencode/skills/rfc2119-wording/SKILL.md) | Preserve obligation strength, conditions, scope and exceptions | Canonical criterion and the same task/evidence contract |
| [executing-plans](../.opencode/skills/executing-plans/SKILL.md) | One execution adapter for sequential work or bounded host-supported delegation | The same task owners, dependency outputs, claims and checkpoints |
| [verification-before-completion](../.opencode/skills/verification-before-completion/SKILL.md) | Meaningful checks, observed results, revision scope and honest completion claims | Actual result artifacts and scoped observations |
| [cross-artifact-review](../.opencode/skills/cross-artifact-review/SKILL.md) | Check requirement/task/interface/evidence consistency and locate repair owners | Structural findings and explicitly tentative semantic findings |
| [systematic-debugging](../.opencode/skills/systematic-debugging/SKILL.md) | Reproduce, discriminate hypotheses, make a scoped repair and verify it | Existing work owner; reusable lesson only when warranted |
| [checklist-conventions](../.opencode/skills/checklist-conventions/SKILL.md) | The supplied Markdown symbols, legends, annotations and independent child status | Authored checklists and dated derived projections |
| [progress-tracking](../.opencode/skills/progress-tracking/SKILL.md) | Compatibility selector for current work ownership | Structree progress when selected; otherwise the actual existing tracker |
| [project-memory](../.opencode/skills/project-memory/SKILL.md) | Compatibility selector for durable reusable knowledge | Structree memory when selected; otherwise the actual existing knowledge owner |

`checklist-convention` is treated as an alias of the canonical plural
`checklist-conventions` name; there is one supplied convention, not two divergent
implementations. The existing architecture-decision-records and RFC2119 wording
skills are included with selected-owner routing. An additional SMART-goal skill
can be used when present and relevant; its absence does not invent a tool or
approval gate. The included references retain observable-goal discipline.

## One owner through the workflow

For existing work, recover its actual tracker before creating anything. For new
work assigned to Structree, keep one `work_item` per independently resumable
outcome. Its body, acceptance, checkpoints, dependencies and observations own the
task's live contract and activity. A phase links child reports and retains its own
integration/acceptance gate. A publication manifest records accepted publication
and recovery; it does not become another live ledger.

Accepted requirements and architectural decisions stay in their canonical owners.
An external spec can remain external and be cited exactly. Temporary interview
answers, assumptions and activity stay with work. Only a useful reusable finding
is deliberately promoted into memory; promotion does not activate memory, approve
an ADR or erase uncertainty.

The original supplied brainstorming and writing-plans used helper-generated
legacy progress paths. The repository versions retain their inquiry, risk paths,
interfaces, detailed templates, review criteria and implementation handoffs while
selecting the actual backend natively. The progress/memory adapters route to
Structree references only when Structree is selected. An older tracker keeps its
ownership until an actual cutover is requested; no dual writes are introduced.

Planning and authorization are separate facts. The adapters reuse user authority
already provided for the same scope. A request to implement continues through
planning into execution when its material choices are settled. A request for a
plan ends with pending execution. A record or skill convention never supplies new
authority for an unrelated external action.

## Scenarios supported by the skills

| Scenario | Workflow behavior | Evidence or boundary retained |
| --- | --- | --- |
| Start a feasibility spike | Frame a learning question, inspect relevant source/memory, perform the authorized probe and checkpoint the result | No mandatory version hierarchy, invented deadline or implementation completion |
| Resume an interrupted interview | Read full work content plus `discovery_resume`; reuse confirmed answers and ask only unresolved material questions | Stable question/revision IDs, sources, supersession and contradictions |
| Compare architectural options | Preserve drivers, alternatives, constraints and decision provenance; hand accepted scope to canonical planning | Proposal and accepted decision remain distinct |
| Turn examples into criteria | Use story/rule/example/question distinctions and exact observable outcomes | Unknown crash/failure behavior remains a question until resolved |
| Publish five dependent tasks | Render one accepted graph, preview, publish in dependency order, and link child reports | Stable task/correlation IDs and receipts; planned/pending execution |
| Recover interrupted plan publication | Inspect the original manifest and resume pending steps with durable identities | Published children are not recreated; later source edits remain visible |
| Hand off within a byte budget | Request a bounded context bundle, retain source identities and follow omitted sections | Complete tool-result byte boundary; no transactional snapshot claim |
| Delegate independent work | Inspect readiness, establish writer boundaries and claim supported work when advertised | Claims coordinate writers; they do not authorize or activate work |
| Verify after a dirty working-tree check | Record exact criterion revisions, actual input bytes and result artifacts | Commit alone is insufficient; authored provenance is not independent execution proof |
| Reorder acceptance conditions | Keep stable acceptance IDs; revise text only when its contract changes | Unchanged criterion scope retains its revision and historical evidence |
| Review a completed child and its phase | Assess scoped support, required reviews and the phase's independent criteria | Child completion never automatically completes the parent |
| Render waiting, delegated or deferred work | Use one marker, required owner/dependency/ETA/target notes and a legend | `[x]` requires applicable current verification; exports remain derived |
| Investigate a failing check | Record reproduction, competing hypotheses and discriminating observations before a scoped repair | Failed/unknown results are preserved; no unobserved success claim |
| Change an accepted criterion or decision | Preview bounded impact, retain a scoped proposal, apply authorized snapshots and review affected evidence | Checksums, partial receipts, explicit review outcomes and preserved history |
| Revisit old project memory | Inspect provenance, applicability, contradictions, source changes and review dates | Review signals are candidates, not automatic truth/retirement judgments |
| Work through an older or read-only host | Discover effective operations and use supported read/body recipes | Missing claims/budgets/freshness remain explicit; no filesystem bypass of denied writes |

The [scenario reference](../.opencode/skills/structree/references/scenarios.md)
contains compact recipes. The [detailed plan templates](../.opencode/skills/writing-plans/references/templates.md)
retain phase/task headers, exact inputs/outputs, planned code/test contracts and
report evidence. They are examples to populate from inspected repository facts,
not claims that illustrative files or checks already exist.

## Runtime and verification boundaries

The skills route to implemented application APIs; their guarantees remain those
of the host and source protocol:

- [Workflow profiles](workflow-profiles.md) describe effective capability
  discovery, enforced mutable profiles and strict source-only startup.
- [Durable workflow writes](durable-workflow-writes.md) describe source checksums,
  stable request identities, history operations, journal recovery and claim fences.
- [Traceability and verification](traceability-verification.md) describe role/type
  validation, criterion revisions, observed/asserted provenance and current/stale/
  unknown assessments.
- [Context and projections](context-projections.md) describe exact byte budgets,
  omission/consistency reports and the checklist rendering policy.
- [Discovery, plans and changes](discovery-planning-changes.md) describe material
  interview revisions, deliberate promotion, resumable publication and scoped review.

Supported writers coordinate; arbitrary editors do not. Multiple source files
are not one transaction. Bounded scans do not establish exhaustive absence.
The system does not run checks, independently witness authored execution, infer
acceptance, activate memory automatically or capture a background transcript.

## Scenario walkthrough of the adapters

The following is a prompt-and-contract review, not an execution transcript. It
checks the skills against the implemented operation schemas and the source-backed
tests referenced in the API documents. Hypothetical checks below were not recorded
as real observations or user approvals.

### Interrupted interview

Given an existing work ID, two previously answered questions, an unresolved
offline-recovery question and older answers in the body, the expected sequence is
capability discovery for an unfamiliar host, `progress_resume`, `work_item_get`,
then advertised `discovery_resume`. The full body prevents the five-checkpoint
summary from dropping prior answers. The next question is the material unresolved
recovery question; existing answers and accepted choices are reused. A revised
answer names the current revision it supersedes, and contradictory answers remain
unresolved with sources. The same work owner receives the checkpoint. No second
legacy file, raw transcript, invented conversation-artifact path or automatic
memory promotion is introduced.

### Five-task publication and recovery

Given an accepted import-recovery design and authorization to implement it, the
canonical planner produces one graph. A representative detailed graph has a
contract task, journal task, resume task, failure-coverage task and final
implemented-phase review. Their blocking edges refer to actual task/correlation
IDs; the parent relationship is only the report hierarchy. Each task has explicit
acceptance and planned verification, with stable criterion IDs when selected.

The writing adapter renders those same owners and calls `plan_preview` before
`plan_publish`. The parent retains its independent acceptance contract and links
child reports. An interruption after task three uses `plan_inspect` and
`plan_resume` on the original publication. Already published children keep their
IDs and any later edits; a missing receipt is reconciled through durable request
identity. All new task statuses remain planned/pending until execution actually
begins. Existing implementation authority carries into the execution adapter;
publication does not ask the user to approve the same scope again.

### Dirty-tree evidence and parent acceptance

Given an observed passing command, a commit ID and uncommitted source changes,
the verification adapter first identifies the exact criteria and actual input
bytes. A commit-only observation remains `unknown`; it does not qualify a completed
task for `[x]`. An inspectable artifact plus declared complete input fingerprints
and matching criterion revisions can supply current passing support. This is
authored observed provenance, never independent proof that the backend ran it.

Changing an input within that declared scope makes the observation stale;
changing an unrelated file outside it does not. Reordering unchanged acceptance
IDs preserves their revisions. A text change requires an explicit criterion
revision and reassessment. Historical passing and failing observations survive.

After all five children finish, the parent still needs its own applicable scoped
evidence and explicitly required reviews. Missing parent support yields `[r]`.
Child completion or a green plan audit cannot establish owner acceptance. The
adapter asks only for a material unresolved decision or a real permission boundary;
it reuses the already authorized tests, persistence and implementation scope.

This review prompted two wording fixes: the brainstorming adapter now makes a
missing material choice distinct from routine authorized design work, and the
planning adapter explicitly permits meaningful document inspection rather than
inventing code tests for every artifact. Reverse-reference pagination is separately
tested to remain incomplete for nonzero offsets and unreadable work sources, even
when the visible page has no continuation.

## Sources and adaptation decisions

The supplied documents are preserved in
[`implementation/references/inputs/`](implementation/references/inputs/), alongside
the [reference inventory](implementation/references/SOURCES.md) and
[accepted expansion proposal](implementation/workflow-expansion-proposal.md).
Repository adaptations do not replace those provenance snapshots.

The existing user-provided architecture-decision-records and rfc2119-wording skill
packages were also retained for the core workflow. Their repository adapters add
selected-owner routing; the ADR templates, review method, public source list and
optional filesystem helper retain their original content. They introduce no new
storage backend or automatic decision acceptance.

| Source | Material retained or adopted |
| --- | --- |
| [Supplied brainstorming](implementation/references/inputs/brainstorming-SKILL.md) and [spec reviewer prompt](implementation/references/inputs/spec-document-reviewer-prompt.md) | Risk-scaled inquiry, architectural alternatives, isolation, full prior context, goal discipline and scoped design review |
| [Supplied writing-plans](implementation/references/inputs/writing-plans-SKILL.md) | Detailed phase/task contracts, exact interfaces, planned skeleton/test examples, dependency review and later implemented-phase acceptance |
| [Supplied checklist convention](implementation/references/inputs/checklist-conventions-SKILL.md) | The actual supplied notation, copied without changing its status semantics |
| [Supplied progress](implementation/references/inputs/progress-tracking-original-SKILL.md) and [memory](implementation/references/inputs/project-memory-original-SKILL.md) | Continuity, provenance, one live owner, explicit uncertainty and deliberate durable knowledge |
| [Superpowers brainstorming](https://github.com/obra/superpowers/blob/main/skills/brainstorming/SKILL.md) and [writing-plans](https://github.com/obra/superpowers/blob/main/skills/writing-plans/SKILL.md) | Inquiry → design → concrete task contracts, adapted to existing authority and one selected backend |
| [Cucumber Example Mapping](https://cucumber.io/docs/bdd/example-mapping/) | Rules, examples and unresolved questions kept distinct in scenario refinement |
| [MADR template](https://adr.github.io/madr/decisions/adr-template) | Decision drivers, alternatives, rationale, consequences and confirmation in canonical ADRs |
| [Spec Kit agentic SDD](https://github.com/github/spec-kit/blob/main/docs/reference/agentic-sdd.md) | Specification/task/evidence alignment and scoped cross-artifact checks |
| [OpenSpec concepts](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md) | Reviewable scoped changes around the canonical accepted requirements |
| [Superpowers verification-before-completion](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md) | Actual fresh evidence before success claims, extended with stable scope/revision and provenance limits |
| [Superpowers subagent-driven development](https://github.com/obra/superpowers/blob/main/skills/subagent-driven-development/SKILL.md) | Task-local briefs, integration and review separation within the single executing-plans adapter |
| [Beads core concepts](https://github.com/gastownhall/beads/blob/main/docs/core-concepts/index.md) and [coordination](https://github.com/gastownhall/beads/blob/main/docs/multi-agent/coordination.md) | Explicit dependency readiness, durable task ownership and coordinated workers, without importing another live store |

These sources informed the workflow boundaries. Their complete frameworks,
storage layouts, mandatory ceremonies and launch commands are not imported.
Repository-specific operation semantics are documented against the implementation
and exercised by the focused workflow tests linked from the API documents above.
