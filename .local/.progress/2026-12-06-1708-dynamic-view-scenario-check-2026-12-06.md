---
id: PG-20261206-1708-dynamic-view-scenario-check-2026-12-06-7ed7b461-e1fb-49b5-ab41-0be1867fb1a1
title: "Check: adding a dynamic view from the editor UI"
stub: dynamic-view-scenario-check-2026-12-06
created: 2026-12-06T17:08:49.242Z
updated: 2026-12-06T17:09:07.784Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Check: adding a dynamic view from the editor UI

> **One-liner:** Trace and verify the editor flow for creating a dynamic (query-backed) view from the UI.

## 1. Overview

**Problem / Motivation:** Check the "add dynamic view from UI" scenario end-to-end in current source.

**Approach:** Trace New-view dialog → prefill panel (recipe/parameters/types) → preview → optional keep-query source → guarded submit → server policy/materialization → later review updates. Run targeted unit/integration suites.

**Expected Outcome:** Step-by-step verdict with evidence, defects/friction, and test results. No code changes.

## 2. Context & Background

Branch `fix/review-2026-12-05-findings` at `d116e01`. Docs: `docs/visual-editor.md` (Browsing/editing views; Saved view sources), `docs/typed-view-prefill.md`. Code: `src/diagrams/client/view-ui.ts`, `view-prefill-ui.ts`, `view-prefill-state.ts`, `dynamic-view-ui.ts`; server `src/diagrams/domain.ts` (setViewSources), `src/diagrams/dynamic-views.ts`, `view-evolution/state.ts`.

## 3. Goals & Objectives

- [ ] State the outcome.

## 4. Acceptance Criteria

- [ ] AC1: State a verifiable condition and its evidence.

## 5. Scope

**In scope:**

**Out of scope:**

## 6. Plan & Phases

Add dependent phases, owners and approval gates only when needed.

## 7. Detailed Checklist

- [ ] Next concrete step.

## 8. Blockers & Risks

Record the blocker, owner, next action and impact when blocked.

## 9. Decisions Log

Record material choices with evidence and alternatives at a checkpoint.

## 10. Environment & Setup

Add reproducible setup or verification commands only when needed.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-12-06T17:08:49.242Z — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.


### 2026-12-06T17:09:07.784Z — completed

Scenario traced and verified (91 tests pass); two doc wording drifts noted; see Report

## 12. Report

**Verdict: scenario works as designed (source-traced; 91 targeted tests pass).**

1. Entry: Views section **+** (`index.html:179`, `view-ui.ts:162`) or view manager → New view dialog; create/generate modes embed `ViewPrefillPanel` (`view-ui.ts:828-835`).
2. Configure: recipe select (grouped by system incl. SAFe/ArchiMate 4), parameters (anchor search/select with 200-cap + selected pinning, multi-select with required selection seeds, enum/number/boolean), node/relationship type inclusions (anchor types locked), generated jq + parameters inspectable, scope hint for model-wide queries.
3. Preview: **Preview objects** compiles (`compileViewPrefill`), runs the query worker (`LatestQueryTask`), token-binds the result; any setting change invalidates (`invalidate()` generation++); apply stays disabled until a current preview exists. Result shows totals, new-reference counts, lists (80 cap with count), gap-question context.
4. Dynamic opt-in: "Keep this query for future updates" checkbox (`view-prefill-ui.ts:134-136`) switches prepare() from one-time `includeObjects` ops to a `setViewSources` operation carrying recipe provenance (`prefillSourceOperation`, dedupes identical attached sources).
5. Submit: one guarded commit `[createView, …seeds, …prefill ops]` against the preview base (`assertPrefillPreviewCurrent` + recompiled-token equality); dialog stays open with the panel error on failure, controls re-enabled.
6. Server: first sources on a view assign generation policy `review` (`domain.ts:1936`); commit evaluation runs the jq server-side and `reconcileGeneratedView` materializes membership (places new nodes, preserves manual placements/support, retires unmatched generated occurrences with geometry retained, explicit exclusions persist).
7. Later updates: review-policy views do not auto-refresh on open (only `legacy-on-open` does, via preview+apply in `main.ts:1970`); the header indicator shows Check updates/Updates available (`renderViewUpdateStatus`) and Review updates previews/applies pending adds/removals. Existing-view paths (Fill dialog, View → View sources) share the same panel/ops.

**Friction found (non-blocking):** (a) `docs/visual-editor.md:352` "opening a saved-source view also refreshes" describes legacy-on-open only — new views are review-policy and don't auto-refresh; `docs/typed-view-prefill.md:61` states this correctly. (b) Doc label "Keep this query as a dynamic source" (`visual-editor.md:139`) vs actual UI label "Keep this query for future updates". No functional defects found in the traced path.

**Verification:** `bun test` on view-prefill, structree/selection prefill, prefill-ui-state, view-source-refresh-http, view-evolution (+differences/client): **91 pass / 0 fail**. Browser smoke (`smoke:prefill`) not run (no browser authorization in this environment).

## 13. Lessons Learned

"Dynamic view" spans two mechanisms that share one panel: one-time fill (include ops) vs saved source with review-policy generation. The checkbox label/doc wording should name the review semantics precisely to avoid expecting auto-refresh on open.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
