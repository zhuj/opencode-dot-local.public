---
id: PG-20261023-1101-tolerant-document-reads-c76c96ed-bb68-4a5c-b187-bee4152aa6ef
title: "Read and index recoverable document content despite invalid frontmatter"
stub: tolerant-document-reads
created: 2026-10-23-1101
updated: 2026-10-23T13:08:53.920Z
status: blocked
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Read and index recoverable document content despite invalid frontmatter

> **One-liner:** Make readable Markdown available through tools and indexing even when its frontmatter is absent, broken, or incomplete, without inventing domain data or rewriting files.

## 1. Overview

**Problem / Motivation:**

User request: "i want to relax reading files (via tools/via indexer) - if there is no frontmatter or it is broken or missing some fields - do not break reading/scanning - read/scan/output what can be read".

**Approach:**

Trace the strict read/index/output boundaries, establish a partial-document result and identity contract with the user, then implement with focused regressions. This is a new behavior-change request, separate from the completed audit. Public typed read and MCP output contracts are affected; simply catching YAML errors would not suffice.

**Expected Outcome:**

Tolerant read/scan/index paths expose recoverable content plus explicit validation diagnostics; valid files remain compatible. No automatic repair or source rewrite is requested. Partial-document identity and write behavior must be settled before source edits.

## 2. Context & Background

Baseline evidence at `95ff967`: `MarkdownCodec.parse` rejected absent frontmatter, YAML errors, nonmapping data and header decode failure; `Vault.scan` recorded those failures as issues and omitted the files. FileStore, framework/index and MCP consumers assumed a validated `BaseObject` and usable header id. The implementation below changes those read assumptions while preserving strict writes. Existing strict-discovery and filename-repair statements in ADRs 0001/0013/0015 are scoped by the current read-contract amendment in `docs/vault.md`, not rewritten as historical evidence.

Keep the accepted colocated-cache directory security boundary unchanged; no cache-specific chmod/chown hardening. Do not inspect actual credential-bearing configuration, live vault/cache data, or run real OpenCode/browser tests. Work from first-party source and synthetic isolated fixtures. Earlier audit findings are out of scope.

## 3. Goals & Objectives

- [✓] Return recoverable document content through reads/scans/tools and make it available to the index despite invalid/missing metadata.

## 4. Acceptance Criteria

- [✓] AC1: Plain Markdown without frontmatter remains readable, listable and searchable under the agreed identity contract. Evidence: real framework/Vault/MCP tests in the parent 93-test focused run.
- [✓] AC2: Broken YAML and incomplete/schema-invalid mappings return readable content and safely recoverable fields with explicit validity/issue information; one file cannot prevent scanning other readable files. Evidence: codec recovery and integration tests, both SQLite drivers, safe diagnostics, typed MCP branches.
- [✓] AC3: No fabricated timestamps, relations or domain values are presented as validated metadata; source bytes remain unchanged by tolerant reading/scanning. Evidence: missing-field, raw/source-preservation, no-rename and transition assertions; Goal/Security source review.
- [✓] AC4: Valid-document behavior and agreed mutation rules retain regression coverage, while confinement, size limits, cancellation and actual I/O errors retain their safeguards. Evidence: focused regressions and the broader baseline run; two old exception-based diagnostic tests were adapted to assert partial results, safe codes/positions and content preservation, then passed.
- [!] AC5: Focused regression tests and a single reconciled full local gate pass; documentation describes the new read and output contracts. Focused tests/docs pass, but whole-project typecheck/tests/smoke and the final Code-lane result remain blocked as detailed below. No real OpenCode/model/network/browser execution.

## 5. Scope

**In scope:**

First-party vault read/scan parsing, partial-document identity and types, FileStore/framework read/list/search/reconciliation, SQLite derived indexing, MCP read output schemas, relation/rename consumers needed for correctness, regression tests and matching docs. Requirements and diagnostics are not implementation-final until the identity/output decision is accepted.

**Out of scope:**

Automatic source repair/reformatting, loosening create/update validation without user direction, unrelated audit remediation, ownership/permission changes, live data migration, dependency changes, production/network/model/browser/OpenCode tests, commits and pushes.

## 6. Plan & Phases

1. Inspect and identify contract choices (parent; current phase).
2. Agree on missing-id identity and partial-read output; record the accepted behavior before dependent public-interface changes.
3. Delegate bounded implementation/test lanes with nonoverlapping ownership after the contract is accepted; parent owns reconciliation and final gate.
4. Validate affected flows, document behavior and record completion with limitations.

## 7. Detailed Checklist

- [✓] Trace parser, scan omission, typed file identity and strict MCP encoding.
- [✓] Decide how a file without a usable frontmatter id is addressed and represented in current tools/index: user selected filename fallback.
- [✓] Establish partial-document metadata recovery and mutation/rename rules below from the accepted request and fallback proposal.
- [r] Accept the implemented tolerant read/index integration after final required review; source/test worker is terminal, focused behavior is verified, and Code-lane completion remains unconfirmed after restart.
- [!] Close final verification only after the separately owned worktree failures and missing Code review evidence are resolved. Documentation and the feature-scoped checks are finished; do not claim a green whole-project gate.

<!-- Status legend: [✓] Completed; [r] Needs review; [!] Blocked. -->

## 8. Blockers & Risks

The user selected filename fallback. Preserve incomplete-document data as partial, not a falsely valid `BaseObject`. A partial read must not trigger filename repair, invented dates/relations, automatic source normalization, or bypass filesystem/size/UTF-8/cancellation safeguards. Duplicate identities must remain explicitly ambiguous rather than overwriting one another. No live data is to be used in tests.

**Resolved model blocker:** The explicitly requested free worker returned two incomplete passes. User then selected Sol, and the retained source/test session completed integration and the two bounded review corrections. Earlier free-worker failures remain historical entries below, not current feature failures.

### Blockers

- **Whole-project acceptance (owner: separate typed-materialization work plus environment/test contracts):** The combined gate's latest run passed Biome on 147 files, then failed typecheck in newly added materialization examples/generated-artifact tests. A broader baseline-plus-feature test run had six failures; two task-related legacy diagnostic tests were corrected and passed separately, while its four other failures concern the concurrent CLI help/parser change, new materialization library-boundary imports, and Bun 1.4.4 REGEXP capability expectations. The source stdio smoke also failed its fixed 65-tool assertion after the concurrent CLI began creating the materialization-enabled server. These files/expectations are not silently fixed, suppressed or excluded from a claimed full pass. Next action: rerun the affected whole-project gates after their owners reconcile those inputs.
- **Required Code review evidence (owner: retained review session/host lifecycle):** `ses_e975b2641ffeVdNEcOYQjjy5zB` failed initially on rate limits. A bounded same-session revival returned an uncertain start; after the server restart, status is stopped/unconfirmed because this host lacks session-status capability, and fetching a completed result was refused. No result or termination is fabricated and no duplicate reviewer is launched. Goal and Security re-reviews passed; QA passed its bounded scope; the final Context wording fix was applied exactly and inspected by the parent. Full review is inconclusive until the missing Code result can be reconciled.

## 9. Decisions Log

- **Confirmed:** Read/scan/output must not reject a file solely because frontmatter is missing, broken or incomplete.
- **Accepted baseline:** Preserve raw content and expose partial metadata and diagnostics; retain strict validation on writes. This was proposed immediately before the identity choice and is unchanged by the user's selection.
- **User selected:** "Filename fallback (Recommended)": use registered directory for type and filename stem as fallback read/search identity when no usable frontmatter id exists, explicitly mark it inferred and never write it into the file.
- **Confirmed constraint:** This request does not authorize rewriting malformed documents or changing cache/file/directory permissions.
- **User runtime requirement:** "use bun for plugin, not node". Bun is the plugin/runtime/check execution path; do not introduce a Node runtime/launcher. Existing `node:*` standard-library imports are Bun-compatible APIs, not Node process execution. Parent verification commands already use `bun`.
- **User model decision:** "Use Sol (Recommended)" after the parent reported two incomplete free-worker passes. Continue the retained session with canonical `openai/gpt-6.1-sol`, using the schema/API migration row's `xhigh` effort; no provider fallback, paid API/account change, or expanded scope is authorized.

### Accepted behavior and implementation contract

1. Missing block: return the full readable Markdown as content. Terminated but malformed YAML: preserve raw bytes, expose the body after the delimiter, and return only safely recoverable header information with nonfatal issues. An unterminated block must not cause content loss; raw readable text remains available. Empty/scalar/sequence frontmatter and schema-incomplete mappings are readable partial documents, not fatal read failures.
2. Prefer a usable explicit header id; otherwise use filename stem as inferred identity with registered directory/type. Never manufacture required dates, relations, retirement status or domain fields merely to satisfy a strict schema. Index display fallback labels are derived metadata, not source facts. Keep valid-document outputs compatible where possible.
3. Use an explicit typed partial-document/validation result at read boundaries rather than unsafe casts to a valid `BaseObject`. Expose recoverable data and warnings through current get/list/search interfaces; adjust MCP output schemas and encoding so partial results do not fail a second strict decode. Original raw text/body must remain available on direct read; search is still bounded, not an exhaustive raw dump.
4. Readable partial documents participate in metadata/fulltext and, when configured, semantic indexing from recovered text. A parser/schema warning is not an I/O failure and must not stop other readable files. Invalid-to-valid and valid-to-invalid external edits update the cache without stale strict-only entries.
5. Preserve strict create/update schema validation, checksum conflict controls, confinement and size/UTF-8/cancellation checks. No writes or automatic filename repair for partial documents during scan/resync. Mutation callers must not silently overwrite/delete a source based only on an inferred identity or confuse duplicate identities; retain explicit conflict refusal.
6. Audit relation and rename/search consumers for the new partial state: only supported recoverable relation data may contribute, never invent completeness or fail every unrelated read due to a partial header. Genuine inability to read the filesystem and duplicate identity ambiguity remain explicit.

### Canonical task/verification slices

1. Source+tests owner: implement tolerant read representation/parser and integrate FileStore/framework/index/MCP/consumer boundaries in one ordered lane; use focused failing tests before changes and then prove the same tests pass. Parent owns integration acceptance and the final full gate.
2. Parent docs/progress owner: review the produced API shape, update public read/scan/search contracts and record the new decision without editing historical evidence. No parallel source writer.
3. Verification: focused synthetic codec, filesystem, index and MCP regressions; typecheck and lint; parent runs `TMPDIR="$PWD/.tmp/current" bun run check` once after reconciling writers. No real OpenCode, browser, network, live model or actual vault/cache/config access. Do not run the known separate bundle-smoke investigation as part of this feature.

Source layout: parser/scan in `src/lib/vault/`; domain/read types and facade in `src/lib/types.ts`, `src/lib/filesystem.ts`, `src/lib/framework.ts`; derived cache in `src/lib/sqlite/`; tool schemas in `src/lib/mcp.ts`. Existing Bun tests live in `test/`; use platform `tmpdir()` plus `mkdtemp` with `TMPDIR` redirected project-locally. Match strict TypeScript, exact optional properties and Biome; preserve valid schema codecs and use narrowing instead of `any`/`ts-ignore` escapes. Dependencies, project config, permissions and unrelated audit fixes remain outside this work.

## 10. Environment & Setup

Project-local `.tmp/` only for synthetic fixtures; existing ordinary tests use `tmpdir()`/`mkdtemp`, so redirect `TMPDIR` within the project when executing. This feature has its own focused QA/check evidence below; the preceding audit's passing gate is not evidence for new behavior. Concurrent typed-materialization work is owned by another active progress record and is excluded from feature edits.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261023-1101 — Started

**Done:** Created the owning progress record and inspected current code through CodeGraph. The strict parser, omitted-invalid-document scan behavior, validated-object identity assumptions and strict MCP output re-encoding are all in the path.

**Next:** Resolve the missing-id identity/output choice with the user, then establish an accepted behavior contract before source edits. No implementation or test execution yet.

### 20261023 — Identity decision accepted and execution resumed

**User answer:** "Filename fallback (Recommended)". Existing get/list/search use a filename-derived read identity only when no usable frontmatter id exists; identity origin is explicit and the file is not rewritten. The user then requested continuation after an interruption.

**Done:** Recorded accepted behavior, dependent boundaries, strict-write and source-preservation constraints, canonical task slices and verification ownership. Baseline remains clean `95ff967` on `master`.

**Next:** Delegate source/test implementation, keeping final public-contract and regression acceptance with the parent. The earlier user coding model preference for `inkling-small:free` is honored as a checked implementation worker, not independent architectural/security authority.

### 20261023 — Implementation lane launched

**Owner:** `developer-backend`, session `ses_e9787b76fffeJDxcCpgJMgEuPM`, admission `admission-1`; requested model `openrouter/thinkingmachines/inkling-small:free` (explicit user coding override). Worker owns only `src/` and `test/`, focused failing-first regressions and typecheck; parent owns architecture/API acceptance, docs/progress and the final full gate. No other source writer is active.

**Recovery note:** An interrupted delegation tool call returned an ambiguous provider error with no task handle. `task_list` and live queue inspection showed no implementation task or pending admission; the corrected explicit call then returned the session above. No duplicate implementation was launched.

**Parent work:** Read current README facade contracts, library read/list/search guidance and vault codec/reconciliation docs. These currently describe valid-only reads and will be updated once the implementation output shape is inspected. Historical ADR evidence and unrelated tool-count drift will not be rewritten as part of this feature.

**Next:** Await implementation completion notification, inspect actual source/tests and exact focused-check evidence, resolve gaps in the same child session, then update docs and run the single reconciled full gate.

### 20261023 — First implementation rejected; same lane correcting

**Parent verification:** The returned first draft modified six source files but left framework/index/output-schema integration incomplete. Parent `bun run typecheck` failed with errors in FileStore, framework, MCP, and vault union consumers. Diff inspection also found new `any`/unsafe casts, unqualified duplicate keys, lost recovered fields, filename fallback overriding usable explicit ids, unchanged strict read/output paths, and partial docs without index keys. `test/tolerant-reads.test.ts` only exercised node:fs/string operations and `expect(true)`, not application code; its five passing tests do not establish regression or failing-first evidence.

**Action:** Returned the full original integration scope and exact defects to the same worker/session, admission `admission-2`, retaining the explicit coding model pin and source/test ownership. The worker must complete actual get/list/index/search/MCP/relations/rename consumers and meaningful tests rather than delegating integration to the parent. Required typecheck and application regressions are not yet passing; no full gate has been run for this change.

**Parent nonoverlapping work:** Drafted the public tolerant-read/strict-write behavior in README, library and vault docs. These are pending verification against the final implemented API; no final result shape or completion claim is based on the rejected draft.

**Next:** Inspect the corrected artifact and genuine API test evidence on completion; if the same worker cannot meet the acceptance floor, report the coding-model limitation rather than silently changing the user's model pin or weakening checks.

### 20261023 — Second pass still fails; model decision needed

**Observed:** The same child session completed its second admission, but its final message addressed only a queued tool-description/list-raw amendment. The actual diff includes some framework changes and a second test file, yet parent `bun run typecheck` still fails: inconsistent partial header/source unions, absent/incorrect narrowing, incomplete consumer handling, and an invalid test constructor call. No clean compiler result or real end-to-end read/index/MCP regression result was supplied. The earlier vacuous suite remains untracked alongside the new test file; no tests are accepted as proof.

**State:** Feature is incomplete and uncommitted; ten tracked source/doc files plus two untracked test files are modified. No final full gate was run. No live data, configuration, dependencies or permissions changed. The code worker is terminal, not still editing.

**Next:** Ask whether to finish integration with a stronger OpenAI coding model, continue the explicitly selected free worker, or pause. Do not silently substitute a model or weaken checks. If continuing, preserve current partial work and complete meaningful API regressions before the parent's final gate.


### 2026-10-23T11:25:49.627Z — blocked

Bun runtime confirmed; awaiting user model decision after free-model integration still fails typecheck.


### 2026-10-23T11:28:24.897Z — active

User approved GPT-6.1 Sol to complete the retained integration; Bun runtime and acceptance checks unchanged.

### 20261023 — User approved stronger integration lane; Bun retained

**User decisions:** "use bun for plugin, not node"; model question answered "Use Sol (Recommended)". These change the implementation route/runtime requirement, not feature scope, permissions, or acceptance criteria.

**Owner:** Retained `developer-backend` session `ses_e9787b76fffeJDxcCpgJMgEuPM` resumed on canonical `openai/gpt-6.1-sol#xhigh`, admission `admission-4`. This preserves prior patch/history and the same source/test scope. Parent docs/progress and final full gate remain separate. No other source/test worker runs.

**Required acceptance evidence:** Real application tests must cover parser/raw/body recovery, public get/list, qualified identity/duplicate behavior, index+search and synthetic semantic text, valid-invalid transitions, MCP output validation, no rename/rewrite of partial sources and strict mutation safety. Typecheck and focused lint must pass without new `any`, ignored errors, fake full objects or suppressed assertions. A terminal worker summary alone is not acceptance.

**Next:** Receive the coherent implementation, inspect diffs and tests, update docs to the exact result shape, then run the final Bun gate once and independently review meaningful boundary risks. Until then, the work remains incomplete.

### 20261023-1231 — Independent reviews and concurrent-work gate blockers

**Implementation evidence supplied:** The Sol continuation completed coherent codec/Vault/FileStore/framework/index/MCP/relation integration, genuine discriminated read results, and replacement API tests. It reported 222 affected tests passing, 1,516 assertions across 16 files, clean typecheck and affected lint. These remain supplied results, not substituted for the parent gate.

**Independent QA:** Session `ses_e975b6902ffesMY9fZCzkvCbw1` inspected real API assertions and reproduced `TMPDIR="$PWD/.tmp/current" bun test test/tolerant-reads.test.ts test/tolerant-reads-real.test.ts`: 18 pass, zero failures, 174 assertions, Bun 1.4.4. Synthetic fixtures exercise codec recovery, both SQLite drivers, fulltext/semantic refresh, identity collisions, mutation refusal, MCP output validation and unchanged source. Synthetic vectors verify plumbing/content refresh, not model ranking quality.

**Full review scope:** Required Goal/QA/Code/Security/Context lanes were dispatched read-only because public read/output contracts and persisted-index behavior changed. Goal found independently optional partial-search fields instead of a typed union (`types.ts:216`, `mcp.ts:169`). Security found raw collection-key content can reach process warnings through YAML `toJS` despite sanitized returned issues; parent inspected the specific installed YAML conversion/logging path. Context found stale strict-read/filename-repair/graph guidance. The first Code lane errored due provider rate limits, not a code verdict; no account/provider or billing settings were changed. The later redacted runtime dashboard reported an eligible account and no current rate limit; a bounded retained-lane retry remains possible after source corrections.

**Corrections in progress:** Same implementation session `ses_e9787b76fffeJDxcCpgJMgEuPM`, Sol xhigh, admission `admission-11`, owns only the two source/test findings: public/MCP search discriminants and controlled YAML warning output. Parent owns exact result-shape docs, narrowing examples, validated-only rename wording, partial graph qualifiers and a current scoped historical-decision amendment. No optional or unrelated audit remediation was added.

**Concurrent work preserved:** `package.json` now has model/materialization exports/build scripts; new model/materialization modules/tests and `tsconfig.model.json` are owned by the separate active typed-materialization task. They were not created or modified by this feature lane. All are preserved. The final check encountered their state: `TMPDIR="$PWD/.tmp/current" bun run check` stopped in Biome (five errors and one warning, all in materialization files), so its compiler/tests/smoke did not run. Separate parent `bun run typecheck` failed only in `src/lib/materialization/{graph,output,scan}.ts`, including one consumer adaptation to the new partial-json type. These are not silently fixed or ignored; whole-project gates are currently failing.

**Next:** Receive bounded source correction, inspect artifacts, resume the retained Code review on the corrected source, reconcile Goal/Security/Context findings, then execute the still-unrun full tests and smoke. Recheck only invalidated gates after actual input changes. Do not claim completion or weaken AC5 while required evidence is missing.

### 20261023-1306 — Source implementation verified; final acceptance blocked

**Corrections verified:** The retained Sol worker completed the public search union/MCP branch correction and controlled YAML warning handling. Parent inspected current code through `codegraph explore` after the server restart: partial search payload is required, unvalidated SQLite candidates are separate, complete MCP hits cannot swallow incomplete partial results, YAML logging is silent, and safe errors/warnings retain code/position information. Goal and Security re-review notifications both report PASS with inspected source evidence.

**Parent execution on Bun 1.4.4:** `TMPDIR="$PWD/.tmp/current" bun test test/tolerant-reads.test.ts test/tolerant-reads-real.test.ts test/mcp.test.ts test/sqlite.test.ts test/cache-abstraction.test.ts` passed 93 tests, zero failures, 934 assertions across five files. `TMPDIR="$PWD/.tmp/current" bun test test/cli.test.ts -t 'vault frontmatter diagnostics'` passed two tests, zero failures, 12 assertions after adapting the obsolete exception-based expectations. Those two tests now assert a readable partial result, safe YAML code/position, unchanged raw text or omitted duplicate value, and no source-bearing diagnostic.

**Broader checks, not green:** The first combined-gate attempt stopped on concurrent materialization lint errors. A later combined-gate attempt, after actual input changes, passed Biome on 147 files but stopped on new materialization type errors; it never reached tests/smoke. Parent therefore ran the original tracked test suite plus the two new tolerant-read files once: 501 pass, two skip, six fail, 3,734 assertions, 509 tests across 34 files. Two failures were the old codec exception tests corrected above; four were outside this feature, as listed in Blockers. This count is the recorded run, not an invented post-fix aggregate or a full-current-project pass. A separately executed source smoke failed its fixed tool-count assertion; parent inspected the concurrent CLI diff changing `createMcpServer` to `createMaterializationServer` and left it untouched.

**Docs and scope:** README, library/vault guides and core-schema guidance describe exact partial shapes/narrowing, strict mutation refusal, validated-only renaming, readable enumeration and qualified partial graphs. Exact search-description copies were checked against current source with Bun. The Context reviewer found one remaining blanket relation error-code promise; the parent applied its exact mechanical remedy (query refusal without promising one code). Historical ADRs/proposals were preserved with a scoped current amendment in the vault guide. Project OpenCode skill/config, dependencies, permissions, actual vault/cache/config data, and separately owned materialization work were not changed by this feature. Scoped whitespace checking and Biome on the final CLI test correction passed. No commit, push, live model, browser or real OpenCode execution occurred.

**Next:** Preserve this ready implementation and its passing feature evidence. Do not close AC5 or call the whole project green. Reconcile the retained Code review if the host can recover its result; once the separate materialization/environment owners resolve the recorded blockers, rerun only affected gates and transition this record accordingly. No new memory entry is needed because current docs own the accepted read contract and the existing diagnostic-privacy lesson already covers the reusable principle.


### 2026-10-23T13:08:53.920Z — blocked

Feature implementation and 95 scoped tests are verified; final acceptance waits for concurrent materialization and environment gate failures plus an unconfirmed Code review result after restart.

## 12. Report

**Outcome:** Tolerant document reading/indexing is implemented in source and verified in feature-scoped tests; overall acceptance is blocked, not completed. Missing, broken and incomplete frontmatter now produces readable partial results through Vault/FileStore/framework/MCP, with recovered fields, identity origin and safe issues. A usable explicit id wins; otherwise the lowercase filename stem is inferred without writing it back. Partial text reaches fulltext and synthetic semantic indexing, source bytes/names remain untouched, and writes/mutations retain their strict guards.

**Verification:** Parent reproduced 93 focused tests plus two updated diagnostic regressions with zero failures; exact search guidance, scoped whitespace and the final changed-test lint passed. Whole-project Biome passed on the latest combined-gate attempt, but whole-project typecheck, broader tests and stdio smoke have the recorded separately owned/environment failures. Goal and Security reviews passed; QA passed bounded runtime checks; Context's exact remaining wording correction is resolved, while the Code review has no confirmed completed result after restart.

**Limitations:** No green whole-project gate is claimed. No build/live OpenCode/model/network/browser verification was run, and no live user vault was read or migrated. Concurrent model/materialization/package/CLI changes are preserved, not part of this feature's implementation. The task remains blocked on final acceptance rather than silently lowering its quality bar.

## 13. Lessons Learned

Existing diagnostic-privacy guidance applies to library warning side channels as well as caught errors. Typed partial branches must be mirrored in public schemas, not implemented as independent optional fields. Current docs record the accepted read-contract change; no duplicate project-memory entry was created. These observations do not waive the pending final gates.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
The retained source/test session completed integration and the bounded review corrections. Independent Goal review closed the typed-search finding; Security review closed the YAML-warning privacy finding; QA independently executed real tolerant-read tests. Context findings were reconciled in current docs, including its exact final error-code wording remedy. Required Code-lane completion is unconfirmed after provider failure/restart; see Blockers for the retained session and recovery limits. Subagent claims are separated above from parent-executed evidence.
<!-- progress-tracking:interview:end -->
