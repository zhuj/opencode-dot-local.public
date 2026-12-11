# Subsystem objects, relationships, and views

Estimation, ArchiMate, planning, and annotations are persistent subsystem objects.
A diagram is a presentation of those objects. The same object can appear in a
Structree context, a general architecture diagram, an estimation tree, and a
planning view without acquiring another identity or another authoritative copy.

A view is also a defined object. It has its own strict presentation schema,
stable identity, source file, and source operations. Its ownership of layout
does not prevent another object or view from referring to it.

This document describes the common node/edge contract and the filesystem model
used by the visual editor. Native task, queue, Structree, and SAFe records retain
their existing source schemas and workflow rules. The word **source** includes
both those native Markdown records and the subsystem YAML/JSON object records.

## Ownership and validation

| Responsibility | Owner | Examples |
| --- | --- | --- |
| Object identity and semantic type | Subsystem source | `estimation:estimate`, `archimate4:applicationComponent`, `planning:milestone` |
| Authored object data | Subsystem schema | Three-point values, milestone date, annotation text, task outcome |
| Relationship meaning and endpoints | Subsystem schema | Estimation parentage, architecture realization, schedule dates, dependency lag |
| Cross-subsystem attachment | Universal relationship source | An estimate relates to a feature; an architecture element depends on a task; a note annotates a requirement |
| Native lifecycle and workflow | Existing subsystem writer | Task readiness, queue membership, SAFe assignment, source deletion policy |
| Membership and saved geometry in a diagram | View | Occurrences, coordinates, routing, labels, filters, pins, branch side, and port placement |
| Current rendering mode and slot visibility | Browser display state | Global Subsystem/Structree/Structree with slots mode; temporary object-wide slot visibility |
| Calculated output | Derived projection | Estimation totals, phase date ranges, displayed relationships, SQL search/index rows |

The common envelope does not replace the domain schemas. A source type is
resolved to its subsystem before validating its properties and its relationship
endpoints. Estimation retains its hierarchy and numeric constraints; planning
retains date, dependency, and readiness constraints; ArchiMate retains typed
elements and relationship compatibility. Native records continue to use the
registered Effect schemas and workflow guards. A specialized canvas submits
edits through the same guarded mutation path as the source editor.

View operations have a different responsibility. Moving an occurrence, changing
its branch side, hiding it, or deleting a view changes presentation. Changing an
estimate value, retargeting a dependency, or editing note text changes a source
record and becomes visible in every presentation of that source.

## One general node and edge envelope

A subsystem node has a stable `id`, a canonical qualified `type`, a `label`, and
typed `properties`. It may also carry the existing explicit `metadata`, `tags`,
and `flex` attributes. The qualified source type uses `systemId:localTypeId`, so
changing a model's primary notation does not change the object's meaning.

For example, an authored estimate source can be represented as:

```yaml
id: checkout-coding-estimate
type: estimation:estimate
label: Checkout implementation
properties:
  optimistic: 2
  mostLikely: 3
  pessimistic: 5
  description: Implementation effort in story points.
```

An edge is independently identifiable. Its source has `id`, qualified `type`,
`sourceId`, `targetId`, and typed `properties`, with an optional `label` and the
same explicit object attributes. Semantic endpoint references use object IDs,
not view occurrence IDs. One relationship can therefore be displayed and routed
differently in several views.

```yaml
id: estimate-checkout-component
type: universal:relates
sourceId: checkout-coding-estimate
targetId: checkout-component
label: Estimates implementation of
properties: {}
```

The example's target is an existing ArchiMate element. A native Structree,
task, queue, or SAFe record can also be an endpoint: obtain its projected
`entityId` from the source response. Native source identity remains the pair
of its registered type and native ID; the existing projection creates its
stable graph identity. Do not construct that projection ID from a title.

The storage envelope preserves existing graph IDs. Neither moving a record to
its subsystem directory nor displaying it in another model reidentifies the
object. Duplicate or conflicting source identities are errors rather than a
request to merge unrelated records that happen to have the same ID.

Ports declare semantic connection points: `id`, `label`, `direction`, optional
logical `property`, and optional qualified `edgeTypes`. New source records keep
port placement out of that declaration. A view can set
`nodeHints[occurrenceId].ports[portId]` with a `side` and/or `offset`; automatic
placement uses that view's incident edges and geometry when no override is set.
Two occurrences of the same object can therefore put a port on different sides.
Existing port presentation fields remain readable, and unchanged legacy values
are preserved during source promotion. The Sources interface presents semantic
port fields and preserves those legacy defaults when replacing an object.

Slot visibility belongs to transient display state. The browser's single global
mode is `subsystem` by default, `structree` for generic cards with slots collapsed,
or `structree-with-slots` for generic cards with slots expanded. The selected mode
is remembered in the browser and applies across views and models. It is not
written into a view or any subsystem source.

In either Structree mode, an object can temporarily reveal or collapse its slots.
The override is keyed by model and entity, so every occurrence of that object
uses the same choice. Navigation keeps it; a mode change or browser reload clears
it. Subsystem mode always hides slot tabs and per-node visibility controls.
Collapsed slots draw connected edges against the node body. Expanding restores
the displayed slot endpoints while preserving semantic port IDs and bindings.
Explicit reconnection still follows normal endpoint validation; moving the other
end of an edge does not discard its unchanged hidden binding.

The strict view schema continues to read legacy `layout.representation`,
`layout.slotDisplay`, and `nodeHints[occurrenceId].slotDisplay` fields, but renderers
ignore them. Ordinary property edits preserve these legacy values. There is no
migration or new saved display preference, and the editor no longer offers
per-view display fields.

Projection, layout, and SVG helpers accept explicit transient display options.
Programmatic SVG export defaults to Subsystem when no options are supplied; it
does not infer the browser's preference from saved view data.

## Filesystem layout

In the managed project editor, subsystem directories are peers below `.local`.
They sit beside native `.safe`, `.tasks`, and `.structree`, outside the diagram
directory.

| Path | Authoritative content |
| --- | --- |
| `.local/.estimation/nodes/` and `edges/` | Estimation roots, sections, tasks, roles, categories, estimate contributions, notes, and their semantic relationships |
| `.local/.archimate/nodes/` and `edges/` | ArchiMate elements and relationships |
| `.local/.planning/nodes/` and `edges/` | Scopes, phases, milestones, synchronization points, grouping, schedules, dependencies, and readiness links |
| `.local/.use-case/nodes/` and `edges/` | Actors, use cases, boundaries, and use-case relationships |
| `.local/.data-type/nodes/` and `edges/` | Shared type definitions, fields, enum values, variants, and type references |
| `.local/.class/nodes/` and `edges/` | Classifiers, properties, operations, parameters, and classifier relationships |
| `.local/.sequence/nodes/` and `edges/` | Interactions, role occurrences, events, executions, fragments, and message/order edges |
| `.local/.er/nodes/` and `edges/` | Entities, attributes, ordered keys, foreign keys, and their mappings |
| `.local/.annotations/nodes/` | Shared annotation objects, including their text and attributes |
| `.local/.objects/nodes/` | Universal concepts and typed references to view objects, without embedded view layouts |
| `.local/.relations/edges/` | Universal relationships across subsystem boundaries |
| `.local/.relations/annotations/` | Shared attributes of source-derived relationships, without duplicate endpoints |
| `.local/.safe/` | SAFe sources, including existing native records and schema-owned graph records where applicable |
| `.local/.tasks/` | Canonical queues and `work_item` sources in new layouts; existing v1 work items retain `.progress/.objects` ownership |
| `.local/.diagram/views/` | Primary model's saved occurrences, layout, filters, and view-source membership |
| `.local/.diagram/.models/<id>/.local/views/` | Another project model's independent views |
| `.local/.transactions/` | Guarded project source transactions covering domain objects and the affected model presentation |
| Model `.cache/` directories | Rebuildable read projections and indexes |

Other installed notation systems use the same owner-routing rule. An explicitly
isolated storage has its own domain roots and retains its own objects; it is not
silently attached to the project's shared source store. Custom native vault
paths retain their configured ownership.

New canonical node and edge files use YAML or JSON, matching the selected
storage format. Native Markdown sources retain their current representation.
There is no second Markdown copy of each YAML object, and a view does not embed
another canonical object body.

## Sources and Structree integration

The [unified object guide](unified-objects.md) documents the common `structree_*`
tools, subsystem-specific adapters, canonical directory aliases, field-preserving
patches, and isolated memory/progress references.

**Sources & index** exposes domain records alongside native sources. Domain
source API names distinguish node and edge records:

| Source API type | Source object |
| --- | --- |
| `node:estimation:estimate` | Estimation contribution |
| `node:archimate4:applicationComponent` | Architecture element |
| `node:planning:milestone` | Milestone |
| `node:universal:annotation` | Annotation |
| `edge:universal:relates` | Cross-subsystem relationship |
| `view` | A strict saved view object in its owning model |

The **Source storage** selector browses another model's sources while keeping
the active diagram open. An actual view source can then be added to that active
view or opened in its owning model.

The source type, schema, and owning path are available independently of whether
any saved diagram currently includes the record. Source edits retain source
checksum checks; graph edits also retain the model revision/checksum guards.
Creating a source does not force its appearance in every saved view. Use
**Include objects**, source rules, or a specialized editor's explicit inclusion
operation to place it.

Attach a subsystem object to a Structree object using an explicit semantic
relationship. For an informational attachment, use `universal:relates`; for a
prerequisite, use `universal:depends-on`; for a named relationship, use
`universal:custom` and its required `verb`; for a shared note, use
`universal:annotates`. These relationships connect existing identities. They do
not change native ownership, queue membership, lifecycle, or parentage.

A typed subsystem relationship remains preferable where its domain semantics
apply. Estimation `parent-of` determines rollups, planning `precedes` carries
schedule constraints, and an ArchiMate relationship carries the architecture
semantics of that type. A generic association does not automatically gain any
of those effects.

## Views as referenced objects

A saved view's source is the existing strict `DiagramView` structure. It contains
its ID, name, optional view type and parent view, node and edge occurrences,
layout settings, layout hints, filters/source rules, and generated membership.
Unknown structural fields are rejected. A semantic object body, task state, or
estimate contribution cannot be embedded as an extra view field.

The browser's global display mode selects subsystem notation or generic
Structree source cards without changing this view object. Subsystem mode includes
native SAFe mappings and the specialized estimation and planning editors. Both
Structree modes use the ordinary graph editor; their initial slot visibility
differs. Annotations and view-reference nodes retain their dedicated shapes.
Native SAFe inverse notation swaps the displayed markers while preserving the
actual source reference. None of these display choices changes source identities,
semantic types, endpoint direction, membership, or stored geometry.

View identity is the pair **`modelId` + `viewId`**. Different models may each have
a view named `main`; those are different view objects. Renaming the view does
not change its identity. The source API exposes a saved view as type `view` in
the owning model, supports its strict schema and guarded CRUD, and returns a
stable reference `entityId` derived from the model/view pair.

Graph relationships can refer to a view through a `universal:view` reference
node. This node has only its ordinary identity/label/attributes and the strict
pointer properties:

```yaml
id: view-0123456789abcdef0123456789abcdef01234567
type: universal:view
label: Release plan
properties:
  modelId: delivery-model
  viewId: release-plan
```

The ID above illustrates the bounded digest format; the editor/source adapter
derives the real value using `viewReferenceId(modelId, viewId)`. The reference
lives in `.objects/nodes`. It does not contain the target view's occurrences or
layout. Universal relationships use that reference node's ID as an endpoint,
so an annotation, a Structree feature, or an architecture element can relate
to the same view object across project model presentations.

**Add to view** on a view source creates or reuses the reference and places an
occurrence. **Open referenced view** opens the referenced model and view.
Source edge creation can use a view source's returned `entityId` directly,
including a view owned by another project model. The guarded write creates the
typed reference when needed and saves it with the relationship, without adding
a visual occurrence. Source preview resolves the same address without writing.
Dragging a view reference between model canvases and copying a reference retain
the owning model and reuse an existing reference to the same target. Copying
creates another occurrence, not a second view source. An explicit `modelId`
prevents a `main` view in one model from being confused with a `main` view in another.

Historical reference nodes that omit `modelId` continue to mean their original
containing model on read; promotion writes that owner explicitly. Old proxy IDs
are preserved. New references use the deterministic identity. The source host
resolves model/view targets during guarded mutations. Relationships and saved
occurrences that use a reference protect its target view from deletion. Deleting
a target view can atomically remove its otherwise unused deterministic pointer;
it does not remove arbitrary legacy reference objects. Canonical reference IDs
are reserved for their exact model/view address and cannot be retargeted or
claimed by another object type. The computed `@all` view may be
referenced with its model ID, but remains a generated presentation rather than a
deletable saved view source.

## Specialized editors

### Estimation

The estimation tree follows canonical `parent-of` edges and calculates totals
from canonical estimate contributions. Removing a tree occurrence does not
remove its contribution from its semantic parent. Changing one estimate's
three-point values updates every tree or graph that shows that estimate.

Branch side is saved as `view.nodeHints[occurrenceId].branchSide`, with the
values `auto`, `left`, or `right`. It is independent for each view. New
specialized editor and MCP writes keep it out of `node.properties`.

Historical `properties.side` values remain readable as a fallback so opening
existing data does not rearrange all its views. An explicit view hint overrides
that fallback, including `auto`. Changing branch side in one view leaves the
legacy source field and other views unchanged. New estimation add/update tool
requests use `branchSide` together with `viewId`; legacy `properties.side`
input is redirected to that specified view. A side edit without a view is
rejected because there is no unambiguous presentation to change.

### ArchiMate

An architecture element exists independently of an architecture diagram.
Element type, label, documentation properties, and relationship endpoints are
source data. A diagram chooses which elements to include and how to arrange
their occurrences. The same component may be shown in an application view and
related to a Structree feature or an estimation scope without being copied.

### Tasks, queues, and Gantt

Queued tasks remain canonical `work_item` records and queues remain
`task_queue` records. A Gantt view references those sources. Its planning scopes,
phases, milestones, synchronization points, and schedule/dependency edges belong
to `.planning`. Planned dates are authored planning data even when entered by
dragging a bar; bar position and calendar scale are a derived presentation of
those dates.

Each canonical task has one authored planning date window within a shared
project domain. Multiple scopes and project model presentations reuse that
window. Native task actual dates, deadlines, scheduling metadata, and lifecycle
remain separate fields with their existing meaning. Gantt editing does not
complete a task or turn story points into calendar durations.

### Annotations

An annotation is a top-level object with its own stable ID, schema, source file,
text, and relationships. A view displays an occurrence of that annotation.
Deleting the view or removing the occurrence leaves the annotation and its
attachments available elsewhere.

The legacy `diagram/annotations` directory contains historical attribute
sidecars for projected native relationships. New and edited sidecars use shared
`.relations/annotations` storage. These records contain attributes only, rather
than another edge or annotation node. Equivalent copies reconcile once;
conflicting copies are retained and reported. See
[relationship attributes](domain-objects/relationship-attributes.md).

## Compatibility, writes, and deletion

Legacy `diagram/entities` and `diagram/relationships` remain readable. A semantic
edit promotes the affected record to its canonical subsystem path, retaining its
ID and using checksum-guarded source changes. Layout-only edits do not rewrite
unchanged semantic records. Existing conflicting domain files are not silently
overwritten or deduplicated; resolve the reported identity conflict deliberately.

Project-scoped models read the same source owner. Their memberships, layouts,
model revisions, and derived indexes remain independent. A source change can
invalidate a checksum in another model even though that model's local view
revision has not changed. Clients reread and review on a conflict. A prepared
domain edit and its required view changes use the shared project transaction
boundary so partially authored scope/view pairs are not accepted as successful
edits.

**Remove from view** deletes an occurrence. **Delete view** deletes presentation.
Deleting an object or relationship everywhere is a separate semantic operation
and follows source ownership and reference checks. Native deletion continues to
use the native workflow. A failed or uncertain response is resolved through the
existing receipt/recovery workflow; clients must not create replacement objects
merely because a write acknowledgement was lost.

## Implementation map and verification

Domain routing and schemas live under `src/subsystems/domain-objects`. They are
application contracts rather than additions to the reusable `src/lib` registry.
The dot-local repository composes canonical domain sources with native sources,
while the estimation, planning, and architecture vocabularies retain subsystem
meaning. The source adapter exposes domain schemas and object records to the
existing source interface. The transaction planner and filesystem journal own
guarded persistence. Diagram projection and canvas modules own presentation.

The estimation presentation tests verify that two views can put the same source
object on opposite sides without changing its source data or totals; that
creation and branch placement form one guarded batch; and that a view override
preserves legacy preferences and unrelated layout hints. Domain storage and
source integration tests cover the corresponding persistence and source API
boundaries. Tests are executable evidence; the architecture description does
not imply that every generic graph record is also registered as a native
Markdown `ObjectRegistry` type or that native-only knowledge graph tools
automatically acquire the separate domain store.

View-reference tests verify strict view/pointer shapes, stable cross-model
identity, graph relationships to a view, preserved targets when copying legacy
references, missing target diagnostics, and local reference deletion guards.

Display tests cover the three global modes, ignored legacy view preferences,
unconditional slot/control suppression in Subsystem mode, transient entity-wide
slot visibility, cached projections, native SAFe notation, hidden port bindings,
reconnection, layout and SVG output, and optimistic/server placement parity.
Browser tests verify mode persistence across reload and model navigation,
temporary toggle reset, dynamic markers, and transitions between specialized
editors and Structree. They also verify that display changes preserve source
objects, membership, geometry, and legacy saved preferences without refreshing
source rules.

The [machine-readable schema index](domain-objects/schemas/index.json) lists
the exported schemas for native tasks, queues, Structree, and SAFe records,
subsystem nodes and edges, and strict view sources. Each entry's `schema` is
an independent JSON Schema document; resolve its local references within that
entry. Runtime validation also checks endpoint compatibility, graph topology,
and cross-field rules that a property schema alone cannot express.

Regenerate the catalog from the runtime declarations with
`bun scripts/export-domain-schemas.ts`, or run
`bun scripts/export-domain-schemas.ts --check` to verify that it is current.
The application-independent node and edge TypeScript contracts are declared
in `src/subsystems/domain-objects/contracts.ts`; diagram contracts reuse them
without redefining semantic ownership.
