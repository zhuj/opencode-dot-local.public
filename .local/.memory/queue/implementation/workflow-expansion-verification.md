# Workflow expansion verification

Date: 2026-11-06.
Branch: `feat/structree-workflow-expansion`.
Base: `0d0998529ea76291dd628a41928191cc45ae5b29`.
Implementation tested: `43ffd273aff7b59670f29f2708fc17819f0a8e6f`.

## Result

All ninety new workflow tests pass. Formatting, TypeScript compilation, the
application/model build, and both source and built stdio smoke tests pass.
The complete repository test gate is **not clean**: its final run reports
**1,243 passed, 4 skipped, 5 failed and 1 accompanying error**, across 1,252 tests
in 151 files. Four failures reproduce on the unchanged base. The fifth is an
intermittent timeout in an unchanged process-lock test; the entire lock file
passes when rerun on both branches. That rerun does not erase the recorded full-run
failure.

The implementation is committed locally. Publishing the branch remains blocked
by missing GitHub authentication. This is not a merge, release or deployment
acceptance claim.

## Gates and evidence

| Gate | Observed result | Scope |
| --- | --- | --- |
| `bun run biome:check` | Pass; 413 files checked | Repository formatting, lint and import organization |
| `bun run typecheck` | Pass | Full TypeScript source and test contracts |
| `bun test --timeout 60000` | 1,243 pass; 4 skip; 5 fail; 1 accompanying error | Complete repository suite; failures detailed below |
| New workflow tests within that run | 90 pass; 0 fail | Ten workflow test files covering F01–F10 |
| Final contract regression | 20 pass; 747 assertions | Schema compatibility, public exports and durable mutation/replay contracts |
| Process-lock focused rerun | 21 pass; 80 assertions | Both SQLite drivers on the implemented branch |
| Process-lock base comparison | 21 pass; 80 assertions | The unchanged base with the same runtime/dependencies |
| `bun run build` | Pass | Four Bun entrypoints plus the browser-safe model and declarations |
| `bun run smoke` | Pass; 130 tools | Source CLI, stdio, materialization, CRUD/search, lexical excerpts, relaxed arguments, EOF shutdown and crashed-lock recovery |
| Built stdio smoke | Pass; 130 tools | The same smoke flow through `dist/cli.js` |
| Skill validation | 14 valid entrypoints, each below 500 lines | Revised Structree and thirteen companions/adapters |
| Documentation inspection | Relative file links and anchors resolve | New and revised repository Markdown, excluding immutable original-input snapshots |
| Reference provenance | All 15 SHA-256 values match | Original supplied reference documents |
| `git diff --check` | Pass | Whitespace/error check on the delivered changes |

Runtime: Bun **1.4.3** (`c6da4a4d3`) with the repository's pinned dependencies.
The package manifest and lockfile are unchanged. The four skipped tests are the
existing model-related checks listed by the runner; no skipped result is counted
as verified behavior.

An earlier complete run exposed the intentional aggregate schema fingerprint
change after adding promotion revision digests. The expected aggregate was updated
only after inspecting that optional schema extension; the original thirteen
non-progress definitions still match their prior fingerprint. The final contract
regression passes, and that fingerprint test also passes in the final full run.

## Package coverage

| Package | Tests and reviewed behavior |
| --- | --- |
| F01 | [Profiles](../../test/workflow-profiles.test.ts): source/config/index/model-cache byte preservation, disabled mutators, host capability uncertainty, CLI startup and context inheritance |
| F02 | [Mutations](../../test/workflow-mutations.test.ts): twenty conflicting writers; one hundred retries; concurrent history append and entry edit; candidate validation; three journal phases; restart/index rebuild; maintenance rename recovery; committed receipt after source ambiguity; events; JSON fingerprint contract |
| F03 | [Traceability](../../test/workflow-traceability.test.ts): target type/role checks, stable references, source uncertainty, nonzero offsets and unreadable reverse-lookup sources |
| F04 | [Verification](../../test/workflow-verification.test.ts): stable criterion revisions, acceptance reordering, dirty inputs, commit-only uncertainty, scoped inputs/artifacts, observed versus asserted provenance, guarded MCP replay |
| F05 | [Context](../../test/workflow-context.test.ts): complete result byte measurement, metadata inclusion, complete acceptance clauses, omission counts and source rechecks |
| F06 | [Discovery](../../test/workflow-discovery.test.ts): material interview revisions, contradiction/provenance, no automatic activation/ADR acceptance, exact-CAS retries and apply-time lifecycle/history revalidation |
| F07 | [Plans](../../test/workflow-plans.test.ts): five-task publication at all twelve changing-write boundaries, persistent recovery, real MCP registration, existing task revision, later progress preservation, missing successful task, manifest/receipt integrity and claim handoff |
| F08 | [Claims](../../test/workflow-claims.test.ts): competing owners, lease expiry/reassignment, legacy route fencing, renewal/release, preserved progress, minimal-host forgery rejection, custom registries and uncertain readiness |
| F09 | [Projections](../../test/workflow-projections.test.ts): convention markers and annotations, current evidence, required reviews, determinism and independent parent acceptance |
| F10 | [Changes](../../test/workflow-changes.test.ts): all six changing-write boundaries for two-object supersession, source conflict/reject behavior, base preservation, owner rechecks, exact-CAS recovery and both bounded memory scan inventories |

Independent code review reproduced and then confirmed fixes for edited promotion
lifecycle, omitted plan order, unrelated receipts, removed revision bases, dropped
memory-scan uncertainty and original-owner-checksum retry failures. A separate
storage review checked recovery ordering, authoritative receipts, confinement and
the reusable-library boundary. It also prompted the minimal-host claim-field
check and rejection of unsupported Map/Set/class/symbol-bearing mutation payloads.

The [skill walkthrough](../skill-workflows.md#scenario-walkthrough-of-the-adapters)
reviews interrupted interview recovery, five-task publication, dirty-tree evidence
and parent acceptance against actual APIs. It is a prompt/contract review, not an
invented execution transcript.

## Remaining regression findings

The first four failures were reproduced in a detached worktree of the exact base
commit using the same dependencies and Bun runtime: **23 pass, 4 fail, 112
assertions** across the four relevant files. None of those files was changed by
this feature implementation.

| Existing test | Failure observed on the base and feature branch |
| --- | --- |
| `cache-recovery-inspect.test.ts` — rejects wrong ownership and schema headers | The test fixture's `new Database(file, { create: false })` fails with `SQLITE_MISUSE` before its intended inspection assertion |
| `cache-recovery-controller.test.ts` — rejects a target with residual WAL before creating recovery artifacts | `readdir` returns the same two expected filenames in the opposite order to the test's order-sensitive assertion |
| `doctor-boundaries.test.ts` — reports Markdown sockets as unobserved source paths while ignoring non-Markdown sockets | The Unix-socket fixture cannot bind in this environment |
| `cache-recovery-sources-safety.test.ts` — blocks a nonregular Markdown Unix socket and closes its owned server | The Unix-socket fixture cannot bind in this environment |

The final full run additionally reports `LOCK_TIMEOUT` for the Bun variant of
`process-lock.test.ts` — separate instances contend without blocking the event
loop and recover after timeout. The same rejection is also reported as an
unhandled error between tests. This test passed in the preceding full run, then
all **21 process-lock tests passed** in focused reruns on both the feature branch
and the base. Both the test and `src/lib/sqlite/process-lock.ts` are byte-identical
to the base. The intermittent whole-suite timing condition remains a reported
validation limit, rather than being hidden by a larger timeout or a skipped test.

The existing source-search cancellation fixture did require a small type-only
fixture correction: it now supplies the source contract's required fields.
Its cancellation behavior and assertion are unchanged. No runtime dependency or
unrelated recovery behavior was changed to mask a baseline failure.

## Reproduction

With the repository's pinned dependencies and a supported Bun installation:

```sh
bun install --frozen-lockfile
bun run biome:check
bun run typecheck
bun test --timeout 60000
bun run build
bun run smoke
OBJECT_MCP_CLI=dist/cli.js bun run smoke
bun test test/process-lock.test.ts --timeout 60000
```

The source and built smoke runs use isolated fixtures. The tests do not migrate
existing project records or independently execute the verification commands that
users later record through workflow tools.

## Operational boundaries

Claims coordinate participating application writers. Independent file editors,
standalone generic-library clients and explicitly approved administrative raw
source repair are outside workflow fencing. Repair tools cannot overwrite the
internal operation-journal namespace. Framework change events are best-effort
live notifications; durable receipts, not event delivery, own crash recovery.

A single source replacement is atomic; a plan or change spanning files is a
resumable operation group with visible partial success. Bounded read/recheck
results are not a multi-file snapshot. Verification records supplied provenance
and declared input hashes; it does not independently witness execution or infer
owner acceptance. These limits are part of the implemented contract.
