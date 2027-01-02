# Export a view or make a presentation copy

Use live schemas and the mounted profile. For other operations see the [recipe index](recipes.md).

## SVG view export

Discover `diagram_get_svg_capabilities` and read the requested view before
exporting. Use the model's registered ID and the exact saved view ID; `@all`
selects the model's All-view projection. For example:

```json
{
  "modelId": "my-model",
  "request": {"viewId": "main"}
}
```

Pass that input to `diagram_export_svg`. Optional `nodeIds` and `edgeIds` are
occurrence IDs from that view; include both endpoints of every explicitly
selected edge. Inspect `completeness`, diagnostics, and the manifest's view,
scope, revision, and checksum before handing off the `image/svg+xml` artifact.
Blocked results contain no truncated substitute. An export is read-only and
does not make source data or layout changes.

In the editor, the **Export view** icon beside Auto layout offers **Export SVG**
and **Export Mermaid…**. SVG includes the current logical view, including
off-screen members; a visibility filter limits its scope. Working exports
identify pending content in their filename and metadata. Check group
backgrounds, connections above those backgrounds, member cards, and captions
in the resulting image. Mermaid opens a scope and representation review before
downloading its source.

### Presentation copy

When a presentation artifact is requested, start from a complete, verified
export. Keep the native export unchanged. Use the [SVG frame](../assets/presentation.svg)
for a separate derivative, never as a renderer for a blocked export.

1. Set a meaningful title, accessible description, language edition, profile
   pin, model/view IDs, revision and checksum from the reviewed result. Label
   the copy as a derivative. Replace all example text and escape XML values.
2. Insert the exported SVG as a nested viewport at the marked position. Keep
   its `viewBox`, aspect ratio, definitions, styles, labels, geometry, IDs and
   arrowheads. Ensure frame IDs and styles do not collide or leak. Do not
   embed scripts, external resources or unsafe markup.
3. Use the heading band for actual sections or column names, the footer for
   a concise notation key and verified implementation identifiers. Adapt sizes
   to the content. Do not invent boundaries or imply a sequence by proximity.
4. Compare the result with the original manifest and drawing at delivery size.
   Check text bounds, contrast, group fills, joins and markers. Report the
   artifact path, source token, inspected scope and any unverified visuals.
   This does not edit the saved view or replace the authoritative export.
