---
id: PG-20261020-2243-search-quality-plan-3f8b1d64-9a27-4c5e-b0d3-6e91f4a2c7b8
title: "Plan the search-quality fixes for the structree search surface"
stub: search-quality-plan
created: 2026-10-20T22:43:43Z
updated: 2026-10-20T22:43:43Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - search
  - documentation
  - planning
related: []
---

# Plan the search-quality fixes for the structree search surface

> **One-liner:** A decision-ready plan for the five gaps the search test exposed, with the cheap guidance fixes separated from the two owner-gated contract changes.

## 1. Overview

**Problem / Motivation:** A search test against the live vault showed that the search works and ranks well, but an agent cannot tell from the tool surface how to query it, and a hit carries no evidence of why it matched.

**Approach:** Measure the behavior, turn the observations into findings, and have a planner write a plan that separates what is safe to change from what needs an owner decision.

**Expected Outcome:** A plan the owner can approve slice by slice, with acceptance criteria and gates per slice.

## 2. Context & Background

The tool-surface work in the previous record made the surface legible. This record covers what the first real use of the search surface exposed.

## 3. Goals & Objectives

- [x] The measured search behavior is recorded as evidence, not impression.
- [x] Each gap has a proposed fix with an observable behavior change and a measurable acceptance criterion.
- [x] The contract-changing options are separated from the description-only fixes.
- [x] The owner decisions are in one place with a recommendation each.

## 4. Acceptance Criteria

- [x] AC1: `docs/search-quality-plan.md` exists with verified source references for every load-bearing claim.
- [x] AC2: The plan names the exact change surface, acceptance criteria, verification command, risk and dependency order for each slice.
- [x] AC3: The plan states the downstream obligations: the decision record, the documentation, the vault contract objects and the agent skill.
- [x] AC4: The five owner decisions carry a recommendation.

## 5. Scope

**In scope:** planning. **Out of scope:** implementation, configuration changes, vault writes, model preparation, tokenizer activation on the live vault, and any network fetch.

## 6. Work Items

1. **Measurement.** Full-text ranking, the absent excerpt, the absent stemming, the literal query semantics, the unsearchable type name, the enforced bounds and the two provider error paths were exercised against the live vault and against the built bundle over a copy of the vault.
2. **Five findings.** F1 no excerpt on a full-text hit; F2 no stemming and a hardcoded tokenizer; F3 the query description omits the semantics; F4 the description omits that the type name is not searchable; F5 nothing reports whether the embedding model is usable.
3. **Plan.** Five slices: P1 query and kind guidance, P2 availability and freshness guidance, P3a native excerpt projection, P3b excerpt delivery through search and MCP, P4 opt-in stemming with rebuild safeguards, plus P5 as the contract closure that each slice carries.
4. **Corrections to earlier statements.** Two claims made in the session were wrong and the plan corrects them: a multi-word query is an AND of tokens rather than a phrase, and full-text matching is not byte-exact because diacritics are removed.
5. **Verification of the plan's own claims.** The query encoder, the excerpt character cap and the diacritic test were read in the source and confirmed.
6. **Runtime feasibility evidence.** A probe against the installed SQLite in both drivers established that `snippet()` works against the trigger-maintained FTS table, that the combined Porter literal is valid in SQLite but rejected by the wrapper, and that Porter widens recall for some inflection pairs while leaving `reconcile`/`reconciliation` unmatched. The query semantics were confirmed against the encoder and the runtime.
7. **Advisory answers.** An independent review answered the five owner decisions and the five technical questions, and the answers are recorded in the plan. It corrected the plan's disclosure wording: a bounded excerpt can contain a whole short document, so the character cap is a size bound and not redaction, and the `body` field is the only thing the body opt-in governs. It also corrected an error expectation: the 128-token limit surfaces as `INTERNAL`, not `VALIDATION`.

## 7. Verification

- The query encoder at `src/lib/sqlite/fts-index.ts` extracts distinct Unicode letter, number and mark runs, quotes each and joins them with `AND`, and rejects more than 128 distinct tokens.
- The excerpt cap is a validated configuration value with a default of 1200.
- The diacritic behavior is asserted by an existing integration test.
- The vault objects the plan anchors to exist at the recorded paths.
- `git status` shows only the new plan file.

## 8. Findings

- The observed empty results were corpus-specific, not a broken query. The word that did not appear is the reason a query returned nothing, and the type name is not part of the indexed text at all.
- The excerpt must not reuse the coordinate-bearing chunk shape. A snippet taken from the name or the title has no raw-file coordinates, and a native snippet can contain inserted ellipses, so a separate optional field is the honest representation.
- A readiness flag on the status response would be a lie by construction: configuration, snapshot presence and a successful inference are three different things, and only the third is readiness.

## 9. Open Items

Five owner decisions are open in the plan: the excerpt representation and its content disclosure, stemming against ranking stability, the readiness question, the execution and vault authorization, and any delivery constraints. The advisory review recommends P1 then P2 as the first complete delivery, P3 only after an explicit disclosure approval, and no P4, because the measured evidence weakened the case for Porter.

The plan is untracked and uncommitted.
