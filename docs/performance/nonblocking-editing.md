# Nonblocking diagram editing

## Behavior

Diagram edits now enter a local working model before awaiting a backend save. A newly created object is an actual selectable node: it can be renamed, moved, connected, edited again, or removed while earlier writes are pending. Nodes and edges keep sync indicators until their own outstanding changes settle. General, estimation, and planning views share this coordination model.

The implementation separates local acceptance from durability. It improves interaction latency without claiming faster disk writes, indexing, or backend throughput. The authoritative revision and checksum remain server values; a separate local generation orders presentation updates.

## Edit and acknowledgement path

| Stage | Work | Scheduling |
| --- | --- | --- |
| Local admission | Check local structure and prerequisites, retain its intent and touched-field guards, record history, project the working document | Immediately on input |
| Canvas update | Reuse unchanged graph elements, apply a graph delta, render per-object sync marks | Coalesced within the current event turn |
| Durable send | Prepare against the latest confirmed snapshot and send its revision/checksum guards | One request at a time per model; input remains available |
| Receipt | Apply a delta to its confirmed baseline, settle only the matching edit, replay newer local intent | When the response arrives |
| Derived maintenance | Refresh surrounding panels, usage information, history byte accounting, and redundant model reads | After inactivity, in cancellable slices |

[OptimisticEdits](../../src/diagrams/client/optimistic-edits.ts) owns the ordered intent layers. Dependencies come from overlapping reads and writes, so a child can depend on its pending parent and an edge can depend on pending endpoints. Later edits to the same object remain layered above an earlier acknowledgement. Independent edits can proceed after a failed or uncertain edit when a fresh authoritative read permits them.

The [main coordinator](../../src/diagrams/client/main.ts) admits work synchronously and pumps the guarded transport separately. A receipt is decoded against the confirmed snapshot used for that request, never against a working document containing later edits. Existing model events request reconciliation; they do not replace a working canvas with an unmerged server graph. Source publication ordering continues to distinguish durable source state from later index publication.

## Canvas and gesture handling

General rendering uses the same [diagram projection](../../src/diagrams/glsp/diagram-projection.ts) as the backend. [WorkingGraph](../../src/diagrams/client/working-graph.ts) retains unchanged schema objects and adds browser-only sync marks. The renderer patches changed objects rather than replacing the whole editor session.

Palette and free connection gestures validate against the working document, so pending nodes are eligible endpoints. Existing endpoint identity, type, and port validity are checked when a publication arrives; an unrelated save acknowledgement does not cancel an active connection. Selection and geometry completion may await the corresponding **local render generation**. That wait preserves pointer feedback until the accepted graph is displayed and does not await a backend response.

Estimation and planning renderers receive the same working snapshots and sync marks. Planning task creation and native attribute dialogs have dedicated transport adapters: they display accepted diagram changes immediately while preserving their canonical source endpoints and source-checksum validation. The generic raw Sources editor keeps its separate schema/body save workflow.

JSON and YAML exports are generated from the current working estimation/planning snapshot. They include accepted pending edits, including a new scope whose backend creation has not completed. An optional `sync` section identifies pending or failed work and explicitly labels `model.revision`/`model.checksum` as the last confirmed baseline rather than a checksum of the local draft. Existing canonical node/edge data and spreadsheet rows retain their versioned schema.

## Failures, cancellation, and history

A validation or version-conflict rejection removes only the rejected effect from the working model. Later dependent edits retain an issue state for review; unrelated edits are not rolled back. A timeout, lost connection, or unreadable success response is an unknown outcome. Its visible intent remains marked as unconfirmed, a read reconciles saved state, and the mutation is not automatically posted again.

Unsent intent can be cancelled. Undoing an already dispatched edit creates a guarded compensating edit. Redo can cancel an unsent compensation, avoiding an unnecessary write. History replay changes only the fields belonging to that transition and preserves unrelated later changes. The nonmodal sync panel exposes pending, failed, blocked, conflicting, and unconfirmed work without locking editing.

The queue is bounded: each model accepts up to 256 outstanding edits and retains up to 64 failed issues by default. Pending intent lives in browser memory. This change does not provide a durable offline outbox or recovery of unsaved intent after a browser process exits.

## Delete shortcuts and scope

Deletion scope is explicit and independent of whether other edits are still waiting for sync:

| Selection and view | Delete | Shift+Delete |
| --- | --- | --- |
| Nodes or edges in a saved view | Remove their occurrences from this view; retain canonical objects and their occurrences in other views | Ask for confirmation, then delete the canonical objects and remove their occurrences everywhere |
| Nodes or edges in All model | Explain that this aggregate cannot hide objects; send no mutation | Ask for confirmation, then delete the canonical objects everywhere |
| A selected edge bend | Remove the bend from the current route only | Ask for confirmation, then delete the selected relationship everywhere |

Deleting a canonical node also removes its connected canonical relationships and their occurrences. Cancelling the confirmation sends no deletion. Once confirmed, the working model removes the affected objects immediately, including in other views opened while the backend request is still queued. Sync errors use the same rollback and review behavior as other edits. The confirmation establishes deletion scope; it does not wait for earlier saves.

Estimation applies node removal to the selected branch and shows its node count before global deletion. Planning removes the selected row; deleting a phase everywhere preserves the contained tasks and their schedules while removing the phase's grouping relationships. **Remove from scope** remains a separate planning command for changing grouping membership.

Native source records and source-field relationships retain their source-editor ownership rules. Global diagram deletion directs those objects to their source workflow and does not partially remove their placements.

## Inactivity work and remaining costs

The existing [idle work queue](../../src/diagrams/client/idle-work.ts) starts optional work after 200 ms of quiet and uses approximately 6 ms slices. Input or a newer job aborts stale work; jobs check their generation before publishing and resume through checkpoints. Durable writes, acknowledgement handling, and essential object rendering do not wait for this queue.

Projection still visits the visible graph, and immutable map changes and dependency checks have costs that grow with model size. The caches avoid rebuilding unchanged elements; they do not make every edit constant-time. Large-archive CPU and memory behavior requires its own representative measurement. This change specifically removes backend response time from the normal local editing path.

## Verification and synthetic timing

[smoke-smooth-editing.ts](../../scripts/smoke-smooth-editing.ts) runs the real browser against isolated storage. It holds the first request before backend execution while creating A and B, renaming A twice, dragging A, and connecting A to B. It releases guarded writes individually and observes the DOM for stale label, position, or edge repaint. It also exercises known rejection with unrelated success, an unknown outcome without reposting, Undo/Redo while a write is held, and palette/auto connection completion across an earlier acknowledgement.

The deletion regression shares nodes and relationships across two saved views. It verifies view-only removal preserves canonical data and the other view, cancellation sends no mutation, and confirmed global removal updates every view while an earlier save is held. It separately verifies All model's explanatory Delete behavior, confirmed global deletion from All model, and the distinction between deleting a selected bend and deleting its relationship.

The [estimation](../../scripts/smoke-estimation-ui.ts) and [planning](../../scripts/smoke-planning-ui.ts) browser suites additionally cover queued parent/child edits, shared objects in All model, and scheduling a newly created native task before its creation reply arrives. [Coordinator](../../src/diagrams/__tests__/optimistic-edits.test.ts), [working graph](../../src/diagrams/__tests__/working-graph.test.ts), and [history](../../src/diagrams/__tests__/optimistic-history.test.ts) unit coverage exercises projection, dependency ordering, authoritative normalization, snapshot ordering, and history replay.

One passing General regression run on 2026-11-28 produced these synthetic samples:

| Interaction | Input to observed DOM change | Input to next frame opportunity |
| --- | ---: | ---: |
| Create A | 14.1 ms | 26.7 ms |
| Create B while A waits | 9.8 ms | 14.0 ms |
| Rename pending A with Enter | 3.7 ms | 9.5 ms |
| Rename pending A with Save | 3.0 ms | 12.0 ms |

The fixture grew from one to three topic nodes and one relationship, used headless Chromium 158.0.8127.0 at 1600 × 1050, and held all initial backend work. Timings begin at window capture of the input event and end when a MutationObserver sees the canonical node or label. The animation-frame callback records a rendering opportunity, not measured pixels on screen. These are single samples from a small synthetic fixture, without CPU/network throttling; they are not archive measurements, backend latency, before/after ratios, or population percentiles. Drag and edge-creation behavior is asserted, but its transient preview timing is not used as a committed-object latency claim.

Run after building the editor:

```sh
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-smooth-editing.ts
```

The script writes its observations and screenshot to `.tmp/smooth-editing-smoke/`.

## Validation record

The full build and both TypeScript configurations passed. General, estimation, and planning real-browser suites passed with held mutation requests, including rejection, unknown outcome, local history, navigation, and native task scheduling. The final estimation and planning runs also downloaded JSON and YAML before releasing their held requests: both formats included the latest pending objects and edits, identical export content, and exact sync counts. Seven focused coordinator, history, connection, projection, operation, task-preview, and export suites passed all 60 tests with 283 assertions.

The repository-wide test run completed with 2,582 passing tests, two optional ONNX skips, and three reported failures. One failure was a pre-existing scan-spy assertion that assumed directory reads start in a fixed order despite bounded concurrency. The assertion now checks the exact directory set while retaining deterministic-result assertions; all 14 affected source-graph and library-boundary tests passed on the focused rerun. The other two fixtures require binding filesystem Unix sockets, which this execution environment refuses; their production code and tests were unchanged.
