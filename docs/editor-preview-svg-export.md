# Editor previews and rendered SVG export

## Scope

Every referenced-view occurrence renders a preview in the editor canvas and in
the browser's **Export SVG** download.
It does not add a new export service or change the HTTP/MCP export contract.
Supported native modeling views continue to use their existing derived-scene
exporter; the browser capture path applies to graph canvases.

## Preview policy

| Context | Referenced-view previews | Markdown and structured content |
| --- | --- | --- |
| Outer editor canvas | A preview for every reference occurrence | Existing display choices; reads limited to four concurrent requests |
| Embedded target view | Zero further previews | Cards only; no body reads or HTML content rendering |
Repeated occurrences of one target reuse a single rendered preview within one
projection or render. Occurrences are bounded by the model's own entity limits
and each target's existing node, edge, and byte limits; a target can still show
its existing omission notice when its own preview is too large. Markdown/content
embeds are independent of referenced-view previews.

The shared policy lives in
[`preview-policy.ts`](../src/diagrams/preview-policy.ts). The graph projection and
SVG renderer both use it. The terminal embedded context has a budget of zero,
so preview-in-preview rendering stays disabled.
Same-view cycles retain their explicit cycle message. Cross-view cycles stop at
the first embedded target; references within that target remain ordinary cards.

## Investigation: why the old download omitted content

The editor previously called the same pure `compileSvgExport` function as the
server. That compiler rebuilds SVG from the model through `renderViewSvg`. It
knows graph shapes, routes, ports, captions, and bounded local referenced-view
thumbnails. It has no browser DOM, no resolved CSS, and no asynchronous rendered
Markdown or structured-content surfaces. Cross-model references also depend on
the editor's read-only `/view-preview` endpoint.

The canvas has the missing information, but simply serializing its current DOM
is insufficient. Viewport culling temporarily detaches off-screen objects;
overview zoom can detach labels; pan and zoom live on the viewport transform;
Markdown styling comes from editor stylesheets; and a cross-model image URL
would stop working after the downloaded file leaves the editor.

## Implemented export path

The existing compiler still validates the view, scope, supported renderer,
node/edge limits, and confirmed-versus-working snapshot metadata. For graph
canvases, the browser replaces its drawing with a capture of the rendered graph:

1. Wait for the current working render and pending content-preview reads.
2. Restore the retained full scene, including off-screen nodes and overview-hidden
   captions, for a synchronous capture. Restore ordinary culling afterward.
3. Copy the logical export scope under the same theme ancestors, remove editing
   controls and transient selection/hover state, and resolve its computed styles.
4. Remove the viewport's pan/zoom transform and derive bounds from the full copied
   graph. Preserve object positions, routes, SVG masks, ports, and content panels.
5. Package referenced-view image bytes into the SVG with bounded, deduplicated
   same-origin preview reads. The file does not retain editor API image URLs.
6. Preserve export metadata, serialize XML, and enforce the final output-size
   limit before offering the download.

The current model, view, canvas, filter, and display settings are checked across
asynchronous preparation. A changed view causes a retry message, preventing
metadata for one view from being attached to a different captured scene.
Preparing an export does not save the model, refresh target queries, or run a layout.
An unfinished layout preview or active editing gesture must be finished or
cancelled before export. Those temporary positions have no working-snapshot
metadata, so the editor does not label them as confirmed geometry.

Cross-model previews are observed again through the read-only preview endpoint
during export: the canvas keeps their image URL, not the original response bytes.
If another model changed after its image loaded on screen, the exported target
can reflect the newer observation. Its revision footer travels with the image;
the main graph still uses the guarded current/working snapshot. Duplicate
references share one export read, and the temporary styling copy does not issue
additional image requests.

## Content retained

| Content visible in the graph | Download behavior |
| --- | --- |
| Markdown headings, paragraphs, lists, code, and tables | Preserve the sanitized rendered HTML and its computed styles |
| Structured facts and attribute tables | Preserve the rendered labels, values, layout, and styling |
| Expanded node slots and references | Preserve the displayed node content and port presentation |
| Local referenced views | Include the existing bounded target image |
| Cross-model referenced views | Package the read-only target preview so the image works without the editor |
| Empty, unavailable, or budget-limited content | Keep the explicit state already displayed by the preview |
| Off-screen objects and overview-hidden captions | Include them when they belong to the logical export scope |
| Temporary visibility filter | Export only the logical members admitted by the filter |
| Pending local edits | Preserve working geometry and the existing sync/confirmed-base metadata |
| Selection rings, resize handles, hover targets, and gesture overlays | Exclude them from the drawing |

Content clipping and target omission notices remain the same as on the canvas.
Export does not expand a preview into the entire underlying document or render
embeddings inside a referenced view. Markdown image syntax continues to produce
sanitized image links rather than loading remote images.

## Bounds and compatibility

Graph downloads request the existing maximum export budget of 4 MiB. The final
serialized artifact and its export envelope must fit; exceeding the limit blocks
the download with an explanation instead of silently discarding nodes or previews.
The shared export API's default budget remains unchanged. Content waits and
preview-image reads have bounded timeouts. An export timeout leaves canvas-owned
source reads running, and a closed canvas rejects its pending export waiters.

Markdown and structured content are XHTML inside SVG `foreignObject` elements.
This preserves browser layout, selectable text, and vector graph geometry without
introducing a second Markdown layout engine. It requires a viewer that supports
XHTML within SVG. The SVG standard permits foreign content but does not require
every SVG renderer to support arbitrary embedded formats; consequently this is
not a claim of identical rendering in every illustration application or converter.
Fonts remain the configured font family/fallbacks; font files are not bundled.

The HTTP/MCP SVG endpoint remains useful for static model exports and native
modeling scenes. It does not execute a browser or acquire the browser's rendered
Markdown/content. Browser **Export SVG** is the path for those previews.

## Relevant implementation

| File | Responsibility |
| --- | --- |
| [`preview-policy.ts`](../src/diagrams/preview-policy.ts) | Shared referenced-view policy (unbounded outer, zero embedded) |
| [`glsp/diagram-projection.ts`](../src/diagrams/glsp/diagram-projection.ts) | Outer canvas admission and fallback captions |
| [`svg-preview.ts`](../src/diagrams/svg-preview.ts) | Terminal embedded target rendering |
| [`client/embedded-memory.ts`](../src/diagrams/client/embedded-memory.ts) | Shared source reads, bounded concurrency, export settlement |
| [`client/geometry-painter.ts`](../src/diagrams/client/geometry-painter.ts) | Temporarily restore off-screen geometry and hidden detail |
| [`client/rendered-svg-export.ts`](../src/diagrams/client/rendered-svg-export.ts) | Capture, styles, scope, bounds, and packaged image resources |
| [`client/svg-export-ui.ts`](../src/diagrams/client/svg-export-ui.ts) | Validation, metadata, final budget, and download |

## Focused verification

Run the preview and settlement regressions with:

```sh
bun test src/diagrams/__tests__/embedded-view-preview.test.ts \
  src/diagrams/__tests__/embedded-memory-client.test.ts --timeout 60000
```

The browser smoke uses the actual editor and read-only target-preview endpoint,
then reopens the downloaded SVG as standalone XML without editor CSS. It covers
Markdown and structured attributes, off-screen content, local and cross-model
references, absence of nested embeddings, logical scope, preserved viewport/model
state, bounded image reads, changed-view rejection, and the final byte budget:

```sh
bun run typecheck:diagram
bun run build:editor
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-rendered-svg-export.ts
```

The existing SVG compiler, bounds, HTTP/MCP, embedded-content geometry, and
working-export tests remain applicable to the unchanged shared export contract.

## Standards consulted

- [SVG 2, embedded content and `foreignObject`](https://www.w3.org/TR/SVG2/embedded.html#ForeignObjectElement): foreign content, its containing block, transformations, namespaces, and viewer support boundaries.
- [SVG 2, processing modes](https://www.w3.org/TR/SVG2/conform.html#processing-modes): external-resource restrictions and data URL behavior, which motivate packaging preview images.
- [MDN, `XMLSerializer.serializeToString`](https://developer.mozilla.org/en-US/docs/Web/API/XMLSerializer/serializeToString): XML serialization preserves element and attribute namespaces, including XHTML within SVG.
