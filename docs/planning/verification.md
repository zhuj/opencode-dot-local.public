# Planning verification

The planning implementation was integrated on top of the estimation dialog-save
performance change (`b6546735bf4e17def172c7f989b3f9c38504ce70`) and verified in the
combined checkout on **28 November 2026**. Tests used **Bun 1.4.5** and the browser
smokes used **Chromium 158.0.8127.0**. No production dependency was added.

## Automated checks

| Check | Result |
| --- | --- |
| Full diagram test suite | 424 tests across 63 files passed |
| Task/native integration regressions | 114 tests across 12 files passed |
| Diagram and repository TypeScript | Passed |
| Editor/browser and server builds | Passed |
| Source MCP stdio smoke | Passed; 314 tools, including all 14 planning tools |
| Compiled MCP stdio smoke | Passed; the same 314 tools |
| Biome on 21 changed files covered by the repository configuration | Passed |
| Added-line whitespace check | Passed |

The native run includes all seven task test files and the planning native
semantics, planning task bridge, diagram parse cache, native profile and editor
MCP integration tests. It checks the real task contracts and durable receipts,
not only in-memory graph fixtures. The existing `src/lib` boundary is unchanged.

Planning-specific checks cover shared canonical identity, one schedule per task,
all four dependency boundaries and signed lag, hierarchy/cycle rejection, exact
calendar dates, evidence-bound gate decisions and stale inputs, unknown coverage,
export equivalence and boundary records, missing native catalogs, canonical
profile composition, revision/checksum conflicts, HTTP methods/query validation,
and strict-read-only discovery boundaries. A cross-scope phase move regression
checks that its sole grouping edge moves while descendants, other task memberships
and the canonical schedule remain intact. Native task creation checks include
capacity preflight, archived-queue rejection, exact retry receipts, idempotency
conflicts, reopen, and committed-but-projection-blocked recovery.

## Browser integration

The browser scripts start their server and Playwright client in the same Bun
process against the built assets. The planning fixture creates a real task queue
and queued task sources through the existing tasks subsystem.

`smoke-planning-ui.ts` passed with no unexpected browser errors. It verifies:

- A virtualized Gantt: the initial scope has 46 rows, with 18 mounted row elements
  in the recorded viewport. Selection and editable cells remain usable when
  scrolling and at a 390-pixel viewport width.
- Inline inclusive start/finish dates, invalid-date rejection, unchanged Save,
  Escape, and keyboard Undo/Redo.
- A pointer-drag date proposal that waits for explicit Save.
- Attaching, moving and removing scope membership while preserving canonical
  task identity and native source bytes.
- A shared task using the same schedule across scopes and preserving the
  schedule's owning scope.
- An SS dependency with negative calendar-day lag and visible dependency arrows.
- Explicit prerequisite decisions with evidence, followed by an external source
  update that automatically makes the open readiness dialog show stale input.
- Saved-view membership, Include scope, Sources editing, and native task creation
  followed by separately guarded phase membership. Creation assertions check
  queue, title, description, owner, definition of done, initial status, native
  parent and deadline.
- Equivalent JSON/YAML downloads, the same identities in All model, and shared
  Find navigation between scopes.

The test uses ordinary native source publication and SSE. It does not force
reconciliation or use a screenshot/frame workaround to trigger refresh.

The existing `smoke-estimation-dialog-save.ts` and
`smoke-estimation-idle.ts` also passed against the combined implementation.
Four unchanged estimation dialogs made zero mutation requests. Changed dialogs
retained minimal deltas, durable acknowledgements and Undo/Redo; a stale changed
draft received the expected HTTP 409 and was retained. The idle test coalesced
two external changes into one read, retained all 35 node DOM objects and the
palette, canceled an in-flight read during activity, and published the latest
result without regressing history or ordinary graph navigation.

## Idle scheduler regression

Native `requestIdleCallback` could stop firing with a read-only modal open. The
new deterministic regression failed with the previous implementation. The browser
clock now races the native callback with a cancellable 250 ms fallback and caps
each supplied time budget at 6 ms. The queue still requires its 200 ms quiet
interval before starting work. New input, replacement and disposal cancel both
contenders; expired native deadlines do not reset the fallback indefinitely.

All 11 scheduler tests pass, including start/checkpoint starvation, native-first
races, exhausted deadlines, continuous input, replacement, scoped disposal and
the non-native fallback. These are cooperative slices: a job must use its
checkpoints and check whether it is still current before publishing async output.
Durable writes and edit acknowledgements do not run in this optional-work queue.

## Reproduce

```sh
bun run typecheck
bun scripts/build-editor.ts
bun scripts/build-server.ts
bun test src/diagrams/__tests__ --timeout 60000
bun test src/subsystems/progress/queue/__tests__ \
  src/__tests__/planning-native-semantics.test.ts \
  src/__tests__/planning-task-bridge.test.ts \
  src/__tests__/diagram-parse-cache.test.ts \
  src/__tests__/diagram-native-profile.test.ts \
  src/__tests__/editor-mcp.test.ts --timeout 60000
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-planning-ui.ts
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-estimation-dialog-save.ts
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-estimation-idle.ts
BUN_BIN=/path/to/bun python3 scripts/smoke-stdio.py
BUN_BIN=/path/to/bun OBJECT_MCP_CLI=dist/cli.js python3 scripts/smoke-stdio.py
```

Browser scripts save their machine-readable observations and screenshots beneath
`.tmp/`. The compact integrated observations are also retained in
[verification-results.json](verification-results.json).

## Measurement limits

The separate [performance report](performance.md) measures pure planning
derivation and row-window selection. Its 10,000-item cases exercise helpers
beyond the unchanged native admission limits and are not end-to-end browser or
Save benchmarks. The browser checks above establish behavior and bounded row
mounting, not a production latency guarantee. Estimation Save timings and their
recorded source version remain in the
[dialog performance report](../estimation-diagrams/dialog-performance.md).
