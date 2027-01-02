---
name: writing-plans
description: "Render accepted written specs and canonical task decompositions as ready-to-use versioned phase and task progress records. Use when the versioned artifact contract is selected; not for bounded inline steps or lightweight progress plans."
---

# Writing Plans

## Overview

A plan renders the accepted **design and decomposition**, never a finished implementation. Its job is to give whoever (or whatever — a subagent) implements each task everything they need without re-deriving the design: which files to touch, the file/class/function layout (signatures, not bodies), the tests that define correct behavior, each task's dependencies on other tasks, and pointers to the relevant docs/specs. Give them the whole plan as bite-sized, dependency-ordered tasks. DRY. YAGNI. TDD. Reviewable steps; commits only when explicitly authorized.

This skill renders the **versioned artifact adapter**. `planning-and-task-breakdown` skill owns dependency mapping, vertical slicing, task sizing/order, and verification criteria. Read its `planning-and-task-breakdown` skill first and reuse its accepted decomposition; do not independently replan or emit the lightweight format as well. `brainstorming` skill owns consent. Existing explicit authorization for unchanged established scope is reusable; plan/spec approval alone is not implementation, deletion, dependency, or commit/push permission. Examples below describe planned steps, not authorization to execute them.

Assume the implementer is a skilled developer who knows almost nothing about our toolset or problem domain, and doesn't know good test design well. Assume they may work tasks out of order, so nothing in one task can rely on unwritten context from another.

**Announce at start:** "I'm using the writing-plans skill to create the implementation plan."

**Context:** If working in an isolated worktree, it should have been created via the `using-git-worktrees` skill at execution time.

## Preserve SMART Goals in the Plan

Load and use `smart-goals` skill alongside the canonical
planner. Preserve its Specific, Measurable, Achievable, Relevant, and Time-bound
criteria: accepted goal, success measures, feasibility constraints, rationale,
and agreed deadline/review checkpoints, without re-running the goal
interview or independently changing the decomposition. If a material SMART gap
remains, return it to requirements clarification or the canonical planner rather
than inventing a baseline, target, or date in this adapter.

In the existing phase/task Goals, Acceptance Criteria, and Plan & Phases
sections, link each task's observable deliverable to its parent goal/milestone
and retain agreed checkpoints. Record intentionally exploratory or unresolved
timing explicitly; do not turn it into a fabricated deadline. Use these same
records for review/accountability, not an additional SMART tracker. Planning
readiness and task completion remain distinct from achieving the project goal.

## Shared Tracking and Checklist Skills

**REQUIRED SUB-SKILL:** Load and use checklist-conventions for every plan,
task, Definition of Done, and progress checklist. It owns status symbols,
formatting, legends, and required blocker, waiting, delegation, and deferred metadata.

**REQUIRED SUB-SKILL:** Load and use progress-tracking throughout planning
and handoff. Follow its helper, lifecycle, logging, validation-gate, and index
procedures rather than maintaining a separate workflow here.

The phase plan and every task file **are progress records**, not attachments to
a separate live-state ledger. Create them through progress-tracking's helper,
retaining its generated frontmatter, timestamped filename, all template sections,
and index registration. Populate the complete
[progress template](../progress-tracking/references/template.md) with the design,
dependencies, acceptance contract, pending execution checklist, and concrete next
action. The header/body excerpts below add planning detail to that template;
they are not standalone files. Do not deliver a header-only plan, an empty
tracking entry, or a separate progress copy of the same task.

Each task record owns its checklist, blockers, decisions, evidence, and lifecycle.
The phase record links tasks and their Reports and tracks its own phase-level
acceptance gates, not duplicate child checklists. Link the exact accepted spec
sections and the originating brainstorming record; specs remain in their
existing requirements system.

Passing self-review completes planning, not implementation. Leave unexecuted
implementation steps pending in the ready-to-use phase/task records and log plan
readiness separately from execution acceptance. Execution resumes those same
records after applicable authorization. A separate planning-only or brainstorming
record may close when its own criteria pass, linking the still-pending execution
records. Never close an execution-scoped record merely because its plan passed review.

## Plan Location

When this adapter is selected, render one phase of the accepted written spec as
a phase progress record under `.local/.progress/{version}/plans/` plus one record
per task under `.local/.progress/{version}/tasks/` (see "Output Structure"), not
an additional combined lightweight plan. Specs stay under their selected design
location, normally `.local/docs/specs/{version}/design/`. Explicit user/project
artifact conventions win: for lightweight or bounded-inline output, use the
canonical planner's corresponding contract instead. Externally managed specs
remain linked baselines; do not copy them to satisfy example spec paths.

- `{version}`: use the version identifier given by the user or already selected by the accepted spec and linked progress records (inspect `.local/docs/specs/` and `.local/.progress/` as applicable). If no version is established, ask. Use progress-tracking's safe topic naming; clarify an incompatible version identifier rather than silently renaming it.
- `{n}` (phase number) and `{phase-name}`: use what's given, or the next number after the highest existing timestamped phase record under `.local/.progress/{version}/plans/`. If this is the first phase, start at 1. Inspect linked legacy plans too when continuing existing work; do not renumber or move them automatically.
- `{timestamp}`: the actual `YYYY-MM-DD-HHmm` prefix generated by progress-tracking for each record. Never invent it or assume all records share one timestamp; use returned paths in every link.
- For authorized new records, pass progress-relative helper paths such as `{version}/plans/phase-{n}-{phase-name}` and `{version}/tasks/phase-{n}-task-{k}-{task-name}`. Omit `.local/.progress/`, `.md`, and timestamps from helper inputs. Use the returned paths/IDs; let the helper create and route topic indexes. A non-versioned explicitly selected task grouping may use `.local/.progress/{stub}/tasks/`, or `.local/.progress/tasks/` when the grouping stub is omitted.

(User preferences for plan location override the defaults above.)

Before writing, inspect selected phase/task records and their current state. Revise only the same authorized work; never overwrite unrelated unfinished plans or user hunks. A conflicting target or missing version/storage permission needs clarification. Preserve IDs, creation dates, logs, and evidence when revising; do not create duplicates to evade a collision or terminal lifecycle. These storage defaults do not authorize moving existing project records.

## Scope Check

If independent subsystems or missing dependencies remain unresolved, return the scope question to the accepted design and canonical breakdown rather than inventing a new decomposition here. Render the agreed phase boundaries and dependencies; do not weaken required architectural/high-risk approvals.

## File Structure

Before defining tasks, map out which files will be created or modified and what each one is responsible for. This is where decomposition decisions get locked in.

- Design units with clear boundaries and well-defined interfaces. Each file should have one clear responsibility.
- You reason best about code you can hold in context at once, and skeletons are more reliable when files are focused. Prefer smaller, focused files over large ones that do too much.
- Files that change together should live together. Split by responsibility, not by technical layer.
- In existing codebases, follow established patterns. If the codebase uses large files, don't unilaterally restructure - but if a file you're modifying has grown unwieldy, including a split in the plan is reasonable.

This structure informs the task decomposition, and is also the index of skeletons you'll define in Task Structure: for each file, name the public classes/functions it will expose.

## Task Decomposition, Ordering & Dependencies

The canonical planner supplies the task graph and sizing. This section specifies how to render that graph in versioned task files; if decomposition is missing, complete it once through the canonical core before rendering. The examples below express its dependency contract, not a second slicing policy.

- **Render** the canonical phase tasks and their concrete steps. Every assigned requirement must trace to a task; gaps return to the accepted decomposition for correction, then update only this selected adapter.
- **Order tasks so dependencies are satisfied.** If Task 5 calls a class defined in Task 2, Task 2 must come earlier. The task list's order IS the execution order.
- **Declare cross-task dependencies explicitly** on every task:

  ```markdown
  **Depends on:** Task 2 (`UserRepository`), Task 3 (`AuthService.verify_token`)
  **Provides:** `SessionManager` class — used by Task 7, Task 9
  ```

  Use `**Depends on:** none` / `**Provides:** (internal only)` when there's nothing to declare. If a task depends on something from a *previous phase*, name that phase and the artifact, e.g. `**Depends on:** Phase 1 Task 4 (\`User\` model)`.

- **No missing dependencies.** If a task's skeleton or tests reference a type, function, or module, it must be defined as a skeleton in this task, an earlier task in this phase, or a previous phase. Self-Review checks this.
- **No undeclared forward references.** If Task 4 needs something from Task 6, the order is wrong — reorder, or split that piece out into an earlier task. A later task may extend something an earlier task defined, but never the reverse.

## Bite-Sized Task Granularity

**Render each step as one concrete action; canonical task sizing and dependencies remain authoritative:**
- "Write the failing tests (full contract)" - step
- "Run tests to verify they fail (not defined)" - step
- "Write the skeleton (signatures + TODOs + behavior comments + spec refs)" - step
- "Run tests to confirm they fail with `NotImplementedError`" - step
- "Implement the TODOs and re-run tests until they pass" - step — this is for the *implementing* subagent, not the planner
- "Commit if explicitly authorized" - optional step, never inferred from planning approval

## Code Detail: Skeletons Only (Never Full Implementations)

A plan defines **what exists and what it must do**, not how it does it. Implementation steps never contain working business logic. For every class, function, or method in a task's public/key surface:

- Write the **full signature**: name, parameters with types, return type, base classes/interfaces, decorators, exports — everything an implementer needs without guessing.
- Leave the **body as a placeholder**, matched to the project's language/conventions:
    - Python: `raise NotImplementedError("TODO: implement me")`
    - TypeScript/JS: `throw new Error("TODO: implement me");`
    - Go: `panic("TODO: implement me")`
    - Other languages: the closest "not implemented" idiom.
- Accompany every placeholder with a **comment block** giving the implementer everything needed without re-reading the whole spec:
    - One or two sentences describing what it does.
    - Inputs, outputs, side effects, and edge cases it must handle.
    - A direct reference to the design/spec section it implements, e.g. `# See .local/docs/specs/{version}/design/{section}.md#{heading}`.
- Purely private/internal helpers used only inside one function can be omitted from the skeleton entirely — only the task's public/key surface needs full signatures.

**Tests are the exception — write them in full.** Tests are a contract, not an implementation: they specify the expected behavior the TODOs must satisfy. Mark their expected result `FAIL (NotImplementedError)`, never `PASS` — a plan never reaches a passing test, because that requires the TODO bodies, which the plan doesn't write.

There is no "full implementation" variant of this skill. If you find yourself writing a working algorithm, function body, or business-logic branch, stop and convert it to a signature + TODO + comment.

## Output Structure

Two layers:

1. **Phase plan progress record** — `.local/.progress/{version}/plans/{timestamp}-phase-{n}-{phase-name}.md`. Contains the full progress template, the Plan Document Header additions, File Structure, and an ordered task index: each task's goal, `Depends on` / `Provides`, and actual record link (no copied child checklist or step-by-step skeletons). Its own acceptance checklist covers phase validation and review gates.

2. **Task progress records** — one per task, at `.local/.progress/{version}/tasks/{timestamp}-phase-{n}-task-{k}-{task-name}.md`. Each contains the full progress template, Task File Header additions, and Task Structure (steps, skeletons, test code, checklist) for that task alone. Each owns its live execution state and Report.

This split keeps each file small enough to work on independently: a subagent executing Task 3 only needs the phase plan, the design sections it references, and its own task file — not the whole plan.

`{k}` restarts at 1 within each phase. `{phase-name}` and `{task-name}` are kebab-case. Link exact helper-returned filenames, including each record's timestamp. Maintain routes from the progress root through `{version}/index.md` to `plans/index.md`, `tasks/index.md`, and the records, following progress-tracking; these indexes are routing files, not additional progress records.

Always add an **implemented-phase acceptance task** as the final task of the phase. It gets its own task file like any other task and depends on all prior phase deliverables and task Reports. Its checklist: inspect actual artifacts and the declared diff baseline against the accepted design and Global Constraints; re-read all prior task Reports; map phase acceptance criteria to valid check evidence and limitations; identify missing tasks, incomplete behavior, and remaining stubs; consolidate a phase report and propose scoped follow-up tasks for gaps. Dispatch it with [the phase implementation reviewer prompt](phase-implementation-reviewer-prompt.md), not the planning prompt. A passing plan review is never implementation acceptance; required unimplemented behavior or unsupported acceptance evidence prevents a phase PASS. Review does not authorize fixes or expand the accepted scope.

Before implementation begins, use [the plan document reviewer prompt](plan-document-reviewer-prompt.md) when independent planning review is required. It assesses plan readiness and decomposition only. Skeleton/TODO bodies in task documents are draft instructions, not working deliverables or passing execution evidence.

## Plan Document Header

Every phase header carries two authoritative planning inputs: **Spec:** names the exact versioned design sections the phase implements, and **Global Constraints:** names cross-cutting requirements and applicable local policies. Local project and user policies take precedence over generic skill guidance.

Create the phase plan with progress-tracking first. Retain its metadata and all
sections; merge this excerpt into the matching sections, then add File Structure
and the task index below. The phase record owns its phase-level live checklist.

```markdown
# Phase {N}: [Phase Name] Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task.
> **REQUIRED SUB-SKILL:** Load and use checklist-conventions for all checklists.
> **REQUIRED SUB-SKILL:** Load and use progress-tracking for durable execution state.

**Progress:** This phase record owns phase acceptance; linked task records own task execution.
**Origin:** [brainstorming/planning record link and applicable approval evidence]

## 1. Overview
**Problem / Motivation:** [why this phase is needed]
**Goal:** [One sentence describing what this phase builds]
**Goal baseline:** [Accepted SMART goal/spec link, success measure, and agreed deadline/review checkpoint]

## 2. Context & Background
**Spec:** `.local/docs/specs/{version}/design/index.md` plus [exact section files and headings that are authoritative for this phase]

**Global Constraints:** [cross-cutting requirements and applicable local policy files; local project and user policies take precedence over generic skill guidance]

**Architecture:** [2-3 sentences about approach]

**Tech Stack:** [Key technologies/libraries]

**References:**
- Design: `.local/docs/specs/{version}/design/index.md` (sections: [list relevant section files])
- Plan index: `.local/.progress/{version}/plans/index.md`
- Task index: `.local/.progress/{version}/tasks/index.md`
- Previous phases: [links, or "none"]

## 3. Goals & Objectives
- [ ] Deliver [phase capability tied to the spec].

## 4. Acceptance Criteria
- [ ] AC1: Verify [observable phase outcome with an exact check].

## 5. Scope
**In scope:** [files and behaviors]
**Out of scope:** [exclusions]
**Assumptions:** [design assumptions, or "none"]

## 6. Plan & Phases
### Phase {N}: [Phase Name]
**Owner:** [responsible implementer]
**Depends on:** [prior phases and artifacts, or "none"]
**Scope:** [subset of the scope above owned by this phase]
**Status:** This record's phase checklist and lifecycle; task states are in linked task records.
**Validation gate:** [check/review, why it is required, and evidence needed before advancing]
```

**Task index excerpt:** Append dependency-ordered links in the phase plan's
Plan & Phases section. This is an index, not a duplicate child status checklist.

```markdown
### Task {K}: [Task Name](../tasks/{task-timestamp}-phase-{n}-task-{k}-{task-name}.md)
**Depends on:** [task refs, or "none"]
**Provides:** [what later tasks can rely on, or "(internal only)"]
**Goal:** [one sentence]

## 7. Detailed Checklist
- [ ] Inspect linked task Reports against the phase Acceptance Criteria.
- [ ] Complete the final implemented-phase acceptance review with evidence.
```

## Task File Header

Every task header repeats the inherited contract: **Spec:** narrows the phase specification to exact sections for this task, and **Global Constraints:** carries forward phase-wide requirements and applicable local policies without weakening them.

Create each task record (`.local/.progress/{version}/tasks/{timestamp}-phase-{n}-task-{k}-{task-name}.md`) with progress-tracking, keeping its generated metadata and every required section. Merge the following header, Task Structure, and report additions into their corresponding sections; do not replace the full progress template with this excerpt:

```markdown
# Phase {N} – Task {K}: [Task Name]

**REQUIRED SUB-SKILL:** Load and use checklist-conventions for all checklists.
**REQUIRED SUB-SKILL:** Load and use progress-tracking for durable execution state.

**Progress:** This task record owns its execution state, evidence, and next action.
**Phase:** [link to the exact phase progress record]
**Origin:** [brainstorming record and applicable approval evidence]

## 1. Overview
**Goal:** [One sentence — what this task delivers]
**Goal / milestone:** [Parent goal/milestone link, observable contribution, and agreed target/checkpoint or explicit exploratory timing]

## 2. Context & Background
**Spec:** `.local/docs/specs/{version}/design/index.md` plus [exact section files and headings this task implements]

**Global Constraints:** [phase-wide constraints and applicable local policy files inherited by this task; local project and user policies take precedence]

**Depends on:** [task refs, or "none"]
**Provides:** [what later tasks can rely on, or "(internal only)"]

**References:**
- Design: `.local/docs/specs/{version}/design/index.md`
- Section design: `.local/docs/specs/{version}/design/{section}.md` — [sections this task implements]
- Plan index: `.local/.progress/{version}/plans/index.md`
- Phase plan: `.local/.progress/{version}/plans/{phase-timestamp}-phase-{n}-{phase-name}.md`

## 3. Goals & Objectives
- [ ] Deliver [task capability required by the spec].

## 5. Scope
**In scope:** [files, interfaces, and behavior owned by this task]
**Out of scope:** [exclusions]
**Assumptions:** [design assumptions, or "none"]
```

## Report Evidence Contract

Merge these additions into the task record's existing Acceptance Criteria,
Report, and Lessons Learned sections. Acceptance Criteria are its Definition
of Done; this task record's Blockers & Risks and Decisions Log own live context.
Keep all other progress sections, including Subagent Interview & Decisions.

```markdown
## 4. Acceptance Criteria
- [ ] AC1: Verify [concrete condition with its named check].
- [ ] AC2: Verify [concrete condition with its named check].

## 12. Report
*(filled in by the authorized executor, or by the controller from subagent evidence under a single-writer execution contract)*

- **Summary:**
- **Acceptance evidence:** [AC identifiers mapped to checks and results below]
- **Scope:** [files and behavior actually changed, including any declared exclusions]
- **Checks:** [exact commands or inspections run, with exit status or result]
- **Expected versus actual:** [expected observable result compared with what occurred]
- **Verification state:** [verified, partially verified, blocked, or not run, with reason]
- **Limitations:** [unchecked areas, environmental limits, stale evidence, or "none"]
- **Decisions:** [evidence-relevant decisions; link this record's Decisions Log]
- **Issues:** [limitations at report time; link this record's Blockers & Risks]

## 13. Lessons Learned
- **Lessons:** [reusable findings grounded in the checks above, or "none"]

## Postponed
*(Record deferred items using checklist-conventions, or write "none". Link separate follow-up records without mirroring their live status.)*
```

## Task Structure

Each task declares both ordering and data contracts. `Depends on` and `Provides` establish task order. The following fields state the exact interaction surface and evidence flow:

- **Interfaces:** Public or key symbols, file formats, commands, routes, schemas, or other contracts the task adds or changes. Use `(internal only)` when no contract crosses the task boundary.
- **Consumes:** Exact spec sections, prior task artifacts, fixtures, inputs, and evidence required before work starts. Use `none` only when the task is self-contained.
- **Produces:** Exact implementation artifacts, tests, generated outputs, and report evidence later tasks or reviewers receive.

This is a task-body excerpt, not a standalone task file; use the header and
footer above. Detailed Checklist steps remain pending until execution evidence exists.

````markdown
## 6. Plan & Phases
### Task 2: User Repository

**Depends on:** Task 1 (`User` model)
**Provides:** `UserRepository` class — used by Task 5 (`AuthService`), Task 8 (`AdminPanel`)
**Interfaces:** `UserRepository.__init__(session: Session)` and `UserRepository.get_by_id(user_id: int) -> User | None`
**Consumes:** Phase 1 Task 1 `User` model, `Session`, and `.local/docs/specs/v3/design/data-layer.md#user-repository`
**Produces:** `src/repositories/user_repository.py`, focused repository tests, and the completed task evidence package under `## 12. Report`

## File Structure
- Create: `src/repositories/user_repository.py`
- Test: `tests/repositories/test_user_repository.py`

## 7. Detailed Checklist
- [ ] **Step 1: Write the failing tests (full contract)**

```python
def test_get_by_id_returns_user():
    repo = UserRepository(db_session)
    user = repo.get_by_id(1)
    assert user.id == 1

def test_get_by_id_returns_none_when_missing():
    repo = UserRepository(db_session)
    assert repo.get_by_id(999) is None
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/repositories/test_user_repository.py -v`
Expected: FAIL with "UserRepository not defined"

- [ ] **Step 3: Write the skeleton**

```python
class UserRepository:
    """Persistence layer for User records.

    Full contract (caching rules, soft-delete behavior):
    .local/docs/specs/v3/design/data-layer.md#user-repository
    """

    def __init__(self, session: Session) -> None:
        self._session = session

    def get_by_id(self, user_id: int) -> User | None:
        # TODO: implement me
        # - Query the users table by primary key.
        # - Return None if no row matches (do not raise).
        # - Must NOT return soft-deleted rows — see
        #   .local/docs/specs/v3/design/data-layer.md#soft-delete
        raise NotImplementedError("TODO: implement me")
```

- [ ] **Step 4: Run tests to confirm the expected failure**

Run: `pytest tests/repositories/test_user_repository.py -v`
Expected: FAIL with "NotImplementedError: TODO: implement me"

- [ ] **Step 5: Implement the TODOs and re-run tests**

Fill in `get_by_id` per the comments and the referenced design section, then:

Run: `pytest tests/repositories/test_user_repository.py -v`
Expected: PASS

- [ ] **Step 6: Commit only if explicitly authorized**

```bash
git add tests/repositories/test_user_repository.py src/repositories/user_repository.py
git commit -m "feat: add UserRepository.get_by_id"
```
````

## Ready-to-Use Progress Handoff

Before handing off, inspect each generated phase/task record. It must already
contain valid helper metadata, every progress-template section, concrete scope
and acceptance criteria, dependencies and exact links, pending execution steps,
known blockers/risks, material decisions and approval evidence, reproducible
checks, and a Progress Log checkpoint with the next action. Leave Report and
Lessons Learned explicitly pending when execution has not happened; do not
invent findings to fill them. Follow progress-tracking for lifecycle values,
transitions, index notes, and validation; do not copy a lifecycle enum here.

The following is a phase-record body excerpt, not another linked tracking file.
Links assume `.local/.progress/v3/plans/`; replace illustrative timestamps with
actual helper-returned paths. Child task execution remains in the child record.

```markdown
## 6. Plan & Phases
### Phase 1: User persistence
**Owner:** Repository implementer
**Scope:** User model and repository; exclude service-layer authentication.
**Depends on:** none
**Validation gate:** Repository tests and final phase review must pass; link task Reports to establish contract coverage before Phase 2.
- [ ] Complete Phase 1 after its validation gate passes.

## 7. Detailed Checklist
- [ ] Inspect [Task 2 Report](../tasks/2026-10-27-1201-phase-1-task-2-user-repository.md#12-report) against phase acceptance criteria after its dependencies and checks pass.

## 8. Blockers & Risks
### Blockers
None identified at handoff.

**Risk:** Prior task evidence may be incomplete; inspect it before Task 2 starts.

## 9. Decisions Log
| Timestamp | Decision | Rationale | Alternatives Considered |
|---|---|---|---|
| YYYYMMDD-hhmmss | Keep task checks and live state in each task record | Avoid duplicate evidence and checklists | Copying task state into the phase record |

## 11. Progress Log
<!-- Append a checkpoint at handoff, material findings, failed gates, or session end. -->
### YYYYMMDD-hhmmss - Execution handoff
**Done this session:** Linked the phase plan and task contracts; implementation has not started.
**Observations:** Planning completion is not implementation verification.
**Next:** Inspect Task 1 dependencies and evidence before executing Task 2.

## 12. Report
**Status at close:** Not closed; execution pending.
**Evidence:** This phase plan's linked task Reports and final implementation-review Report; not yet available.

## 13. Lessons Learned
No execution lessons yet.
```

## No Placeholders

The plan's design content must always be concrete. These are **plan failures** — never write them:
- "TBD", "implement later", "fill in details" used as a stand-in for an undecided *design* choice
- "Add appropriate error handling" / "add validation" / "handle edge cases" — say which errors, which validation, which edge cases, as part of the TODO's behavior comment
- "Write tests for the above" without actual test code
- "Similar to Task N" (repeat the signature/skeleton/test in full — the implementer may work tasks out of order)
- A `TODO: implement me` body with no accompanying behavior comment, or a comment with no design/spec reference
- Missing or undeclared dependencies on other tasks or previous phases (see "Task Decomposition, Ordering & Dependencies")
- References to types, functions, or methods not defined as a skeleton in this task, an earlier task, or a previous phase
- Steps that describe what to do without showing the actual signature/test/skeleton (code blocks required for code steps)

**The only acceptable "incomplete" content is a function/method body of `raise NotImplementedError("TODO: implement me")`** (or language equivalent) — and only when paired with a behavior comment and a specs/design reference, per "Code Detail" above. Everything else — signatures, tests, checklists, file paths, dependency declarations, commands — must be complete.

## Remember
- Exact file paths always
- Never write full implementations: signatures + `TODO: implement me` bodies with behavior comments and design/spec references; tests written in full as the contract
- Exact commands with expected output
- DRY, YAGNI, TDD, reviewable steps; commit only if explicitly authorized
- Dependency-ordered tasks, with explicit `Depends on` / `Provides` on every task
- One task file per task, named and cross-linked exactly as listed in the phase plan

## Self-Review

After writing the complete plan, look at the spec with fresh eyes and check the plan against it. This is a checklist you run yourself — not a subagent dispatch.

**1. Spec coverage:** Skim each requirement assigned to this phase. Can you point to a task that implements it? List any gaps.

**2. Global Constraints coverage:** Trace every phase-wide and local policy constraint into the tasks it governs. Check that task instructions don't weaken or contradict those constraints, and that local project and user policies remain authoritative.

**3. Placeholder scan:** Search your plan for red flags from "No Placeholders" above. Fix them — every `TODO: implement me` needs a behavior comment and a design/spec reference.

**4. Interfaces and type consistency:** Do `Interfaces`, `Consumes`, and `Produces` name every contract crossing a task boundary? Do types, method signatures, property names, file formats, and commands match across producing and consuming tasks? A function called `clearLayers()` in Task 3 but `clearFullLayers()` in Task 7 is a bug.

**5. Dependency and ordering check:** For each task, does every type/function/class its skeleton or tests reference exist as a skeleton in this task, an earlier task, or a previous phase? Does the task order respect every `Depends on`? If a task references something defined later, fix the order or move that definition earlier.

**6. Verification evidence:** Does each task's Report require exact checks, expected versus actual results, verification state, and limitations? Never treat an unchecked claim or a command without its result as verification evidence.

**7. Prior task evidence:** For every task that consumes earlier work, require the implementer to read the relevant prior task evidence and account for unresolved issues, partial verification, and limitations before execution. The final review task must consolidate this evidence instead of relying only on summaries.

**8. File/link consistency:** Does every task in the phase plan's task index have a corresponding timestamped progress record, and do the cross-references (design sections, topic indexes, phase plan, `Depends on`/`Provides` links, and numbered Report anchors) resolve using the actual returned paths?

**9. Tracking handoff:** Are the phase and task files complete, indexed progress records themselves, with helper-generated metadata, all required sections, approval context, and next actions? Do headers require both shared skills, parents link rather than mirror child state, checklists follow checklist-conventions, and planning completion leave unexecuted implementation work pending? Use progress-tracking's authorized validation procedure and inspect findings before claiming handoff readiness.

Correct rendering issues within the authorized plan scope. Missing requirements/tasks or changed dependencies return to the canonical decomposition and accepted spec before updating this adapter; do not create an independent task graph. Preserve required review/approval gates and the final implementation-acceptance task.

## Execution Handoff

Include the exact phase/task progress record links, scope, approval evidence,
and next action in either handoff. Require the executor to load and use
checklist-conventions and progress-tracking and resume these same records;
do not create another execution copy. The phase links task Reports as evidence,
without copying full reports or live task checklists. Missing implementation
permission remains a gate, not a reason to mark an execution record complete.

Planned implementation skeletons remain drafts until an authorized executor implements and verifies them. After saving the selected versioned plan, offer execution choices only if no execution method was already selected; reuse existing explicit implementation approval for unchanged established scope. Saving or approving the plan alone does not authorize implementation:

**"Ready-to-use phase progress records saved under `.local/.progress/{version}/plans/` and task records under `.local/.progress/{version}/tasks/`. Tasks are dependency-ordered; each task's skeleton + tests define its contract. Execution remains pending. Two execution options:**

**1. Subagent-Driven (recommended)** - fresh subagent per task, in dependency order, implements the TODOs against the contract, two-stage review

**2. Inline Execution** - work through tasks in this session using executing-plans, batch execution with checkpoints

**Which approach?"**

- If Subagent-Driven chosen: **REQUIRED SUB-SKILL:** subagent-driven-development — fresh subagent per task + two-stage review.
- If Inline Execution chosen: **REQUIRED SUB-SKILL:** executing-plans — batch execution with checkpoints.
