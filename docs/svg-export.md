# SVG export

Use **Export → SVG** beside **Auto layout** to download the current logical diagram. The same menu opens the existing **Mermaid…** dialog. Both exports remain available through the workspace action menus.

SVG export preserves the graph view's saved card geometry, group frames, ports, connection paths, markers, relationship captions and multiplicity/influence labels. Offscreen nodes are included. The current logical filters and Structree/slot display settings apply; viewport virtualization does not determine export membership. Exporting does not arrange nodes, reroute edges, refresh a view's sources, save a model or upload the file.

As on the canvas, a composition, aggregation, or equivalent membership connector is implicit when its member is inside the owning group frame. Graph SVGs omit that connector while retaining other relationships. Moving the member outside makes the connector visible again. The manifest's edge count and rendering limits refer to the visible connections; the model's relationships and saved routes remain unchanged.

## Snapshots and filenames

The browser exports the current snapshot. Pending local edits produce a working export with explicit sync metadata. The SVG's `<metadata>` element identifies the model, view, revision, checksum, presentation and scope. For working exports, the revision and checksum identify the last confirmed model; they do not claim to hash the local working geometry.

Filenames use sanitized model and view IDs:

- Confirmed view: `my-model-main.svg`.
- Working view: `my-model-main-working.svg`.
- All model: `my-model-all.svg`.

The HTTP and MCP services read confirmed snapshots. A server request for `snapshot: "working"` is rejected, because only the browser has the pending local edits.

## Renderers

| Active presentation | Export behavior |
| --- | --- |
| Graph | Uses the shared SVG renderer with the view's stored geometry and the requested display options. |
| Use case, data type, class, sequence, ER | Uses the same derived modeling scene as the canvas. The result records `geometry: "derived-scene"`; stored graph positions do not control these canvases. |
| Structree or Structree with slots | Uses the graph representation, including when the underlying view type has another native renderer. |
| Native estimation, planning, table, matrix, kanban, swimlane | Returns an explicit unsupported-renderer diagnostic. Open its graph presentation or use the available Mermaid representation. |

Referenced-view embeds retain the shared renderer's bounded, one-level preview behavior and its visible omission captions. External referenced models are not fetched by the pure SVG compiler.

## Complete output and limits

An export returns a complete artifact or a blocked result with no artifact. It does not download the smaller preview produced by a count or byte limit.

| Limit | Default | Maximum |
| --- | ---: | ---: |
| Node occurrences | 2,000 | 2,000 |
| Edge occurrences | 4,000 | 4,000 |
| Complete SVG artifact and JSON metadata | 1,048,576 bytes | 4,194,304 bytes |

The byte limit may be reduced to 4,096 bytes. A blocked result explains whether to narrow the logical scope, increase a limit or choose a supported presentation. Ordinary embedded previews retain their existing smaller limits; requesting a full SVG export does not expand every preview.

## HTTP API

Read capabilities with `GET /api/export/svg/capabilities`. Export a confirmed view with:

```http
POST /api/models/my-model/export/svg
Content-Type: application/json
X-Diagram-Client: 1

{
  "viewId": "main",
  "snapshot": "confirmed",
  "display": {"mode": "subsystem"},
  "limits": {"bytes": 1048576}
}
```

The endpoint uses the existing host, origin, JSON content-type and client-header guards. It accepts the same ordinary view ID or `@all` used by view resolution. Unknown request fields are rejected. A caller cannot supply a filesystem path or output filename.

The JSON result contains:

- `artifacts`: complete files with `filename`, `mediaType: "image/svg+xml"` and `content`.
- `manifest`: `dot-local.svg-export.v1`, source identity, snapshot kind, view/presentation, counts, limits and file byte counts.
- `diagnostics`: records with `code`, `severity` and `message`.
- `completeness`: `complete` or `blocked`.

Optional `nodeIds` and `edgeIds` are **occurrence IDs in that view**. They are not semantic entity or relationship IDs. Omitting both exports the complete saved logical view. Selecting nodes includes the connections whose endpoints are both selected unless an explicit `edgeIds` list is supplied. Unknown occurrences and explicitly selected edges with missing selected endpoints block the export instead of disappearing silently.

## MCP tools

`diagram_get_svg_capabilities` returns the supported renderers and output budgets. `diagram_export_svg` sits beside `diagram_export_mermaid`:

```json
{
  "modelId": "my-model",
  "request": {
    "viewId": "main",
    "display": {"mode": "structree-with-slots"},
    "limits": {"bytes": 1048576}
  }
}
```

Both SVG tools advertise read-only behavior. The export result uses the same artifact field names as Mermaid, so clients can save the returned `content` under its `filename`. Large responses keep the complete artifact in `structuredContent`.

## Shared implementation and verification

`compileSvgExport` in `src/diagrams/export/svg.ts` is the browser-safe compiler. It accepts a frozen snapshot and profile, the request, and optional current logical `projection`/working `sync` context. `exportModelSvg` adds only confirmed model/profile resolution for HTTP and MCP.

Focused checks cover stored geometry and group layering, escaping, named slots, full relationship captions and supplementary labels, working metadata, current-view/filtered scope, All model, output above preview limits, fail-closed budgets, native renderer selection, HTTP guards, MCP registration and absence of writes:

```sh
bun test src/diagrams/__tests__/svg-export.test.ts src/diagrams/__tests__/svg-export-http.test.ts src/diagrams/__tests__/svg-export-mcp.test.ts
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-export-menu-ui.ts
```

The browser smoke downloads and inspects actual SVG and Mermaid files, checks view isolation, and exercises menu focus, keyboard navigation and the narrow toolbar. It also downloads SVGs with `crypto.randomUUID` and `crypto.subtle` unavailable, using the shared `getRandomValues` UUID fallback required on ordinary HTTP origins.
