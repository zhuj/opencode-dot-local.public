# Overview label detail

At very small zoom, captions still cost SVG layout work even when their letters
are too small to read. The editor now retains those text elements outside the
active SVG tree below 25% zoom and restores them at 30%. The gap prevents small
wheel movements around a threshold from repeatedly attaching and detaching text.

Node captions, type descriptions, named-slot labels and edge captions use this
policy. Shapes, type symbols, named-slot hit targets, edge hit paths, arrowheads,
editing controls, accessible titles and source data remain available. Hovered,
selected and search-highlighted objects reveal their labels at any zoom.
Offscreen search matches do not force their whole groups back into the viewport.

**View actions → Always show labels** disables automatic text suppression. The
choice is stored in the current browser; changing it does not write a model
operation or change the source revision.

## Retained rendering contract

Text is retained with its original DOM and virtual-DOM identity behind a comment
placeholder. It can also be retained inside a node/edge group that viewport
culling has detached. Every ordinary renderer patch, release and viewer disposal
restores the original child sequence first. Incremental geometry checks recognize
retained text and its descendant spans as present, so a pan does not fall back to
rebuilding the entire diagram merely because captions are hidden.

The complete bounds are measured before text is retained. Full source updates,
font changes, selection changes and other unsupported visual changes still use
the complete renderer. Search detail is local viewer state rather than an
attribute added to the shared model.

## Verification

The focused renderer suite passes 16 tests across four files, covering retained
subtrees, nested viewport detachment, exact restoration, mutable route-cache
invalidation, full-render equivalence, idle writes and viewer disposal.

The expanded real-browser smoke passes 17 checks. In addition to the existing
gesture/persistence checks, it uses genuine wheel, pointer, search and checkbox
input to verify:

- The original text objects return after zooming in.
- Text restores inside still-detached parent groups, then re-enters correctly.
- Moving from an edge path onto a restored overview caption has no missing-hover
  or missing-caption frames; the stationary pointer does not restart the hover
  event loop.
- Hover, selection and search matches reveal labels.
- The browser preference survives reload without a source write.
- An external semantic update while zoomed out produces fresh text on zoom-in.

```sh
bun test src/diagrams/__tests__/semantic-details.test.ts \
  src/diagrams/__tests__/geometry-render-cache.test.ts \
  src/diagrams/__tests__/geometry-viewer-lifecycle.test.ts \
  src/diagrams/__tests__/viewport-culling.test.ts
bun run build:editor
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-geometry-ui.ts
```

The browser benchmark accepts `--scenarios overview` for 30-step Fit pan and
wheel sequences, and `--label-mode all` for a full-label comparison. Optional
`--trace overview-pan-30 --runs 1` writes a diagnostic Chrome trace into the
explicit output directory. Traced runs are marked and should not be mixed with
untraced timing medians. Traces and screenshots may contain private model data.

Overview text suppression reduces label/layout work; it does not eliminate
the cost of rasterizing a dense graph. A separate CSS-only experiment removing
tiny node shadows did not materially improve Fit pan, so that change was not
retained. The remaining raster work is measured separately from JavaScript and
document layout.
