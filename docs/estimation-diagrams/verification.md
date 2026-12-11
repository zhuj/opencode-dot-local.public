# Estimation subsystem verification

Verified on 28 November 2026 against branch `feat/estimation-diagrams`, based on
main commit `cbcbfde4a803e53a75dbf9fee339cf2d6a0c27be`. The implementation uses the
existing model service, repository, optimistic concurrency checks and editor
history. No separate estimation database or duplicate graph is introduced.

## Full-dialog Save follow-up

The additional full-dialog Save review retains the original durable-write semantics.
Unchanged dialogs now close without a request or revision; changed dialogs submit only
edited fields. Native and diagram observations overlap, and unchanged derived query
tables are retained within guarded index publication. Both fresh read-set checks remain.

The final diagram suite passed **393 tests across 58 files**, with **0 failures**.
The focused native/cache/index suite passed **35 tests** with **235 assertions**;
full type checking passed. The dialog browser smoke verified no-op/default preservation,
minimal writes, blank/zero estimates, durable receipts, undo/redo, external changes and
stale-draft conflicts. The controlled browser benchmark passed **39 samples per target**
at 35, 500 and 1,000 nodes, restored the exact original data and reported no browser errors.
See [dialog-performance.md](dialog-performance.md) for the complete comparison and
[dialog-performance-results.json](dialog-performance-results.json) for recorded evidence.

## Performance and inline editing follow-up

This follow-up starts from subsystem commit `dc9602e` and was verified on
28 November 2026. It changes estimation rendering/editing, optional client
synchronization, and native source-read scheduling/cache reuse. Persistence and
conflict guards remain authoritative. The full timing comparison and its recorded
environment are in [performance.md](performance.md) and
[performance-results.json](performance-results.json).

| Check | Result | What it establishes |
| --- | --- | --- |
| All diagram tests | **391 passed, 0 failed**, 58 files | Existing diagram behavior plus 18 estimation cases, idle scheduling, profile reuse and source-file concurrency. |
| Targeted storage tests | **41 passed, 0 failed**, 3 files | Cache reuse beyond 512 files, fresh-byte conflict detection, source confinement, transaction/recovery guards, bounded reads, limits, failure ordering and draining. Source-file cases overlap the diagram suite. |
| TypeScript | **Passed** | Diagram declarations and the full application typecheck. |
| Editor build | **Passed** | Server/CLI, layout worker and browser assets compile. |
| Estimation browser smoke | **Passed**, no page/console errors | The updated complete flow, including root-center connectors, inline O/M/P validation, immediate keyboard placeholders, queued saves, sidebar navigation, history, graph views, exports and mobile bounds. |
| Background-work browser smoke | **Passed**, no page/console errors | Real external events coalesce after inactivity; input aborts an in-flight fetch; stale responses cannot publish; history updates immediately; an obsolete palette choice is safely rejected; node/palette identities and graph-view navigation survive. |
| Existing workspace browser smoke | **Passed** | Panel interactions and ordinary graph behavior still work; no overflow at 700 px or 390 px; a 40 px drag at 100% produces a 40-unit model move. |
| Changed files covered by Biome | **Passed** | The changed subsystem, benchmark/smoke scripts and native parsing tests pass their configured checks. |
| Whitespace check | **Passed** | `git diff --check` reports no errors. |

The browser smoke deliberately delays the creation response, types a title while
the in-place editor is pending, queues Enter, and switches through the actual
sidebar. It verifies that the title reaches the canonical model before the old
canvas is disposed. Escape in a new draft retains the already-issued creation;
the existing shared undo operation removes it. The final semantic fixture still
has 39 nodes and weighted `26.166666666666668 SP`.

The separate background-work sequence keeps input active beyond the quiet
interval and checks that the inspector remains inert and no model refresh
starts. Two external edits become one read after input stops. It then holds a
refresh response, interrupts it with new input and another external edit, and
proves that the obsolete response is ignored. All 35 original node elements and
the type-palette input retain object identity across the update.

The same sequence makes an acknowledged local edit, receives an external
change, and verifies that Undo is disabled as soon as the new snapshot is
displayed. It also activates an existing-entity choice after that entity was
deleted but before its optional palette refresh. The action checks the current
snapshot, removes the stale choice, and performs no write.

The scheduler's six deterministic tests additionally verify that continuous
activity never forces optional work, chunk checkpoints yield, superseded partial
results cannot publish, disposed view scopes cancel their jobs, and failures do
not block later work. The native regressions use 520 real source files, including
an external same-size edit whose modification time is restored; the stale write
is rejected with `CONFLICT`.

Reproduction commands:

```sh
bun scripts/build-editor.ts
bun run typecheck
bun test src/diagrams/__tests__ --timeout 60000
bun test src/__tests__/diagram-parse-cache.test.ts \
  src/__tests__/diagram-source-guards.test.ts \
  src/diagrams/__tests__/source-files.test.ts --timeout 60000
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-estimation-ui.ts
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-estimation-idle.ts
# smoke-estimation-idle is part of the smoke:browser aggregate; its
# assertions match the current policy that the inspector stays editable
# while activity defers background refresh.
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-workspace-ui.ts
```

These are scoped checks. The full-repository baseline limitations below remain;
this follow-up does not claim a newly completed all-repository gate.

## Initial subsystem acceptance baseline

The following table records the checks completed for `dc9602e`, before this
performance/editing follow-up.

| Check | Result | What it establishes |
| --- | --- | --- |
| All diagram tests | **379 passed, 0 failed**, 57 files | Existing diagram behavior plus estimation domain, layout, MCP, HTTP, storage and graph-view integration. |
| Focused estimation tests | **17 passed** within the diagram suite | Eight domain cases, four layout cases, two MCP cases and three HTTP/storage cases. |
| Compiled editor gate | **Passed**, including 25 tests | The bundled editor/server starts and the protocol/HTTP/creation/estimation checks pass against the normal build workflow. |
| TypeScript | **Passed** | Diagram declarations and the application compilation both typecheck. |
| Full build | **Passed** | Server, model package, editor CLI, layout worker and browser assets build. |
| Source and compiled stdio MCP smoke | **Passed**, 300 tools | All eleven estimation tools appear in real protocol discovery; existing CRUD, search, materialization and process lifecycle checks pass. |
| Estimation browser smoke | **Passed**, no page or console errors | The complete editing/export/navigation flow described below works in Chromium. |
| Existing workspace browser smoke | **Passed** | Panel resizing, collapsed panels, view grouping, keyboard focus and ordinary graph dragging still work, including narrow viewports. |
| Example interchange documents | **Passed** | Generated JSON and YAML parse to identical values and satisfy the published JSON Schema. |
| Changed files covered by Biome | **Passed** | New subsystem/MCP/script/example files pass the configured formatting and lint checks. |
| Skill/document checks | **Passed** | The repository skill/reference checker reported no issues. |

The broader diagram suite includes a registry expectation updated to include the
new estimation notation. The stdio catalog expectation was updated from 289 to
300 and checks every new estimation tool name explicitly. The existing
`smoke:editor` gate now includes the four estimation test files.

## Browser flow

`scripts/smoke-estimation-ui.ts` starts its own temporary server and synthetic
model, then drives a real Chromium process. It does not open user storage.
The initial fixture contains 35 shared nodes and 37 relationships across an
Estimation tree view and a General view.

The flow verifies:

- Initial tree semantics, one roving tab stop and the known subtotal of 21 SP.
- Folding and unfolding without changing the model checksum or totals.
- F2 editing, rejection of an unordered triple, native Tab between SP fields,
  and completion of the initially unknown estimate.
- Outline navigation, Insert child creation, Enter sibling creation,
  Alt+Up sibling ordering and deletion with both cancellation and confirmation.
- A complete `0 / 0 / 0` estimate, and an assumption note attached beneath it.
- Mouse double-click editing, the searchable Move dialog and real pointer
  dragging of a subtree.
- A `requires` cross-link, unchanged effort totals, and shared undo/redo.
- An external ordinary graph operation that adds an estimate outside saved-view
  membership: totals update, the membership notice appears, and Include subtree
  exposes the existing object without duplicating it.
- Browser JSON/YAML downloads that parse identically and match the authoritative
  HTTP export.
- Normal graph rendering of the same estimate ID in All model and General views.
- Ctrl/Cmd+F, Tab leaving the tree, the keyboard context menu and Escape.
- A dialog fitting a 390-pixel viewport, the narrow Outline presentation and
  persistence after reloading the browser.

The final synthetic model has 39 nodes and 11 complete estimate inputs. Its
summary is `14 / 25 / 43 SP`, weighted `26.166666666666668 SP`, with no unknown
estimates or uncovered tasks/roles. The browser log contains no unexpected errors.

Visual review covered the readable desktop view, outline and narrow edit dialog.
Desktop opens at readable scale focused on the root, with separate Focus selection
and Fit overview actions. A narrow initial viewport defaults to Outline.

The browser run exposed and fixed an initial render/highlight callback loop and
a drag-source problem when scrolling moved another row beneath the pointer.
Dragging now retains the semantic node pressed at pointerdown. Passive refreshes
also preserve the outline scroll position. A domain regression proves that adding
a note under a zero estimate or moving the whole task leaves completeness
unchanged; detaching only its estimate correctly exposes the uncovered task/role.

## Export contract and storage evidence

The HTTP tests validate both full-scope and subtree exports against
[`estimation-export.schema.json`](estimation-export.schema.json). A subtree retains
its incoming parent edge in `edges`, lists its ID in `boundaryEdgeIds`, and includes
the outside parent in `externalNodes`. Those context records do not contribute SP.

The illustrative committed exports contain 35 nodes, 37 edges and 35 tabular rows.
Eight of nine estimate inputs are known: O/M/P totals are `11 / 20 / 35`, weighted
21 SP. `complete` is false and `total` is null; `knownSubtotal` preserves those
known values. This makes incomplete work explicit for spreadsheet consumers.

The tests also establish that generic graph edits enforce the same SP rules,
invalid changes roll back, stale revision/checksum tokens are rejected, canonical
IDs match in Estimation/General/All projections, and data survives closing and
reopening the real dot-local repository.

## Limits of the broader repository checks

The complete repository test run recorded 2,231 passing tests before its execution
session was lost during an environment reconnect; it did not produce a final
suite summary. It reported the registry expectation fixed above and two unrelated
Unix-socket fixture failures. An isolated `AF_UNIX` creation attempt returned
`PermissionError: [Errno 1] Operation not permitted` in this environment. The
affected tests are in `doctor-boundaries.test.ts` and
`cache-recovery-sources-safety.test.ts`; those library files were unchanged.
The complete suite is therefore **not claimed as green**. The entire affected
diagram suite was subsequently rerun and passed all 379 tests.

Repository-wide `bun run biome:check` reports one existing import-order error,
26 warnings and 21 informational findings in these five files, all unchanged from
the base commit:

- `scripts/smoke-projection-ui.ts`
- `scripts/smoke-query-engine.ts`
- `src/__tests__/diagram-query-protocol.test.ts`
- `src/__tests__/diagram-view-sources.test.ts`
- `src/lib/vault/__tests__/frontmatter-cache.test.ts`

The new and modified files included by the Biome configuration pass their own
check. No lint rules or library boundaries were weakened to hide the baseline
findings. The diagram client follows this repository's existing separate
TypeScript/build/browser verification path.

These results are automated functional checks and visual review, not empirical
usability research, screen-reader certification or cross-browser certification.

## Reproduce

With the repository's locked dependencies installed and its required Bun version:

```bash
bun run typecheck
bun run build
bun test src/diagrams/__tests__ --timeout 60000
bun run smoke:editor
bun run smoke
CHROMIUM_PATH=/path/to/chromium bun run smoke:estimations
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-workspace-ui.ts
bun run example:estimation
```

The browser smoke writes synthetic screenshots and a machine-readable result to
`.tmp/estimation-ui-smoke/` by default. Set `ESTIMATION_UI_ARTIFACTS` to choose a
different output directory. Regeneration of the example exports uses an owned
temporary model and never opens user storage.
