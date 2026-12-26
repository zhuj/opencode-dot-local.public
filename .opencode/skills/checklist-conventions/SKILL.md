---
name: checklist-conventions
description: "Use for Markdown project plans, task lists and progress summaries. Interpret status, blockers, delegation, deferral, review and completion. Not for changing authoritative work state."
metadata:
  author: Projector
  tags: checklist-notation
---

# Checklist conventions

## Purpose

Use one status per item, in `- [STATUS] Imperative description` form. Completion means done **and verified**; a parent's status never determines its children's status. Use the project's accepted aliases consistently.

| Symbol | Meaning | Required context |
| --- | --- | --- |
| `[ ]` | Pending | Not started |
| `[x]` (`[✓]`, `[v]`) | Completed | Applicable verification satisfied |
| `[•]` (`[~]`) | In progress | Active or partly completed |
| `[!]` | Internally blocked | Corresponding entry in a dedicated **Blockers** section |
| `[-]` | Skipped / N/A | Reason it does not apply to this scope |
| `[?]` | Needs clarification | Unresolved requirement or decision |
| `[>]` | Deferred | Target cycle/date, or explicitly unknown |
| `[#]` | Priority | Urgency; use the actionable state instead if already active |
| `[+]` | Added mid-cycle | Newly introduced scope |
| `[r]` | Needs review | Work finished, verification or sign-off pending |
| `[d]` | Delegated | Named owner |
| `[w]` | External wait | Named dependency and known ETA, or ETA unknown |
| `[c]` | Cancelled | Previously planned, now removed from scope |


## Instructions

Render the existing owner’s task identities and acceptance criteria. Use `[-]` only for inapplicable work and `[c]` for cancellations. Notation grants no authority to act or approve.

- Nest subtasks with two spaces. Keep status items separate from ordinary bullet lists.
- Add inline metadata after an em dash; record priority as a note when another state is more actionable.
- For `[!]`, name the cause, owner and resolution criterion in **Blockers**. Do not invent owners, dates or completion evidence.
- When extended symbols appear, include a legend containing only symbols used in that document. Preserve an existing compatible legend instead of adding a duplicate.
- For summaries, count each status separately and state the denominator's scope (for example, leaf tasks only). Never count a parent and its subtasks as independent completed outcomes without saying so.

## Limitations

- Notation only: a checklist records state and creates no authority to implement, approve, or deploy.
- This skill does not own authoritative work state; the owning workflow does.

## Troubleshooting

- Unknown symbol: use a supported symbol or alias; a legend does not make an
  unsupported symbol valid. Add legend entries only for extended symbols used.
- Parent/child status conflict: child status is independent; never roll a parent up to done from its children.

## Examples

```markdown
- [•] Migrate the parser — high priority
  - [x] Verify malformed-input handling
  - [r] Review compatibility results
- [d] Inspect the schema → reviewer
- [w] Validate staging access — waiting on credentials; ETA unknown
- [!] Publish the package

## Blockers

- **Publish the package** — owner: release lead; unblocks when release approval is recorded.

## Legend

`[•]` in progress; `[r]` needs review; `[d]` delegated; `[w]` external wait; `[!]` blocked.
```

`Progress (leaf tasks): 4/10 done · 2 in progress · 1 blocked · 1 waiting · 2 pending`
