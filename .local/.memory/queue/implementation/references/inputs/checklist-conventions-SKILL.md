---
name: checklist-conventions
description: >
  Apply this skill whenever the user creates, updates, or reviews any markdown checklist,
  task list, to-do list, project plan, sprint board, or action item tracker. Triggers include:
  any request involving "checklist", "task list", "action items", "to-do", "TODO", "progress
  tracking", "sprint items", "roadmap tasks", "project status", or any time the user writes
  or asks Claude to write a list of items with status indicators. Also use when the user asks
  Claude to update the status of tasks, mark items complete, flag blockers, or summarize
  progress across a list. When in doubt, use this skill — consistent status notation is always
  better than inconsistent notation.
---

# Checklist Item Conventions

This skill governs how Claude writes, updates, and interprets markdown checklists with
extended status notation. Always follow these conventions when producing or modifying any
checklist, task list, or action item tracker.

---

## Status Symbols

### Core

| Symbol | Alternatives | Meaning       | When to use                                          |
|--------|--------------|---------------|------------------------------------------------------|
| `[ ]`  |              | Pending       | Not yet started; default state for new items         |
| `[✓]`  | `[x]`, `[v]` | Completed     | Done and verified                                    |
| `[•]`  | `[~]`        | In progress   | Actively being worked on; partially done             |
| `[!]`  |              | Blocked       | Cannot proceed; always pair with a Blockers section  |
| `[-]`  |              | Skipped / N/A | Deliberately not done; out of scope for this context |

---

### Extended

| Symbol | Meaning             | When to use                                                                                                        |
|--------|---------------------|--------------------------------------------------------------------------------------------------------------------|
| `[?]`  | Needs clarification | Requirements unclear; waiting on a decision before work can start                                                  |
| `[>]`  | Deferred            | Intentionally postponed to a future cycle, sprint, or date                                                         |
| `[#]`  | Priority / starred  | High-urgency item that should be addressed first                                                                   |
| `[+]`  | Added mid-cycle     | Unplanned item added after the list was initialised (scope creep flag)                                             |
| `[r]`  | Needs review        | Work is done but awaiting sign-off, QA, or a validation gate                                                       |
| `[d]`  | Delegated           | Handed off to another person or agent; note owner inline                                                           |
| `[w]`  | Waiting / on hold   | Blocked by an *external* dependency (API, vendor, another team) — distinct from `[!]` which is an internal blocker |
| `[c]`  | Cancelled           | Was planned, now actively removed from scope — distinct from `[-]` which is "never applied here"                   |

---

## Usage Rules

### 1. One symbol per item
Each list item carries exactly one status symbol. If a task is both priority and in-progress,
pick the most actionable state (`[•]`) and add a note inline.

```markdown
- [•] Migrate database schema ⭐ (high priority)
```

### 2. Pair `[!]` with a Blockers section
Any blocked item must have a corresponding entry in a dedicated **Blockers** section so the
cause is visible without scanning inline text.

```markdown
- [!] Deploy to staging

### Blockers
- **Deploy to staging** — waiting for DevOps to provision the new VPC (owner: @sysadmin, due: 2025-07-01)
```

### 3. Pair `[w]` with a Waiting-on note
External waits should name the dependency and expected resolution date.

```markdown
- [w] Integrate payment API — waiting on Stripe sandbox credentials (ETA: 2025-06-20)
```

### 4. Pair `[d]` with an owner
Always name who the task was delegated to.

```markdown
- [d] Write release notes → @alice
```

### 5. Pair `[>]` with a target
Deferred items should reference the future cycle or date.

```markdown
- [>] Dark mode support → Q3 2025
```

### 6. `[-]` vs `[c]`
- Use `[-]` when the item was **never applicable** to the current context.
- Use `[c]` when the item **was planned** but has since been actively removed from scope.

```markdown
- [-] Windows installer   ← product is macOS-only; never applied
- [c] Confetti animation  ← was planned, cut in scope review
```

---

## Legend Block

When producing a checklist that uses extended symbols, include a legend at the top or bottom
of the document so readers don't need to memorise the system:

```markdown
<!-- Status legend:
  [ ] Pending  [x] Done    [•] In progress  [!] Blocked   [-] N/A
  [?] Unclear  [>] Deferred  [#] Priority   [+] Added     [r] Review
  [d] Delegated  [w] Waiting  [c] Cancelled
-->
```

Omit symbols from the legend that do not appear in the document.

---

## Formatting Conventions

- List items are written as `- [STATUS] Description` (hyphen, space, bracket, space, text).
- Nest sub-tasks with two-space indentation; sub-tasks inherit no status from their parent.
- Keep descriptions imperative and concise: *"Add error handling"* not *"We need to add error handling"*.
- Inline metadata uses em-dash: `- [d] Write docs → @bob — due 2025-06-30`.
- Do not mix checkbox syntax (`- [ ]`) with bullet syntax (`- `) in the same list.

---

## Progress Summary Format

When asked to summarise checklist progress, use this format:

```
Progress: 4/10 done · 2 in progress · 1 blocked · 1 waiting · 2 pending
```

Or as a mini status table if the list is long:

| Status         | Count |
|----------------|-------|
| ✅ Done        | 4     |
| 🔄 In progress | 2     |
| 🚫 Blocked     | 1     |
| ⏳ Waiting     | 1     |
| ⭐ Priority    | 1     |
| ⬜ Pending     | 1     |

---

## Quick-Reference Cheat Sheet

```
[ ] pending     [x] done        [•] in progress
[!] blocked     [-] skipped     [?] unclear
[>] deferred    [#] priority    [+] added
[r] review      [d] delegated   [w] waiting
[c] cancelled
```
