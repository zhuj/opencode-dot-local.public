---
id: PG-{YYYYMMDD}-{HHmm}-{stub}-{uuid}
title: "{TITLE}"
stub: {stub}
created: "{ISO-8601 timestamp}"
updated: "{ISO-8601 timestamp}"
status: active
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# {TITLE}

> **One-liner:** {Single sentence describing what this is and why it matters.}

## 1. Overview

**Problem / Motivation:**

**Approach:**

**Expected Outcome:**

## 2. Context & Background

Add only relevant constraints, related work and source links.

## 3. Goals & Objectives

- [ ] State the outcome.

## 4. Acceptance Criteria

<!-- One [x] per criterion, only with evidence cited after the em dash:
     a gate (`gate: GATES.md:G1`), a report/test result, or a verification note. -->

- [ ] AC1: State a verifiable condition — evidence: <command, report, or gate reference>.

## 5. Scope

**In scope:**

**Out of scope:**

## 6. Plan & Phases

Add dependent phases, owners and approval gates only when needed.

## 7. Detailed Checklist

<!-- Checklist-conventions symbols: [ ] pending · [x] done+verified ·
     [•] in progress · [r] needs review · [d] delegated (owner:) ·
     [w] waiting (ETA or unknown) · [!] blocked (entry in §8) ·
     [>] deferred (target:) · [-] N/A (— reason) · [c] cancelled.
     One symbol per item; nest subtasks with two spaces; do not mix ordinary
     bullets in. Legend lists only symbols used — delete unused ones.
     Summaries count leaf tasks (no deeper follower) and exclude [-]/[c]
     from the denominator. Validate: scripts/checklist-check.mjs. -->

- [•] Next concrete step — owner: <name>
  - [ ] First substep.
  - [r] Review the result against §4.

<!-- Status legend: [•] In progress [r] Needs review -->

## 8. Blockers & Risks

Record each blocker as: **Item title** — cause: …; owner: …; unblocks when: …
Every `[!]` item in §4 or §7 needs a matching entry here.

- **Example blocked item** — cause: <what blocks it>; owner: <name>; unblocks when: <condition>.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries.
     When a checkpoint claims progress, include the scoped summary line from
     checklist-check.mjs, e.g. Progress (leaf tasks): 1/3 done · 1 in progress · 1 pending -->

### YYYYMMDD-hhmmss — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

## 12. Report

At completion, state what passed, what remains and the supporting evidence.

## 13. Lessons Learned

Record reusable findings at completion, or state that none were found.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
