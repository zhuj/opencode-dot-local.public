---
id: PG-20261117-0645-tasks-subsystem-review-e7f56ce7-f3aa-4ae6-b59e-a1c5a684b37b
title: "Evidence-backed review of the tasks-subsystem branch"
stub: tasks-subsystem-review
created: 2026-11-17T06:45:44.665Z
updated: 2026-11-17T08:38:22.149Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Evidence-backed review of the tasks-subsystem branch

> **One-liner:** Evidence-backed audit of the tasks-subsystem branch with proposal-level improvement recommendations; no fixes are implemented.

## 1. Overview

**Problem / Motivation:**

The user asked for an evidence-backed project review of "the changes" with improvement proposals, using the six-step review command. The pending, unmerged body of change in this repository is the branch `feat/tasks-subsystem` (commit `d694d6f23c49761510b596cc505f2d749e25e9ef`, one commit ahead of `main` `32f75a97171eb274a05dabd223afa91ec88e9755`). The audit covers it and proposes improvements; it does not implement fixes, delete code, commit or push.

**Approach:**

Define scope and baseline; audit in parallel read-only lanes (source correctness; tests/contracts/export surface; docs/skills/claims) plus parent verification of cited evidence; run safe static checks; explore options proposal-level only; prioritize; save the action plan and record; report.

**Expected Outcome:**

A saved review/action-plan record with stable finding IDs, evidence, priorities, option comparisons and a recommended order, plus an in-chat report; no repository source changes; memory updated only for durable findings.

## 2. Context & Background

- Baseline for "the changes": `git diff main...feat/tasks-subsystem` — 56 files, +6834/-57 (one commit, `d694d6f`, branch `feat/tasks-subsystem`).
- Untracked `improvements.md` (repo root) is a tool-exercise review from 2026-11-11 by the user's earlier session; included as context because its improvement priorities overlap this review's subject (the same MCP server this branch extends).
- Prior reviews exist: `docs/review-2026-11-10.md` (Nov 2026 review, findings implemented), `docs/tool-exercise-review-2026-11-11.md` (tool exercise, improvement priorities), and structured work items `work-114b4dee` (review) and `work-2f79e647` (remediations). The structree vault was filled/synced for this branch on 2026-11-17 (`.local/.progress/2026-11-17-0635-tasks-subsystem-structree-fill.md`).
- The connected dot-local MCP server predates the branch (15 registered types, no `tasks_*` tools); all branch behavior claims in this review rest on static source inspection and tests read by the lanes, not on live task tooling.

## 3. Goals & Objectives

- [ ] Audit the branch change set for defects, missing functionality, security/privacy, performance, test and documentation adequacy.
- [ ] Record findings with stable IDs, evidence, impact and confidence; separate confirmed defects from hypotheses and optional improvements.
- [ ] Propose proposal-level options per issue with a recommendation; no implementation.
- [ ] Prioritize findings and state a recommended order and approval gates.
- [ ] Save the review/action plan and refresh index/progress; promote durable findings to memory only if any.

## 4. Acceptance Criteria

- [ ] AC1: Scope, baseline, exclusions, coverage and assumptions recorded (this section).
- [ ] AC2: Findings recorded with IDs, locations, expected vs actual, evidence, impact, confidence; confirmed vs hypothesis distinguished.
- [ ] AC3: Safe checks executed and recorded (commands, results, checks not run stated).
- [ ] AC4: Each issue has 1-3 viable options with a recommendation (or an explicit single-option/deferral rationale).
- [ ] AC5: Action plan and recommended order saved; remediation items remain unchecked pending user approval.
- [ ] AC6: In-chat final report matches the saved Report section; memory touched only for durable, evidence-backed findings (or a statement that none qualified).

## 5. Scope

**In scope:**

- The full diff `main...feat/tasks-subsystem` (read as baseline): `src/subsystems/tasks/**`, `src/subsystems/workflows/{mutations,readiness,plans,workflow-capabilities,workflow-profiles}.ts`, `src/subsystems/progress/schemas.ts`, `src/subsystems/index.ts`, `src/framework.ts`, `src/index.ts`, `src/schemas/index.ts`, `src/lib/__tests__/**` edits, `examples/sample-data.ts`, `scripts/smoke-stdio.py`, `README.md`, `docs/tasks-subsystem.md`, `.opencode/skills/task-management/**` and `.opencode/skills/{dot-local,progress-tracking,checklist-conventions}/**`, all `__tests__` in the diff.
- Untracked `improvements.md` (context only; not a code review target).
- The current working tree at `d694d6f` + untracked `improvements.md`.

**Out of scope (with reasons):**

- Dependencies, `node_modules`, lockfiles, `dist/`, build artifacts, generated code — generated/vendored by default.
- `.local/` vault/memory/progress contents — local state, not repository content; the 2026-11-17 fill is prior work and is context, not a review target.
- Historical docs (`docs/review-2026-11-10.md`, `docs/tool-exercise-review-2026-11-11.md`, `docs/large-graph-*`, `docs/visual-editor.md`) — reference context.
- Live MCP server reload, model downloads, network access, real OpenCode/browser tests, production systems — excluded by the command's constraints and repo rules.
- Implementing any finding — the command forbids it; remediation needs separate user approval.

**Constraints:** Review depth proportionate to a 6.8k-line single commit; findings must cite source (path:line); speculative items labeled HYPOTHESIS; no destructive operations; no commits/pushes; no source edits. Safe local checks run (`bun test` for tasks scope, `bun run typecheck`) and recorded.

**Coverage tracking** (reviewed / partially reviewed / not reviewed / not applicable): recorded per area in the Progress Log and Report.

## 6. Plan & Phases

1. Record scope (this edit) and launch read-only audit lanes. 2. Audit + safe checks; verify cited evidence directly. 3. Options (proposal-level). 4. Prioritize. 5. Save/report. 6. Present final report.

## 7. Detailed Checklist

- [ ] Scope and coverage recorded.
- [ ] Lane findings verified; safe checks recorded.
- [ ] Findings prioritized with option comparisons.
- [ ] Action plan saved; memory decision recorded.
- [ ] Final report.

## 8. Blockers & Risks

No blockers yet. Risks: lanes run free-tier models — their findings must be verified against source before inclusion; connected MCP server predates the branch — no live `tasks_*` evidence; test execution depends on the host (prior note: coverage config and Unix-socket fixtures depend on host permits).

## 9. Decisions Log

- "The changes" interpreted as the branch change set `main...feat/tasks-subsystem` (committed `d694d6f`, one commit) plus untracked `improvements.md` as context. The structree-fill/PG changes from 2026-11-17 are prior completed work, not review targets; they are noted as context only.
- Audit executed by three read-only background lanes (lane A: source correctness via Inkling 2 Small; lane B: tests/contracts/export via Particle-1; lane C: docs/claims via ERNIE 5.5) under the session's free-model routing policy, plus parent verification of cited lines.
- Review artifact is the default file-progress store (`.local/.progress/2026-11-17-0645-tasks-subsystem-review.md`), matching the prior review records convention.

## 10. Environment & Setup

Linux, repository root `/home/projector/.opencode.projects/opencode-dot-local.git`, Bun toolchain. No network, no model downloads, no servers restarted. Commands used and not run are logged in the Progress Log.

## 11. Progress Log

### 2026-11-17T06:45:44.665Z — Started

**Done:** Created progress file. Branch `feat/tasks-subsystem` (`d694d6f`) selected as "the changes"; untracked `improvements.md` included as context.

**Next:** Define scope and dispatch read-only audit lanes.

### 2026-11-17T07:12:00.000Z — Checks and lanes

**Done:** Scope recorded; three read-only background review lanes (A: source correctness; B: tests/contracts/export; C: docs/claims) completed; safe checks executed; lane findings spot-verified against source.

**Checks run:**
- `bun run typecheck` → clean (tsc --noEmit, exit 0).
- `TMPDIR="$PWD/.tmp/current" bun test src/subsystems/tasks --timeout 60000` → 40 pass / 0 fail.
- Full suite (`TMPDIR="$PWD/.tmp/current" bun test --timeout 60000`) → 1664 pass, 2 skip, **31 fail**. Every failing test maps to pre-existing environmental causes: symlink/home-confinement behavior of this host and `.tmp`→external-dir remap breaking the bundled `repair-cli.js` package resolution. A detached worktree of `main` (`32f75a9`) reproduced 30/31 by name under the same fixture layout; the remaining one ("bundled planning entry runs from an isolated directory without optional dependencies", `source-repair-cli.test.ts`) fails identically on `main` under the same TMPDIR — its bundled `repair-cli.js` is byte-identical between main and this branch. **The branch introduces zero new test-suite failures.** The worktree was removed and scratch cleaned up afterwards.
- Worktree `git worktree add --detach .tmp/main-baseline main` used only to establish the baseline; removed after the comparison. `git status` shows only untracked `improvements.md`.

**Findings verified directly by parent:** R-A1, R-A2, R-A4 (mechanism), R-A5, R-A6, R-B1, R-B2, R-B7 timestamps; relation targets; FileStore.get/delete semantics (`src/lib/filesystem.ts:352-415`); `assertWorkflowClaim` and the compatibility delete branch (`src/subsystems/workflows/mutations.ts:247-262,284-289`).

**Next:** Options, prioritization, action plan; save report; present final report.


### 2026-11-17T08:38:22.149Z — completed

Audit saved with 2 High, 11 Medium, 12 Low findings; action plan AP-1..AP-18 pending separate approval; no source changes; full suite shows no new failures vs main baseline.

## 12. Findings And Options

Verification labels: **CONFIRMED** = parent re-checked the citation in source; **HYPOTHESIS** = mechanism visible, impact/attainment not proven; **OPTIONAL** = improvement, not a defect. Severity ≠ confidence. Lane tags: A = source lane, B = tests lane, C = docs lane.

### Coverage by area

| Area | Status | Notes |
| --- | --- | --- |
| Branch diff overview & baseline | Reviewed | `git diff main...feat/tasks-subsystem` (56 files, +6834/-57) |
| `src/subsystems/tasks/*` source | Reviewed (lane A + parent spot-checks) | 13 files; guards/inventory/reads read fully; mcp/mutations contracts read |
| Workflows interplay (mutations/readiness/plans/capabilities/profiles) | Reviewed | lane A; parent re-read guard-routing and readiness injection |
| Tests & contracts (incl. export surface, tool counts, skill contracts) | Reviewed (lane B + parent) | no tests executed by lanes; parent ran suite + typecheck |
| Docs/skills/README/examples/scripts | Reviewed (lane C) | cross-checked against constants and source |
| `.opencode/skills/task-management/**` | Reviewed (lane B) | frontmatter, links, bounds vs `requests.ts` |
| Historical docs (`docs/review-…`, `tool-exercise…`) | Not reviewed (context only) | out of scope; lane C noted 2 stale-count context items (R-C5/R-C6) |
| Live MCP tasks tooling | Not reviewed | connected server predates the branch; `tasks_*` not callable live |
| `improvements.md` | Read (context) | no contradictions with the branch (R-C7) |
| Editor/GUI (`src/editor/**`) of this branch | Not reviewed (2-line diff only) | adapter.test.ts count bump only |

### 🟠 High

**R-B1 — Compatibility delete-race test never exercises the guarded path** · CONFIRMED · confidence high · lane B, parent-verified · `src/subsystems/tasks/__tests__/task-compatibility.test.ts:197-244`; guard at `src/subsystems/workflows/mutations.ts:284-289`.

Expected: the new "an earlier legacy record may have been replaced by a queued task" in-lock `CHECKSUM_CONFLICT` re-check for task-bearing objects is covered by a test that can actually reach it. Actual: the race is set up by a `framework.get` wrapper, but the durable delete flow (the only flow that performs the in-change check) never reads through `framework.get` — `mutateWorkflow` reads via the store under the lock (lane A: `src/lib/mutations.ts:331`; parent re-read the branch). `replacement` therefore stays `undefined`, `guardTaskMutation` returns early for task-less legacy sources (`guards.ts:343`), and the assertion always takes the `else` (`deleted: true`) branch. Deleting the guard would keep the suite green.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | Drive the replacement through a second concurrent writer inside the mutation lock (e.g. two real writers racing via `framework` durable mutations, or an observer hook injected before `change()`); assert `CHECKSUM_CONFLICT` unconditionally and checksum unchanged after rejection | Tests the actual invariant; deterministic | May need a small test-only hook; slightly more fixture code | Small (half a day incl. verification) | The safety re-check is actually pinned down |
| 2 | Keep test as-is; delete the in-change guard as unused | Honest about untested code | Removes defense-in-depth for the exact window it targets; change of intent | Small | None — net risk increase |
| 3 | Defer; record as known-untested in docs | Zero effort | Leaves a documented safety path unverifiable | Trivial | Cosmetic only |

Recommendation: **Option 1**. It is the only option consistent with the guard's stated purpose; it does not change production code.

**R-B2 — Documented structural guards have zero negative tests** · CONFIRMED · confidence high · lane B, parent-verified via repo-wide grep (0 matches in `*.test.ts` for each code).

`TASK_SELF_RELATION` (`guards.ts:193,214`), `TASK_RELATION_UNRESOLVED` (`guards.ts:219`), `TASK_CONVERSION_REQUIRED` (`guards.ts:386`), `TASK_QUEUE_PROJECT_IMMUTABLE` (`guards.ts:264`), `TASK_STAGE_REVISION` (`guards.ts:428`) — all advertised in `docs/tasks-subsystem.md:49-50,142-143,155-157`. A regression dropping any of these would be invisible.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | One negative assertion per code in the existing style (`rejects.toMatchObject({ code })`) plus a checksum-unchanged assertion after each rejection | Deterministic, cheap, matches house style | Adds suite time only | Small (hours) | Guard regressions become visible |
| 2 | Property/fuzz tests for guard graph invariants | Higher coverage breadth | Fixture complexity; nondeterminism risk | Medium | Broader but overkill now |
| 3 | Defer; accept as unverified | Nothing | Silent-failure risk for all five codes | None | None |

Recommendation: **Option 1**.

### 🟡 Medium

**R-A1 — A legacy (task-less) work item referenced by task edges can be deleted without consulting the task graph** · CONFIRMED (code path; attainability narrow) · confidence high on path / medium on attainability · lane A, parent re-read · `src/subsystems/tasks/guards.ts:343-347`.

Expected: deleting a work item that a queued task points at (`is-blocked-by` / `requires-to-finish` / `relates`) is rejected or surfaced like `TASK_REFERENCED` for tasks. Actual: when `!before?.task` and `"delete" in change`, the guard returns `change` verbatim; `TASK_REFERENCED`/`legacyDependents` are never consulted for the legacy *target* direction (the reverse direction is protected at `guards.ts:368`). Result: the owning task is wedged (`TASK_GRAPH_INCOMPLETE`/`TASK_RELATION_UNRESOLVED`) until a human repairs relations. Trigger requires hand-edited sources or a prior unguarded write (guarded task writes cannot create the edge), so severity is bounded.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | In the `!before?.task && "delete" in change` branch, load the inventory (requiring completeness) and reject with `TASK_REFERENCED` when `inventory.edges` contains a non-queue/parent edge targeting this work item | Restores symmetric protection; fails closed like the rest of the guard | One extra inventory scan on legacy deletes (same cost as other guarded deletes) | Small | Both edge directions protected |
| 2 | Report-only: allow the delete, append a diagnostic to the receipt | Non-breaking | Leaves the wedge reachable silently | Small | Visibility, no prevention |
| 3 | Defer; document the limitation | Zero | Documented footgun remains | Trivial | Awareness only |

Recommendation: **Option 1** (bounded, fail-closed, consistent with the rest of the guard layer).

**R-A2 — Custom-facade inventory path treats tolerable issues as complete** · CONFIRMED · confidence high on the asymmetry · lane A, parent re-read (`inventory.ts:131-144`).

Expected: any discovery/read issue reported by the facade forces `complete = false` (the `sourceGraph` path requires zero issues, `src/lib/source-graph.ts:137`). Actual: in `listSnapshot`, `page.issues` are pushed into `issues` but never flip `complete`; only `page.complete === false`, the scan budget, unreadable pages or a pagination stall do. A custom facade (documented compatibility mode) can therefore report `TaskInventory.complete === true` with issues, passing `requireComplete()` and proceeding on a partial graph.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | `if ((page.issues?.length ?? 0) > 0) complete = false;` (mirror source-graph semantics) | One-line, eliminates the asymmetry; fail-closed | Any facade that emits benign informational issues now yields incomplete inventories — louder but safer | Trivial (+ focused regression test) | No silent partial-graph success in compatibility mode |
| 2 | Treat only non-`INFO` issue codes as disqualifying | Keeps benign info issues from degrading completeness | Second contract to define and maintain | Small | Closer match to peer path without over-blocking |
| 3 | Defer; document the difference | Zero | Inconsistent invariant across facade implementations | Trivial | Awareness only |

Recommendation: **Option 1**; if a real facade is observed emitting benign issues, revisit Option 2 with its code list.

**R-A4 — Ambient `projectRoot` now re-roots declared-input freshness checks for all readiness callers** · CONFIRMED behavior change · confidence medium (impact hypothesis) · lane A; mechanism parent-verified (`workflows/readiness.ts:24-26`, `framework.ts:33-54`, `tasks/mcp.ts:47-51`).

Pre-commit, callers without `projectRoot` got `files = unconfigured` (artifact checks inert). Post-commit, `inspectReadyWork` injects `getTaskProjectRoot(facade)` for *every* caller; `createFramework` always resolves a `projectRoot` (base directory), so declared file-input/artifact freshness is now assessed against the ambient root by default — wrong-content still cannot pass (content hashing guards it), but the previous "opt-in" property is lost. Impact depends on how hosts/artifact declarations behave in practice; needs an owner decision.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | Scope the injection to task operations (pass `projectRoot` only from task-aware call sites); leave non-task readiness on the pre-commit "unconfigured unless supplied" semantics | Restores prior contract; smallest behavioral change; task flow keeps the new correctness | Requires threading an explicit option; two readiness modes | Small | No surprise re-rooting for existing workflow consumers |
| 2 | Keep ambient behavior; document it in workflow capabilities and README; disclose in `dot_local_capabilities` | No code change; honest disclosure | Changes default freshness semantics for everyone; doc-only fix for behavior | Trivial (docs) | Transparency; keeps the stricter default |
| 3 | Remove the injection entirely; hosts pass projectRoot explicitly everywhere | Deterministic, config-as-contract | Every existing host loses artifact freshness by default again; breaks the tasks use case (membership/inputs need it) | Small | Restores strictness, loses task freshness |

Recommendation: **Option 1** if the owner did not intend ambient re-rooting; **Option 2** if ambient freshness-by-default is the intended product decision. Needs explicit owner decision — do not implement silently.

**R-B3 — Bundled-write completion boundary (`TASK_VERIFY_BEFORE_COMPLETE`) is untested** · CONFIRMED · confidence high · lane B (`task-compatibility.test.ts:430-434` covers owner case only; `TASK_VERIFY_BEFORE_COMPLETE`, `guards.ts:484-492`, zero occurrences in tests).

The documented two-step workflow ("Save criterion/evidence changes before requesting completion", `docs/tasks-subsystem.md:95-96`) has no failing-path test for the single-write bypass.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | Add a test mutating `acceptanceItems` and status together via generic `framework.update`/`mutateWorkflow`; expect `TASK_VERIFY_BEFORE_COMPLETE`; assert the two-step sequence succeeds | Pins the exact contract the docs describe | None material | Small (1-2 h) | The main completion-bypass guard is verified |
| 2 | Property tests over random item/status combos | Breadth | Fixture complexity; slower; still checks the same guard | Medium | Marginal over Option 1 |
| 3 | Defer | Nothing | Known boundary untested | None | None |

Recommendation: **Option 1**.

**R-B4 — Checklist `add` and successful `remove` are untested (stages and DoD)** · CONFIRMED · confidence high · lane B (`task-mutations.test.ts:167-256`).

Unverified: append path and `ENTRY_CONFLICT` on duplicate add (`checklists.ts:69-73`), DoD add IDs, `remove` preserving historical observations, reorder preserving stage `status`/`evidence`.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | One add/remove round trip per list; assert `ENTRY_CONFLICT` on duplicate add; assert reordered `done` stage keeps status/evidence | Direct coverage of the untested surface | Minimal | Small | Checklist writes become verified |
| 2 | Full matrix (all actions × both lists) | Thorough | Suite bloat | Medium | Diminishing returns |
| 3 | Defer | Nothing | Silent gaps in the checklist contract | None | None |

Recommendation: **Option 1**.

**R-B5 — `TASK_QUEUED_PLAN_UNSUPPORTED` target branch untested** · CONFIRMED · confidence high · lane B (`plans.ts:266-276`; only the owner case is asserted in `task-compatibility.test.ts:430-434`). Target-branch regression could allow invisible legacy children to be published.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | Preview and publish a plan targeting an existing queued task; assert the finding code, `PLAN_INVALID` on publish and no manifest written | Closes the gap exactly where the docs promise the behavior | None material | Small | Prevents silent publication over managed tasks |
| 2 | Merge R-B5 into R-B2's batch as another guard-code assertion | Same effect if placed correctly | Risk of missing the publish-side assertion without the test structure | Small | Equivalent |
| 3 | Defer | Nothing | Documented promise untested | None | None |

Recommendation: **Option 1** (fold into the R-B2/R-B3 test pass).

**R-B6 — Doc-contract test checks headings only** · CONFIRMED · confidence high · lane B (`skill-contract.test.ts:19`). Bounds/argument drift between `requests.ts`, the tool descriptions and `mcp-tools.md` would stay green.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | Extend the test to compare documented argument names against `tool.inputSchema.properties` and bounds against the exported `TASK_*` constants (limit 1-200, depth 0-20, maxScan 20 000, stages ≤ 100, DoD ≤ 50) | Precise, cheap, catches real drift | Some coupling of test to constants (intended) | Small-medium | Skill doc and code stay in lockstep automatically |
| 2 | Keep headings only; rely on review | Zero | Drift returns | None | None |
| 3 | Codegen the doc from constants | Strongest guarantee | Scope creep; build complexity | Large | Beyond need now |

Recommendation: **Option 1**; Option 3 is a legitimate future improvement, not this remediation.

**R-B7 — `capabilities.tasks` block untested and partly profile-blind** · CONFIRMED no test · confidence medium · lane B, parent spot-checked (`workflow-capabilities.ts:291-315`). No test asserts the block for default/strict-read-only/disabled hosts; `mutations.tool: "tasks_update"` is advertised unconditionally even where the mutator is not registered.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | Add capability assertions for (a) default host, (b) strict-read-only (no mutator may be advertised), (c) host without `task_queue` (`enabled: false`); fix the profile-blind `mutations.tool` emission in the same change | Closes both the test gap and the advertisement drift | Small implementation change; assert profile semantics | Small-medium | One contract, one test, no mixed signals to agents |
| 2 | Test only; leave the advertisement as-is | Test documents current (arguably wrong) behavior | Entrenches a wrong advertisement | Small | Coverage without consistency |
| 3 | Defer both | Nothing | Agent-facing capabilities keep misleading strict hosts | None | None |

Recommendation: **Option 1** — but note the implementation half is a code change; this review proposes it, user decides.

**R-B8 — Archived-queue / retired-project guards tested only on create and delete** · CONFIRMED · confidence high · lane B (`membership.ts:28-57`; `TASK_PROJECT_RETIRED`, `TASK_PROJECT_UNVERIFIED`, `TASK_QUEUE_UNVERIFIED` have zero occurrences in tests; `TASK_QUEUE_ARCHIVED` tested only for create/delete). The guard family protects every other task mutation.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | Add one archived-queue case for `tasks_update`/`tasks_transition`, one retired-project case, one partial/unverifiable queue source case | Covers the family at the mutation surface it guards | Small suite growth | Small | Frozen owners can no longer change under a green suite |
| 2 | Property tests across mutation × owner-state matrix | Thorough | Over-engineering for current risk | Medium | Marginal |
| 3 | Defer | Nothing | Unguarded family untested | None | None |

Recommendation: **Option 1**.

**R-A7 — Compatibility (no-`mutate`) hosts: project delete without serialized guard** · HYPOTHESIS (mechanism high confidence, impact low) · lane A (`workflows/mutations.ts:247-262`; `guardTaskMutation` runs outside any lock after `facade.get`).

A concurrent queue create/delete between the `TASK_PROJECT_NOT_EMPTY` check and `writer.delete` can delete a project that has since acquired queues. The host opted out of durable mutation, and the fail-closed pattern exists for task writes (`CAPABILITY_UNAVAILABLE`); project delete instead proceeds best-effort.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 (recommended) | When `isTasksAvailable(facade)` and the host lacks durable `mutate`, fail closed on project delete exactly as task/queue writes do | Consistent with the existing fail-closed design; eliminates the race | Strictly narrows compatibility hosts' abilities (may break hosts relying on project delete) | Trivial | No unchecked interleaving remains |
| 2 | Document as non-atomic in README + `docs/tasks-subsystem.md` | Honest without behavior change | Race remains reachable | Trivial | Awareness |
| 3 | Re-verify expectation at write time inside vein of the checksum substitution | Narrower error window | Still not atomic; more complex | Small | Partial mitigation |

Recommendation: **Option 1** if compatibility parity with task writes is intended; otherwise **Option 2** with an explicit note. Owner decision (recorded as open question Q3).

**R-A8 — Completion performs O(vault × (1+deps)) full `FileStore.get` scans under the write lock** · HYPOTHESIS on cost, mechanism confirmed · lane A (`guards.ts:453,476-477,512-541`; `readiness.ts:253-266`; `filesystem.ts:299-313`).

Each `facade.get` is a full directory scan; a completing task triggers inventory + N readiness calls + 2× assessment per gating prerequisite, all inside `withProcessLock`. No measured latency data; flag for measurement, not a speculative rewrite.

| Option | Approach | Pros | Cons and risks | Effort/complexity | Expected benefit |
| --- | --- | --- | --- | --- | --- |
| 1 | Memoize a single inventory/membership/verification snapshot per guarded mutation (share one load across membership/readiness/completion) | Removes redundant scans at the source; bounded change | Touches the guarded path; needs equivalence testing | Medium | Predictable completion cost |
| 2 (recommended for now) | Measure first: instrument/benchmark a completing task on the project's own vault (`bun test` already shows tasks tests ≈ 22 s for 40 tests; capture per-operation timings); then decide | Evidence before optimization; avoids premature redesign | No immediate gain | Small (measure only) | Data to pick 1 or accept |
| 3 | Defer entirely; accept O(n) under lock | Zero | Lock hold time grows with vault; other writes queue behind it | None | None |

Recommendation: **Option 2** now; Option 1 if measurement shows material lock time. Do not optimize without measurement.

### 🟢 Low

**R-A3 — Retired-but-open (non-closed) children block completion forever** · HYPOTHESIS to verify · lane A (`guards.ts:502-505`, `reads.ts:655-657`; `closed()` is status-only while the rest of the code also treats `retiredAt` as disqualifying). No retirement operation exists for tasks; the documented remediation is explicit cancel/complete of the child. Options: (1) treat `retiredAt !== null` children as non-terminating with a distinct actionable reason (design change; reject as over-engineering now), (2) keep behavior but make the `TASK_CHILDREN_OPEN` message/docs state the required cancel explicitly — recommended, (3) no change. Recommendation: **Option 2** (message/doc clarity only), revisit if retirement lands for tasks.

**R-A5/R-A10 — `completed` → non-`completed` (including `cancelled`) silently discards `completedAt`** · CONFIRMED behavior · lane A (`guards.ts:571-577`, `mutations.ts:338-346`). Outside the documented reopen flow, `completed → paused/blocked` clears the timestamp without a distinct reason code. Options: (1) preserve `completedAt` on cancel and append a distinct checkpoint — recommended (minimal, lossless), (2) force explicit reopen via `active` for any exit from `completed`, (3) document "any non-completed status clears `completedAt`" in MCP descriptions/docs. Recommendation: **Option 1 or 3**; owner decision (Q4).

**R-A6 — `tasks_*` mutation responses round-trip the claim bearer token** · CONFIRMED behavior · lane A (`mcp.ts:52-55`, `mcp-tool-context.ts:77-99`); reads redact (`reads.ts:261-264`), mutations return `encodeStored(...)` verbatim. Inconsistent with the surface's own convention; pre-existing pattern in progress tools. Options: (1) strip `claim.token` (keep owner/fence/expiresAt) in task mutation responses — recommended, (2) leave; accept as project-wide convention and document, (3) strip everywhere (scope creep). Recommendation: **Option 1**; note progress tools share the pattern (separate, pre-existing decision).

**R-A9 — `tasks_ready` is all-or-nothing when one child source is unreadable** · CONFIRMED code path, optional · lane A (`reads.ts:654-657`, `requireTask` throws instead of degrading per-child). Options: (1) derive open/closed from the single inventory scan and mark the child indeterminate in the report, (2) keep fail-closed throw. Recommendation: **Option 1** as an optional robustness improvement; lower priority than the High set.

**R-A11 — Inventory budget saturation diagnostics lack per-type detail** · confirmed · optional. `scanned` reports only `observations.length`; no per-type breakdown when `TASK_SCAN_LIMIT` triggers. Optional improvement to aid triage on large vaults.

**R-A12 — `TASK_DEPENDENCY_CYCLE` can be truncated from `issues.slice(0,50)`** · confirmed · optional. Pin integrity-critical codes or reserve slots so the cycle path survives truncation.

**R-B9 — Docs over-claim "concurrency" coverage** · confirmed · optional. `docs/tasks-subsystem.md:290` says behavioral tests cover "concurrency"; no interleaved test exists. Add one real interleaving test or narrow the sentence to receipt idempotency + checksum conflicts (recommended: narrow first, add the test later if desired).

**R-B10 — Tool-count literals duplicated in eight places; smoke script names no `tasks_*` tool** · confirmed · optional. Derive counts from registered tools where possible; add `tasks_create`/`tasks_query` to `scripts/smoke-stdio.py`'s named set so a registration regression shows as a named failure.

**R-C1 — `dot_local_capabilities.tasks` block undocumented** · confirmed gap · lane C. Document it in `backend-workflows.md`/`tool-reference.md` (one paragraph) — low effort, informs every agent.

**R-C2 — `planning.md` doesn't cross-reference the queued-owner rejection** · confirmed gap · lane C. Add the sentence: plan tools reject queued owners/targets with `TASK_QUEUED_PLAN_UNSUPPORTED`/`PLAN_INVALID`.

**R-C3 — `projectRoot` host-context value undocumented** · confirmed gap · lane C. One sentence in the capability/host docs; overlaps R-A4's owner decision.

**R-C4 — `object-model.md` has no per-type `task_queue` section** · optional · lane C. Editorial asymmetry only; by design the full schema is served by `objects_definitions`.

**R-C5/R-C6 (out of scope, context)** — `docs/visual-editor.md:522,550,615` says "four skills" (stale after this branch adds the fifth); `docs/review-2026-11-10.md:59/224` inconsistent "159 tools / 15 types" vs "146 tools". Both files are dated records not modified by this branch; refresh only if they are re-run/re-published. Not actions for this branch.

**R-C7 (context)** — `improvements.md` priorities (progress-review pagination semantics, trace completeness, validation output size, search scope, compatibility-write warnings) do not contradict and are not resolved by this branch.

## 13. Prioritization And Open Questions

### Priority summary

| Tier | Findings |
| --- | --- |
| 🔴 Critical | none |
| 🟠 High | R-B1, R-B2 |
| 🟡 Medium | R-A1, R-A2, R-A4, R-A7, R-A8, R-B3, R-B4, R-B5, R-B6, R-B7, R-B8 |
| 🟢 Low | R-A3, R-A5/R-A10, R-A6, R-A9, R-A11, R-A12, R-B9, R-B10, R-C1, R-C2, R-C3, R-C4 |

Confirmed vs hypotheses vs optional improvements: High tier all confirmed; Medium mixes confirmed (R-A1, R-A2, R-B3..R-B8) and hypotheses (R-A4 partially confirmed-change, R-A7, R-A8-cost); Low is mostly optional improvements plus labeled hypotheses/optional.

### Recommended order (dependencies first)

1. **R-B2 + R-B3 + R-B4 + R-B5 + R-B8** — test pass for guard codes and checklist behavior; no production change, unblocks verification of everything else.
2. **R-B1** — restructure the compatibility race test to actually reach the in-lock guard (depends on the same fixture work as R-B2).
3. **R-A2** — one-line completeness fix in `listSnapshot` + regression test (touches inventory semantics; keep separate from the test pass).
4. **R-A1** — symmetric legacy-target guard + test (small).
5. **R-A6** — strip claim token in task mutation responses (one-line with a test).
6. **R-B6 + R-B7** — doc-contract strengthening and capability assertions (+ the profile-blind `mutations.tool` fix if approved).
7. **R-A4, R-A5, R-A7** — owner decisions first (Q1-Q3), then implement the chosen option.
8. **R-A8** — measure; then decide on memoization.
9. Low tier batch: R-A3 (message), R-A9, R-A11, R-A12, R-B9, R-B10, R-C1, R-C2, R-C3, R-C4.

### Decisions requiring user approval

- **Q1 (R-A4):** scope the `projectRoot` injection to task operations only (recommended), or accept ambient re-rooting for all readiness callers and document it?
- **Q2 (R-A6):** strip `claim.token` from `tasks_*` mutation responses now (recommended), or accept the progress-wide round-trip as convention?
- **Q3 (R-A7):** fail closed on project delete in no-durable-mutation hosts when tasks are registered (recommended), or document the race?
- **Q4 (R-A5):** preserve `completedAt` on cancel (recommended), require explicit reopen first, or only document?
- **Q5 (R-B7):** approve the small implementation fix for the profile-blind `mutations.tool` advertisement along with the capability assertions? (If not, do the tests-only half.)
- **Q6:** approve implementing any of the above; this review changes no source code.

## 14. Action Plan

Remediation items remain unchecked until implemented and independently verified; this review does not implement them.

- [ ] **AP-1 (R-B1, High)** — Rewrite `task-compatibility.test.ts` "compatibility deletes never remove a replacement queued task using an earlier legacy revision" so the replacement queued task is created inside the durability window the guard covers (dual-writer race or observer hook); assert `CHECKSUM_CONFLICT` unconditionally and source checksum unchanged. Verifies: the in-lock guard at `workflows/mutations.ts:284-289`. Benefit: the safety re-check becomes a proven invariant. Complexity: small. Dependencies: none.
- [ ] **AP-2 (R-B2, High)** — Add one negative test per guard code: `TASK_SELF_RELATION`, `TASK_RELATION_UNRESOLVED`, `TASK_CONVERSION_REQUIRED`, `TASK_QUEUE_PROJECT_IMMUTABLE`, `TASK_STAGE_REVISION`; each with checksum-unchanged assertion. Complexity: small. Dependencies: none.
- [ ] **AP-3 (R-A2, Medium)** — Flip `complete = false` when `page.issues` is non-empty in `listSnapshot`; regression test proves a facade with issues yields `TASK_INVENTORY_INCOMPLETE` rather than success. Complexity: trivial + test. Dependencies: none.
- [ ] **AP-4 (R-A1, Medium)** — Reject legacy-work-item deletes that would orphan incoming task edges (inventory lookup in the `!before?.task` delete branch); negative test for `TASK_REFERENCED`. Complexity: small. Dependencies: none.
- [ ] **AP-5 (R-A6, Low→approval)** — Strip `claim.token` from `tasks_*` mutation responses (mirror `tasks_get`); test asserts absence. Complexity: trivial + test. Dependencies: Q2.
- [ ] **AP-6 (R-B3, Medium)** — Bundled-write completion test expecting `TASK_VERIFY_BEFORE_COMPLETE`; two-step sequence succeeds. Complexity: small. Dependencies: none.
- [ ] **AP-7 (R-B4, Medium)** — Checklist add/remove round trips (stages and DoD), `ENTRY_CONFLICT` duplicate-add, reorder preserves status/evidence. Complexity: small. Dependencies: none.
- [ ] **AP-8 (R-B5, Medium)** — Plan preview/publish target-branch test for `TASK_QUEUED_PLAN_UNSUPPORTED`/`PLAN_INVALID` with no manifest. Complexity: small. Dependencies: none.
- [ ] **AP-9 (R-B8, Medium)** — Archived-queue and retired-project negative tests for `tasks_update`/`tasks_transition`; partial queue source case. Complexity: small. Dependencies: none.
- [ ] **AP-10 (R-B6, Medium)** — Doc-contract test compares documented arg names/bounds against `tool.inputSchema.properties` and exported `TASK_*` constants. Complexity: small-medium. Dependencies: none.
- [ ] **AP-11 (R-B7, Medium)** — Capability assertions for default/strict-read-only/`task_queue`-absent hosts; profile-blind `mutations.tool` fix pending Q5. Complexity: small-medium. Dependencies: Q5.
- [ ] **AP-12 (R-A4, Medium)** — `projectRoot` scoping per Q1; or docs-only disclosure per Q1 Option 2. Dependencies: Q1.
- [ ] **AP-13 (R-A5, Low→approval)** — `completedAt` retention/requirement per Q4. Complexity: small. Dependencies: Q4.
- [ ] **AP-14 (R-A7, Medium→approval)** — Project-delete fail-closed (recommended) or documented race, per Q3. Complexity: trivial. Dependencies: Q3.
- [ ] **AP-15 (R-A8, Medium)** — Measure completion-path scan counts/timings under `bun test`; adopt memoized snapshot only if measurement justifies. Dependencies: none (measure).
- [ ] **AP-16 (Low batch)** — R-A3 message/doc, R-A9 per-child readiness degradation, R-A11 budget diagnostics, R-A12 cycle-slot reservation, R-B9 narrow "concurrency" claim, R-B10 smoke-script named tools + de-dupe count literals, R-C1/R-C2/R-C3 doc gaps, R-C4 editorial. Dependencies: AP-10 useful for R-C1.
- [ ] **AP-17 (context docs, optional)** — R-C5/R-C6 stale counts in dated review docs only if those records are republished. Owner decision.
- [ ] **AP-18 (unblock environment, separate)** — The 31 pre-existing/environmental full-suite failures (30 symlink/home-confinement + 1 bundled-CLI package resolution under the `.tmp` remap) fail on `main` equally (30/31 by name; the 31st fails identically under the same TMPDIR). They are not this branch's regressions, but they block a clean `bun run check` on this host; fixing them is out of scope for this review and should go to a separate work item.

### Acceptance/verification for the remediation pass

Every AP item: focused failing test first where applicable, then the fix, then the same scenario green; `bun run typecheck` and `bun test src/subsystems/tasks` green; full suite shows no new failures versus this review's recorded baseline (1664 pass / 31 environmental fail); `check:skills` green if skills are touched; no pushes/commits without approval.

## 15. Open Items And Limitations

- The connected dot-local MCP server predates the branch; all branch behavior was assessed statically. Live `tasks_*` verification requires a server reload and is not claimed.
- Lane findings were generated by free-tier models and each load-bearing claim used here was re-read by the parent (listed in the Progress Log); lane confidence ratings are retained.
- No performance measurement exists for R-A8; treat its severity as unquantified.
- `improvements.md` is the user's own tool-exercise record; it was read as context and is not actioned or corrected here.
- The structree vault was filled/synced for this branch on 2026-11-17 (prior work); this review did not re-audit that fill.
- The 31 failing full-suite tests are recorded as environmental/pre-existing with the main-worktree evidence; if the owner believes any is branch-caused, the comparison procedure is reproducible from the Progress Log.

## 16. Report

**Executive summary (3-5 sentences):** The branch `feat/tasks-subsystem` is a well-architected, carefully guarded single commit implementing project-owned task queues and workflow-integrated tasks on canonical work items; no critical defects were found and no new test-suite failures are introduced (full suite 1664 pass / 31 fail, all traced to pre-existing environmental causes and reproduced on `main`). The material weaknesses are concentrated in *verification of the new safety layer*: the compatibility delete-race test cannot reach the guard it exists to protect, and several documented structural guards have zero negative tests. Two medium-severity data-integrity gaps (legacy-target deletes bypassing the task graph; custom facades' issues not forcing incomplete inventories) and one behavior-relaxation question (ambient `projectRoot` for readiness) need owner decisions. Documentation is accurate within the branch; gaps are limited to the new capabilities block, one planning cross-reference and the `projectRoot` host input. Nothing here is implemented: this review proposes; it does not fix.

**What passed / what was verified:** typecheck clean; 40/40 tasks-subsystem tests; no new failures vs `main` baseline; relation/tool-count/skill/doc claims cross-checked and accurate; export surface exact; rejection tests assert no-write; reads are deterministic/bounded; guard layer fails closed throughout; `git status` clean apart from `improvements.md`.

**What remains:** 2 High, 11 Medium, 12 Low findings; action plan AP-1..AP-18 (unchecked); 6 owner decisions (Q1-Q6); all remediations require separate approval.

**Memory:** one durable, evidence-backed finding was promoted — `PM-TESTING-ad830116-aac1-40e4-9409-511ff1157af1` (`testing/20261117-full-suite-environmental-failures.md`): full-suite failures on this host are environmental/pre-existing (main-worktree comparison), with commands and limits recorded. The review findings themselves remain owned by this record; no hypotheses were promoted.

**Verdict:** approved for owner review; not approved for merge/commit on the basis of this review alone — the High findings (test adequacy of the new guard layer) should be addressed before merge if the team requires green confidence on the new safety invariants, and Q1-Q5 need answers before implementation.

## 17. Lessons Learned

- "A test passes" is not evidence when the assertion is reachable only on a branch the code path never takes; trace the exact call chain before trusting a green result (R-B1).
- Byte-identical build artifacts are decisive for attributing identical-bundle test failures to the environment rather than the commit (R-B-adjacent environmental finding).
- Compatibility/legacy host paths deserve the same guard symmetry as the primary path; asymmetric protection is the recurring defect shape here (R-A1).
- Derived `complete` flags must flip on *any* source-reported issue, not only on explicit `complete: false`, or partial observation silently becomes success (R-A2).
- Read surfaces may redact a bearer credential while the adjacent write path rounds it verbatim; check every sibling tool on the same object (R-A6).

## 18. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
Three read-only lanes reported (A: Inkling 2 Small; B: Particle-1; C: ERNIE 5.5). Parent verified every load-bearing claim cited in the record (guard paths, inventory completeness, encodeStored token round-trip, doc-contract test scope, capability advertisement, test-file zero-match greps, and the `.tmp`-remap/bundled-CLI failure attribution). Lane ratings: A 0 Critical / 3 Errors / 4 Warnings / 4 Suggestions; B 2 Critical / 0 Errors / 8 Warnings / 2 Suggestions (reported tiers differ because B's tiering scheme is test-adequacy; consolidated into remediation items AP-1..AP-18); C 0 Critical / 0 Errors / 7 Low findings incl. 3 out-of-scope context items. No lane findings were dropped silently; conflicts (e.g. lane B's tiering vs parent's) are reconciled in the finding text. Lanes ran under the session's free-model routing policy and were read-only; nothing was edited by any lane.
<!-- progress-tracking:interview:end -->
