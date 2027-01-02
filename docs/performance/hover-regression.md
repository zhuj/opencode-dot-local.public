# Stationary edge hover regression

The transparent edge hit path must stay 14 screen pixels wide in normal,
hovered and selected states. GLSP's stylesheet applied its visible-path hover
width to every path inside an edge. Its more specific selector shrank the hit
path from 14 pixels to 1.5 pixels. A pointer four pixels from the centerline
therefore stopped hitting the edge as soon as hover was enabled. Removing hover
enlarged the path again, repeating the cycle with no pointer movement.

The fix gives the hit path an explicit, more specific width in hover and
selection states. The visible route still uses its normal hover styling.
No listener suppression, delay, renderer replacement or source mutation is
needed.

## Controlled reproduction

Both runs used the supplied graph of 469 nodes and 1,253 edges, the same isolated
edge segment and pointer location, and a stationary 2.2-second observation
window. Entry into the edge is outside that window. The candidate JavaScript
bundle is byte-identical to the preceding build; only the CSS changed.

| Stationary-window measurement | Before | After |
| --- | ---: | ---: |
| `pointerover` + `pointerout` + `mouseover` + `mouseout` | 324 | 0 |
| Changes to the edge hover class | 81 | 0 |
| Instrumented main-thread task time | 1,915.6 ms | 7.9 ms |
| Hit-path stroke width | Alternates 14 / 1.5 px | 14 px |
| Same hit-path DOM node remains attached | Yes | Yes |

These are one controlled reproduction per build, not statistical medians. The
task-time measurement includes the probe's computed-style reads; the event
counts are actual browser events. The first 2.2-second entry dwell is excluded;
the measured stationary windows were 2,216.0 ms and 2,204.8 ms respectively. The
unchanged DOM node and absence of child-list changes identify CSS hit testing,
rather than DOM replacement or viewport culling, as the trigger.

## Repeatable regression check

`scripts/smoke-hover-ui.ts` creates a disposable synthetic model and exercises
stationary hover, leaving the edge, caption/marker traversal, selection handles,
zoom, and viewport exit/re-entry. It checks browser errors and verifies that the
interactions send no persistent source operations. It accepts alternate compiled
assets through `HOVER_UI_DIST`.

```sh
bun run build:editor
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-hover-ui.ts
```

The uploaded model, edge identifiers, source content, screenshots and raw trace
remain outside the repository.
