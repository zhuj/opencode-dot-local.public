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

### Confirmed Findings

Record settled, load-bearing facts with source links and limits. Keep hypotheses and raw activity in the Progress Log.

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

Share a compact plan before execution when work has dependent phases or handoffs. Record each phase's title, owner, scope, prerequisites, status, and gate with its pass condition and why it matters. Record evidence and approvals before moving to a dependent phase.

### Agent Coordination

For each authorized assignment record its owner, scope or deliverable, dependencies, gate, status and expected evidence. At handoff, capture the result and its limits, affected files, any blocker and the next action. Reconcile the evidence in this record before changing state. Omit this subsection if there are no assignments.

## 7. Detailed Checklist

<!-- Follow checklist-conventions. One status per item; nest subtasks with two spaces.
     Use [x] only after verification. Give [!] a matching entry in §8.
     List only extended symbols actually used in the legend. Summarize leaf tasks only. -->

- [•] Next concrete step — owner: <name>
  - [ ] First substep.
  - [r] Review the result against §4.

<!-- Status legend: [•] In progress [r] Needs review -->

## 8. Blockers & Risks

Record each blocker as: **Item title** — cause: …; owner: …; unblocks when: …
Every `[!]` item in §4 or §7 needs a matching entry here.

- **Example blocked item** — cause: <what blocks it>; owner: <name>; unblocks when: <condition>.

## 9. Decisions Log

Record dated material choices, who decided, rationale, relevant alternatives and evidence. Distinguish confirmed decisions from proposals and preserve changed decisions in history.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Checkpoint before advancing past a material change or handoff. Record what changed, evidence, blockers and the next action. Preserve earlier entries. When claiming checklist progress, state the leaf-task scope and counts. -->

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
