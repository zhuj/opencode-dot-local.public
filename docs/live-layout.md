# Live layout: keep settling and keep the result

Open **Auto layout → Start live layout** to adjust the current diagram while it moves. The live panel provides force controls, temporary pins, an optional **Keep settling** mode, and an explicit **Stop and keep layout** action. Closing the panel with **×** has the same save behavior as that action.

For directed flow, choose **Start hierarchical live layout**, or switch **Layout mode** to **Hierarchical** in the live panel. The four flow directions, crossing reduction, and automatic connection routing are described in [Hierarchical live layout](hierarchical-live-layout.md). Free remains the default for the original start action.

## Controls and feedback

| Control | Effect |
| --- | --- |
| **Keep settling** | Continue gentle automatic reheating while the arrangement is still making meaningful progress. Off at the start of a new live session. |
| Uncheck **Keep settling** | Stop automatic reheating and let the current simulation cool naturally. This does not add another burst of heat. |
| **Pause layout** / **Resume layout** | Temporarily stop or resume the simulation while retaining the checkbox and force settings. |
| **Reheat once** | Request a fresh burst of movement. The checkbox determines whether subsequent automatic reheating is enabled. |
| **Stop and keep layout** | Stop movement, save the final positions, wait for confirmation, and close the panel. |
| **×** | The same stop-and-save action. Its accessible name is **Close live layout and keep positions**. |
| **Fit diagram** | Adjust the viewport to the current arrangement. |
| **Pin selected** / **Unpin selected** | Hold selected occurrences in place or release them for the current live session. Dragging a node also pins it. |

The checkbox is intentionally separate from Pause and Stop: disabling repeated reheating allows a smooth cooldown; Pause freezes a session temporarily; Stop keeps its result and ends the session. The visible stop label states what happens to the diagram, and the close control uses the same implementation.

The panel reports **Settling** with the automatic reheat count while the option is enabled. **Stable** means the measured positions have remained quiet over a sustained interval. The checkbox stays checked after stability, but simulation ticks stop. A later force change, graph change, node edit, or **Reheat once** can wake the simulation again.

Persistent oscillation or constrained movement is reported as stalled rather than stable. The user can inspect the arrangement, adjust forces or pins, reheat it, or keep the current result. The normal cooling mode and the iteration safety limit also have distinct terminal reasons; neither is presented as evidence of convergence.

All controls and explanatory text use English. The panel remains usable on a narrow screen, and labels and buttons work with keyboard and assistive-technology navigation.

## How continuous settling stops

The solver measures actual node displacement, including motion within a window. It does not infer stability merely because the simulation's heat has decayed or because a fixed iteration count has elapsed.

While meaningful movement continues, a gentle heat pulse allows another settling interval. Stability requires consecutive quiet windows while there is still enough heat to reveal remaining movement. Pinned nodes remain fixed; a graph with no movable nodes can rest immediately. Repeated motion that returns to the same area without improving is distinguished from a stable arrangement.

The worker retains bounded batches and yields between them, keeping the UI available for Pause, Stop, force changes, and dragging. Hidden tabs pause simulation work. Returning to the tab respects a manual pause. Disabling **Keep settling** changes only the automatic-reheat policy; it preserves current heat and velocities.

The option is session-only. Saving or closing writes the resulting occurrence positions to the view; it does not save an instruction to restart continuous motion when the view is opened again.

## Closing commits the visible arrangement

Stopping follows a single ordered path:

1. Pause the worker and capture its newest accepted frame.
2. Finish painting that final arrangement.
3. Submit the positions through the editor's existing guarded edit queue.
4. Wait for the model's confirmed geometry to match the submitted positions, including occurrence identity checks.
5. Rebuild the canvas from the current working projection and remove the temporary live overlay.

Positions use the editor's existing coordinate bounds and two-decimal persistence precision. The redraw does not restore the legacy GLSP geometry cache over a newer managed view. This matters when an optimistic edit has already appeared on the canvas but its server receipt or redraw is still in flight.

### Save recovery

If saving fails or remains unconfirmed, the current arrangement stays visible in a paused panel. The action becomes **Retry save and stop**. The close control also retries this save. Force and movement controls stay disabled while the retained arrangement awaits resolution.

An explicit retry rechecks the current model. A foreign geometry change, replaced occurrence, unresolved conflicting edit, or unknown write outcome is not silently overwritten. The draft remains available while the user resolves the conflict. A deleted view or retired canvas can still be discarded without waiting indefinitely for obsolete rendering or network work.

## Suggested workflows

**Arrange a newly filled view.** Start live layout, enable **Keep settling**, and adjust the preferred link distance. Wait for Stable, inspect the result, and choose **Stop and keep layout**. Reopen the view later to the saved arrangement.

**Keep an anchor while rearranging its surroundings.** Pin a central object or drag it to the desired position. Keep settling lets the remaining movable nodes adjust around it. Pause to inspect labels or relationships, then resume or stop and save.

**Make a small adjustment.** Leave the checkbox off and choose **Reheat once**. This preserves the existing one-cycle interaction for a diagram that needs only a small change.

**Review an arrangement during a slow save.** Stop the simulation and keep working with the visible final frame while the panel reports saving. It closes after confirmation. If the write is rejected, the same frame remains available for an explicit retry.

## Implementation and verification

- [Force simulation and convergence measurements](../src/diagrams/force-layout.ts)
- [Worker scheduling](../src/diagrams/client/force-layout-worker.ts) and [runner lifecycle](../src/diagrams/client/force-layout-runner.ts)
- [Live controls and stop/save lifecycle](../src/diagrams/client/dynamic-layout-ui.ts)
- [Authoritative layout confirmation](../src/diagrams/client/live-layout-confirmation.ts)
- [Canvas preview and managed redraw](../src/diagrams/client/canvas.ts)
- [Real-browser regression](../scripts/smoke-live-layout.ts)

Run the browser regression after installing the repository dependencies:

```sh
CHROMIUM_PATH=/path/to/chromium bun run smoke:live-layout
```

The regression checks continuous reheating, pause and checkbox interaction, stable worker idling, saved geometry after close and reload, delayed save confirmation, retained geometry after a rejected save, and explicit retry. It also checks narrow-screen controls and verifies that model objects and relationships are preserved.

### Recorded browser evidence

The recorded run uses six objects and five existing relationships. It confirms that both close actions keep the final view positions, a stable armed simulation stops ticking, and changing a force wakes it again. It holds a real layout HTTP request to check that the panel waits for the receipt, then deliberately rejects a later request with HTTP 422 and verifies an explicit retry of the retained arrangement.

The run has zero unexpected page or console errors and zero Content Security Policy violations. The expected rejection messages are recorded separately in the [browser observations](assets/live-layout-observations.json).

| Capture | Purpose |
| --- | --- |
| [Keep settling controls](assets/live-layout-keep-settling.png) | Enabled automatic reheating, status, Pause, Reheat once, and the explicit save-and-stop action. |
| [Stable controls at 390 pixels](assets/live-layout-controls-mobile.png) | The armed checkbox and Stable state on a narrow screen. |
| [Paused before closing](assets/live-layout-paused-before-close.png) | The arrangement immediately before the close action. |
| [Saved after closing](assets/live-layout-saved-after-close.png) | The saved canvas after the live preview has been removed. The regression also reloads and checks its coordinates. |
