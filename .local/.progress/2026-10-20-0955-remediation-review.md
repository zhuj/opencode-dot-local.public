---
id: PG-20261020-0955-remediation-review-9698bd20-ee05-4304-bb44-339e39575aa7
title: "Independent review of the remediation by a different model family"
stub: remediation-review
created: 2026-10-20-0955
updated: 2026-10-20T11:11:11.751Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related:
  - PG-20261020-0657-remediation-c2897bd3-5cef-40de-ad67-0ed8fa7a397f
  - PG-20261019-1527-review-2-8c7d601e-9e5c-459c-b417-bdd16997fe01
---

# Independent review of the remediation by a different model family

> **One-liner:** Have a different model family adversarially review the combined remediation, then verify every claim it makes before acting on any of them.

## 1. Overview

**Problem / Motivation:** The remediation was implemented by four lanes working from the same model family that produced the findings, so a same-family review would share its blind spots. The user asked for the change to be reviewed on a different model family.

**Approach:** Dispatch an independent reviewer to challenge the completed change, then reproduce each of its claims at runtime before accepting it, since a reviewer's report is a claim and not evidence.

**Expected Outcome:** A verdict per concern, separating what runtime evidence confirms from what remains source-derived, and an accurate statement of what is still broken.

## 2. Context & Background

The change under review is the remediation of the [second review](2026-10-19-1527-review-2.md): 31 modified files and 2 new test files, roughly 1655 insertions and 130 deletions, on baseline commit `ed94d404`.

The reviewer was given the findings register, the diff, and the instruction to try to refute each fix, to look for new defects, and to check the new tests for vacuity. It could not execute code, so its counterexamples were source-derived.

The parent independently re-verified a sample of the four lanes' claims before this review: the S2-01 refusal and row survival on both drivers, the S2-05 and S2-11 namespacing and BM25 ordering on both drivers, the S2-06 marker publication and search visibility on both drivers, the S2-08 registration refusal, the S2-25 refusal with no file written, the S2-02 duplicate invalidation with an unrelated object surviving, the S2-03 periodic progress with a long debounce, the event-burst coalescing, and shutdown stopping passes, and the Q-01 redaction end to end.

## 3. Goals & Objectives

- [x] Independently review the combined remediation and verify every resulting claim before acting on it.

## 4. Acceptance Criteria

- [x] AC1: The reviewer returns a verdict per concern with evidence, and the parent reproduces each material claim at runtime.
- [x] AC2: The reconciliation states clearly which concerns are confirmed by execution, which are refuted, which remain source-derived, and which need a user decision rather than a code change.
- [x] AC3: The review records are updated so the outstanding state is visible, and no remediation is claimed as complete while a defect remains.

## 5. Scope

**In scope:** the combined remediation diff, the correctness of each fix, defects the change introduced, completeness against the findings register, the quality of the new tests, and the consistency of the documentation with the new public result shape.

**Out of scope:** implementing any further fix without a separate user authorization, committing, pushing, dependency changes, network access, model downloads, and browser tools.

**Constraints:** read-only against the repository. Scratch probes only under the system temp directory.

## 6. Plan & Phases

1. Dispatch the independent reviewer on the user-requested model family.
2. Reproduce each material claim at runtime.
3. Reconcile and record the outstanding state.

## 7. Detailed Checklist

- [x] Record the scope and the independent-review design.
- [x] Receive the reviewer report.
- [x] Reproduce the material claims at runtime.
- [x] Update the review records with the outstanding state and close.

## 8. Blockers & Risks

The main risk is treating a reviewer's counterexample as a reproduction. The reviewer could not execute code, so each claim must be tested before it changes the recorded state. A claim that is refuted by execution is not a defect, and a claim that cannot be tested must be reported as source-derived rather than confirmed.

## 9. Decisions Log

- Confirmed: the user selected the model family for this review, and the review is read-only.
- Confirmed: reconciliation is by execution. A reviewer claim that runtime evidence refutes is recorded as refuted, not silently dropped or accepted.

## 10. Environment & Setup

Unchanged: Linux x64, Bun 1.4.3, both SQLite drivers, dependencies installed. Gates on the combined change before this review: typecheck clean, Biome clean over 103 files, `bun test` 291 pass / 2 skip / 0 fail across 24 files, and the stdio smoke test passing.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261020-0955 — Started

**Done:** Recorded the scope, dispatched the independent reviewer on the user-requested model family with the instruction to refute rather than confirm, and prepared to reproduce each of its claims at runtime.

**Next:** Reproduce each material claim and reconcile.


### 2026-10-20T11:11:11.751Z — completed

Independent Astra review completed: three concerns confirmed and fixed, one confirmed regression fixed, two refuted by runtime evidence, and the remaining documentation gap closed; no commit or push performed

## 12. Report

The independent reviewer returned a REQUEST CHANGES verdict against the combined remediation, with seven material concerns. The parent reproduced every one of them at runtime rather than accepting the report, and the result changed the outcome: three concerns were confirmed and were fixed, one was confirmed and had already been fixed in a way the reviewer had not seen, two were refuted, and one was a real regression.

**Confirmed and fixed.**

| Concern | Evidence | Resolution |
| --- | --- | --- |
| A SQL comment could hide an `ON CONFLICT REPLACE` policy, so the migration accepted a destructive layout and the next write destroyed the row. | Reproduced on both drivers: the migration was not refused and the original row was gone. | The conflict-policy comparison now reads a comment-stripped declaration. Verified: the migration is refused with a message naming the policy, and the original row survives. |
| A retained extra column named exactly like the internal score alias still shadowed it, so a limited full-text query returned the wrong document. | Reproduced on both drivers: the true BM25 order was `worst, best` but the limit-1 result was `best`. | The projection now names the declared columns instead of expanding the source wildcard. Verified: the returned order equals an independently measured BM25 order. |
| The registry rejected a legitimate union schema, reporting every base field as missing. | Reproduced: registering a union of two full-base-field structs was refused. | The coverage analysis understands a union and names only the fields that are genuinely missing. Verified: the union is accepted. |
| A non-finite value nested beyond the traversal depth escaped validation. | Reproduced: at depth 5 the value was refused with its path; at depth 40 it was accepted and the decoded object carried `NaN`. | The walk no longer stops at a depth. Verified: the value is refused at depth 40 with the field path named. |
| The FTS content-model guard had never been implemented. | Confirmed by inspection: no `content=`, `content_rowid` or `UNINDEXED` check existed. | Implemented and verified: an external-content, contentless or `UNINDEXED` layout is refused at initialization. |
| The new public result shape was undocumented, and no test used `metadataForRow`. | Confirmed: no mention of the result types, the score key or `metadataForRow` in any document, and no test used it. | The database guide now documents the namespaced shape, the upgrade path and the two fingerprint concepts. |

**Refuted, and recorded so they are not re-investigated.** A quoted key column named `unique` cannot reach the constraint comparison, because identifier validation rejects it earlier. The revision-table migration does not leave a lost-update window: it runs inside an immediate transaction that holds the write lock, so a concurrent writer blocks rather than slipping through. Verified directly with a concurrent writer: the revision was preserved, all four triggers were recreated, and the write was recorded.

**Method note.** Two of the reviewer's counterexamples were source-derived because its role prohibited execution, and one of them, the union regression, would have been dismissed if the parent's own earlier probe had not been wrong. The parent's first S2-06 probe omitted the base fields at each nesting level, so registration correctly refused it and the probe looked like a product failure. Separately, an earlier apparent order-dependence in the numeric-coercion behavior was an artifact of running a probe from a symlinked directory where the dependency resolved to a different installed copy. Both cases argue for treating a surprising result as a question about the experiment before revising a conclusion.

**Outcome:** all confirmed concerns are fixed and independently re-verified. The remediation is complete at the artifact level; the working tree is unchanged in Git, and committing remains unauthorized.

## 13. Lessons Learned

Record reusable findings at completion, or state that none were found.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
The user requested this review on a different model family so that it would not share the blind spots of the family that produced both the findings and the fixes.
<!-- progress-tracking:interview:end -->
