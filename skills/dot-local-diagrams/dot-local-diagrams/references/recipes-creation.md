# Choose a profile or show existing objects

Use live schemas and the mounted profile. For other operations see the [recipe index](recipes.md).

## Lightweight profiles

| Profile | Use | Keep distinct |
| --- | --- | --- |
| `mindmap@1.0.0` | Organize `topic` nodes with `parent` edges pointing **parent to child**. Use one root for a single mind map; the profile allows a forest. | Topic grouping is not causality, priority, or a native task dependency. |
| `universal@1.0.0` | Use `concept`, shared `annotation`, or a view reference using `properties.viewId`. `relates` is undirected, `depends-on` points to the prerequisite, `annotates` starts at an annotation, and `custom` requires `properties.verb`. | Use a qualified domain type when its meaning matters. A custom or universal edge is not a substitute for an unsupported domain relationship. |

IDs in the table are catalog-local. On a composed model, find the live type by its `systemId` and `localTypeId`, then use the exact returned `id` in queries and operations. Model IDs, native record IDs, semantic IDs and view-local occurrence IDs are different identifiers.

Discover `diagram_planning_link` for native planning links. For actual queued dependencies and readiness, load skill `dot-local:dot-local-tasks`. If unavailable, leave the queue unchanged. Universal `depends-on` is diagram-only; it cannot affect lifecycle, readiness, claims or schedule.

The retired `dependencies@1.0.0` vocabulary is migration-only. For legacy
**diagram artifacts**, discover `diagram_planning_convert_preview` and
`diagram_planning_convert_apply`; review selected IDs, same-preview guards,
content and placement preimages, and any presentation loss before authorized
apply. For old **native** string-array `relations.dependsOn` files, discover
`progress_convert_preview` and `progress_convert_apply` instead. The CLI
doctor can repair native files; its diagram phase reports legacy artifacts and
can unpin unused retired secondary pins, but does not convert artifacts or
unpin primary or still-referenced pins.

## Example: show existing objects in a view

Use `snapshot.document.revision` and `snapshot.checksum` from one
`diagram_get_model` observation. Verify the semantic IDs, compatible view type
and absent destination ID. Inspect only the required operation kinds. For a
new view where notation already conveys relationship types and custom labels
are meaningful, include `updateViewLayout` with `settings.caption:"label"` in
the first preview if supported. This keeps authored labels without repeating
the type on every blank edge. Do not override an existing view preference or
hide the only way to distinguish relationships. This setting belongs to the
view, not the layout planner or a single edge style.

Automatic placement example for `diagram_preview_changes` (replace all fixture
values and supply `viewTypeId` on `createView` when a specific viewpoint is required):

```json
{
  "modelId": "architecture",
  "expectedRevision": 7,
  "expectedChecksum": "<checksum from the same snapshot>",
  "prepare": true,
  "operations": [
    {"kind": "createView", "viewId": "stakeholder-review", "name": "Stakeholder review"},
    {"kind": "updateViewLayout", "viewId": "stakeholder-review", "settings": {"caption": "label"}},
    {"kind": "includeObjects", "viewId": "stakeholder-review", "entityIds": ["existing-service"]}
  ]
}
```

For explicit placement, replace `includeObjects` with the following sequence.
Do not place an object twice accidentally.

1. If new semantic objects are authorized and needed, create entities before
   relationships. Reuse existing IDs; check `diagram_get_relationship_options`
   and required properties before constructing edges.
2. Add each `addNodeOccurrence` with `viewId`, `includeRelations:false` and an
   `occurrence` containing `id`, `entityId`, `x`, `y`, `width` and `height`.
   Give each occurrence its own ID. Size for labels before placing rows.
3. Add only the intended `addEdgeOccurrence` entries with `viewId` and an
   `occurrence` containing `id`, `relationshipId`, `sourceOccurrenceId` and
   `targetOccurrenceId`. Endpoints must match the relationship, not arrowhead
   appearance. Verify every included endpoint and meaningful custom label.
4. Follow [prepared changes](changes.md) for the exact batch. If planning needs
   a persisted view, read it back after authorized apply and [route from that
   new observation](view-workflows.md#scenario-custom-geometry-then-rerouting).
   Do not commit a draft just to enable planning.
