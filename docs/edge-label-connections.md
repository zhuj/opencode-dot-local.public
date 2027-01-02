# Connections to edge labels

A relationship can be used as either endpoint of another relationship. In a diagram, the attachment belongs to the existing relationship's label. This supports annotation → edge, edge → node, and edge → edge connections without drawing a separate relationship card.

## Annotate an existing edge

1. Place an annotation node and fill in its text.
2. In the palette, choose **All systems** and search for **Annotates**. Select that relationship tool, then click the annotation and the target edge's caption.
3. The annotation connector meets the caption boundary. It follows the caption when the label is dragged, when an endpoint node moves, and after layout or reload.

The **Auto** relationship tool also accepts captions: click the first node, port, or edge label, click the second endpoint, then choose a compatible relationship. The direction shown in that picker determines which endpoint is the source. Existing relationship type restrictions still apply.

Drag the caption normally to position it freely. Hold **Ctrl** (Windows/Linux) or **Command** (macOS) at drag start to slide it along the visible edge while keeping its distance from the curve. On release, the editor saves the segment and position within it. You can also edit these values in the edge inspector.

In **Caption position and appearance**, select **Custom** to edit the segment, the percentage along it, and the offset. Opening Custom shows the current caption position without moving it. The first position edit saves a custom placement. Select **Auto** to clear it and let the editor place the caption. Alignment and background remain available in either mode.

On a **Smooth** edge, the offset is measured perpendicular to the visible curve at the selected position. Zero centers the caption on the curve. Moving a route point keeps the saved offset; the caption follows the changed curve instead of getting a new offset. Existing straight-segment placements keep their original meaning until you edit the caption position.

Drag the small connection handle beside the caption, or hold **Alt** at drag start, to start a connection instead. Alt takes precedence over Ctrl/Command. Existing edge selection, bend editing, and endpoint reconnection remain available.

Use the edge inspector’s caption settings to follow the local direction of the edge or show the text in a solid white box with a border that matches the edge. The options are independent and apply only to this appearance of the edge. Existing captions stay horizontal and unboxed unless you change them.

An edge with no displayed caption has a small join at its route midpoint. If a label placement was previously saved, that placement remains the join location even while the text is hidden. Creating or displaying a join does not insert a relationship type name or create a new semantic object.

## Examples

| Connection | Example | Endpoint identity |
| --- | --- | --- |
| Annotation → edge | Explain why an application serves a business process | The annotation and the existing serving relationship |
| Edge → node | Relate a data flow to a policy or requirement | The existing flow and the policy node |
| Edge → edge | Relate two interactions, dependencies, or assertions | Both existing relationship identities |

Connections are independent relationships. Editing or deleting an annotation connector does not replace or convert the relationship it explains.

## Occurrences and persistence

Semantic endpoints reuse the existing canonical relation-object identity, produced by `relationObjectId(relationshipId)`. The projected object's type is `universal:relation`; its only backing property is `relationshipId`. There is no second editable source object for the label.

A saved diagram still has node and edge occurrences. The label attachment is represented by a relation-object node occurrence with a view-local hint:

```json
{
  "nodeHints": {
    "relationship-label-endpoint": {
      "edgeOccurrenceId": "serving-appearance"
    }
  }
}
```

The hint points to an **edge occurrence**, not only its semantic relationship ID. If the same relationship appears twice in a view, clicking one caption attaches to that exact appearance. The server validates that the hint and relation-object identity refer to the same backing relationship. A node, named port, or unrelated relation object cannot claim that attachment.

The stored occurrence bounds are a finite fallback. Displayed bounds come from the backing edge's current route, caption policy, and saved label placement. Rendering never writes those derived bounds into the source document. A connector meets the caption's actual rectangular outline, including when it is rotated. Its axis-aligned envelope is still used where layout and export need overall bounds. The interactive canvas and standalone SVG use the same attachment calculation.

The **All model** projection automatically places referenced relation objects at the matching edge labels. In an ordinary saved view, a relation object placed as a standalone card keeps that presentation unless its occurrence has the attachment hint. Both forms can coexist without changing the semantic identity.

## Editing, layout, and export

- **Movement:** Moving the backing edge, one of its nodes, or its label updates attached connectors. Orthogonal terminal bends are recentered from the derived caption geometry; explicit geometry in a layout or history operation remains authoritative.
- **Layout:** Label endpoints do not occupy their own grid cells, ranks, force-simulation bodies, or node-obstacle rectangles. Layout arranges the real cards and backing routes, then updates dependent automatic connections. Standalone relationship cards remain ordinary layout participants. Manual-route protection also protects the real endpoint geometry that defines the joined label.
- **Nested connections:** A link between edges can itself receive another connection. Layout resolves the preceding attachment levels first. Existing semantic cycles remain legal; geometry resolution uses a bounded deterministic fallback to avoid recursion or frame-to-frame drift.
- **History and reuse:** Undo/redo retains the relation identity and attachment hint. Reusing a selection or copying a view remaps an attachment to the corresponding copied edge occurrence. The existing restriction against independently cloning a projected relation object remains in place.
- **Removal:** Removing a backing edge appearance also removes its label endpoint occurrences and dependent appearances in that view. Semantic deletion keeps the existing reference checks: a backing relationship that is still referenced must first have those references removed.
- **Export:** SVG retains the resulting connectors and captions and strips the interactive join handles. The exported geometry follows the same caption-boundary attachment rules as the canvas.

The automatic routing quality metrics describe the primary routes between real cards. Derived edge-label connectors are attached after that placement and routing step; their terminal repair does not trigger another backing-route optimization.

## Verification

The regression coverage checks direct and transitive endpoint identity, exact occurrence bindings, server and optimistic operation handling, persistence and view reuse, caption geometry, layout exclusion, direct movement repair, and SVG output.

The browser scenario uses a disposable ArchiMate model. It creates an annotation-to-edge link with the typed palette, creates edge-to-node and edge-to-edge links with Auto, uses an unlabeled edge, reconnects an endpoint with undo and redo, moves a caption and backing node, reloads, and downloads the rendered SVG. It also checks live caption-drag feedback, that displaying handles produces no writes, and that a preexisting standalone relation card remains a card.

```bash
CHROMIUM_PATH=/path/to/chromium bun run smoke:edge-label-connections
bun run test:edge-label-connections
```

The browser script writes its screenshots, exported SVG, and check results under `.tmp/edge-label-connections` by default. `EDGE_LABEL_ARTIFACTS` and `EDGE_LABEL_DIST` can select alternate artifact and browser-build directories.
