# Lay out groups and swimlanes

Use live schemas and the mounted profile. For other operations see the [recipe index](recipes.md).

## Preserve groups and swimlanes

Use `preserveGroups:true` with an arranging preset or explicit finite algorithm
when existing group boundaries must stay fixed. Discover the option through
`diagram_get_operation_schema` first. It is optional, off by default, and never
saved as a view setting. Keep the user's chosen algorithm and routing strategy;
combine it with `routingStrategy:"balanced"` when balanced routing is requested.
Route-only already keeps all nodes fixed. The editor disables and omits the
group option for Connections and does not use it in live layout.

1. Read the complete view, original frame bounds, occurrence assignments, and
   source ownership from the same revision/checksum. Resolve exact composed type
   IDs. In a source checkout, consult `docs/layout-actions.md`, **Preserve groups
   and swimlanes → Subsystem containment rules**, for the shared mapping and its
   owner directions. Use the connected profile's metadata and native owner
   descriptors when a checkout is unavailable; do not guess from labels,
   dependency arrows, type references, or generic verbs.
2. Preserve existing enclosing frames. Do not turn every parent-child link into
   a group or pull outside children into a small parent card. Existing graph
   pool/lane frames use the same rule. Generated table, matrix, kanban, and
   swimlane lenses have no freeform stored frame geometry: a group-preserving
   request returns no changes and a warning, without routing or changing query
   membership. Honor scope, pins, and protected manual endpoints.
3. Inspect the returned operations and warnings. Frame positions, sizes,
   membership, and nested boundaries must remain fixed. Eligible enclosed
   members can move inside their original content regions, clear of headers,
   rails, symbols, and ports. Each region uses the chosen algorithm. If its
   candidate cannot fit, expect retained original geometry and a warning;
   do not substitute Grid, clamp individual nodes, or change membership to make
   the result fit. Report any discarded arrangement and retry at original
   positions explicitly.
4. Preview and apply the exact guarded proposal through
   [prepared changes](changes.md) when authorized. Read back the affected view
   and inspect its render: frames should sit behind connections and children,
   semantic owners should keep their title/icon band, and BPMN pools and lanes
   should retain their title rails. Ownership edges for members inside their
   assigned frame are implicit in the drawing; other relationships remain
   visible. A member outside its owner frame should show its ownership edge
   again. Do not delete source edges or saved routes to obtain this appearance.
   The explicit Show membership overlay can still expose membership for review.
   Verify that source relationships and other
   views are unchanged. Distinguish successful internal movement from regions
   whose geometry was retained.
