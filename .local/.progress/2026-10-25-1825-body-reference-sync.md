---
id: PG-20261025-1825-body-reference-sync-51ff04df-05e9-41cd-b95c-072a62042e57
title: "Additive Obsidian body links and frontmatter references"
stub: body-reference-sync
created: 2026-10-25-1825
updated: 2026-10-25T18:37:44.273Z
status: abandoned
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Additive Obsidian body links and frontmatter references

> **One-liner:** Record references in metadata and linked prose, and add missing frontmatter references from body links without automatic removal.

## 1. Overview

**Final scope amendment:** User answered “abort, do not add links from text automatically”. Automatic synchronization is canceled, not deferred or implemented. Retain only the intentional dual-authoring skill guidance, with an explicit ban on automatic body-to-frontmatter extraction.

**Problem / Motivation:**

The user requested: “in skill add intention to save not only references in frontmatter but also in mc inside the text as a obsidian links, as well as in code add a sync between text and frontmatter... add missing links to frontmatter if it exists in text (but do not delete automatically references if they are missing in the text)”. Interpret “mc” as the Markdown body, consistent with the Obsidian-link request.

**Approach:**

Update the existing project structree skill's authoring guidance, then clarify how an Obsidian target selects a typed relation field before implementing additive synchronization. Preserve reference meaning, source/concurrency safeguards and the existing tolerant-read contract; do not infer a destructive mirror operation.

**Expected Outcome:**

The skill tells authors to retain typed frontmatter references and meaningful body wikilinks. A tested Bun implementation adds resolvable missing references under an agreed mapping/trigger policy, never removes existing references because their links are absent from prose, and reports ambiguous/conflicting cases instead of inventing semantics.

## 2. Context & Background

Baseline: clean `master` at `48ea99784ad29d0f1214bd54185b6d2e31a417d3`, tracking `origin/master`, confirmed immediately before the skill edit. The active audit `2026-10-25-1742-review.md` is paused separately, not completed or converted into remediation. Existing `RelationDescriptor` fields include target type and cardinality; several fields can target the same type, for example an ADR's `partOf` and `dependsOn`. A bare body link does not select between them. Previous accepted policies remain: Bun, filename fallback for tolerant reads, no automatic repair of partial sources, checksum/confined writes, and no cache-specific chmod/chown.

## 3. Goals & Objectives

- [c] Implement automatic body-to-frontmatter reference synchronization; canceled explicitly by the user.
- [✓] Retain intentional frontmatter-plus-Obsidian-body authoring guidance without claiming automatic synchronization exists.

## 4. Acceptance Criteria

- [✓] AC1: Skill guidance records references in the proper frontmatter fields and in Markdown prose using target-path Obsidian wikilinks, and explicitly rejects automatic pruning.
- [c] AC2: Automatically add resolved body references under a mapping/trigger policy; canceled by the owner before implementation.
- [c] AC3: Add automatic ambiguity/conflict handling; canceled with the automatic synchronization feature. Existing source/read/write safeguards are unchanged.
- [c] AC4: Add/run synchronization implementation regressions and a full runtime gate; not applicable to the retained skill-only change and canceled with implementation. Static skill checks remain required.

## 5. Scope

**In scope:**

The project `.opencode/skills/structree/SKILL.md` authoring instructions; the smallest necessary source/test integration for additive Markdown-body reference synchronization once mapping/trigger behavior is established; directly affected documentation and this progress record.

**Out of scope:**

Audit remediation, automatic deletion of metadata-only references, guessed relation semantics, bulk live-vault rewrites/migration, changes to user-global/OpenCode runtime settings, dependencies or cache permissions, model/network/browser/real OpenCode tests, commits and pushes. Explicit permission to edit this skill does not authorize other OpenCode configuration changes.

## 6. Plan & Phases

1. Parent: update the bounded authoring intention and clarify material mapping/trigger choices.
2. Implementation specialist after a concrete accepted contract: focused failing tests, minimal synchronization integration, scoped checks. Keep source write ownership exclusive.
3. Parent: reconcile code/review evidence, affected docs, final validation and progress closure. No code implementation has started.

## 7. Detailed Checklist

- [✓] Verify the targeted skill authoring-guidance edit; no automatic-sync implementation is claimed by the text.
- [c] Choose automatic relation mapping and persistence triggers; the owner canceled automatic extraction instead.
- [c] Implement additive synchronization with synthetic regressions; no source code was changed.
- [✓] Verify the amended manual-only skill guidance and cancellation record, then abandon the canceled code task and resume the audit.

<!-- Status legend: [✓] Completed; [c] Canceled. -->

## 8. Blockers & Risks

No mapping decision remains: the owner explicitly canceled automatic extraction. This record must not be resumed as permission to implement it. The containing audit can resume after this handoff.

## 9. Decisions Log

- Confirmed user instruction: keep references in both frontmatter and linked Markdown prose; synchronize additions from text; never remove frontmatter references automatically for absent body links.
- Confirmed scope: this is a new implementation request, not authorization to fix audit findings. Editing the named project skill is authorized; unrelated runtime configuration is not.
- Provisional recommendation: use actual vault-relative target paths for Obsidian links, infer only unique relation destinations, and leave unresolved/conflicting cases untouched with diagnostics. Ask before choosing a meaning for ambiguous same-type references.
- Superseding confirmed user decision: “abort, do not add links from text automatically”. The prior automatic mapping recommendation was rejected, not accepted. Keep deliberate dual-authoring guidance only; do not add a generic reference collection, inference rule, scanner rewrite or synchronization code.

## 10. Environment & Setup

Bun runtime; test scratch through `TMPDIR="$PWD/.tmp/current"` and unique platform helpers. Current audit gate at the unchanged baseline passed 580 tests with two optional ONNX skips, but it is not verification of this unimplemented synchronization feature. No external/model/browser/real OpenCode checks are authorized here.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261025-1825 — Started

**Done:** Created progress file.

**Done:** Read the current project skill and relation model, preserved the audit checkpoint, and added bounded skill authoring guidance plus a matching linked-prose example. No source sync code or live-vault data was changed.

**Verification:** A Bun-only static check confirmed unchanged/valid YAML frontmatter, the additive/no-pruning instruction, an explicit ambiguity guard, and alignment between the create example's frontmatter scenario reference and its Obsidian body link. Scoped `git diff --check` passed. No configured OpenCode skill runs, browser evaluations, code/runtime tests or external calls were made; this evidence establishes only the skill edit, not synchronization behavior.

**Next:** Verify the skill-only diff and ask the relation-mapping question. Keep the task blocked on that material decision rather than guessing a relation kind or weakening schemas.


### 2026-10-25T18:29:21.853Z — blocked

Skill intention updated and statically verified; waiting for the owner to choose ambiguous body-link relation mapping before code implementation.

### 20261025 — Automatic synchronization canceled

**Decision:** In response to the mapping question, the owner explicitly aborted automatic link extraction. No implementation lane was launched and no synchronization source code was written. The retained skill edit now explicitly says not to derive/add frontmatter references from body wikilinks automatically. Existing frontmatter references remain untouched.

**Verification:** Bun static assertions passed for unchanged/valid frontmatter, explicit manual authoring only, forbidden automatic extraction and pruning, aligned body/frontmatter example, and scoped whitespace diff checks. No application or configured OpenCode test was needed/run for this instruction-only change.

**Next:** Mark this planned code feature abandoned and return to the separately preserved audit.


### 2026-10-25T18:37:44.273Z — abandoned

User canceled automatic reference extraction; retained statically verified manual dual-authoring skill guidance only.

## 12. Report

Automatic synchronization was canceled before implementation. Retained only the skill's intentional frontmatter-plus-body-link authoring guidance and matching example, with explicit non-extraction/non-pruning rules. No source code, schemas, live data, runtime configuration, dependencies or permissions changed. No synchronization runtime claim is made; return to the saved audit.

## 13. Lessons Learned

Record reusable findings at completion, or state that none were found.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
