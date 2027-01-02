---
name: brainstorming
description: "Use before creative implementation or behavior changes to clarify intent, risk-scaled design, and consent. Owns the approval policy used by concise implementation adapters; respects existing explicit authorization for an established scope."
---

# Brainstorming Ideas Into Designs

Help turn ideas into appropriately scaled designs through natural collaborative dialogue.

Start by classifying how much process the request needs, then work through that path: understand the context, refine the idea, present the intended work, and get user approval.

<HARD-GATE>
Do not implement, scaffold, or mutate project code without explicit authorization for the established scope and approach. Present concise intent and obtain approval if it is missing. Existing explicit implementation approval for that same scope is valid: acknowledge it and proceed without asking for identical authorization again. Planning, review, a feasibility question, silence, or an opt-out announcement is not implementation approval. Higher-priority user/host instructions govern; an approval cannot override tool, security, or data-access restrictions.
</HARD-GATE>

This skill owns consent for `auto-implement` and context handoffs. Authorized read-only orientation or investigation may proceed without repeated gates. A probe that writes artifacts, executes project code, accesses external/private data, or uses a browser needs the relevant permission before that action. Storage/tracking writes, dependency changes, pre-existing code deletion, staging, commits/push, and expanded scope require their applicable explicit authorization; green checks or design approval alone do not grant it.

## Three Paths

Before the first question, classify the request and announce the classification so the user can override it:

- **Spike** — a feasibility question whose output is an answer rather than code to keep. State the question/probe briefly and use existing investigation permission for read-only work; ask only for missing probe permissions. Do not write a design doc, spec, or implementation plan. Report findings as a recommendation and label any authorized probe artifact as throwaway.
- **Bounded** — a well-scoped change to an existing flow in this repository. Inspect that actual flow, ask only material clarifications, and present a short design/ordered steps in chat. Obtain missing implementation approval or reuse explicit approval for the established scope. Default to inline acceptance criteria, not a standalone spec/plan file; an explicit user/project artifact selection takes precedence through the canonical planner.
- **Architectural/high-risk** — a new project/subsystem/module, restructuring, dependent public-interface change, or auth, money, schema/migration, deletion, or comparable sensitive work. Keep the full design/constraints/review process and required permissions. Use an accepted written spec and canonical decomposition, then the selected artifact adapter; do not bypass these requirements because the edit is short. Reuse an already accepted applicable design/spec rather than drafting and reapproving it unchanged.

When uncertain, choose the heavier path. The ratchet is one-way: hidden complexity discovered mid-task upgrades the path. Stop, announce the upgrade, and complete the heavier path before continuing. Never downgrade mid-task.

Local instructions, tool restrictions, and repository policy take precedence on every path.

## Goal Clarification With SMART

Load and use `smart-goals` skill when clarifying the intended
outcome, before choosing a design. Apply its Create workflow to check Specific,
Measurable, Achievable, Relevant, and Time-bound criteria against the user's
baseline and constraints. Reuse an accepted goal instead of repeating discovery.
Keep brainstorming's one-question-at-a-time rule and ask only about material gaps.

For bounded work, keep the goal and observable success check inline. For a spike,
frame a learning outcome and a review checkpoint, not a delivery commitment.
Exploratory criteria may remain intentionally loose; do not invent metrics or
dates, or make a missing deadline an automatic blocker. Label proposed targets
as assumptions and obtain agreement before treating them as commitments.

Carry the goal, success measures, agreed deadline/checkpoint, and unresolved gaps
into the selected design/spec and planning handoff. Reuse existing progress
sections rather than creating a separate SMART card or live tracker. SMART
clarifies success; it does not change the selected risk path or grant consent.

## Progress Tracking

Load and use `progress-tracking` skill to track the
brainstorming itself, not just its eventual implementation. Inspect existing
records first and reuse the owning record. With authorized storage writes,
create a complete record through its helper and
[template](../progress-tracking/references/template.md); follow its current
creation, index, lifecycle, and checkpoint contract. Without that permission,
keep context in the response and report the limitation. Tracking permission
does not authorize implementation. Spike tracking stays lightweight and does
not require a design/spec/implementation-plan file.

Populate the record while the dialogue is active:

- Overview, Goals, Acceptance Criteria, and Scope: the brainstorming question,
  selected path, boundaries, and what makes the design or recommendation ready.
- Plan & Phases and Detailed Checklist: context exploration, material questions,
  alternatives, design review, applicable approval gates, and planning handoff.
  Use `checklist-conventions` skill; omit steps that
  do not apply to the selected path and leave unapproved work pending.
- Subagent Interview & Decisions: agreed requirements, user preferences,
  constraints, answers, and unresolved questions, not raw transcripts.
- Decisions Log: approaches considered, trade-offs, rationale, and provisional
  versus accepted choices. Record the scope and evidence of each approval;
  distinguish design/spec acceptance from implementation authorization.
- Blockers & Risks and Progress Log: uncertainties, material discoveries, failed
  gates, checkpoints before pausing for user input, and a concrete next action.
- Report: the accepted recommendation/design, exact spec links, remaining
  limitations, and the linked planning or execution record at handoff.

Progress owns live brainstorming activity/status, approvals, blockers, and next
actions. Specs remain the requirements baseline, not another live ledger.
When planning follows, pass this record and its decisions to
`planning-and-task-breakdown`; `writing-plans` renders ready-to-use phase/task
progress records, not separate plans that only reference an empty progress
entry. Reuse the broader record when its scope includes the next phase, or
create linked records for distinct work. Complete a brainstorming-only record
only after its own acceptance criteria pass; never mark implementation complete
because the design was accepted.

## Anti-Pattern: "Too Simple To Need Approval"

Every implementation path requires explicit scope authorization, but not a redundant request for permission already granted. A single-function change may need only concise intent and acceptance criteria in chat. Line count or an obvious solution never supplies missing approval. User-authorized read-only investigation is not blocked waiting for implementation consent.

## Red Flags

| Thought | Reality |
|---------|---------|
| "This is too simple to need a design" | Simple means concise intent and criteria, with explicit authorization; reuse approval already given for that same scope. |
| "I'll call it bounded and skip the spec" | If the label is being used to avoid uncertainty, choose the heavier path. |
| "The design is obvious, so I can start while they read" | Presenting is not approval. Stop and wait. |
| "I know this kind of app, so it is bounded" | Bounded describes an existing repository flow, not familiarity. |
| "The spike worked, so I'll keep the code" | A spike produces an answer. Keeping code is a new task that must be classified and approved. |
| "It grew, but I am almost done" | Hidden complexity upgrades the path immediately. |

## Checklist

Inspect authorized progress context, classify and announce the path, and identify which approvals are already satisfied. Follow the remaining steps in order; do not repeat completed discovery or identical approval gates. Update only the owning authorized progress record.

**Spike:**

1. **Explore project context** — only enough to frame the probe
2. **Present question and probe plan** — 2-3 sentences
3. **Check probe permission** — reuse authorized investigation; obtain missing mutation/execution/external-access permission before probing
4. **Investigate** — as cheaply as correctness allows
5. **Report findings** — give a recommendation and label any artifact as throwaway

**Bounded:**

1. **Explore project context** — inspect the existing flow, files, docs, and relevant history
2. **Ask clarifying questions** — one at a time, only where they affect the change
3. **Present short design in chat** — approach, files affected, and testing
4. **Check implementation approval** — reuse explicit established-scope approval; otherwise STOP and wait
5. **Implement** — normal TDD/local-policy workflow using inline steps, with no standalone plan/spec by default; honor an explicitly selected artifact format without producing a second format

**Architectural:**

1. **Explore project context** — check files, docs, and relevant history
2. **Offer visual assistance just in time when useful** — only when a question would genuinely be clearer shown than described, and only as a conditional offer requiring explicit user approval
3. **Ask clarifying questions** — one at a time, understand purpose, constraints, and success criteria
4. **Propose 2-3 approaches** — include trade-offs and a recommendation
5. **Present design** — use sections scaled to complexity and get user approval after each section
6. **Write or reuse design/spec** — honor the project's/user's spec system; for versioned work use its selected `.local/docs/specs/{version}/design/` location. Ask for a missing version/location instead of inventing a second spec format; do not commit automatically
7. **Spec self-review** — check placeholders, contradictions, ambiguity, and scope
8. **User reviews written spec** — wait for approval or requested changes
9. **Plan the approved scope** — pass the brainstorming progress record, decisions, approval evidence, and exact spec links to `planning-and-task-breakdown`, which owns decomposition and artifact selection. Default to `writing-plans` for ready-to-use versioned progress plans/tasks; explicit lightweight/project conventions win. Plan approval is not automatically implementation permission

## Process Flow

```dot
digraph brainstorming {
    "Classify: spike / bounded / architectural" [shape=diamond];
    "Present question + probe" [shape=box];
    "Ask bounded questions" [shape=box];
    "Present short design in chat" [shape=box];
    "User approves intent?" [shape=diamond];
    "Report recommendation" [shape=doublecircle];
    "Normal implementation workflow" [shape=doublecircle];
    "Explore architectural context" [shape=box];
    "Ask clarifying questions" [shape=box];
    "Propose 2-3 approaches" [shape=box];
    "Present design sections" [shape=box];
    "User approves design?" [shape=diamond];
    "Write design doc" [shape=box];
    "Spec self-review\n(fix inline)" [shape=box];
    "User reviews spec?" [shape=diamond];
    "Canonical breakdown + selected adapter" [shape=doublecircle];

    "Classify: spike / bounded / architectural" -> "Present question + probe" [label="spike"];
    "Classify: spike / bounded / architectural" -> "Ask bounded questions" [label="bounded"];
    "Classify: spike / bounded / architectural" -> "Explore architectural context" [label="architectural"];
    "Present question + probe" -> "User approves intent?";
    "Ask bounded questions" -> "Present short design in chat";
    "Present short design in chat" -> "User approves intent?";
    "User approves intent?" -> "Report recommendation" [label="spike: yes"];
    "User approves intent?" -> "Normal implementation workflow" [label="bounded: yes"];
    "Explore architectural context" -> "Ask clarifying questions";
    "Ask clarifying questions" -> "Propose 2-3 approaches";
    "Propose 2-3 approaches" -> "Present design sections";
    "Present design sections" -> "User approves design?";
    "User approves design?" -> "Present design sections" [label="no, revise"];
    "User approves design?" -> "Write design doc" [label="yes"];
    "Write design doc" -> "Spec self-review\n(fix inline)";
    "Spec self-review\n(fix inline)" -> "User reviews spec?";
    "User reviews spec?" -> "Write design doc" [label="changes requested"];
    "User reviews spec?" -> "Canonical breakdown + selected adapter" [label="approved; reuse existing consent"];
}
```

**Terminal states are path-bound.** Spike reports a recommendation without a spec/plan. Bounded uses approved inline steps without standalone artifacts by default. Architectural proceeds from an accepted written spec through canonical breakdown and one selected adapter, not both plan formats.

## The Process

The subsections below serve bounded and architectural work. A spike stops after the approved probe and reported recommendation. Sections from **Exploring approaches** onward apply at architectural depth.

**Understanding the idea:**

- Check out the current project state first (files, docs, recent commits)
- Before asking detailed questions, assess scope: if the request describes multiple independent subsystems (e.g., "build a platform with chat, file storage, billing, and analytics"), flag this immediately. Don't spend questions refining details of a project that needs to be decomposed first.
- If the project is too large for a single spec, help the user decompose into sub-projects: what are the independent pieces, how do they relate, what order should they be built? Then brainstorm the first sub-project through the normal design flow. Each sub-project gets its own spec → plan → implementation cycle.
- For appropriately-scoped projects, ask questions one at a time to refine the idea
- Prefer multiple choice questions when possible, but open-ended is fine too
- Only one question per message - if a topic needs more exploration, break it into multiple questions
- Focus on understanding: purpose, constraints, success criteria

**Exploring approaches:**

- Propose 2-3 different approaches with trade-offs
- Present options conversationally with your recommendation and reasoning
- Lead with your recommended option and explain why

**Presenting the design:**

- Once you believe you understand what you're building, present the design
- Scale each section to its complexity: a few sentences if straightforward, up to 200-300 words if nuanced
- Ask after each section whether it looks right so far
- Cover: architecture, components, data flow, error handling, testing
- Be ready to go back and clarify if something doesn't make sense

**Design for isolation and clarity:**

- Break the system into smaller units that each have one clear purpose, communicate through well-defined interfaces, and can be understood and tested independently
- For each unit, you should be able to answer: what does it do, how do you use it, and what does it depend on?
- Can someone understand what a unit does without reading its internals? Can you change the internals without breaking consumers? If not, the boundaries need work.
- Smaller, well-bounded units are also easier for you to work with - you reason better about code you can hold in context at once, and your edits are more reliable when files are focused. When a file grows large, that's often a signal that it's doing too much.

**Working in existing codebases:**

- Explore the current structure before proposing changes. Follow existing patterns.
- Where existing code has problems that affect the work (e.g., a file that's grown too large, unclear boundaries, tangled responsibilities), include targeted improvements as part of the design - the way a good developer improves code they're working in.
- Don't propose unrelated refactoring. Stay focused on what serves the current goal.

## After the Design (Architectural Path)

**Documentation:**

- Write or reuse the validated design in the selected spec system/location. For versioned work, use `.local/docs/specs/{version}/design/` and preserve exact accepted section links. User/project conventions override this default; do not create a duplicate spec
- Use elements-of-style:writing-clearly-and-concisely skill if available
- Do not commit automatically. Commit or push only when the user explicitly asks and local policy permits it.
- Dispatch a reviewer before implementation planning using [the spec document reviewer prompt](spec-document-reviewer-prompt.md). It checks the design is complete, internally consistent, and ready to plan against.

**Spec Self-Review:**
After writing the spec document, look at it with fresh eyes:

1. **Placeholder scan:** Any "TBD", "TODO", incomplete sections, or vague requirements? Fix them.
2. **Internal consistency:** Do any sections contradict each other? Does the architecture match the feature descriptions?
3. **Scope check:** Is this focused enough for a single implementation plan, or does it need decomposition?
4. **Ambiguity check:** Could any requirement be interpreted two different ways? If so, pick one and make it explicit.

Fix any issues inline. No need to re-review — just fix and move on.

**User Review Gate:**
After the spec review loop passes, ask the user to review the written spec before proceeding:

> "Spec written to `<path>`. Please review it and let me know if you want to make any changes before we start writing out the implementation plan."

Wait if written-spec approval is missing. If the same written spec and scope were already explicitly accepted, record that approval and continue without reasking. Material changes require the affected approval again; design/spec acceptance alone does not authorize implementation.

**Implementation:**

- Use canonical `planning-and-task-breakdown` skill after spec acceptance; select the artifact contract before writing
- Use writing-plans only for the selected versioned progress adapter, or the canonical planner's lightweight progress record when explicitly selected. Carry forward brainstorming context and approval evidence without duplicating live state. Begin implementation only with applicable scope approval; reuse existing explicit consent

## Visual Companion

Visual assistance is an optional tool for mockups, diagrams, and visual comparisons, not a mode and not a default step.

- Do not offer it upfront. On the architectural path, wait until a specific question would genuinely be clearer shown than described.
- Make the just-in-time offer in its own message, without combining it with another question.
- Do not start a browser, Playwright, server, or any other visual tooling unless the user explicitly approves that offer and local policy permits the tool.
- If the user declines, continue text-only and do not offer again unless they raise it.
- Even after approval, use visual tools only for genuinely visual questions; keep requirements, trade-offs, and scope decisions in text.

## Key Principles

- **One question at a time** - Don't overwhelm with multiple questions
- **Multiple choice preferred** - Easier to answer than open-ended when possible
- **YAGNI ruthlessly** - Remove unnecessary features from all designs
- **Architectural alternatives** - Propose 2-3 approaches with pros/cons analysis before settling on an architectural design
- **Incremental validation** - Present design, get approval before moving on
- **Path-dependent artifacts** - Spike has no spec/plan; bounded defaults to inline steps; architectural uses an accepted written spec and one selected plan adapter
- **One-way escalation** - Hidden complexity upgrades the path; it never downgrades mid-task
- **Be flexible** - Go back and clarify when something doesn't make sense
