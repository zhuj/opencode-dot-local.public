# Edge endpoints during geometry edits

An ordinary node connection has a virtual anchor at the node's center. The visible edge is clipped to the current node outline along the line between that virtual anchor and the adjacent route control. The old rendered border intersection is an output of that calculation, never the input to a later drag.

The same rule applies during the pointer preview and after a change is accepted. Moving a node recalculates its incident endpoints; moving a bend or segment recalculates the terminal route from virtual endpoints. Explicit named ports retain their port attachment and outward direction.

An [edge-label endpoint](edge-label-connections.md) derives its anchor from the backing relationship's displayed caption. Its connectors follow that caption during node, bend, and label movement. Captions clip incoming lines at their text boundary; an unlabeled edge accepts the connection at its route midpoint. These derived anchors do not become independent layout cards.

For noncircular ellipses, clipping uses the normalized ray denominator `hypot(dx / halfWidth, dy / halfHeight)`. Multiplying a circular unit vector by the two radii reaches the ellipse but generally leaves the line toward its center, which produced inconsistent previews and exports.

## Orthogonal routes

Right-angle editing uses center/port coordinates as terminal controls, then derives the visible outline intersection. Terminal elbows adapt to a moved endpoint while interior route decisions remain available. Untouched automatic layouts retain their planned lanes.

Node movement does not change an automatic route into a manual route. That flag also controls future automatic layout, so it cannot serve as a clipping switch. Direct edge/bend editing continues to use the existing manual-route behavior.

Bounds edits can arrive through pointer drags, keyboard nudges, inspector fields, or geometry operations. The shared `routeEditsForBoundsChanges` helper derives the affected terminal geometry once per operation batch. The authoritative domain and the optimistic client apply the same derived patches. Explicit route geometry supplied by the batch takes precedence, including planned layout output and coordinated group translations.

The optimistic projection includes the derived edge writes and guards both endpoints used to calculate them. This keeps local preview, concurrent-edit checks, accepted geometry, and undo history consistent. Opening a view or selecting a route creates no geometry writes.

## Regression coverage

The center-anchor regression suite checks center-ray and outline invariants, parent-coordinate transforms, named ports, repeated movements without drift, orthogonal controls, preview/export agreement, and authoritative/optimistic parity. Browser coverage exercises the visible drag preview, settled and reloaded routes, keyboard movement, and edge-point editing. Existing automatic lane and named-port suites remain compatibility checks.

Run the browser regression with `CHROMIUM_PATH=/path/to/chromium bun run smoke:edge-anchors`.
