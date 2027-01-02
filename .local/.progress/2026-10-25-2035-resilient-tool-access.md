---
id: PG-20261025-2035-resilient-tool-access-531817b2-95e6-4eac-906f-fe21117a8771
title: "Implement resilient source access, doctor and safe autorecovery"
stub: resilient-tool-access
created: 2026-10-25-2035
updated: 2026-10-27T01:10:40.114Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Implement resilient source access, doctor and safe autorecovery

> **One-liner:** Deliver the approved four-stage resilient-access design without weakening source authority or turning recovery into an automatic general fixer.

## 1. Overview

**Problem / Motivation:**
User: "impement in recommended order, use inkling-small:free for simple codind tasks". This authorizes implementation of the source-first recovery, doctor and safest-case autorecovery recommendation, not unrelated audit remediation.

**Approach:**
Use the accepted recommendation in `2026-10-25-1908-resilient-tool-access-options.md` (Report: read/write policy, independent reading, failure matrix, doctor, autorecovery and proposed stages). Deliver independent byte/path reading first, then normal degraded capabilities, diagnosis, explicit writes and guarded derived recovery. Reuse this project's progress-owned phase contract rather than creating a duplicate versioned/tasks plan. Public usage/API documentation belongs in `docs/recovery.md`, not in progress storage.

**Expected Outcome:**
Readable authorized content survives semantic/derived capability failures; doctor is read-only by default; selected source repair and pre-authorized cache recovery preserve revisions, paths, coordination and backups. All stages require focused behavior evidence and independent phase review, followed by one reconciled full project gate.

## 2. Context & Background

Baseline: `48ea99784ad29d0f1214bd54185b6d2e31a417d3`, `master` tracking `origin/master`, +0/-0. Existing `.opencode/skills/structree/SKILL.md` manual dual-authoring change is user-owned and preserved. The completed advisory remains historical; this new record owns implementation authority/state. Current audit evidence is in `2026-10-25-1742-review.md`; its passing 580-test gate is a baseline only, not evidence for new behavior.

`FileStore.get`/framework list currently gate on full discovery; store initialization creates directories/SQLite coordination. `ConfinedFilesystem` whole-file UTF-8 reading has a 5 MB cap and initializes an existing root with mkdir. The independent reader must not call these scaffolding paths. Parent freshly inspected `ConfinedDirectory`, `pathComponents`, root opening and `readFrom` through CodeGraph. Their small standard-library confinement helpers may be reused without their write/initialization methods. Existing CLI eagerly imports optional components, so a separate entry is required.

Storage policy inspected: `.local`, `.tmp` and `.codegraph` are ignored; do not change `.gitignore`. Project-memory context/check is current (11 entries, zero diagnostics). Kiwi tools are absent from the catalog, so no Kiwi operation is possible; use the existing project-local memory and progress owners, without installation or full model sync. The older 23 progress diagnostics remain unrelated.

## 3. Goals & Objectives

- [✓] Deliver all four approved stages and document exact supported contracts and physical/platform limits.

## 4. Acceptance Criteria

- [✓] AC1: Independent Bun recovery read/list opens existing operator-selected roots only; exact bounded bytes, path spelling, continuation/revision and safe failures work without config/registry/YAML/SQLite/model/watcher/MCP dependencies or filesystem scaffolding.
- [✓] AC2: Normal reads return readable subsets/candidates with honest incomplete coverage/identity assurance; optional bootstrap/provider/index failure does not remove authorized source access; Tier A fallbacks/retries are bounded, observable and non-mutating.
- [✓] AC3: Doctor CLI/MCP returns a versioned useful partial report from independent probes, with defined status/exit precedence, safe diagnostics and no cache/root/model/plugin/repair side effects by default.
- [✓] AC4: Explicit repair/draft operations preserve full current revision, path authority, cooperative coordination, untouched source and byte-exact backup/salvage; no automatic selection of duplicates or reconstruction from recovered JSON.
- [✓] AC5: Tier B is explicit opt-in for known dedicated metadata/lexical cache targets only, with complete discovery/read coverage, ownership/coordination/path proof, one bounded background candidate job, post-check and guarded publication; unsafe/unknown cases remain non-mutating fallbacks.
- [✓] AC6: Focused failing-first/green and safety/compatibility evidence, four Oracle phase gates, final independent review and final configured checks support completion; no unrelated fixes, user-hunk loss, weakened checks, dependency changes or forbidden runtime operations. Final smoke is a separately passing affected rerun after harness-only alignment; no single uninterrupted green check chain is invented.

## 5. Scope

**In scope:**
The approved four stages: new standalone recovery core/entry and package wiring; source-first normal tool/bootstrap/result integration; diagnosis-only doctor CLI/MCP; explicit source repair/draft/backup flows and opt-in safe cache recovery; focused tests, public documentation and relevant state. CLI roots are explicit operator input; MCP roots are host-selected, never an unrestricted caller root. Routine API/command names and bounded defaults may be chosen consistently with existing Bun/TypeScript conventions.

**Out of scope:**
Other audit findings unless inseparable from the approved recovery path; live user source/cache/config/generated contents or credentials; dependency install/upgrades, user OpenCode configuration changes, real OpenCode tests/host reload, browser tools, real models/downloads/inference/external APIs/production, source migration/deletion, commits/pushes, permission/ownership changes and automatic body-link extraction/pruning. Preserve the existing skill edit. New tests use synthetic fixtures via `tmpdir`/unique `mkdtemp` and the project-local TMPDIR route; canonicalize child cwd paths where the alias differs physically.

## 6. Plan & Phases

**Selected contract:** Existing project convention: this record owns the single ordered task/dependency/acceptance contract and live state; the accepted advisory is linked rather than copied. Deliverable usage/contracts are documented in `docs/recovery.md`. No competing `tasks/` or versioned spec tree.

| Stage | Ordered units and ownership | Verification owner and gate |
| --- | --- | --- |
| 1. Independent recovery | Sol: standard-library-only existing-root/range/list core, standalone `src/recovery-cli.ts`, focused tests. Inkling: exact mechanical package export/script/build wiring after paths are fixed; separate file ownership. Parent: docs and reconciliation. | Workers run focused tests/typecheck/changed-path lint; parent verifies built independent entry without optional dependencies. Oracle gate 1: confinement, byte/revision honesty and bootstrap independence. |
| 2. Resilient normal access | Sol: source/derived composition, partial discovery/selection schemas, deferred optional capability initialization, non-mutating source/lexical fallback and bounded retries. Inkling only gets fixed, independently checkable helpers/tests once shared interfaces settle. | Focused filesystem/framework/MCP/lifecycle/bootstrap compatibility checks. Oracle gate 2: incomplete assurance, optional-failure isolation and no unsafe retry effects. |
| 3. Diagnosis-only doctor | Sol: independent probe runner/report and CLI/MCP boundary; Inkling: bounded pure formatter/helper/test units under fixed contract. Parent: docs. | Probe failure/deadline/privacy and filesystem/provider side-effect tests. Oracle gate 3: genuine no-write diagnosis, useful partial results and status/exit precedence. |
| 4. Explicit repair, then Tier B | Sol: source write/backup/coordination and guarded cache publication; Inkling only isolated mechanical units, never final trust-boundary decisions. Persistent auto jobs remain disabled unless the operator explicitly pre-authorizes the dedicated cache target/policy. | Stale revision, partial/binary source, backup failure, duplicate targets, coordinated writers, ownership/coverage/path rejection, coalescing/budgets/cancellation/post-check tests. Oracle gate 4: whole source-authority and automatic-repair admission contract. |

Four planned Oracle reviews, one after each meaningful stage, with no extra review for mechanical corrections alone. Do not advance while the preceding gate is unresolved. Final overall requirements/QA/code/security/context checks reuse still-valid phase evidence and do not repeat the full suite per lane. Parent owns one full `bun run check` after reconciliation, plus authorized build/independent-entry smoke. No runtime acceptance claim until actual evidence exists.

**Stage 1 fixed integration paths:** Public source module `src/lib/recovery/index.ts`; separate entry `src/recovery-cli.ts`; package export `./recovery`, script `recover`, existing Bun build gains the recovery entry. No new package dependencies. Initial commands `read --root ... --path ...` with bounded offset/limit and optional text decoding, and `list --root ...` with bounded relative-directory pagination. Type-only/wire details are defined by the implementation and then frozen before downstream adapters consume them; do not make all failure payloads unrelated optional fields.

## 7. Detailed Checklist

- [✓] Inspect accepted advice, current baseline/storage policy and relevant source; adopt recommended bounded defaults.
- [✓] Stage 1: implement and integrate independent byte/path recovery plus package wiring.
- [✓] Stage 1 core: developer-backend `ses_e8b327e18ffeFOreviJGba8OF4`, new recovery source/CLI/tests only; parent acceptance owner.
- [✓] Stage 1 manifest: fixer `ses_e8b323900ffeZyDMR5M6RD5T81`, package.json only; exact three-field patch independently inspected and verified by parent using Bun.
- [✓] Gate 1: reconcile focused evidence and Oracle review.
- [✓] Stage 2 and gate 2: resilient everyday source access and Tier A.
- [✓] Stage 3 and gate 3: diagnosis-only doctor CLI/MCP; Sol concerns resolved by bounded corrections and parent regression evidence, not a fabricated final Sol PASS.
- [✓] Stage 4 and gate 4: explicit guarded source operations, then opt-in Tier B; protected blockers resolved by direct parent regression evidence.
- [✓] Stage 4A1 foundation: developer-backend `ses_e86bb7469ffeM45y742RW3QfE5`, confined byte I/O and noncreating writable-root option only; parent validation owner.
- [✓] Reconcile final review/build/configured checks, docs and durable memory disposition.

<!-- Status legend: [✓] Completed; [•] In progress; [ ] Pending; [d] Delegated with named owner. -->

## 8. Blockers & Risks

No implementation blocker at start. Risks: path/byte recovery must not inherit scaffolding or parser caps; incomplete discovery cannot establish absence/uniqueness/total; optional native imports can fail before normal startup; source coordination is not a disposable index; candidate cache publication must not race cooperating writers. Platform/kernel/permission/transport impossibilities remain honest limitations, not bypass opportunities. Inkling's prior complex integration attempts failed; restrict it to small exact units with independent checks, not the core recovery architecture.

## 9. Decisions Log

- Confirmed: Latest user request authorizes implementation in the recommendation's four-stage order. It does not authorize every unrelated audit fix.
- Adopted recommended defaults: independent reader first; explicit source repair/draft routes instead of weakening default typed update/create contracts; an explicit draft may expose unknown identity assurance. Preserve full source bytes/unknown fields rather than reserializing recovered JSON.
- Adopted autorecovery boundary: Tier A nonpersistent fallbacks/bounded retries by default; Tier B only opt-in for known dedicated metadata/lexical cache targets, never the coordination DB/sources/assets/edited generated output. No actual project cache policy/config is changed automatically.
- Confirmed: Recovery reads and doctor diagnose never start persistent repairs, create roots/caches, prepare models or wait on a repair job. Safe source/projection retry must not simply reuse rename/embed-capable resync.
- Confirmed: No cache-specific chmod/chown/private isolation. No automatic body-wikilink-to-frontmatter additions or pruning. MCP callers cannot choose arbitrary filesystem roots.
- Initial model policy: User explicitly selected canonical `openrouter/thinkingmachines/inkling-small:free` for simple coding. Stage 1 core was authored by Sol under that earlier scope. Superseded prospectively by the Oct26 request below: all future coding is assigned to Inkling, with independent quality-routed review/parent acceptance, not automatic Sol coding fallback. All plugin/runtime execution remains Bun, not Node.

## 10. Environment & Setup

Bun 1.4.4, strict TypeScript 7.0.2, Effect/MCP/YAML project conventions; standalone byte path must use only standard-library/Bun-compatible dependency-free helpers. Keep compiler/lint/test constraints unchanged and new source units under the coding-standard LOC ceiling. Existing `node:*` imports are standard-library APIs supported by Bun, not Node execution.

Focused commands use `TMPDIR="$PWD/.tmp/current" bun test <selected files>`, `bun run typecheck`, and `bun node_modules/@biomejs/biome/bin/biome check <owned paths> --error-on-warnings`. Record failing and passing producer output/counts and scope. Final full check unsets `OBJECT_MCP_ONNX_TEST_CONFIG`, `MATERIALIZATION_POLICY_GRAPH`, `OBJECT_MCP_CLI` and `BUN_BIN` before `bun run check`; no real optional test modes. Use temporary build output for phase-entry isolation, then final authorized package build without host restart/config changes.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261025-2035 — Started

**Done:** Created progress file.

**Done:** Read accepted advisory and amended safe-autorecovery tiers, source confinement/initialization paths, package scripts and ignore rules. Verified HEAD and preserved skill-only diff. Memory context/check passed; prior advisory is completed/valid. No application code or tests changed yet.

**Next:** Dispatch Stage 1 Sol core and independent Inkling package-wiring lanes with disjoint ownership. Parent owns public docs/progress, integration acceptance and the phase gate.

### 20261025 — Stage 1 dispatched; exact package wiring verified

**Delegation:** Sol core `ses_e8b327e18ffeFOreviJGba8OF4` (admission-1, `openai/gpt-6.1-sol#xhigh`): cross-cutting standalone source access with the trust-boundary floor, new recovery modules/entry/tests only. Inkling wiring `ses_e8b323900ffeZyDMR5M6RD5T81` (admission-2, explicit user-pinned `openrouter/thinkingmachines/inkling-small:free`): mechanical three-entry manifest transformation only. No fallback/provider/account change or recursive delegation. Four phase reviews and validation ownership were stated before dispatch.

**Manifest evidence:** Parent read the actual diff and used Bun to compare against a parsed HEAD manifest plus exactly the new recovery export, script and build entry. The complete parsed manifest matches that expected object; dependencies/version/build:model and all other values remain unchanged. The worker reported Node/Python helper checks contrary to the Bun-only brief; those reported helper checks are not used as required evidence. Parent's independent manifest verification ran under Bun. No Node application/runtime path was introduced. Source-entry execution remains pending the core result.

**Parent work:** Added `docs/recovery.md` as the accepted staged contract, explicitly not a completion claim or current command reference. Chose doctor exit precedence `1` for no usable report, otherwise `3` incomplete requested probes before `2` blocking findings before `0`; unselected probes do not count as incomplete. Tier B remains operator opt-in and no actual project cache/config is modified.

**Next:** Wait for the core completion hook without polling; inspect its artifacts and actual API, reconcile focused evidence/package integration/docs, then request Oracle gate 1 before Stage 2. Do not claim recovery commands work yet.

### 20261026 — Resume at Stage 1 safety gate; coding pin widened

**User direction:** "impement in recommended order, use inkling-small:free for codind tasks". Preserve the four-stage order and all source-authority/cache/manual-authoring constraints. All subsequent coding lanes, including fixes/integration, use the explicit Inkling pin; read-only reviews are not coding. Break implementation into bounded checkable units, and report a blocker rather than silently switching coding models.

**Current evidence:** Stage 1 worker created seven source/CLI modules and five test files only. Parent independently inspected source/test behavior and executed `TMPDIR="$PWD/.tmp/current" bun test test/recovery*.test.ts`: 48 passed, zero failed, 129 assertions across five files, including built-entry execution in a synthetic fixture without node_modules. Parent `bun run typecheck` passed. Worker red/green history remains supplied evidence, not a newly reproduced parent red. No full suite has run for the feature yet.

**Review recovery:** Prior Oracle gate `ses_e8b1efe50ffe6cJSJgyLJDObm9` was interrupted/canceled with no accepted result. A necessary status check reported error/Step interrupted, not a completed verdict. Resumed that exact retained session read-only on `openai/gpt-6.1-sol#xhigh` (current admission-1); no duplicate reviewer or source writer. Stage 2 remains blocked on Gate 1 acceptance.

**Baseline:** Git status preserves only the known skill and manifest modifications plus new recovery docs/source/tests. No unrelated source/config/dependency changes are observed. Parent updated the public Stage 1 API/CLI reference with explicit pending-gate status and documented budgets/platform/revision limits; no completion claim for later stages.

**Next:** Consume the review hook, reconcile any blocking evidence and assign bounded corrections to Inkling. Once Gate 1 passes, proceed to the Stage 2 contract/integration units; retain the final parent full-check obligation.

### 20261026 — Gate 1 blocked on EOF assurance; Inkling correction dispatched

**Independent gate:** Retained Oracle session `ses_e8b1efe50ffe6cJSJgyLJDObm9` completed FAIL with one source-level blocker: `readPage` infers `observed-end` from stat size. A regular virtual source can report stable zero size while still yielding multiple pages; a consumer could stop early. Oracle inspected the complete scoped source/test/import/manifest contract and found no other confirmed blocker. Its review was static, not runtime reproduction.

**Parent reconciliation:** CodeGraph returned the current full `readPage`; the stat-size EOF conditional at lines136–140 is present, and the existing `stopped` flag records a zero-byte read but is not used to establish EOF. Accepted correction requires actual end observation, with all errors/revision uncertainty remaining conservative. A full page may require another page to observe the end; no hidden over-budget lookahead is required.

**Coding handoff:** User-pinned Inkling fixer `ses_e888bcd8affeqHECrN8y9aiJQe` (admission-2), bounded `known-cause-bug-fix`, owns only `src/lib/recovery/read.ts` and `test/recovery-read.test.ts`. Required deterministic stable-size-zero multi-page regression red→green, preserved negative cases and focused checks. No coding-model fallback or permission expansion. Parent owns independent diff/test acceptance and documentation.

**Next:** Await correction completion, inspect actual changes and regression evidence, then verify the specific Oracle concern before declaring Gate 1 passed. Stage 2 has not started; no later-stage implementation is claimed.

### 20261026 — Gate 1 concern verified; Stage 2A listing unit dispatched

**Inkling correction:** `ses_e888bcd8affeqHECrN8y9aiJQe` completed the two-path EOF change. Parent read the actual source and new test body through CodeGraph/narrow read: EOF is now unknown on issues, observed-end only on zero read, otherwise not-reached. The deterministic stable-size-zero seam returns exact `abcd`, `efgh`, `ij` across bounded pages without early EOF, and the exact-size ordinary page remains not-reached. No actual system/private virtual file was probed. Worker-reported meaningful red/green remains attributed to the worker.

**Parent evidence:** `TMPDIR="$PWD/.tmp/current" bun test test/recovery*.test.ts` passed 50 tests, zero failures, 144 assertions across five files after the correction. Existing typecheck passed before this one-expression/type-preserving correction; worker reports post-correction typecheck/lint clean. Parent source inspection and real regression execution directly resolve the sole Oracle concern without changing the reviewed confinement/authority decision or adding another review loop. Gate 1 is accepted for Stage 1's declared scope and documented platform limits; final whole-project gate remains pending.

**Stage 2A:** Inkling `developer-backend` session `ses_e88849c46ffeKeoM0VrbH073Fd` (admission-3) owns a bounded listing contract integration: types, framework list, MCP list schema/handler and a new focused regression file. Parent source inspection confirmed current scan-wide failure/total behavior and existing facade consumer signatures. Fixed design preserves complete custom-facade results while incomplete concrete listings return readable subset, complete false, total null, observedCount, issues and observed-set continuation. Semantic partial metadata alone is distinct from unreadable/ambiguous source coverage. Mutation/get gates are deliberately unchanged by this first unit.

**Next:** Independently inspect/typecheck/test the listing producer/consumer contract. Continue Stage 2 source selection and optional bootstrap/fallback units only with bounded scopes and Inkling coding; do not mark all Stage 2 done from this subunit. Public docs now explain actual zero-read EOF semantics and Stage 1 acceptance.

### 20261026 — Stage 2A draft rejected; bounded same-session correction

**Artifact evidence:** Parent read the actual three-source diff and full new listing test. The public TypeScript union/concrete result direction is useful, but MCP total/continuation use `Schema.Any` and assurance fields are independently optional rather than a real output union. Test bodies use repeated unsafe casts/private store access, share/leak framework instances, write the singular wrong registered directory, weaken duplicate assertions, and label a facade call as MCP without invoking the transport/handler. These do not establish the declared behavior; the reported five green tests are not accepted evidence. Worker also reported non-Bun `npx` lint and unresolved test lint errors, contrary to the required validation contract.

**Correction:** Continued exact session `ses_e88849c46ffeKeoM0VrbH073Fd` on user-pinned Inkling (admission-4). Same bounded file ownership. Require strict complete/incomplete MCP schema with no Any escape; replace task-created tests with typed per-test owned fixtures using tmpdir/mkdtemp; real duplicate and invalid-UTF8 siblings, semantic partial-only case, actual in-process SDK MCP roundtrip/output validation, preserved reduced raw/body behavior, and clean Bun tests/typecheck/Biome. No full suite, broader integration or coding-model fallback. Future behavior evidence must distinguish a meaningful red from vacuous assertion/import/setup failure.

**Next:** Await correction completion and independently inspect the complete diff/tests before accepting Stage 2A. Stage 2 optional startup/source-selection/fallback work remains pending; no doctor/write/cache implementation is claimed.

### 20261026 — Stage 2A schema improved; test-only correction isolated

**Parent inspection:** The second actual source diff now has separate complete/incomplete MCP structs with literal discriminants, null-vs-number total and typed nullable continuation; no Schema.Any remains in this new schema. The new test still contains unsafe casts/double assertions, weak conditional checks, cleanup swallowing, a copied schema instead of the production oracle, and a newly skipped directory placeholder. Its real SDK call does not assert structuredContent or reduced partial fields. These test results are not accepted as proof of the contract, and no pass is claimed for this unit.

**Narrowed handoff:** Same Inkling developer-backend session now owns ONLY its task-created test file for this correction, with five exact real behavior cases: complete pagination, readable semantic partial, duplicate exclusion, invalid-UTF8 sibling and in-process SDK MCP incomplete output with body/raw omission. No type escapes, skipped placeholders, copied schemas or swallowed teardown errors. Directory-specific coverage is honestly untested rather than shipped as a skipped stub. Initial continuation call used the wrong agent role and was rejected without launch; corrected call retained the developer-backend role/session (admission-5), no duplicate writer.

**Next:** Inspect the rewritten test and run affected checks independently. Broader Stage 2 remains pending and all future coding stays on the user-pinned Inkling model. If bounded implementation quality cannot meet acceptance, report the blocker rather than weaken tests or silently change models.

### 20261026 — Inkling daily cap blocks coding continuation

**Blocker:** Retained listing-test correction session `ses_e88849c46ffeKeoM0VrbH073Fd` terminated with the provider's daily request cap for `thinkingmachines/inkling-small:free`. Credits do not remove this cap. No automatic retry, paid fallback, provider/account change or different coding model is authorized under the user's current pin.

**Partial artifact inspection:** The task-created listing test changed before termination: it now uses tmpdir and inspects structuredContent, but still includes double-cast facade access and asserted object-array conversions. No final acceptance/type/lint/runtime verification is available for this partial revision, and Stage 2A remains unaccepted. Preserve all partial work, not a rollback. Current git status also no longer lists the previously user-owned skill diff; this session did not revert it and will not recreate or overwrite concurrent user state.

**Completed/pending:** Stage 1's 50-test independent validation and resolved gate remain recorded. Listing source/schema work and tests remain a draft; broader Stage 2, doctor, source repair and Tier B remain pending. Owner action: choose waiting for free-model quota reset or explicitly approve a different coding model. Do not bypass the exhausted limit with another account/key.


### 2026-10-26T09:43:51.970Z — blocked

Inkling free daily request cap exhausted; partial Stage 2A tests preserved and unaccepted; waiting for reset or explicit coding-model change.


### 2026-10-26T09:47:03.408Z — active

User authorized Luna coding with Sol review; retained Stage 2A correction resumed on Luna without account or provider setting changes.

### 20261026 — Explicit Luna coding and Sol review authorization

**Owner decision:** In response to the exhausted Inkling cap, user answered: "use luna for coding, review with sol". This supersedes the previous coding pin prospectively. Canonical `openai/gpt-6-luna` was resolved (not the similarly named older model). Use Luna for coding, Sol for independent review; no automatic account/provider/billing/premium changes or unapproved model fallback.

**Continuation:** Resumed the exact retained developer-backend session `ses_e88849c46ffeKeoM0VrbH073Fd` on `openai/gpt-6-luna#high` (admission-6), bounded test-generation-strengthening under explicit override, write scope only task-created `test/resilient-list.test.ts`. Required five real typed framework/MCP regressions, honest cleanup and clean focused Bun/type/lint evidence. Sol/parent retain acceptance authority. The earlier failed drafts remain historical, not accepted test proof.

**Lifecycle:** Scoped status confirmed blocked/valid before helper transition back to active. Next: reconcile Luna's actual test artifact, run affected evidence, get Sol review of the listing unit, then continue the remaining Stage 2 units in order. No full Stage 2/doctor/write/autorecovery completion is claimed.

### 20261026 — Luna test artifact checked; Sol listing review running

**Artifact inspection:** Luna rewrote only the task-created listing test to 178 lines with five real framework/SDK cases. Parent read the full file: no casts/skips/copied schema/private field hacks; tmpdir/mkdtemp synthetic roots; all framework/root cleanup attempted and errors surfaced; SDK response structuredContent is narrowed and checked for incomplete coverage, both readable objects, partial metadata and body/raw omission. Directory-level failure remains an explicit test gap, not a skipped placeholder. Earlier Inkling test claims remain rejected history.

**Parent executed evidence:** `TMPDIR="$PWD/.tmp/current" bun test test/resilient-list.test.ts test/framework.test.ts test/mcp.test.ts test/tolerant-reads-real.test.ts`: 71 passed, zero failed, 680 assertions across four files. `bun node_modules/@biomejs/biome/bin/biome check src/lib/types.ts src/lib/framework.ts src/lib/mcp.ts test/resilient-list.test.ts --error-on-warnings`: four files checked, no fixes/diagnostics. Luna reports typecheck passed; no parent post-listing typecheck or full feature gate is claimed yet.

**Independent review:** Sol code-reviewer `ses_e8861456dffeqgVitmICDxRtNm` (admission-7, `openai/gpt-6.1-sol#high`), read-only cross-file contract/test-adequacy review of the bounded listing unit. Parent owns execution/final acceptance; reviewer cannot edit/run tests or expand into later stages. Runtime source is stable during review. Parent separately inspected normal CLI/framework bootstrap dependencies to plan the next Stage 2 unit without duplicating listing review.

**Next:** Consume Sol's terminal review, reconcile findings and finish listing acceptance. Then define typed source-selection and optional-capability startup/fallback units with Luna coding; do not mistake 71 affected passes for all Stage 2 or whole-project acceptance.

### 20261026 — Sol listing review and real directory-failure red

**Sol review:** `ses_e8861456dffeqgVitmICDxRtNm` returned bounded FAIL solely because existing `test/lifecycle.test.ts:530` still expects SCAN rejection. Source inspection supports the producer/schema/legacy compatibility and reduced-output contract. Actual published-schema negative validation and degraded multi-page coverage were advisory gaps, not confirmed source defects. No whole-Stage-2 acceptance was granted.

**Parent red:** Read the actual partial-walk fixture and ran `TMPDIR="$PWD/.tmp/current" bun test test/lifecycle.test.ts -t "a partial vault walk cannot remove cached objects"`: zero passed, one failed, 14 filtered, three assertions. Failure is the obsolete rejection expectation; the injected walk already provides the concrete directory-omission boundary. Preserve its cache-retention/source-safety and later recovery assertions.

**Bounded correction:** Retained Luna developer-backend session `ses_e88849c46ffeKeoM0VrbH073Fd` (admission-8) owns only that assertion block in lifecycle.test.ts, replacing it with visible-subset/false/null/observedCount/directoryissue/continuation checks under the approved contract. An empty interrupted tool call produced no confirmed task; running-task inspection returned zero before the corrected continuation. No duplicate writer or source change. Parent updated public listing-contract docs while this test-only correction runs.

**Next:** Inspect exact correction and focused green/affected regressions, resolving the sole Sol concern without redoing unchanged source review. Then proceed to the next Stage 2 source-read/optional capability units on Luna, retaining Sol phase gate 2 and final full gate.

### 20261026 — Listing concern resolved; read-only source foundation started

**Listing acceptance:** Parent inspected the actual lifecycle diff: only the obsolete SCAN rejection was replaced with visible-object, complete false, null total, observedCount one, DIRECTORY issue and null continuation assertions. Every surrounding cache/source/recovery/deletion oracle remains. Parent reran the previously failing exact selector: one passed, zero failed, 14 filtered, 14 assertions. Worker additionally reports five affected files with 86 passed/771 assertions plus clean type/lint; that broader result remains worker-attributed. Together with prior parent 71-test/Biome evidence and Sol's source review, the sole required listing concern is resolved. Listing subunit accepted, not all Stage 2.

**Next bounded source unit:** Luna `developer-backend` `ses_e88577852ffen7EJDqQKNaILHD` (admission-9) owns FileStore, ConfinedFilesystem and new source-readonly tests only. Design: immutable explicit read-only instance access, open existing root without mkdir/registration/coordination scaffolding, dynamically import native coordination only for ordinary writer initialization, refuse every mutation with READ_ONLY before effects. Default coordinated writes/confinement/UTF8/size guards unchanged; no bootstrap/get semantics changes in this unit. Sol review/parent acceptance required before composition depends on it.

**Next:** Await source foundation result, inspect actual import/init/mutation guards and focused red/green evidence, then review read/write separation. Broader optional index/provider/bootstrap composition, source-selection assurance, Tier A retries/fallbacks and later doctor/write/cache stages remain pending.

### 20261026 — Read-only foundation artifacts and parent checks

**Baseline reconciliation:** Worker reported HEAD `977a100`. Parent inspected git log and showstat: the new commit changes only the previously authorized `.opencode/skills/structree/SKILL.md` guidance (17 lines), not runtime code. This session made no commit and will not recreate that already committed user hunk. All recovery/listing and source-readonly work remains uncommitted/preserved.

**Artifact inspection:** Parent read the exact FileStore/ConfinedFilesystem diff and all new source-readonly tests. Immutable read-only options skip root mkdir/registered directories/coordination initialization; runtime process-lock import is deferred to writer initialization. Source and low-level mutations have READ_ONLY guards. Existing confinement/whole-file parser limits remain. The bundle test's regex is only static emitted-code evidence, not proof of execution without native dependencies; parent preserves that limit. Missing-directory scan preflight issues and teardown behavior remain part of Sol review.

**Parent executed:** `TMPDIR="$PWD/.tmp/current" bun test test/source-readonly.test.ts test/vault.test.ts test/framework.test.ts test/tolerant-reads-real.test.ts`: 69 passed, zero failed, 479 assertions across four files. `bun run typecheck`: exit0. These support this new unit and selected regressions, not complete bootstrap resilience or all Stage 2. No full suite repeated.

**Review:** Sol Oracle `ses_e884f87b4ffeMjLpblm34iffYi` (admission-10, xhigh) performs a read-only source-read/write-authority boundary review. Parent owns runtime evidence/acceptance and docs; no parallel source writer. Next: reconcile review, then implement composition/optional capability initialization using Luna. Doctor/source-repair/TierB still pending.

### 20261026 — Read-only review correction accepted; composition dispatched

**Sol result:** `ses_e884f87b4ffeMjLpblm34iffYi` found one blocker: read-only preflight diagnosed missing registered directories without setting coverage incomplete; the later walk treats ENOENT as empty/complete, allowing false NOT_FOUND. Other source/low-level mutation guards and no-scaffolding/native-import separation passed scoped static inspection. Non-ENOENT transient preflight diagnostic retention and emitter-regex test strength were noted as limitations, not additional confirmed blockers.

**Correction/evidence:** Same Luna session `ses_e88577852ffen7EJDqQKNaILHD` added only `complete = false` for diagnosed missing-directory coverage and a regression for all/type-specific scans, retained readable documents, SCAN rather than NOT_FOUND, and unchanged inventory. Parent read actual source/test hunks and executed `TMPDIR="$PWD/.tmp/current" bun test test/source-readonly.test.ts`: 8 pass, zero fail, 45 assertions. Worker reported meaningful red on complete:true before correction and 70/0 affected regressions plus type/lint/diff clean afterward. Parent's previous 69/0 and typecheck cover unchanged guards; new focused evidence resolves the exact Sol blocker. Stage2B1 foundation accepted, not whole Stage2.

**Next bounded unit:** Luna `ses_e884808fbffeWOcqxkNWyFdXDJ` (admission-12, explicit user coding route `openai/gpt-6-luna#high`) owns only new `src/lib/source-access/**` and `test/source-access*.test.ts`. Source-first facade opens readonly store, returns reads/listing without waiting for an optional supplied derived/writer factory, qualifies unknown identity/discovery, and supervises startup/shutdown. All typed writes/derived operations remain unavailable until a coordinated delegate is ready. No global/MCP/CLI integration or persistent repair in this unit. Parent owns docs and independent validation/Sol review; optional search fallback/normal bootstrap follow only after the new contract is accepted.

**Contract choice:** Known observed target under incomplete/read-omitted coverage may be read with explicit `assurance: {complete:false, identity:"unverified", issues}`. Observed duplicates never select a winner, and absent target under unknown coverage never becomes NOT_FOUND. Strict FileStore.get remains unchanged for source mutation guards. The standalone path/byte reader remains the fallback if config/registry/root interpretation cannot support this typed facade.


### 2026-10-27T01:10:40.114Z — completed

Four stages implemented and reviewed with bounded findings resolved; lint and types pass, 882 tests pass with 2 optional skips, build and source plus bundle smoke pass with 71 tools; persistent recovery remains disabled by default.

## 12. Report

### Final Outcome — 2026-10-27

Implemented all four approved stages: independent bounded byte/path recovery, source-first normal reads with honest incomplete assurance and Tier A fallback/retry, diagnosis-only doctor CLI/MCP, explicit guarded source repair/drafts, and opt-in host-exclusive offline metadata/lexical cache recovery. Source preservation, explicit approval, revision/backup/confinement/coordination and actual-mode reporting remain enforced. No actual source repair/cache rebuild or default persistent-recovery activation was performed against this project.

**Parent final evidence:** Last full configured check passed Biome (300 files), typecheck and **882 tests, two optional ONNX skips, zero failures, 5,456 assertions across 108 files**. That chain stopped in smoke on the old missing-root fixture, so it is not claimed as one uninterrupted passing check command. After only the harness was aligned with existing-root serve and explicit projection readiness, parent separately ran source smoke and fresh-bundle smoke: both exit 0, **71 tools**, materialization, CRUD/search, lexical excerpts, input repair, EOF shutdown and crashed-lock recovery passed. Runtime test inputs did not change between the passing suite and these smoke-only fixes; no reassurance suite rerun was needed. `bun run build` passed all four application/recovery/repair/cache-worker entries plus model JS/declarations; later edits were the test-only relocated import mapping and smoke harness, not build inputs.

**Independent review:** Four meaningful phase gates were performed. Their bounded actionable findings were corrected and directly checked as recorded below; no new reviewer PASS was fabricated after parent closure. Final definition-injection review `ses_e851de16cffen6gD9vSdAsmeSw` returned scoped PASS/APPROVE with no required changes. Library-boundary assertions remained intact. Tests cover the safety conditions and failure seams specified per stage, not arbitrary deployment/global quiescence.

**Limits:** Two optional live-ONNX tests remain skipped. No live model/download/network/browser/real OpenCode host, actual private source/cache/config inspection, permission changes, dependency changes, commit or push. Existing OS-denial/storage/transport limits, noncooperating-editor races, cooperative syscall cancellation and non-atomic source observations remain explicit. The trusted host must genuinely fence/drain every cache/source writer; callback presence alone is not discovered global quiescence. Cache metadata-only publication explicitly empties semantic state, retains backups/receipts and requires manual inspection for ambiguity. Persistent recovery is disabled by default.

**Artifacts and memory:** Public contracts/usage are in `docs/recovery.md`; exact implementation/checkpoint evidence is in this record. No duplicate memory entry is created: canonical implementation documentation now owns the detailed interfaces, existing accepted storage/manual-link/privacy policies retain their owners, and task-specific fault history stays here. No model-backed memory sync, unrelated progress repair or new global policy was run. Historical incomplete checkpoints below are retained as history, superseded by this final outcome.

### Runtime Review Blocker Confirmed; Bounded Luna Correction

Sol `ses_e88188c86ffeaq587m9CaBZ5OB` returned FAIL for the same reader/writer snapshot divergence independently reproduced by the parent. Immutable TypeScript properties did not own caller configuration or definition/descriptor aliases; default writer bootstrap can even create the redirected root. Other dynamic-import, projection policy and ordinary close-ownership paths passed scoped static inspection. Actual default first-pass failure/recovery was not yet covered; teardown could skip fixture cleanup when close rejected.

Retained Luna session `ses_e88278f05ffenrT6SVe0nUgAjs` (admission-21) corrects only its runtime module/tests: synchronously capture one owned nested config plus definitions/descriptors snapshot and use it for both source access and the deferred default factory, without freezing caller objects. Required real default-engine failing-first regression mutates root/cache/type-directory aliases before awaiting creation and asserts alternate targets remain untouched. Additional legitimate first-scan failure injection must prove the real default engine remains recoverable, not merely fake factory rejection. Teardown must release held factory resources and attempt owned cleanup on failures. No CLI integration is accepted until parent verifies this bounded correction; Sol's unrelated coverage observations remain explicit limitations.

### Runtime Wrapper Handoff And Root Snapshot Failure

Parent inspected the entire new runtime factory/test through CodeGraph. Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/resilient-runtime.test.ts`: four passed, zero failed, 17 assertions. These cover the existing submitted cases, not immutable source/writer root agreement. Factory-failure coverage currently uses the trusted override, not an actual first-projection failure.

Parent then reproduced a consequential boundary failure using an owned synthetic fixture and the real default runtime: call createResilientRuntime with an original source root, mutate the caller's config.root immediately while async source opening/import is pending, await readiness and perform a validated create. The reader still reads the original root while the writer publishes to the mutated alternate root. Both probe facts were true. All targets were owned fixture subdirectories, embeddings disabled, no private data or actual project cache used; cleanup closed the runtime and removed only that fixture.

Cause observed in source: createSourceAccess snapshots its input, but createProjectionFacade retains original options/config/definitions across await. Public TypeScript readonly properties are not a runtime ownership boundary. Sol `ses_e88188c86ffeaq587m9CaBZ5OB` (admission-20, xhigh/read-only) reviews this and remaining import/lifecycle behavior. Hold normal CLI/export integration; next correction must capture consistent immutable reader/writer inputs before asynchronous startup and prove the original failure then the same regression green. Runtime source writes retain coordination; no issue is fixed by bypassing the lock.

### Projection Subunit Accepted; Runtime Factory Dispatched

Sol `ses_e882b54a6ffeFCrc2IAzeuyKYS` returned scoped PASS with no confirmed blockers. It independently inspected policy/default maintenance preservation, shared scheduler/explicit reconcile routing, conservative deletion/invalidation, vector-staleness accounting, initialized-watcher first-failure recovery and shutdown/timer ownership. Parent 70/0 focused execution remains the runtime evidence. Minor missing direct cases (semantic warning alone suppressing deletion, scheduled projection, clean deletion/conflicts and previously populated vectors) are acknowledged, not converted into whole-project coverage claims. Stage2B3A accepted; whole Stage2 still incomplete.

Luna `ses_e88278f05ffenrT6SVe0nUgAjs` (admission-19) owns only a new resilient runtime factory/module and its new integration test. It composes the accepted read-only source facade with a dynamically imported optional framework using projection policy and nonfatal deferred startup. Reads must not wait on optional construction; factory cancellation/late cleanup must preserve one resource owner and mandatory writer coordination. No existing CLI/MCP/exports/config is edited in that lane. The search lane received an additive requirement to use source fallback for known unready projection/semantic status; transport acceptance confirms only queuing, and its final result must establish implementation. Parent will reconcile both actual artifacts before wiring the normal server. Coding remains Luna high, reviews Sol, no account/provider fallback or actual project cache repairs.

### Projection Test Corrections Executed; Sol Review Running

Worker's terminal message acknowledged the concurrent search scope rather than supplying a test-result summary. Parent inspected the actual artifacts instead of inferring unfinished work: tmpdir/mkdtemp routing, always-attempted cleanup with aggregated errors, exact Buffer preservation, rescanInterval0 event recovery, separate periodic-only recovery, retained startup promise/rejection, and failed-watcher callback checks are all present. Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/projection-reconciliation.test.ts test/vault-sync.test.ts test/framework.test.ts test/lifecycle.test.ts`: 70 passed, zero failed, 420 assertions across four files.

Sol Oracle `ses_e882b54a6ffeFCrc2IAzeuyKYS` (admission-18, xhigh/read-only) now reviews projection side effects and first-failure scheduler ownership. Typecheck waits until the concurrent search-response writer settles, avoiding repairs of partial cross-lane contracts. Projection deletion remains deliberately conservative for all issues, including semantic warnings; docs now state that stale rows may remain until a clean pass and source checksum revalidation is still required. No whole Stage 2 acceptance or new full gate is claimed.

### Projection Handoff: Production Inspected, Test Corrections Pending

Parent inspected the framework and WatchLifecycle diff plus the entire 143-line projection test. The new immutable reconciliation policy defaults to maintenance, gates filename alignment/embedding jobs in projection mode, and conservatively suppresses missing-row removal whenever projection scan issues exist. That includes semantically partial documents (still upserted/indexed), so deletion admission is intentionally more conservative than merely requiring readable coverage. First-pass failure no longer closes an installed watcher; failed watcher installation retains the stop/cleanup path. Production acceptance awaits focused execution and Sol review.

Parent found test defects before accepting worker evidence: scratch creation used a repository-relative prefix rather than tmpdir/mkdtemp; teardown swallowed framework close failures; and event recovery was conflated with a 10ms periodic timer. Same Luna session (admission-16) corrects only those test paths and strengthens exact source-byte preservation plus separate explicit/event/periodic failure recovery cases. Its earlier 69-pass claim is not used as final accepted evidence for this unit.

### Parallel Source Search Contract Dispatched

Luna `ses_e882dae84ffe3hQpGppk161Siw` (admission-17) owns only new source-access search logic, its caller method, SearchResponse declarations, MCP search output union and new source-search tests. It does not share writes with the projection worker (framework/WatchLifecycle/tests). Route is user-selected Luna high with parent validation and subsequent Sol review; no fallback/account change. A message notified the projection worker about the concurrent type migration, without assuming receipt/action until reconciliation.

Fixed contract: indexed success retains existing semantics; source fallback explicitly reports mode `source`, requested mode, null index generation, readable observed count, coverage, safe issues and a fixed recovery reason. Inputs remain fulltext/semantic/hybrid. Source matching is deterministic folded Unicode token AND, not SQLite BM25/semantic ranking; no fake fulltext/semantic ranks or native excerpt. No persistent repair/resync/model preparation in fallback. Request validation/cancellation propagate rather than masquerade as recovered queries. Real MCP output must preserve the source branch and partial metadata with strict schema validation. Adapter/bootstrap integration and whole Stage 2 gate remain pending.

### Stage 2B2 Review And Next Unit

Sol `ses_e883cf0d0ffe46FFeGbl6qbTmy` returned scoped PASS: source get/list do not await optional startup; uncertainty/duplicate behavior and source/factory lifetime are supported by inspected source. Delegate operations are intentionally owned by the delegate's close contract rather than tracked twice by the wrapper; real ObjectFramework close provides cancellation/draining, arbitrary custom delegates must promise it. This is a factory-contract obligation, not a demonstrated normal framework defect. Assurance must be retained explicitly by the forthcoming MCP adapter, not lost by legacy re-encoding.

Retained Luna session `ses_e884808fbffeWOcqxkNWyFdXDJ` (admission-14) adds factory close-contract documentation, held-startup source-read coverage, valid-object-plus-unreadable-sibling assurance coverage and a small duplicate projection helper cleanup within its original new-file scope. These are coverage/contract improvements, not fabricated red-to-green bug fixes.

Parallel disjoint Luna session `ses_e88355cbdffeJJ9t3KzKfFUGKm` (admission-15) owns only framework reconciliation/options, WatchLifecycle and focused projection tests. Fixed contract: optional immutable `reconciliation: "projection" | "maintenance"`, default maintenance unchanged; projection scheduler/resync does metadata/lexical work with no rename or embedding jobs, and incomplete per-file coverage cannot authorize removal of unobserved rows. Scheduler initialization must distinguish failed watcher installation from a recoverable first projection failure, retain the original startup rejection and permit later explicit/event/periodic repair. This directly implements Stage 2 safe recovery, not unrelated audit fixes. Parent owns docs/progress; both coding routes are explicitly approved Luna high with Sol review and parent focused execution. CLI/MCP/search fallback integration waits for these contracts and review evidence.

### Stage 2B2 Coverage Follow-Up Accepted

Parent inspected the new 235-line `test/source-access-regressions.test.ts`, the exact factory ownership comment and shared result-helper import. Tests prove real get/list return before a held factory is released, a fully schema-valid object preserves domain dates/fields while carrying unverified identity assurance beside invalid UTF-8, and wrapper close waits on a controlled delegate's own draining close. The last is an interface-boundary fake, not a concrete ObjectFramework lifecycle proof. Test deadlines only bound waiting; finally blocks release held resources, and no cancellation guarantee is inferred from Promise.race.

Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/source-access.test.ts test/source-access-regressions.test.ts test/source-readonly.test.ts test/resilient-list.test.ts`: 25 pass, zero fail, 129 assertions across four files. Worker typecheck/Biome/diff and LOC checks are recorded as supplied supplementary evidence. Sol's earlier scoped PASS plus this direct artifact/behavior evidence accepts Stage 2B2 only. Framework projection worker remains the sole active source writer. Normal server/bootstrap/MCP assurance and fallback integration remain pending; whole Stage 2 is not complete.

### Stage 2B2 Current Evidence

Luna `ses_e884808fbffeWOcqxkNWyFdXDJ` delivered five new source-access/test files within its ownership. Parent inspected actual source through CodeGraph plus the full entry/test bodies; confirmed read-only source composition, factory-state isolation, typed uncertainty/duplicate handling, fixed scan diagnostics and explicit remaining integration gaps. Parent ran `TMPDIR="$PWD/.tmp/current" bun test test/source-access.test.ts test/source-readonly.test.ts test/resilient-list.test.ts`: 22 passed, zero failed, 114 assertions over three files. Worker typecheck/lint claims are supplemental, not parent execution evidence. The initial red was an unavailable new module rather than a demonstrated prior faulty implementation; future regression claims require meaningful scenario-specific red evidence.

Sol Oracle `ses_e883cf0d0ffe46FFeGbl6qbTmy` (admission-13, xhigh, read-only) reviews source-first startup/shutdown/delegation and identity assurance. Parent awaits that result before accepting the unit or dispatching source/CLI/MCP integration. All coding remains Luna, review Sol; no other source writer is active.

Stage 1 independent recovery and Stage 2A listing/Stage 2B1 read-only foundations are accepted within their recorded focused evidence and review limits. Stage 2 composition is active; normal bootstrap/search fallback integration, the whole Stage 2 gate, doctor, explicit source repair and opt-in Tier B are pending. No complete-project or new full-suite pass is claimed. All source changes remain uncommitted by this session; HEAD advanced only through the separately committed manual skill guidance as reconciled above.

### Stage 2B3A Projection And Scheduler Accepted

Parent inspected the corrected projection and scheduler tests: platform tmpdir/mkdtemp fixtures, exact original bytes at a mismatched source filename, surfaced close failures with guaranteed fixture cleanup, explicit/event recovery isolated from periodic recovery, and original rejected startup-promise identity retained. Parent executed the projection, vault-sync, framework and lifecycle selectors: **70 passed, zero failed, 420 assertions across four files**. Sol Oracle `ses_e882b54a6ffeFCrc2IAzeuyKYS` returned scoped PASS with no blocker. This accepts the projection/scheduler unit, not whole Stage 2. Additional combinations such as previously populated vector invalidation and semantic-warning-only deletion retention are not independently certified by these new cases.

### Stage 2D1 Runtime Snapshot Defect Reproduced And Corrected

Luna `ses_e88278f05ffenrT6SVe0nUgAjs` (admission-19) added only the new runtime entry and focused runtime tests. Parent inspected production/test source and ran four passing cases (17 assertions), then independently found a snapshot boundary failure: caller mutation after entry could leave source reading rooted at A while the delayed default writer selected B. A synthetic probe confirmed both the original read and redirected write. Sol Oracle `ses_e88188c86ffeaq587m9CaBZ5OB` (admission-20, xhigh) independently returned FAIL for this same P1 issue; remaining scoped lifetime/import paths had no confirmed blocker.

Retained Luna correction (admission-21) captures config, definitions, relation descriptors and factory reference synchronously before the first await, then supplies the same owned snapshots to both source access and the delayed projection factory. Caller objects remain mutable; trusted schema implementations are not cloned/frozen. The worker observed a meaningful mutation regression fail before correction, then six passing cases. Parent read the actual correction and independently executed **6 passed, zero failed, 33 assertions**. The real default-factory test mutates root/cache/registration/descriptor aliases immediately and verifies original-root reads/writes without alternate-root/cache creation. Another case injects the first projection scan failure and proves the real initialized facade can resync afterward, restoring the spy in finally. Cleanup now always attempts fixture removal and surfaces cleanup failures.

Parent's first post-fix write probe used partial original source and therefore correctly hit the unchanged strict typed-create SOURCE_CONFLICT guard; this is a fixture qualification, not proof of a remaining redirect. A subsequent valid-schema original-source control demonstrated original-source reads, original-root publication and no alternate root. The Oracle root-snapshot concern is directly resolved by code and behavior evidence; no extra full review is needed for that bounded cause correction.

**Remaining bounded correction:** Parent measured new runtime source at 75 pure LOC but the new runtime test at 304 pure LOC, above the new-file ceiling. Retained Luna admission-22 moves the snapshot/first-projection boundary scenarios to a separately responsible test file, preserving all six cases/assertions and cleanup. Only new owned test files may change. Parent will inspect/rerun those selectors before accepting the runtime subunit; no production change is requested.

### Parallel Search Contract And Next Integration Gate

Source-search Luna `ses_e882dae84ffe3hQpGppk161Siw` remains the sole owner of its new search logic, source-wrapper search method, public search-result types and MCP search output schema. An amendment requests source fallback for explicitly unready delegate status (syncing/dirty/no initial sync, or pending semantic work for semantic/hybrid) using fixed INDEX_NOT_READY/SEMANTIC_INDEX_NOT_READY reasons; transport acceptance alone does not prove the amendment was applied. A concurrent runtime typecheck reported these two reasons missing from the search unit's reason union at source-access/index.ts; that unit owns the correction, not the runtime worker. No current clean integration typecheck or search acceptance is claimed.

Public docs now describe the scoped runtime composition and snapshots, projection writes versus read-only diagnosis, default-factory ownership and remaining CLI/MCP integration gate. Normal server/package wiring and MCP get-assurance preservation remain pending until runtime/search writers and their review evidence reconcile. No doctor/source repair/Tier B implementation or new full-suite pass is claimed. Latest worktree retains the expected owned runtime changes and no new permission/config/dependency/git mutation.

### Stage 2D1 Test Split Verified; Serve Integration Dispatched

Retained Luna admission-22 split the six runtime cases into ordinary runtime and initialization-boundary files without production changes. Parent inspected the new boundary file, including immediate alias mutation, real framework first-scan failure/recovery and surfaced cleanup failures, then ran both runtime files: **6 passed, zero failed, 33 assertions**. New file sizes are 186 and 166 pure LOC; runtime source remains 75. Worker reports typecheck/Biome clean after concurrent search reasons settled; parent does not claim a new overall gate. The bounded runtime unit is accepted after direct verification of the original Oracle concern.

Source-search worker delivered its readiness amendment and reports 29 focused cases and typecheck passing, but also one existing MCP schema-shape assertion failure and an oversized new test. Parent inspected search production/types/schema. Retained Luna admission-23 now reconciles the narrow obsolete MCP assertion, splits new units under the LOC limit, and adds a failing-first regression against duplicate request type filters causing repeated scans/hits/counts. No search acceptance is claimed yet. Status-query exceptions in custom facades are not themselves readiness evidence; successful legacy status `{}` remains compatible.

Luna `ses_e8806141bffeN65GqDXpasSQp0` (admission-24) owns only `src/cli.ts`, public library exports and new resilient CLI tests. Serve will compose source-first runtime without awaiting optional index/provider preparation; explicit sync/status retain their maintenance semantics through a deferred legacy-framework import. It does not write source-access/search/types/MCP files owned by the concurrent correction. Existing-root/no-guessing, process cleanup, synthetic stdio behavior and public source-read availability under corrupt optional index must be tested. Parent owns docs/progress and Sol review/acceptance; no full check or actual host/config/model operation is authorized by this unit.

**Next:** Reconcile search correction and CLI implementation hooks, inspect/run selected behavior, preserve MCP get assurance through a separately owned narrow adapter change after the search writer settles, then perform the whole Stage 2 gate. Doctor and explicit source/cache repair remain later stages.

### Serve Integration Handoff Requires Bounded Corrections

Luna admission-24 delivered serve routing, library exports and a synthetic stdio regression (reported two passing cases). Parent inspected the actual CLI and complete new test. Serve uses source-first runtime without preparation/optional-startup waiting, while explicit sync/status dynamically import the maintenance framework. The real subprocess scenario uses an existing synthetic source root and corrupt optional SQLite cache, waits for a public failed-capability state, then reads/lists source and verifies EOF exit. This is not actual OpenCode host execution.

Before acceptance, parent identified three scoped issues: the new legacy branch no longer forced watch false for sync/status as the prior CLI did; external JSON was asserted as RpcResponse instead of parsed; and every successful read left an unnecessary five-second Bun.sleep deadline promise. Existing blocked-startup serve testing also configures but never creates its source root, conflicting with the accepted noncreating existing-root policy. Retained Luna admission-25 restores legacy watch suppression, narrows wire parsing, bounds/cleans deadline/process ownership and adjusts only the old fixture/explicitly superseded nonblocking-startup contract. It may not patch concurrent search errors or unrelated CLI behavior. No CLI acceptance or clean integration typecheck is claimed yet.

**Next:** Reconcile both active writer hooks before independent Sol review and MCP assurance adaptation. Preserve current evidence distinctions; no full suite or later-stage doctor/repair work has run.

### Source Search Correction Executed; Independent Sol Review Active

Luna admission-23 delivered sequential deduplicated selected-type scans, a named source-result input contract, extracted search orchestration and split tests under the new-file ceiling. It updated only the authorized existing MCP output-schema assertion block for indexed/source root branches while preserving complete/partial hit guarantees. Parent read the actual orchestration/result source and executed `TMPDIR="$PWD/.tmp/current" bun test test/source-search.test.ts test/source-search-readiness.test.ts test/mcp.test.ts`: **37 passed, zero failed, 364 assertions across three files**. Worker reports a meaningful failing-first duplicate-type regression; parent does not claim independent observation of that earlier red.

Sol code-reviewer `ses_e87f4660bffe2hbWJFr2LtX6x8` (admission-26, high/read-only) now reviews request validation, fallback/readiness/coverage semantics, lifecycle boundaries, actual MCP union and regression adequacy. CLI writer remains disjoint. Search source is stable for review. Parent public docs describe the actual source response and its non-BM25/non-semantic limits, without claiming final acceptance.

**Next:** Consume Sol search review and CLI correction hooks, reconcile remaining assurance/CLI contracts and whole-stage evidence before advancing to doctor. No clean final typecheck/full-suite or Stage 2 pass is claimed.

### Source Search Static Gate Passed; Focused Follow-Ups And CLI Review

Sol `ses_e87f4660bffe2hbWJFr2LtX6x8` returned bounded static PASS with no production/schema/side-effect blocker for source search. Parent's recorded 37-pass/364-assertion execution supports the same unit, not whole Stage 2. Optional review notes identify weak AND/OR/top-N and empty-selector fixtures, a malformed partial-hit negative with unrelated missing fields, missing post-admission cancellation/error coverage, and a held-factory/teardown cleanup hazard. Retained Luna admission-28 owns only its new search test files to batch those improvements; production source remains unchanged. Already-correct behavior receiving stronger coverage is not mislabeled a newly fixed bug.

Luna CLI admission-25 delivered narrowed JSON-RPC parsing and clearable read deadlines, bounded owned-process exit, restored watch:false for sync/status, and existing-root/blocking-startup fixture corrections. Parent independently executed `TMPDIR="$PWD/.tmp/current" bun test test/resilient-cli.test.ts test/cli.test.ts`: **14 passed, zero failed, 226 assertions** on this run (worker's supplied run reported 232; do not substitute that count). Parent inspected the helper's unknown-to-typed projection and timer cleanup. Sol Oracle `ses_e87ed834cffeEogKvfcLU0UIYc` (admission-29, xhigh/read-only) now reviews the bounded serve/library/CLI contract and actual test quality; no CLI gate is declared passed from execution alone.

### MCP Read Assurance Integration Dispatched

Parent traced `SourceReadObject`, `withAssurance` and `encodeStored`: runtime source get may explicitly mark identity unverified, but the existing MCP encoder omits that qualifier and the shared get type erases it. Luna `ses_e87ee71d4ffevrPLCyRgw1YTEu` (admission-27) owns only shared read/assurance declarations, source-type compatibility exports, MCP read encoding/output schemas and new real SDK tests. Search schema/types are not in that scope. Required behavior: preserve a present typed `{complete:false, identity:'unverified', issues}` for both validated and partial reads; retain legacy unqualified reads and strict typed-write input/output semantics. Published schemas must reject malformed assurance. No arbitrary-root tools, doctor or write recovery are introduced by this adapter.

**Next:** Reconcile three independent hooks (assurance adapter, search test improvements, CLI review), inspect affected artifacts and execute the focused integration evidence. Then whole Stage 2 remains subject to its planned gate; later doctor/explicit repair/Tier B remain pending.

### Stage 2D2 CLI Review Passed

Sol Oracle `ses_e87ed834cffeEogKvfcLU0UIYc` returned bounded PASS with no confirmed product blocker. It inspected source-first serve, legacy maintenance routing/watch suppression/preparation, library exports, transport/EOF shutdown and complete subprocess/helper/startup tests. Parent's 14-pass/226-assertion run supports this same unit. No test execution is attributed to the reviewer.

Nonblocking limits remain explicit: the held-startup CLI fixture directly tests status before release, while real get/list content is asserted after optional failure; source-access held-factory get/list tests establish the lower composition behavior. EOF is exercised, SIGINT/SIGTERM are inspected rather than newly executed. New fixture/spawn exceptions can leak test scratch before the current guard, and stderr is not drained for diagnostics. These are scoped test-hardening opportunities, not grounds for an unbounded polish/review loop. No live host or model behavior is certified.

The CLI integration subunit is accepted within those limits. Whole Stage 2 still awaits MCP identity-assurance preservation and remaining focused test reconciliation/gate. Stage 3 diagnosis and Stage 4 writes/persistent recovery have not started.

### Source Search Regression Follow-Up Verified

Retained Luna admission-28 changed only its new search tests, splitting MCP validation into `test/source-search-mcp.test.ts`. Parent inspected current matching fixtures, real MCP negative payloads and fixture teardown through CodeGraph, then executed all three source-search files plus `test/mcp.test.ts`: **39 passed, zero failed, 385 assertions across four files**. AND counterexamples, independently expected ranking/top-N, empty-domain observations despite readable/unreadable source, preserved delegate request/cancellation errors, and individually missing partial metadata now have stronger oracles. Held startup is released in finally, and teardown attempts root cleanup while surfacing close/removal failures. No production fix is inferred from these already-correct branches receiving coverage.

The bounded search unit is accepted on prior Sol PASS plus this direct follow-up evidence. Its worker saw a temporary literal-type mismatch only in the active assurance lane's new test; a queued message notified that owner without changing scope or claiming it acted. Whole-stage typecheck/gate waits for that lane to finish.

### MCP Assurance Artifacts And Whole Stage 2 Gate

The assurance worker's terminal message addressed the queued typecheck amendment rather than supplying the full implementation handoff. Parent therefore inspected actual shared ReadObject/SourceIdentityAssurance declarations, MCP encoder/schema and new test source through CodeGraph rather than infer implementation from that short message. Read assurance is canonical in shared types, optional for legacy reads, preserved by both encoder branches and constrained to complete:false/unverified/typed issues by read schemas; strict write schemas remain separate. Parent ran new assurance, MCP and source-access regression selectors: **34 passed, zero failed, 347 assertions across three files**.

Planned whole Stage 2 Oracle gate `ses_e87daeafbffebQtbAinsZrQ2K0` (admission-30, Sol xhigh/read-only) now checks cross-unit source availability, bootstrap/lifetime, public assurance and fallback truthfulness, including any approved bounded-retry behavior not yet delivered. The new assurance seam is included in that integration gate rather than spawning another micro-review. Prior scoped passes are supporting evidence, not a substitute for this planned gate. No Stage 3 work starts while it is unresolved.

Parent executed current `bun run typecheck`: exit 0. Parent's consolidated affected Stage 2 selection (source-readonly, source-access and regressions, resilient-list, projection, runtime and boundaries, three source-search files, resilient CLI, assurance, framework, MCP, CLI, lifecycle and vault-sync) ran **158 passed, zero failed, 1,216 assertions across 17 files**. This is the declared affected selection, not the full project suite. Runtime source remains stable during Oracle review; final full project check is still reserved for reconciled completion of all stages.

**Next:** Reconcile Gate 2 findings and explicitly close only supported acceptance. Doctor and explicit repair/Tier B remain pending; no blanket recovery/complete-project success is claimed.

### Planned Gate 2 Failed: Native Contention And Missing Bounded Retry

Sol Oracle `ses_e87daeafbffebQtbAinsZrQ2K0` returned FAIL with two confirmed stage-level gaps. The additive MCP assurance adapter passes scoped inspection, and prior snapshot/source/schema findings remain resolved; this is not a reversal of those bounded passes. Parent freshly traced Database.initialize and default runtime composition before assigning corrections.

**P1 optional contention:** Deferred JavaScript construction still invokes synchronous optional SQLite initialization with the normal configurable busy timeout (default 5 seconds). While a foreign writer holds its index lock, the native busy handler can stall the same event loop that must serve source responses. This avoidable wait defeats source-first availability. Retained Luna runtime session admission-31 owns only the resilient default-factory config and new contention regression: fail fast with native busy timeout zero for the optional projection, preserve ordinary framework/sync/status defaults and caller snapshots, and prove real source responses arrive while an owned synthetic WAL-index lock remains held. No retry of construction/schema setup is authorized.

**P2 missing accepted retry:** Existing event/periodic recovery opportunities do not fulfill finite automatic retries. Retained Luna source-composition session `ses_e884808fbffeWOcqxkNWyFdXDJ` admission-32 owns only a narrow source retry helper and runSource/status/type integration plus tests. The initial explicit allowlist is thrown read-only EAGAIN/EBUSY errors, with two total attempts, bounded admission budget/backoff and caller/lifecycle cancellation. No permissions/encoding/schema/path/unknown errors, issue-only scans, factory setup, source mutations, resync, migration, rename or embedding operations may be retried. Latest retry outcomes must be visible as safe status, separate from index/source health; OS work is not forcibly canceled by a deadline.

Both corrections run in disjoint scopes. Stage 2 remains open/failed at its planned gate until parent source/runtime evidence and Sol review reconcile these changes. Doctor and write/cache recovery are not started to work around an unresolved prerequisite. The passing 158-case affected run remains valid evidence only for the behavior it exercised, not for these uncovered failures.

### Native Contention Correction Independently Executed

Retained Luna runtime admission-31 changed only an owned default-projection config clone to busyTimeoutMs:0 and added a 121-pure-LOC child-process contention regression. Parent inspected the exact config scope and complete test through CodeGraph, then executed runtime contention plus both existing runtime selectors: **7 passed, zero failed, 37 assertions across three files**. An independent synthetic Bun holder initializes WAL, acquires BEGIN IMMEDIATE and remains alive while another child reads exact source and reports optional-capability failure; only afterward are owned children stopped/reaped. Worker supplied a pre-fix two-second response-marker timeout under a ten-second configured native wait; parent does not claim independent execution of that earlier red.

This directly addresses Gate 2 P1's specified schema-lock wait without changing caller/source config, ordinary framework defaults or process coordination. Driver open/cache ownership and arbitrary native/filesystem blocking before the busy PRAGMA are not covered by this guarantee. Production source is 79 pure LOC; no constructor retry, migration, model or source-write behavior was added. Public docs state the fail-fast scope and limits.

**Next:** Await the separate bounded read retry result, inspect/run its acceptance, then continue the retained Gate 2 Sol session for the changed contention/retry risk. Stage 2 is not closed merely because P1's focused case passes.

### Bounded Source Retry Delivered; Gate 2 Correction Review Resumed

Parent inspected the complete new retry helper, source runSource/status ownership and public retry report declarations through CodeGraph. The fixed allowlist is thrown raw Error EAGAIN/EBUSY, excluding FrameworkError; two attempts, 100 ms admission budget and 10 ms abortable backoff are enforced without abandoning active work through a deadline race. Issue-only scans are not retried; initialization/factory, mutations, resync and index/model/source-write work are outside this unit. Status reports only safe latest retry state/code/attempts; exhaustion preserves the first transient error, and subsequent permanent errors propagate.

Parent executed the three retry files, source-access and regressions, three search files and contention regression: **37 passed, zero failed, 176 assertions across nine files**. Worker supplied final typecheck/Biome/LOC success. Its first red was a missing new module rather than independent proof of a prior faulty retry implementation; do not elevate that to a stronger regression claim.

Retained Sol Gate 2 session `ses_e87daeafbffebQtbAinsZrQ2K0` (admission-33) now reviews the two changed risks and actual retry oracles. Prior unchanged seam approvals remain supporting evidence. Parent public docs state exact allowlist/budgets/status and OS limits. No Stage 3 source work is dispatched until the planned gate resolves.

### Gate 2 Correction Review: Contention Closed, Retry Placement Still Fails

Retained Sol admission-33 closed P1: the isolated default-projection timeout and held-lock regression establish the specified contention fix. P2 remains blocking despite a sound helper: actual file read/open EAGAIN/EBUSY is converted by ConfinedFilesystem.walk into a READ issue before the source-operation wrapper can see it; get then throws excluded SCAN, while list/search return incomplete success. The existing integration spy at FileStore.scan was too high to prove real filesystem recovery. No other accepted source/assurance/snapshot finding was reopened.

Retained Luna source-access admission-34 now moves the narrow policy before raw read errors become scan issues. Its explicit expanded ownership is the new retry/helper/composition types and only read-boundary plumbing in ConfinedFilesystem/FileStore, plus focused tests. No writes/framework/CLI/MCP/runtime or other audit scope. It must retain a single per-source-operation admission deadline and retry allowance rather than nested retries or one reset budget per file; concurrency/cancellation/reporting stay owned and safe. A neutral helper/small async read scope may carry the policy without a lower-layer dependency on source composition. Real read-boundary fault injection, not an outer scan throw, is now required for positive recovery evidence.

Public docs label this gap and pending correction. The prior 37-case helper/outer-operation pass is retained only for what it proved and is not used to close transient file-reading acceptance. Stage 2 remains open; no next-stage implementation dispatch.

### Actual Document Read Boundary Correction Executed

Retained Luna admission-34 moved the policy to neutral `vault/source-read-retry.ts`. Source runSource now establishes an AsyncLocalStorage retry scope instead of repeating a completed source operation. ConfinedFilesystem document-file open and positional-read calls consult that scope before walk converts raw failures into READ issues. Directory/stat/parse operations remain single-attempt. One absolute 100 ms request deadline and one extra attempt are shared across files; concurrent requests have isolated scopes. A trusted readBuffer adapter is accepted only on read-only instances for deterministic actual-handle fault injection; default writer construction rejects custom adapters. No optional factory or write/maintenance/model job is wrapped.

Parent inspected the complete neutral helper, filesystem readFrom plumbing and actual source-access read regressions through CodeGraph. It executed the three retry files, source-access/regressions, read-only, resilient-list, three source-search files and vault tests: **75 passed, zero failed, 384 assertions across 11 files**. The worker supplied a 76-case count; only the parent's actual selector/count is asserted here. Real on-disk bytes and inventory remain unchanged in recovery cases. A positional-read seam throws an allowlisted failure, then delegates to the real opened FileHandle.read; this is controlled boundary injection, not a claim that the kernel spontaneously failed. Worker old red established the unwired adapter did not exercise the boundary, rather than retroactively proving the old scan-wrapper worked.

Retained Sol gate admission-35 now verifies original P2 placement and shared retry/cancellation/coverage scope. P1 stays closed. Public docs distinguish helper error preservation from later safe scan/domain conversion and state the precise supported read boundary. Stage 2 remains unresolved until that review; no Stage 3 coding begins prematurely.

### Stage 2 Accepted; Stage 3A Dispatched

Retained Sol Gate 2 admission-35 returned PASS: native contention P1 remains closed and the actual file-open/positional-read placement closes P2. Shared per-request allowance/deadline, concurrent scope isolation, caller/lifecycle delay cancellation, safe reporting and no reachable writer/model/maintenance retry path are supported by inspected source. The read-handle regressions now exercise production error conversion, not the old high-level scan seam. Direct file-open fault injection remains a nonblocking coverage gap; its source placement was inspected. Reviewer ran nothing; parent runtime evidence remains the recorded 75-pass/384-assertion affected selection.

Parent ran fresh `bun run typecheck`: exit 0, and scoped Biome over 24 current Stage 2 source/test paths: no diagnostics or fixes. Earlier consolidated 158-pass/1,216-assertion selection and later changed-scope contention/retry results jointly support stage acceptance; they are not presented as a new full project suite. The final full project check/build/review obligation remains open. Public docs now distinguish accepted Stage 1/2 behavior from unimplemented Stage 3/4 capabilities and preserve native/OS/platform limitations.

Luna `ses_e87a9fc99ffeEmSgZIr5cLTIdw` (admission-36) starts Stage 3A only: new diagnosis report/core source modules and doctor-core tests, no existing production adapter changes. Fixed protocol is versioned safe findings/probe states with incomplete-before-findings exit precedence; minimal built-in root/inventory checks use existing-root read-only primitives without optional libraries or scaffolding. Independent bounded probe outcomes preserve useful partial reports. Config/source semantic/cache/publication checks and CLI/MCP adapters follow only after the core contract is inspected; no generic plugin framework or repair route is authorized by diagnosis.

**Next:** Reconcile core API/artifacts and focused no-write/partial-report evidence, then dispatch bounded doctor adapter/check units. Stage 3's planned Sol gate will assess all delivered diagnosis paths before source repair/Tier B begins.

### Stage 3A Delivered; Built-In Checks And Adapters Dispatched

Parent inspected current `doctor/types.ts`, `report.ts`, `source.ts` through CodeGraph and the selected test bodies, then ran `TMPDIR="$PWD/.tmp/current" bun test test/doctor-core.test.ts`: **9 pass, 0 fail, 43 assertions**. The core exposes `runDoctorReport` and `doctorExitCode`, default non-creating root/inventory checks, fixed probe IDs, version 1 outcomes and incomplete-before-blocking-findings exit semantics. Root/inventory use only recovery/standard-library dependencies; cooperative deadline and entry/directory budgets do not interrupt an active OS syscall. Worker typecheck, scoped lint and no-node_modules bundle import are supplied evidence, not newly parent-executed claims. The core's initial module-absence red does not prove every eventual negative scenario was observed failing.

Luna checks lane `ses_e877da82effeHugwfJVzgHAvH3` (admission-37) owns only new fixed built-in config/source-validation/cache/materialization probe modules and tests. `createDoctorProbes({sourceRoot,projectRoot,configFile?,cacheFile?,materializedDirectory?})` returns trusted compile-time implementations for known probe IDs. Selection stays in adapters: passing built-ins to the current core adds their IDs to requested checks, so adapters must pass only selected checks. Cache header observation is explicitly limited, not integrity/readiness certification; materialization uses check-only paths, never imports generated modules. Diagnostic values/exceptions must be excluded at the producer, not merely “redacted” after formatting.

Luna adapter lane `ses_e877cbecbffeSqoFm27rtZiyDq` (admission-38) owns normal/minimal CLI routing, new doctor MCP adapter, default server registration and narrow package/lib/smoke wiring plus isolated tests. Normal doctor requires explicit root and bypasses config/framework bootstrap; the minimal recovery CLI doctor imports only the core, not optional built-in libraries. The shared fixed probe builder is imported directly from its new module, not duplicated. MCP paths are host-owned, input admits no arbitrary root/path/fix; generic registry facade tool counts stay unchanged while the default server gains `objects_doctor` (67→68). Existing smoke assertions remain except the exact added-tool contract. No configuration/repair/cache creation is permitted by diagnosis.

Both lanes code on canonical `openai/gpt-6-luna#high` under the explicit user override; Sol retains the planned Stage 3 review gate. Write scopes do not overlap. Parent owns docs/state and final acceptance. Neither lane runs the full suite/build to dist, live doctor/data/model/OpenCode/browser/network operations or recursive delegation. Source repair and Tier B remain pending Stage 3 acceptance.

### Stage 3 Interrupted Lanes Resumed On User Request

The host reported both Stage 3B lanes canceled, and necessary retained-task checks subsequently reported terminal errors with no usable final evidence. The user then said “go on.” Parent inspected current worktree paths and partial `checks.ts`, `doctor-cli.ts` and `doctor-mcp.ts` through CodeGraph before resuming the exact same sessions. No partial file was removed or accepted from a completion claim, and no duplicate source writer was launched.

Retained checks session `ses_e877da82effeHugwfJVzgHAvH3` resumes its original probe/helper/test scope. Parent flagged nonregular-file admission/open blocking and incomplete source-read coverage for explicit reconciliation, plus the new-file LOC limit. Retained adapter session `ses_e877cbecbffeSqoFm27rtZiyDq` resumes its original CLI/MCP/server/package/test scope. Parent flagged the currently weaker MCP probe-state schema, broad numeric input bounds and mutable captured host paths for bounded correction with regressions. These are inspected partial artifacts, not final reviewed defects or accepted diagnosis behavior.

Both continuations preserve the user-selected Luna coding/Sol review policy and existing write boundaries; parent owns validation and the planned Stage 3 gate. The new launch handles are admission-1 and admission-2 in this resumed host context. No Stage 4 work, final full-suite claim, account/configuration change or unrelated remediation was authorized by the continuation.

### Stage 3B1 Focused Green; Parent Found Lost Blocking Severity

Checks lane delivered four scoped modules and its tests. Parent inspected their actual source via CodeGraph and ran `TMPDIR="$PWD/.tmp/current" bun test test/doctor-checks.test.ts test/doctor-core.test.ts`: **21 pass, 0 fail, 76 assertions**. The read paths now use nonblocking/no-follow opens, fixed safe diagnostic producers, bounded config/header reads, compile-time core source validation and materialization check mode. Cache/header and config semantic limits are explicit, not health certification. Adapter lane remains independent and pending.

An additional parent probe created two valid synthetic core project files with the same identity, then ran the actual requested source-validation probe/report. It observed two complete objects, one validation error and complete observation, but only `SOURCE_INVALID` severity warning and exit **0**. Strict diagnostic failure severity was lost even though content access correctly remained independent. Retained Luna checks session now owns a bounded correction plus failing-first real-fixture status regression: complete blocking findings must yield 2; incomplete observation still takes exit 3 precedence; unperformed cache integrity stays limited rather than healthy. No source schema/read gate/repair behavior is changed by that correction. Planned Stage 3 acceptance remains open.

### Diagnostic Severity Corrected; Adapter Test Discipline Being Reconciled

Parent inspected the returned source/materialization severity mapping and ran `TMPDIR="$PWD/.tmp/current" bun test test/doctor-checks.test.ts test/doctor-core.test.ts`: **23 pass, 0 fail, 87 assertions**. Known source validation errors now produce error findings; the complete duplicate-identity case exercises exit 2 while incomplete coverage retains exit 3 precedence. Materialization errors/drift carry error severity without inventing additional coverage; clean/check-only materialization remains conservatively limited. Worker reports the two real-fixture cases failed before correction; parent independently observed the original duplicate false-success probe and the corrected focused green, not that worker red command.

Adapter handoff was source-inspected: normal CLI routes doctor before config/framework startup; minimal recovery CLI uses only the core; `objects_doctor` snapshots host-selected paths and exposes bounded strict inputs and discriminated output summaries, without success-shaped structured content on failures. Parent did not accept the reported 20-test green as independent evidence. Inspection found both adapter fixtures used import.meta.dir-based repository scratch creation and the CLI child helper lacked a deadline. The same Luna adapter session now corrects only test isolation/owned child deadlines and cleanup that attempts both MCP resources. Production adapter contracts remain unchanged, full Stage 3 gate still pending, Stage 4 not started.

### Planned Stage 3 Gate Dispatched After Reconciliation

Parent inspected the final adapter test helpers: unique platform tmpdir/mkdtemp roots, canonical child cwd, clearable 10-second owned-child deadline with kill/reap/output settlement, and both MCP cleanup attempts with aggregate propagation. Parent ran the reconciled selection `TMPDIR="$PWD/.tmp/current" bun test test/doctor-cli.test.ts test/doctor-mcp.test.ts test/doctor-core.test.ts test/doctor-checks.test.ts test/recovery-cli.test.ts`: **35 pass, 0 fail, 154 assertions across five files**. Parent also ran `bun run typecheck` (exit 0) and scoped Biome over 19 Stage 3 source/test/package paths (no diagnostics or fixes). This is not the final full-project gate or fresh package build.

Planned Oracle Stage 3 session `ses_e86fb25c3ffeFIqa66WLCKQn1s` (admission-5) is read-only on canonical Sol xhigh, explicitly covering diagnosis no-write/privacy/confinement and report/bootstrap/adapter truthfulness. The selected protected security-review profile reflects the no-side-effect and safe-support-report claims, not a model fallback or authority to fix source. It receives parent evidence, actual artifact paths and the precise limited config/cache/materialization coverage; source implementation writers are terminal and reconciled. Public docs now describe current diagnosis commands/inputs, default 68-tool server, host-only paths and exit/coverage limits while keeping the safety gate pending.

**Next:** Reconcile the planned gate's terminal evidence. Do not start source repair/Tier B or mark AC3 complete until blocking findings are resolved. Final full suite/build/review remain scheduled after all approved stages.

### Planned Stage 3 Gate Failed; Bounded Correction Batch Assigned

Sol `ses_e86fb25c3ffeFIqa66WLCKQn1s` returned FAIL with four source-backed blockers, without running checks. Parent read the relevant current recovery continuation contract and materialization read helpers before assigning corrections. Prior 35 focused passes/typecheck/lint remain real evidence for their tested revision, not proof these omitted failures are covered.

1. Optional check loading occurs before the report runner; shared eager imports can discard root/inventory results when a selected optional dependency cannot load. Corrections isolate fixed per-probe imports and preserve a core report even if the builder is unavailable.
2. Existing materialization check output inspection admits per-entry work without cancellation and whole-file reads without size/total budgets. Merely setting check mode prevents writes, not unbounded reading. Correction must bound actual enumeration/read admission and cleanup, not abandon it under a Promise.race or rely only on racy preflight stats.
3. Doctor inventory discards the recovery directory continuation's revision. Corrections carry it into the next page's expectedRevision and retain limited coverage after mismatch; no atomic tree snapshot is claimed.
4. Materialization source traversal decodes native names lossily, so invalid native bytes can alias a genuinely replacement-character path and falsely certify complete validation. Corrections validate/preserve native bytes before traversing and surface unaddressable names as unobserved source coverage.

Retained Luna core session `ses_e87a9fc99ffeEmSgZIr5cLTIdw` owns only inventory revision plumbing/new regression; retained checks session `ses_e877da82effeHugwfJVzgHAvH3` owns lazy fixed checks, source traversal/native-name validation and bounded materialization inspection/new tests; retained adapter session `ses_e877cbecbffeSqoFm27rtZiyDq` owns adapter import-failure containment and real default-config/mixed-report regression oracles. All run canonical Luna high under the explicit coding policy, with disjoint paths, parent acceptance and retained Sol correction review. The shared read-bound/scan changes are necessary to the new doctor assurance, not authority for unrelated audit fixes. No Stage 4 work is dispatched.

The reviewer also found the malformed-default-config test ineffective because it wrote an unselected JSON file rather than the actual `.local/.structree/config.yaml` default layer. That oracle correction is included. Production diagnostic severity, host-only paths, no-write checks and conservative limited config/cache/materialization assurance were otherwise supported within the static review limits. Public docs must keep the gate unresolved until this batch is independently checked.

## 13. Lessons Learned

### Stage 4B maintenance policy explicitly approved; bounded implementation dispatched

Supporting Sol advisory `ses_e868749bcffeXfL2dPbsh22pnQ` accepts a trusted host-issued exclusive-maintenance callback as a deployment precondition, not proof that closing one runtime/source coordinator excludes other cache connections. It recommends offline/startup publication only, existing known-format dedicated targets, source manifest completeness, child-isolated native work, durable finite receipts, closed single-file candidates, old-cache retention, atomic replacement and guarded rollback; unknown maintenance/crash state remains blocked. Advice was read-only and is not implementation evidence.

**Material user decision:** Parent explained that the built-in cache combines text indexes and embeddings and asked whether the initial offline replacement may empty active embedding state while retaining the old cache. User selected **Allow Offline Rebuild (Recommended)**. This authorizes implementing guarded host-supervised offline publication with explicit semantic-cache downgrade opt-in; no actual project policy/config/target was enabled or rebuilt. Normal runtime/MCP publication stays blocked without the trusted maintenance capability.

Luna `ses_e867cb463ffe4yvKM1gFyA3Bc7` (admission-23, explicit user coding override `openai/gpt-6-luna#high`) owns only new `src/lib/cache-recovery/**`, `src/cache-recovery-worker.ts` and cache-recovery tests. It must preserve all parallel CLI/MCP/core files. Parent supplied fixed ownership/coverage/path/publication/receipt/cancellation requirements and current cache construction/embedding ownership evidence; no source lock is misrepresented as a cache lifetime fence. Candidate native work must be off the serving event loop, metadata/lexical only, no provider/model work, and current schema vector structures may be empty. Final core/artifact inspection, actual focused checks and planned whole Stage 4 Sol gate remain pending.

### Stage 4A2 core review criteria resolved; explicit adapters dispatched

The first retained correction attempt failed upstream with an HTML/non-model response before the two fixes appeared. Parent verified the terminal error and unchanged affected source, inspected a redacted runtime dashboard without changing settings, then made one bounded retry in the same Luna/provider/session. Admission-19 completed; no coding-model or account fallback occurred.

Parent inspected the actual `writer.ts` canonical coordination/sidecar lstat checks before dynamic import/open and `apply.ts` separation of source versus derived-backup paths. Existing symlink/nonregular targets fail closed; absent coordinator targets remain permitted for explicitly approved writes. The exact `.object-mcp-recovery` namespace and descendants cannot be source/draft/salvage targets. Derived backup paths are accepted only by their separate internal validation. Concurrent noncooperating replacement after preflight remains a documented limitation, not an OS sandbox promise.

Parent read the complete new 172-line coordinator/namespace regression file and ran six focused repair/byte files: **42 pass, zero failures, 129 assertions**. These meet the retained Sol core review's two exact criteria; parent closes the bounded concerns without inventing a new Sol PASS or final Stage 4 approval. Worker red/type/lint/checker results remain attributed. No live user source was touched.

Stage 4A3 independent writers: Luna CLI/package `ses_e8689000bffeiM6xkX1y1aPMwx` (admission-20) owns new repair CLI/helper/tests, narrow normal CLI routing and package wiring only. Luna MCP `ses_e868871eeffeU3cT18xquc6mSf` (admission-21) owns new repair MCP/schema/tests, library exports/default server registration and smoke count/presence only. Core/byte/public docs/progress remain outside their write scopes. Parent owns artifact validation and whole Stage 4 gate. New tools require explicit approved input, host-owned root, exact plans and no implicit reconciliation/cache work; the standalone disaster reader remains read-only.

Supporting Tier B architecture/concurrency advisory: Sol Oracle `ses_e868749bcffeXfL2dPbsh22pnQ` (admission-22), read-only, evaluates the smallest honest maintenance boundary before cache coding. The source coordinator does not cover constructor/embedding cache writes or already-open connections. A caller boolean cannot establish all-writer quiescence; unknown maintenance remains blocked. This advisory is not an extra implementation gate or permission to enable any real cache target. Persistent autorecovery remains unimplemented pending that bounded decision.

### Stage 4A2 protected core review — two blockers, retained correction lane

Sol Oracle `ses_e86997b9bffeCt9EPujJ3boIHO` returned **FAIL, core only**. The earlier approval/plan-alias/action-destination corrections and source backup/revision/rollback ownership are present, but (1) `writer.ts` opens the ordinary absolute coordination database without rejecting an observed pre-existing symlink/nonregular target, which can redirect native schema writes outside the root; (2) `.object-mcp-recovery` itself is not reserved, allowing a draft file to occupy the internal backup-directory namespace. Parent freshly inspected both paths and the native coordinator constructor; no speculative race or OS sandbox is required for these cases.

Retained Luna `ses_e86b52488ffeEgOZ9mlA9o5c3L` resumed as admission-18 under the user coding override, narrowly owning new repair core/tests only. Required fixes are a fail-closed observed coordinator target check before native opening, preserving the ordinary shared protocol/path and no deletion/replacement, plus exact recovery-namespace reservation before writer initialization. Synthetic both-driver external-database symlink and bare-directory draft regressions are required. Concurrent noncooperating replacement remains a stated limitation. No CLI/MCP writes or Tier B jobs are exposed while this core gate is unresolved.

### Stage 4A2 corrected core — parent checks and protected review dispatched

Parent inspected the current `prepareRepairCall`, canonical action tuple, public session admission, planning signals and writer dynamic import through CodeGraph, then read all nine new boundary regressions. False approval is now rejected at call entry before coordinator initialization; destination mutation cannot redirect an admitted call, and a pre-call tampered salvage destination invalidates the unchanged action ID. Both rollback entry cases and the fixed source/signal snapshots are covered. Action IDs are not signatures and cannot substitute for explicit caller approval.

Parent independently ran `TMPDIR="$PWD/.tmp/current" bun test test/source-repair-core.test.ts test/source-repair-boundaries.test.ts test/source-repair-plan-only.test.ts test/source-repair-edits.test.ts test/source-byte-write.test.ts`: **35 pass, zero failures, 107 assertions across five files**. Worker red history/typecheck/lint/checker results remain worker-attributed. The isolated import-failure fixture launches Bun, not Node, and does not move real dependencies. No actual user source repair or persistent cache job occurred.

Protected intermediate source-repair review: Oracle `ses_e86997b9bffeCt9EPujJ3boIHO` (admission-17), canonical `openai/gpt-6.1-sol#xhigh`, quality-fast security-review-threat-analysis, read-only with the user review override. Scope is the repair core, byte-publication foundation, relevant coordinator consumers and focused tests, not missing future adapters/Tier B. Parent retains acceptance. Do not expose write tools while that boundary review is unresolved. Stage 4 and final project validation remain pending.

### Stage 4 repair-core handoff rejected pending approval binding

The Luna core handoff supplied 25 focused passing tests but is not accepted. Parent inspected the actual new plan/validation/session/writer implementations and test file. An independent synthetic Bun probe demonstrated that `apply(plan, approval)` admitted `approved:false` at call time and later committed after the caller mutated the flag before the queued callback. A second probe changed a salvage destination without changing the action ID and committed the altered destination. Both source writes were confined to owned temporary fixtures and cleaned; no user source was involved.

Returned one bounded batch to retained Luna `ses_e86b52488ffeEgOZ9mlA9o5c3L`: validate/snapshot approval, plan and signal before queueing; bind salvage destination and other publication-relevant fields to the stable action ID; keep SQLite loading lazy for plan-only access; thread session cancellation into planning reads. Require meaningful regressions before exposing adapters. Core/source repair and the whole Stage 4 gate remain pending. No cache-recovery implementation or live repair is running.

### Stage 4A foundations checked; guarded repair consumer dispatched

Parent inspected the new `ConfinedFilesystem.readBytes/stageBytes/writeBytes`, existing-root-only writable option and `OwnedStage` byte snapshot/payload handling through CodeGraph, plus both new test files and the pure edits module. Parent ran the four selected byte-write/read-only/vault/pure-edit test files: 46 passed, zero failed, 219 assertions. The pure edit file independently passed 7 tests with 40 assertions. These results establish bounded low-level byte operations and pure transforms, not approved repair publication or the whole Stage 4 gate. Default string UTF-8 behavior remains strict; bytes are copied before asynchronous setup; write bounds remain explicit.

Luna `ses_e86b52488ffeEgOZ9mlA9o5c3L` owns only new source-repair library helpers and focused core tests for the next consumer. Its brief requires inert validated plans, existing-root authority, lazy ordinary SQLite writer coordination, explicit approval, byte-exact exclusive backup before replacement, revision/idempotence checks, draft/salvage and guarded replacement rollback. No CLI/MCP/cache policy or actual live repair is dispatched. Parent retains adapter/design reconciliation and the planned Sol Stage 4 gate.

### Stage 3 remaining bounded concerns resolved; Stage 4 admitted

The retained Sol review closed three original findings and specified two remaining P2 acceptance cases. Parent inspected the actual shared-entry admission check before every nested/root visit and the fixed non-regular Markdown diagnostic before any open, plus their real mixed-depth and Unix-socket regressions. Parent repeated the affected 11-file doctor/materialization selection after these changes: 63 passed, zero failed, 270 assertions; typecheck passed. These directly establish the reviewer's remaining acceptance criteria without changing the reviewed design. Stage 3 is accepted at this scoped gate; no claim of a new Sol PASS or a final whole-project gate is made. Stage 4 may now begin, preserving the outstanding final full validation/review requirement.

**Stage 4 bounded source-operation design:** Add explicit raw-byte replacement/patch and draft planning, guarded apply and checksum-checked rollback/salvage, not default typed-update relaxation or YAML reserialization. The first source-write unit exposes exact bounded byte I/O in the existing confined writer and a noncreating existing-root option while preserving default behavior. Subsequent explicit repair reuses the ordinary `.object-mcp-lock.sqlite` coordination path; if unavailable, return blocked rather than bypass it. Plans/reads remain non-mutating; apply requires explicit approval and a byte-exact, exclusive backup before overwrite. A declared maximum write size remains an honest admission limit, distinct from the paged disaster-reader's ability to recover large content. No actual source/cache repair is performed merely by implementing these APIs.

### Stage 3 consolidated correction evidence

**Retained Sol gate disposition:** The reviewer closed optional-load isolation, inter-page revision propagation and native-name aliasing. It retained two bounded P2 cases: nested output traversal uses a stale per-directory allowance and can exceed the global entry cap after recursion; the source traversal rewrite silently skips non-regular Markdown entries, potentially claiming complete coverage of an unread source-shaped path. Both were returned together to the same Luna checks writer, `ses_e877da82effeHugwfJVzgHAvH3`, with failing-first mixed-depth and special-file regressions required. The earlier 61-pass selection does not cover these cases. Stage 3 acceptance remains pending; no Stage 4 work was dispatched.

All three retained correction writers are terminal. Parent read the actual lazy fixed-probe imports, bounded output loop and read helpers, native-byte source filename decoding, Bun-only isolated-chunk test, and inventory continuation revision regression. The streamed-branch fallthrough was corrected and the Node subprocess test replaced before acceptance. Parent ran `TMPDIR="$PWD/.tmp/current" bun test test/doctor-core.test.ts test/doctor-inventory-revision.test.ts test/doctor-checks.test.ts test/doctor-boundaries.test.ts test/doctor-cli.test.ts test/doctor-mcp.test.ts test/recovery-cli.test.ts test/materialization-inspection.test.ts test/materialization-cancellation.test.ts test/materialization-publication.test.ts test/materialization-review.test.ts`: 61 passed, zero failed, 261 assertions across 11 files. Parent `bun run typecheck` also passed. These are scoped checks, not the final full-project gate.

Public documentation now states the actual output inspection limits, per-directory revision checks, lazy failure isolation and remaining cooperative-call/snapshot limits. Whole Stage 3 remains pending the retained Sol re-review; Stage 4 has not begun.

### Stage 3 budget correction remains pending

The checks writer returned a 44-test focused passing claim for lazy probe imports, native filename decoding and bounded materialization inspection. Parent read the actual current implementations through CodeGraph and found a remaining control-flow defect in `materialization/output.ts`: the streamed budget branch closed its directory and then fell through into the legacy `fs.readdir` path, duplicating inventory and admitting unbounded enumeration. The supplied tests therefore do not yet establish the required budget boundary. Continued the same Luna session `ses_e877da82effeHugwfJVzgHAvH3` for a bounded fix and failing-first regression; no new source writer or scope expansion. Whole Stage 3 remains unaccepted, and Stage 4 has not begun.

**Subsequent verification:** Parent inspected the actual nested-output regression and the corrected return after streamed inspection, then ran the four affected materialization test files with Bun: 20 passed, zero failed, 63 assertions. This establishes the selected materialization cases only, not the whole doctor gate. The writer's new optional-module isolation test launched Node, contrary to the user runtime constraint; parent did not execute that test and returned it to the same Luna session for a Bun-only isolated-build/subprocess replacement. The reported 45-test worker result includes that nonconforming test and is not adopted as the final required gate. Inventory revision correction remains in its separate retained core lane.

Record reusable findings at completion, or state that none were found.

### Stage 4 continuation: bounded immutable inspection before cache orchestration

The cache writer returned a no-edit blocker on the original broad controller/worker/publication unit. Parent retained the same session and all safety conditions, then narrowed admission-25 to new immutable inspection code and focused tests only. `ses_e867cb463ffe4yvKM1gFyA3Bc7` now owns `src/lib/cache-recovery/inspect.ts` and small new inspection helpers/tests; no controller, worker, publication or adapter implementation is accepted yet.

Parent verified Bun's installed immutable read-only URI path against owned current-format caches: `mode=ro`, `immutable=1`, `SQLITE_OPEN_READONLY | SQLITE_OPEN_URI`. A fixture merely closed while schema remained in WAL exposed no current ownership/schema through immutable inspection; this is not evidence that the cache is safely standalone. A second controlled fixture explicitly checkpointed, switched to DELETE journal mode and closed, leaving only the main file. Its immutable view reported application ID 1330463568, user version 3 and eleven tables, matching header bytes, with unchanged full file bytes and directory inventory. These probes establish an inspection affordance for closed self-contained files only, not complete Tier B safety or an actual project rebuild.

The isolated inspection unit must reject residual sidecars, unsafe paths/aliases, nonregular or multiply linked files, unknown ownership/version, missing targets and excessive byte budgets before native inspection. It must use bounded hashing and fixed safe outcomes. Native work will require the later owned worker/offline-maintenance boundary; no serving-loop isolation or persistent autorecovery is claimed from this unit alone.

CLI and MCP repair adapters remain under their existing disjoint correction sessions for cancellation, cleanup/reporting and host-policy propagation. No write-tool acceptance is inferred from their first handoffs. Wait for completion hooks, inspect actual artifacts, run affected checks, and reconcile the protected Stage 4 gate before final validation.

### Stage 4 CLI lifecycle correction inspected and exercised

Retained Luna CLI session `ses_e8689000bffeiM6xkX1y1aPMwx` delivered the cancellation/cleanup correction. Parent read the actual CLI, bounded input reader and new isolated Bun lifecycle tests through CodeGraph. All command paths install cancellation before stdin; abort destroys the active input stream, acquired sessions are closed to cancel planning/work, and cleanup is awaited before emitting one response. Cleanup failure selects nonzero status while retaining a known committed result or prior safe outcome rather than printing a second response after success.

Parent ran `TMPDIR="$PWD/.tmp/current" bun test test/source-repair-cli.test.ts test/source-repair-cli-lifecycle.test.ts test/cli.test.ts test/recovery-cli.test.ts`: **27 passed, zero failed, 294 assertions across four files**. This includes held-open stdin SIGTERM for plan/apply and an isolated mocked cleanup failure. Assertion count differs from the worker's reported 292; parent execution is the recorded result. No whole-suite/build or real user repair was performed. Request cancellation is cooperative; this does not promise interruption of an arbitrary blocked OS/native call or crash-proof completion against process termination.

The bounded CLI concerns are resolved for subsequent protected Stage 4 review. MCP cancellation/policy propagation and the new immutable cache inspection unit still require their own completion/artifact reconciliation; the overall stage remains incomplete.

### Stage 4 MCP cancellation and host policy reconciled

Retained Luna MCP session `ses_e868871eeffeU3cT18xquc6mSf` delivered the request-lifetime/policy correction. Parent inspected the actual adapter, default materialization-server wiring and both MCP test files through CodeGraph. The adapter checks already-aborted signals before opening; cancellation during opening waits for the acquired session then closes it; cancellation during work closes the session and awaits actual work plus close. Default server registration now propagates configured driver, confinement, lock timeout and the bounded file-size limit. Tool inputs still cannot override host roots/options. Root snapshot tests now apply against the captured root and verify the alternate source stays unchanged.

Parent executed the intended repair MCP/doctor MCP/core/existing MCP selection: the first command selected **43 passing tests, zero failures, 400 assertions across five existing files**; two misspelled test paths did not select files. Parent then used the actual boundary/coordinator-safety paths and executed those **16 tests, zero failures, 37 assertions across two files**. Together these are **59 distinct passing tests and 437 assertions**, not a fabricated seven-file result from the first invocation. No new full-suite/build/host test was run. The cancellation regression uses actual SDK cancellation and a held real source-read seam; it proves owned draining, not interruption of arbitrary kernel calls.

Bounded CLI/MCP adapter corrections are now supported for the eventual protected Stage 4 review. Persistent cache inspection/orchestration/publication and final overall acceptance remain pending. No user source, live cache or project runtime configuration was changed by these checks.

### Stage 4 inspection correction and parallel source-coverage prerequisite

Inspection writer delivered the three-file unit but parent source inspection found suppressed file-close failure could leave an accepted result, a fixture rooted directly at cwd/.tmp rather than platform tmpdir, and missing pre-native header admission from the original brief. Parent did not accept or run that fixture unchanged. Retained Luna `ses_e867cb463ffe4yvKM1gFyA3Bc7` (admission-27) owns the same inspection files/tests for a bounded correction: safe blocked cleanup outcomes, SQLite signature/application/version checks from already streamed bytes before native inspection, actual boundary narrowing and compliant fixture/cleanup tests. It still implements no controller or publication.

A separate independent Luna unit `ses_e86612263ffe7kj75CRLebK2NI` (admission-28, canonical user-pinned Luna high) owns only new cache-recovery source-coverage helpers and focused tests. It must gather fully read bounded source documents plus a sorted checksum-bound manifest; directory revisions, hidden/unsupported/unknown sources, duplicate identities, unreadable bytes and resource exhaustion cannot be silently omitted. Semantic partials remain eligible when bytes are fully observed. No native cache operations, repair/publication, existing-file edits or overlap with inspection ownership are authorized in this lane.

Parent will independently inspect/run both units, then reconcile their contracts into the later offline worker/maintenance/publication design. Neither completed inspector tests nor a complete source snapshot alone proves writer quiescence or permits actual cache replacement.

### Stage 4 immutable inspection prerequisite verified

Retained Luna inspection correction completed. Parent inspected the actual source through CodeGraph: the bounded streamed bytes now establish a complete SQLite signature/header, application ID and schema version before native admission; native schema/integrity/FTS checks remain immutable/read-only. Boundary casts were replaced by narrowing. File-close failure cannot leave an accepted outcome, and early-return cleanup errors are sanitized. Tests now use platform tmpdir/unique mkdtemp and close fixture databases in finally.

Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/cache-recovery-inspect.test.ts`: **12 passed, zero failed, 51 assertions**. They cover checkpointed closed current caches from both drivers, unchanged bytes/inventory, residual sidecars, unsafe/unknown/oversized/missing targets, cancellation, pre-native header admission and cleanup-failure outcomes. The worker's initial red involved missing test seams and intermediate fixture mistakes, so this record does not characterize every case as independently observed behavioral red-green proof. Worker-owned targeted type/lint checks passed; its full typecheck was blocked by the independently in-progress source-coverage unit's missing module at that moment, not silently counted as green.

The inspector is accepted as a bounded prerequisite for later integration, not as a maintenance fence, serving-loop-safe native execution or complete recovery job. The production controller must run synchronous native inspection in its supervised worker and enforce all offline ownership/publication rules. Source coverage, candidate construction, bounded receipts and actual guarded publication remain pending.

### Stage 4 source-coverage first handoff remains unaccepted

Parent read all three new collection modules and the complete test file through CodeGraph/narrow reads. Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/cache-recovery-sources.test.ts`: **8 passed, zero failed, 32 assertions**. The implementation carries expected file/directory revisions and blocks observed omissions, but the explicitly requested revision-change, native unsupported-filename and unreadable-I/O tests were absent. The collector also rereads caller-owned root/definitions after its first await, unlike the accepted consistent reader/writer snapshot policy.

Same retained Luna collection session `ses_e86612263ffe7kj75CRLebK2NI` now owns a bounded follow-up: immutable call-entry option/definition snapshots, clearable cooperative deadline ownership, real multipage directory/file mutation controls, unsupported native-name collision and unreadable-file tests, BOM/case/colon/hash and lowered file-cap coverage. No existing production files, inspection helpers, adapters or publication scope were added. New coverage that passes immediately must be labeled coverage, not fabricated red-green evidence. Parent will inspect/run the actual follow-up before the cache controller can rely on a complete-source assertion.

The updated delegation selector was reloaded after its catalog change; the user's explicit Luna-for-coding/Sol-for-review policy remains the controlling model choice. No Terra/Astra/provider fallback or account change was made.

### Stage 4 complete-source prerequisite accepted; controller implementation dispatched

Parent inspected the revised collection modules and snapshot/revision/safety tests. Call-entry root, limits, signal and copied definitions/relations are shared consistently across parsing and path classification; caller objects remain mutable. Directory and file pages carry expected revisions. The cooperative deadline timer is cleared after root closure. Native invalid filename bytes cannot alias a valid replacement-character path; fully observed Markdown inside a registered hidden directory is included, while hidden Markdown basenames and the recovery namespace are blocked by the conservative policy.

Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/cache-recovery-sources.test.ts test/cache-recovery-sources-snapshot.test.ts test/cache-recovery-sources-revisions.test.ts test/cache-recovery-sources-safety.test.ts`: **19 passed, zero failed, 74 assertions across four files**. These cover real between-page directory/file changes with stable controls, option aliases, exact BOM/case/colon/Unicode/hash behavior, duplicate qualification, unsupported native names, supplied read-failure outcomes, Unix-socket rejection, byte/count/depth caps and cancellation. Injected read-failure coverage is not a claim that the kernel spontaneously denied a fixture. The observed snapshot is not an atomic filesystem transaction; the later maintenance fence and prepublication re-enumeration remain mandatory.

Retained Luna cache session `ses_e867cb463ffe4yvKM1gFyA3Bc7` now owns the new controller/worker/protocol/candidate/publication/receipt slice (admission-3 after host queue numbering reset), with inspection integration if narrowly necessary. It may not edit source-coverage helpers or other Stage 4 adapters/core. Parent supplied fixed host-exclusive maintenance, opt-in semantic reset, immutable target admission, complete-source fingerprint, kill-and-reap worker, bounded durable receipt, old-backup, single-rename publication and guarded rollback requirements. No normal runtime or actual cache policy is activated. No actual user repair/rebuild, full suite, build or final Stage 4 acceptance is claimed.

### Stage 4 package wiring checked without enabling recovery

Luna fixer `ses_e8646e70effewlKjC449iO1cIO` completed the disjoint package-only wiring. Parent inspected the full current manifest diff and used Bun to compare it against parsed HEAD plus the complete authorized Stage 1–4 changes: recovery/source-repair/cache-recovery source exports; recover/repair/doctor scripts; and CLI/recovery/repair/cache-worker Bun build entries. All other parsed manifest values remain equal, including dependencies and build:model. The new worker has no automatic runtime script or target/policy activation. Actual worker implementation/build acceptance remains pending; no placeholder or unperformed build is counted as working behavior.

### User model change: Terra medium coding continuation

User directed “use 6.1 terra medium for coding” and then “go on, use 6.1 terra medium for coding”. This supersedes the earlier Luna coding pin for subsequent work; Sol remains the independent review route. Canonical resolution is `openai/gpt-6.1-terra#medium`, with an explicit user override of the usual complex-implementation route, not a claim of equivalent safety or measured savings.

The previous cache-controller admission was cancelled by the host after the model-change message. Parent inspected status and file inventory, preserved all partial controller/protocol/worker/publication/receipt/test artifacts, and continued the exact retained developer-backend session `ses_e867cb463ffe4yvKM1gFyA3Bc7` under Terra medium (new admission-2). No duplicate writer or rollback/reset was launched. The same bounded scope and every offline-maintenance/source/publication safeguard remain required. Prior partial files are unaccepted; actual focused verification and protected Sol review remain pending. No provider/account/billing/runtime policy change, actual cache job, full suite or build was performed for this model handoff.

### Stage 4 controller delivery inspected; protected gate dispatched

The retained coding session returned at a safe boundary under the requested Terra-medium continuation. Parent inspected current controller, maintenance protocol, options/outcomes, job/candidate/publication orchestration, immutable target checks, receipts, worker construction and the real fixture/worker tests through CodeGraph. Delivery remains an implementation claim until the protected review and final gates reconcile it.

Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/cache-recovery*.test.ts`: **59 passed, zero failed, 235 assertions across 14 files**. This is the actual combined current cache selection, not an extrapolation from worker-reported earlier subsets. It covers the new inspection/source prerequisites and controller/worker/publication/receipt/admission/fault paths; it is not a whole-project pass or an actual project-cache operation.

Planned Stage 4 Oracle gate: `ses_e85a236ecffeo3excjrocuxHam`, admission-3, `openai/gpt-6.1-sol#xhigh`, read-only protected review. Its scope includes explicit source repair/byte writes/CLI/MCP approval and cancellation plus offline cache ownership, host maintenance preconditions, source coverage, native worker deadlines/draining, bounded durable receipts, candidate verification, retained backups, atomic publication and rollback. Parent retains final runtime QA, full check/build and acceptance. No actual target has been activated or rebuilt; no source/config/dependency/permission/git changes were made by these validation checks.

### Planned Stage 4 gate failed: two bounded authority corrections

Sol Oracle `ses_e85a236ecffeo3excjrocuxHam` returned FAIL with two confirmed source-backed blockers, without executing project code. P1: source-repair coordinator preflight rejects symlinks/nonregular files but permits multiply linked regular coordinator/sidecar files; native writable initialization can modify an external aliased database. P2: cache-controller options retain relative paths after coalescing/maintenance keys resolve them, so a working-directory change during asynchronous maintenance admission can redirect later source/cache operations to a different tree.

Parent independently inspected `source-repair/writer.ts` and `cache-recovery/controller-types.ts` through CodeGraph and confirmed the missing link-count guard and retained relative options. Parent did not call the existing passing tests proof against these untested cases. Scope/authority remains unchanged: no permissions policy change, lock bypass, global filesystem race guarantee or actual user-cache operation.

Two disjoint retained Terra-medium correction lanes dispatched: source-repair core `ses_e86b52488ffeEgOZ9mlA9o5c3L` (admission-4) owns only writer guard plus coordinator-safety tests; cache session `ses_e867cb463ffe4yvKM1gFyA3Bc7` (admission-5) owns synchronous absolute path snapshotting plus isolated child/CWD-change tests. Both must demonstrate failing-first real fixtures then green, preserve unrelated work and run focused checks only. Parent will inspect/reproduce the exact protected criteria; final project gate/build and Stage 4 acceptance remain unresolved. Sol otherwise supported the inspected approval, backup, cancellation, worker, receipt and publication protections under their documented trusted-host preconditions and physical limits.

### Stage 4 P1 hard-linked coordinator correction verified

Retained Terra-medium repair session delivered only the writer guard and a new hardlink regression file. Parent inspected the actual guard (`nlink !== 1` for coordinator main/journal/WAL/SHM before the dynamic native import) and the real both-driver fixtures, including whole external-database byte comparison, unchanged source and single-link positive controls.

Parent executed `TMPDIR="$PWD/.tmp/current" bun test test/source-repair-coordinator-safety-hardlinks.test.ts test/source-repair-coordinator-safety.test.ts test/source-repair-boundaries.test.ts`: **26 passed, zero failed, 65 assertions across three files**. The worker separately reports the new regression first produced eight hardlink failures before correction; parent does not claim independent execution of that earlier red. This meets the protected P1 finding's narrow acceptance criteria without adding permissions, unlinking aliases or claiming protection against arbitrary subsequent noncooperating filesystem replacement. The P2 held-maintenance path-authority correction remains pending; overall Stage 4/final acceptance is not complete.

### Stage 4 P2 path snapshot verified; final gate exposes library-boundary regression

Parent inspected `copyOptions` and both isolated CWD/snapshot regression files. One synchronous construction-time cwd now resolves cache/source/worker/SQLite and optional native-library paths into owned absolute strings; relativeTarget remains relative and confined. Parent ran the exact path/controller/admission/maintenance selection: **15 passed, zero failed, 59 assertions across four files**. These prove the alternate tree stays unchanged after held maintenance and caller mutation; native-library controls prove path capture, not alternate-library loading. Together with the preceding hardlink correction, the two protected findings' exact acceptance criteria are directly resolved by parent evidence. This is not a fabricated new Sol PASS or a claim against arbitrary filesystem races.

Parent then executed the final configured project gate with real-model/policy/CLI overrides unset. **Biome checked 298 files with no fixes/diagnostics, typecheck passed, and Bun ran 880 tests across 106 files: 877 passed, two optional skips, one failed, 5,426 assertions.** The failure is the existing reusable-library dependency boundary: resilient-runtime imports the application framework wrapper, doctor source/materialization checks import application core registry, and cache worker/verification helpers import application core registry. Source smoke did not run because the check chain stopped at tests. No fresh build was run yet. Do not count these results as a passing full gate.

Parent read the actual five source paths and boundary test through CodeGraph, retained the oracle unchanged, and dispatched one Terra-medium integration lane `ses_e858d4058ffef0ZdmE5vxvthIX` (admission-6). It must restore dependency direction by using the library framework and trusted application-level definition injection, preserving lazy optional diagnosis isolation, fixed worker profile, no-write/cancellation and publication contracts. It may not weaken/allowlist the existing boundary test or move/copy the entire application registry/schema tree into the library. Final acceptance remains pending correction, focused evidence/review and final gate/build/smoke.

### 20261027 — Retained Terra boundary correction resumed after resource failure

The library-boundary coding admission terminated with a rate-limit error after leaving partial files. User repeated “go on, use 6.1 terra medium for coding”. Parent checked the current dashboard without changing settings; it now reports an eligible configured account. This is a changed availability observation, not proof of Terra quota or authorization to enable paid credits. Parent resolved the same canonical `openai/gpt-6.1-terra#medium` and made one bounded retry in the exact retained session `ses_e858d4058ffef0ZdmE5vxvthIX` (admission-1). No fallback provider/model, account enable/switch, credit setting or billing configuration was changed.

Fresh CodeGraph reads confirm partial edits (library framework import and explicit doctor-definition input), but parent has not accepted them or inferred a passing gate. The retained writer must complete caller injection and fixed application worker composition, preserve optional-failure isolation and all source/cache safeguards, and run focused architecture/behavior checks without weakening `test/library-boundary.test.ts`. Full check/build/smoke and bounded review remain pending. Recurrent resource failure must be surfaced rather than bypassed through chargeable continuation.

### Final boundary integration delivered; relocated worker fixture correction pending

Terra retained session delivered trusted definition injection across doctor and cache worker composition; no library-boundary oracle change, schema duplication or registry relocation. Parent inspected actual application worker, library worker, doctor factory and CLI/MCP forwarding through CodeGraph. Schema-dependent operations block on missing/empty definitions; inspect/checkpoint do not request the application registry. Runtime uses the library framework with its already explicit definitions.

Parent ran the full configured check again because these production inputs changed. **Biome 300 files clean, typecheck passed; 881 tests passed, two optional skips, one failed, 5,462 assertions across 108 files.** The prior library-boundary failure is resolved. Remaining failure is the relative-worker CWD regression fixture: it relocates worker library imports but does not relocate the newly application-owned registry import, so its trusted fixture worker fails module resolution. Smoke did not run after the failed test chain; no passing whole-project gate or fresh build is claimed.

Same Terra session `ses_e858d4058ffef0ZdmE5vxvthIX` (admission-2) now owns only the precise relocated-fixture import mapping, preserving target/fence/backup/alternate-tree assertions. Sol code-reviewer `ses_e851de16cffen6gD9vSdAsmeSw` (admission-3, high) independently reviews the bounded production definition-injection correction read-only. Parent retains runtime verification and final gate/build/smoke. No provider/account/credit settings or actual user source/cache were changed.

### Final test suite and build pass; smoke fixture requires existing source root

After the fixture-only registry import mapping was corrected, parent executed the configured gate: **Biome checked 300 files clean, typecheck passed, 882 tests passed, two optional ONNX skips, zero failures, 5,456 assertions across 108 files.** Source smoke then failed before initialization because the owned fixture's configured `objects` directory did not exist. The accepted source-first serve intentionally opens an existing source root; tests already cover that non-scaffolding contract. This is not permission to restore implicit creation in production.

Parent independently ran `bun run build`: exit 0, 137 modules bundled into CLI/recovery/repair/cache-worker entries; pure model JS and declaration build passed. The later change is test-fixture-only, so production build evidence remains valid unless its relevant inputs change.

Terra fixer `ses_e851b5070ffeqM2f9WOiSiy9BW` (admission-4) owns only a surgical synthetic-root mkdir in the existing Python smoke harness plus focused source/bundle smoke execution. Tool count/assertions/timeout and production contracts must remain unchanged. Parent will inspect and rerun the affected smokes; no full-suite repetition is needed solely for this harness-only correction. Bounded Sol definition-injection review remains pending. No actual OpenCode host or user data/cache operation was run.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
