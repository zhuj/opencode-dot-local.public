# Modeling expansion: visual and interaction design

**Status: proposal for review.** This document specifies the appearance and interaction contracts for new use-case, data-type, sequence, class and ER modeling, specialized swimlane views, and Mermaid export. It does not register new subsystems, types, renderers, query fields or commands. The source baseline is commit c376b90064efc0c0d5f8986eab89380c0badf4b4.

The existing [view catalog](view-catalog.json) remains the initial 30-preset / 17-new-renderer proposal. This expansion is separate so the current vocabulary and pair-analysis inventory remain an account of the inspected repository. Exact source type IDs and relationship definitions for new subsystems belong in the companion [domain proposal](proposed-modeling-types.md) and [proposed type catalog](proposed-modeling-types.json). The [UX proposal](ux-modeling-expansion.md) owns the shared flow and command language; the [export proposal](mermaid-and-modeling-expansion.md) owns export/runtime contracts. All new element IDs below remain proposals, not accepted baseline API IDs.

## 1. Recommended design direction

Keep one workspace, one selection model and one set of source-owner actions. Add notation-specific bodies and interaction modes inside that workspace. A class field, a BPMN activity, an execution task and an ER attribute should each have the appearance their meaning requires, while sharing selection, inspection, connection feedback, source identity and navigation.

Use a shared structured-node body for data types, classes and ER entities. Reuse the current graph interaction where it fits use cases and structural diagrams. Give sequence diagrams an order-aware adapter: dragging a message is a request to change an interaction model, not an ordinary freeform node move. Implement swimlanes as views over explicit or derived grouping, with a different membership adapter for BPMN scope, team assignment, semantic grouping and presentation context.

The shared launcher retains **Generate view from selection…** and offers two distinct routes:

- **Show these objects in…** preserves selected canonical identities in a compatible representation.
- **Follow related work/design…** keeps the original selection as context and previews linked target objects under a declared query.

The second route does not rename a BPMN task into an execution work item or turn a use case into a sequence message. Preserve the context trail when a linked target becomes the main selection. **Create related work…** is a separate owner-backed mutation with a preview of the new objects and links; navigation itself does not create them.

## 2. Existing design foundations and concrete gaps

The following are observations of the baseline, not proposed capabilities.

| Foundation | Existing contract and design consequence | Source |
| --- | --- | --- |
| Workspace shell | Light neutral surfaces, blue action/selection accent, Inter/system fonts, resizable and collapsible side panels. Final workspace layout uses 240 px and 280 px panel preferences with 6 px splitters, rather than relying on earlier base-grid widths. Keep that shell. | [style.css](../../../src/diagrams/client/style.css), [workspace-layout.css](../../../src/diagrams/client/workspace-layout.css) |
| Shared node finish | NODE_STYLE defines 12 px titles, 10 px type labels, 1.65 unit outlines, selection blue and contrasting ink. NODE_FAMILIES already provides restrained scope/work/systems/coordination and other palettes. Extend this system rather than adding a second theme. | [node-style.ts](../../../src/diagrams/node-style.ts) |
| Geometry reuse | Shared node appearance is consumed by canvas, palette, thumbnails and SVG. BPMN and DFD have dedicated appearance functions used by the canvas. New glyph/body implementations need equivalent parity. | [node-appearance.ts](../../../src/diagrams/node-appearance.ts), [profile-views.ts](../../../src/diagrams/client/profile-views.ts), [svg-preview.ts](../../../src/diagrams/svg-preview.ts) |
| Type shapes | The profile shape enum includes common geometric forms, component, event, junction and group. It has no first-class class-compartment, actor or lifeline body. Ellipse is available for use cases; more complex bodies require an explicit extension or notation adapter. | [profiles.ts](../../../src/diagrams/profiles.ts) |
| Renderer behavior | The renderer enum is graph, estimation or planning; interaction is freeform, hierarchy or calendar. Sequence and specialized swimlane behavior are proposals, not existing enum values. | [profiles.ts](../../../src/diagrams/profiles.ts) |
| Edge appearance | Shared edge handling supports solid/dashed/dotted lines and open arrow, filled arrow, triangle, diamond and circle markers. ER crow's-foot combinations are absent. An ER view needs additional marker geometry and validation, not a misleading approximation inside the editor. | [edge-appearance.ts](../../../src/diagrams/edge-appearance.ts), [profiles.ts](../../../src/diagrams/profiles.ts) |
| Ports and slots | Ports have stable IDs, semantic directions, allowed edge types and independent view placement. Structree already has expandable named slots. The profile port limit is 64. A long attribute list should not be turned into 200 fake ports. | [profiles.ts](../../../src/diagrams/profiles.ts), [port-placement.ts](../../../src/diagrams/port-placement.ts), [named-ports.ts](../../../src/diagrams/client/named-ports.ts) |
| Selection feedback | Selection and search feedback use separate rings; the native notation border remains authoritative. Node groups have graphics-symbol labels, and slot toggles expose keyboard focus and expanded state. Reuse that separation. | [profile-views.ts](../../../src/diagrams/client/profile-views.ts) |
| Navigation and keyboard | The context action open-reference is labeled Open referenced view. Shared actions include the command dialog, context-menu keyboard access, history, label editing and geometry nudging. Planning and estimation already own structural gestures while retaining shared history/find handling. | [editor-ui.ts](../../../src/diagrams/client/editor-ui.ts) |
| BPMN containers | Participant/lane bodies use a rail and stroke-only outline. BPMN process/group bodies use dashed outlines. Scope is resolved from declared source fields; geometry is not the scope authority. | [bpmn-appearance.ts](../../../src/diagrams/bpmn-appearance.ts), [model-context.ts](../../../src/subsystems/bpmn/model-context.ts), [validation.ts](../../../src/subsystems/bpmn/validation.ts) |

The schema's scalar property specification is also a real constraint. Structured fields, operation parameters, ER attributes and fragment operands need an accepted source representation and stable child identity. The design must not hide an unvalidated JSON structure in a label and then treat its rendered rows as canonical objects. See [profiles.ts](../../../src/diagrams/profiles.ts) and the existing [source form schema handling](../../../src/diagrams/client/source-form-schema.ts).

## 3. Shared visual grammar

### 3.1 Appearance and density

These are proposed defaults, to be checked with real diagrams rather than treated as fixed pixel requirements.

| Element | Proposed treatment | Reason |
| --- | --- | --- |
| Title | Existing typeface and shared title style; wrap at word boundaries, retain the full title in the inspector and accessible name. | The same object stays recognizable across views. |
| Type identity | A small glyph and short type subtitle, such as Data type, Class, Entity or Actor. Native notation can place the glyph differently. | A rectangle alone must not make unrelated types look identical. |
| Structure compartments | Header followed by labeled, independently collapsible compartments; 8–12 unit padding and approximately 20 unit row rhythm at normal zoom. Use the existing spacing scale. | Field-level content becomes readable without changing the workspace's density. |
| Color | Reuse existing type colors and family tokens. Use the systems family as a candidate default for new structural/data bodies and work/coordination families where appropriate. Preserve standard notation colors. | Shape, title and type remain primary; new subsystems do not need a large new rainbow. |
| Selection | Reuse the outer blue ring and gap. Keep field-row focus distinct from whole-node selection. | Selection must not alter a composition marker, pool border or other semantic notation. |
| Hover and possible connection | Use the existing feedback ring plus a named candidate/action. Show why a target is unavailable in the inspector or connection chooser. | A forbidden endpoint should not appear indistinguishable from an unavailable tool. |
| Ownership/editability | Compact text badges only where consequential: Derived, Read-only preview, Context, Unavailable or Needs review. | These are presentation/evidence states, not invented lifecycle statuses for every source type. |
| Count/overflow | Show a truthful summary such as “8 fields shown · 23 total.” Provide Expand and Inspect. | Truncation must not imply that fields or relations are absent. |
| Low zoom | Hide secondary row detail progressively while preserving type, title, connection endpoints and selected-row location. | Smaller text is not a useful substitute for level of detail. |
| Export | Export source notation and content without canvas selection rings, handles, editor badges or transient drag feedback. Include meaningful coverage/fidelity information separately. | Interaction chrome is not part of the modeled subject. |

Use the same measured compartment layout for full canvas, palette sample, thumbnail, static SVG and embedded read-only rendering. Palette samples should show one representative body and two short rows, not a separate invented icon that disagrees with the inserted element.

A compact/detailed view option changes row visibility only. Source fields and canonical IDs stay intact. Full field text remains available through the inspector and keyboard-accessible outline even when the canvas uses ellipsis.

### 3.2 Shared compartment contract

Each structured row needs:

1. A stable identity supplied by its source owner, or a clearly identified owner-local field key.
2. A display label that can change without changing identity.
3. Its value/type reference, optionality and constraints as separate structured values.
4. An owner action for editing, or a clear read-only reason.
5. Optional connection-anchor capability with declared allowed relations.
6. A presentation state: visible, folded, filtered or overflowed.

Field order may be source-authored or a view sort. The control must say which is being edited. Sorting the displayed rows alphabetically does not reorder the source schema. Dragging a row should do nothing semantic until the user enters an explicit supported reorder action.

The companion initial domain proposal gives linkable fields, properties, parameters, ER attributes and key members canonical child-node identities. Render those canonical nodes as compartment rows; do not create a second independently mutable row copy inside the parent. Shared presentation infrastructure can still address existing owner-local slots with a compound owner/slot key, but it must not confuse that older representation with the new child-node identities. The child node's authored ordinal is separate from row position, sorting and filtering.

## 4. Element designs for the five subsystems

The tables below specify visual families, not complete normative UML, ER or programming-language profiles. Relation semantics, multiplicity constraints and source schemas remain the domain owner's responsibility.

The companion catalog proposes the following finite 28-node expansion. This table aligns visuals with that proposal; it does not add these nodes to the current inventory.

| Proposed subsystem | Proposed local node IDs | Visual contract |
| --- | --- | --- |
| use-case | actor, use-case, system-boundary | Actor glyph, use-case ellipse, typed boundary frame. |
| data-type | scalar, record, field, enum, enum-value, alias, collection, union, variant | Type bodies plus canonical field/literal/variant rows. |
| sequence | interaction, lifeline, event, execution, fragment, operand | Interaction frame, participant role, event position, activation, fragment and operand region. |
| class | classifier, property, operation, parameter | Classifier-kind header and canonical member/parameter rows. |
| er | entity, attribute, key, key-member, foreign-key, foreign-key-member | Entity body and canonical attribute/key/mapping rows. |

A sequence message is one proposed canonical edge from lifeline to lifeline, with sendEventRef and receiveEventRef and optional payloadTypeRef, signatureRef and replyToMessageRef. Its rendered arrow and relationship pointer address that edge; there is no independently editable message node. A class operation result uses a parameter with direction=return. Data-type definitions are shared targets of class members, parameters, ER attributes and message payloads.


### 4.1 Use cases

| Proposed element | Body and labels | Interaction and connection treatment |
| --- | --- | --- |
| Actor | Recognizable actor glyph with the name below; optional role/stereotype above. Offer a compact labeled actor card for dense mixed views without changing identity. | Connect to the actor's canonical body. Actor association is not ownership, task assignment or lane membership. |
| Use case | Ellipse with a verb-oriented name. Optional short stereotype/type line. Keep long narrative in the inspector. | Existing-object picker before duplicating a use case. Include/extend relationships have explicit verbs and stored directions. |
| System boundary | Thin rectangular frame with a header and optional source system reference. It participates in common group selection/membership UX. | Explicit membership defines what is inside semantically. Moving the frame alone does not reassign use cases. |
| Extension point | Initially a structured row in the owning use case's inspector or a disclosed compartment. | A relation to an extension point needs stable owner/row identity; a text match is insufficient. |
| Note/reference | Existing annotation or universal view reference where compatible. | Open referenced view and read-only expansion keep their shared behavior. |

Prefer the ellipse/actor presentation for a focused use-case view and a compact labeled representation for mixed traceability views. The alternate appearance is a view choice. It does not create two actor or use-case objects.

A use case may have several participating actors. A swimlane projection therefore needs a declared main-role choice, a shared lane or repeated occurrences; it must not silently assign the use case to the first actor.

### 4.2 Data types

| Proposed element | Body and compartments | Important visual distinctions |
| --- | --- | --- |
| Primitive/scalar | Compact type card with name, base type and only relevant constraints. | A type is not an example value. Unit, format and constraint labels stay explicit. |
| Record/structured type | Header plus Fields compartment. Each row shows field name, referenced type and optionality. | “Optional” and “nullable” are separate source concepts; do not merge them into one unexplained question mark. |
| Enumeration | Header with Enumeration type label and a Literals compartment. | Literal names and serialized values can differ; show both only when useful. |
| Alias | Compact card with Alias type label and an explicit target-type line. | A new name does not imply a new data structure. |
| Union/choice | Header plus named alternatives. | Alternative membership is not ordinary class inheritance unless the owner explicitly defines it that way. |
| Collection/map | Card showing element or key/value type roles. | Container shape alone must not imply multiplicity or uniqueness. |

Type references should use the existing-object chooser and preserve the referenced canonical ID. Clicking a field's type opens its inspector/context or navigates to a compatible view. It should not create a replacement type with the same label.

For a small diagram, show fields inline. For a large schema, collapse fields and offer an attribute table using the same read model. Row visibility is presentation; a type used by a hidden field remains a semantic dependency.

### 4.3 Classes

| Proposed element | Body and compartments | Interaction and connection treatment |
| --- | --- | --- |
| Class | Rectangular classifier header; Attributes and Operations compartments. | Title selects the classifier; row focus selects the owned field/operation context. |
| Abstract class | Same body with an explicit Abstract indicator and optional italic name. | The text indicator remains available when italics are hard to perceive. |
| Interface | Same structured body with an Interface label; operations visible by default. | Interface realization remains a distinct declared relation. |
| Enumeration | Reuse the accepted enumeration owner or an explicit mapping to it. | Do not create a second canonical enumeration solely because the view is a class diagram. |
| Package/namespace | Group-like frame or collapsed package card. | Namespace membership and visual grouping use different provenance if their authorities differ. |
| Operation | Stable row with operation name, parameter summary and result type; expanded inspector for details. | Editing a displayed signature uses structured fields, not free-text parsing that silently mutates several records. |

Class, abstract-class and interface appearances are variants of the proposed classifier type. Enumeration reuses the data-type owner. Package/namespace and schema/domain frames are optional group/context projections, not extra canonical types silently added to the 28-type catalog.

Use the common Overview / Members / Constraints detail levels, with optional owner-specific saved filters such as Public API. They are filters over owned attributes/operations, not separate object definitions. When a relation targets a hidden member, show a small hidden-member endpoint indicator on the owner and reveal the exact row on inspection.

Use the declared generalization, realization and association endpoint markers; the finite catalog represents aggregation/composition through explicit association metadata. A generic contextual dependency remains labeled as such unless a later class vocabulary adds its own dependency contract. Reversing a line through the shared reverse command should be disabled when the owner's semantics do not permit it; geometry does not make ownership reversible.

### 4.4 Entity relationships

| Proposed element | Body and compartments | Interaction and connection treatment |
| --- | --- | --- |
| Conceptual entity | Entity name and selected conceptual attributes; no invented storage keys. | Distinguish the conceptual entity from a physical table or an existing native record merely named entity. |
| Logical/physical table | Header plus Attributes/Columns compartment; compact key markers when authored. | PK, FK and uniqueness markers are source values, not inferred from a field name ending in id. |
| Attribute/column | Name, referenced data type, nullability and optional key roles. | A reference to a class/data type reuses or explicitly maps the source object. |
| Relationship | Endpoint cardinality/optionality and role labels at the correct ends. | Add crow's-foot marker geometry or offer an explicitly selected numeric-multiplicity presentation; do not substitute a generic arrow while labeling it exact ER. |
| Associative entity | Ordinary entity body with explicit relationships to participating entities. | Creating it is an owner-approved modeling action, not an automatic consequence of crossing two lines. |
| Schema/domain group | Group frame with semantic or presentation provenance. | Moving an entity into the frame does not change schema ownership without an explicit membership action. |

Declare Conceptual, Logical or Physical in the owning model/entity contract and expose compatible view/profile choices. A simpler presentation can hide physical detail, but changing the view does not retype a physical source into a conceptual source. Never fill in missing cardinalities, keys or nullability because a target notation expects them. Show “unspecified” in the inspector and a neutral placeholder or omitted marker on the canvas according to the profile.

A key, key member, foreign key and foreign-key member retain the canonical child identities in the proposed catalog. Composite-key order comes from authored ordinals, not the current table sort or screen row order. Displaying a foreign-key mapping does not author a second duplicate relationship.

The ER renderer needs endpoint decoration spacing that prevents a crow's-foot or optionality circle from covering a field name. Dense diagrams can place relationship labels in a table while retaining numbered/selected connector references.

### 4.5 Sequence interactions

Sequence is a specialized temporal representation. Its model needs explicit ordering or partial-order information before the UI can present a meaningful sequence.

| Proposed element | Visual treatment | Editing contract |
| --- | --- | --- |
| Interaction/scenario frame | Title and scope context above the diagram. Optional references to scenario, requirement or use case. | Scope links are explicit; the frame is not itself proof of scenario implementation. |
| Lifeline/participant role | Participant header at the top with a vertical dashed lifeline. Show role name and referenced canonical object separately when needed. | Horizontal reorder changes this view's layout. A participant-role reassignment changes source semantics through the owner. |
| Message | Horizontal or self-return arrow with name and optional explicit order/guard label. | Vertical move previews an order change and validates it; arrow routing edits alone do not reorder the interaction. |
| Execution/activation | Narrow bar on a lifeline, anchored to explicit model events or an identified derived rule. | Bar height does not imply elapsed time unless a temporal scale is declared. |
| Creation/destruction, later extension | Explicit event marker tied to a declared lifeline lifecycle contract. | Deferred by the finite first catalog; enable only with its semantic extension, and never infer creation/destruction from visible message positions. |
| Combined fragment | Framed region with the operator and guard labels; operands separated visibly. | Alt, loop and parallel content need explicit source structure. Moving a frame around messages is not enough to assign their semantic containment. |
| Interaction reference | Distinct ref frame naming the referenced interaction/view. | Separate a modeled interaction-use relation from a universal view-reference preview. Both may navigate; only the declared relation has invocation semantics. |
| Note | Existing annotation treatment, with placement appropriate to one or more lifelines. | Annotation association stays distinct from message flow. |

The message arrow selects its canonical edge; its inspector can separately focus the send/receive event nodes. Events, activations and operand rows retain their accepted source identities even when drawn as small temporal marks or regions.

A selected lifeline can retain a link to a canonical application component, actor, service or modeled role without converting that object into a new type. Two distinct interaction roles have distinct canonical lifeline-role nodes that may reference the same represented source. Each role can in turn have view occurrences; neither role creates a copy of the represented component or actor.

Use a sequence list/outline beside or below the canvas for keyboard editing. It lists messages, fragments and guards with source IDs and order relations. A list is not allowed to silently invent a total order for concurrent events. If the owner only supplies a partial order, show the selected display linearization and the concurrency constraint that permits it.

A BPMN activity-to-activity sequence flow does not automatically specify a sequence message, and BPMN spatial arrangement does not provide send/receive order. “Follow related work/design…” can offer an explicit modeled correspondence or an uncommitted proposed interaction, but cannot claim an exact automatic conversion.

## 5. Ports, anchors, edges and labels

### 5.1 Keep semantic anchors separate from their placement

The current port system already distinguishes semantic direction/allowed edge types from view-local side and offset. Preserve that distinction for the new notations. A port drawn on the left is not inherently an input, and moving it to the right does not reverse a relationship. See [port-placement.ts](../../../src/diagrams/port-placement.ts).

For new structured rows, prefer a row-anchor adapter that resolves a stable owner/row identity. Create a semantic port only when the domain actually models a connection point. A field's type reference, a foreign-key mapping and an operation call are different relation kinds even when their connectors touch the same row.

| Case | Visible anchor | Required behavior |
| --- | --- | --- |
| Whole-object relation | Body perimeter or appropriate notation anchor. | Canonical endpoints stay stable when the node resizes or changes representation. |
| Field/operation relation | Small row-end affordance shown on focus, hover or active connection mode. | Stable row identity and accepted endpoint relation; never row index or label matching. |
| Folded target row | Owner-body anchor plus a hidden-member indicator. | Preserve the exact semantic endpoint and offer Reveal member. |
| Off-screen/virtualized row | Existing visible owner with endpoint explanation in the inspector. | Virtualization must not reconnect an edge to a different row. |
| Group/pool membership | Optional member-to-container connector or relation table. | Connector visibility does not control membership. |
| Embedded inner object | Read-only inspect target only. | Parent connectors still target the wrapper unless a future explicit portal-endpoint contract exists. |

Do not exceed the current port contract by creating a port per arbitrary attribute. A scalable row-anchor contract is a proposed extension and needs a documented fallback when detailed rows are not rendered.

### 5.2 Edge vocabulary

Keep the native relation's line and endpoint semantics. A cross-subsystem trace overlay may be visually quieter, but it should retain a visible verb and true direction. On selection, show source, predicate, target, qualifiers and provenance together.

Use midpoint labels for verbs and end labels for roles/cardinality. Do not overload one label with direction, owner, quantity and validation state. At low zoom, labels can collapse; selecting an edge reveals the full relation summary and focuses its row in the relation inspector.

Palette entries should show the actual stroke and both endpoint markers, following the existing edge preview pattern. An automatic-connection chooser must present only compatible types and should identify whether a choice creates a new canonical relation, edits an owner field or adds only a presentation association.

## 6. Shared editing and read-only states

Keep the common inspector sections **Object/Statement**, **In this view**, and **Evidence**.

| Selected content | Object/Statement | In this view | Evidence |
| --- | --- | --- | --- |
| Editable canonical object | Owner-supported fields and actions. | Position, visible compartments, occurrences and local styling. | Source identity, revision and relevant claim/evidence context. |
| Canonical relationship | Endpoints, predicate and allowed qualifiers; domain validation applies. | Routing, label placement and visibility. | Assertion review, provenance and source references where available. |
| Derived membership | Resolved owner fields and derivation; Edit membership routes to its owner. | Membership connector visibility and occurrence assignment. | Direct/inherited path, ambiguity and observation coverage. |
| Reused object in another view | Same source object and same edit owner. | Independent occurrence geometry. | Original canonical identity remains visible. |
| Read-only embedded target | Read-only information; Open referenced view. | Editable outer wrapper only when the parent view allows it. | Target observation, live/pinned mode and stale/unavailable status. |
| Export preview | Read-only selected-source summary. | Export-only options. | Runtime, mapping fidelity and source observation. |

Preserve ordinary field editing where current owner forms support it. Use an explicit atomic action for structural operations such as Move to…, deleting a referenced field, changing a fragment's content or moving BPMN members across pools. Do not expose a series of independently autosaved fields that briefly commits an invalid structural state.

The shared context labels are **Add members…**, **Remove membership…**, **Move to…**, **Select members**, and **Show membership**. Their implementations depend on the owner:

- BPMN updates declared scope fields and validates the whole candidate model.
- A semantic group edits its declared grouping relation.
- Presentation context edits its explicit grouping record/relation without gaining execution meaning.
- A query-produced lane may only offer Edit grouping rule or Open assignment owner.
- A read-only embedded target offers inspection and navigation.

Removing an occurrence from a view, removing membership and deleting a canonical source must remain different commands with accurate labels. A container deletion must not silently delete its members.

### 6.1 View-reference consistency

A collapsed reference and an expanded reference use the same outer identity, selected state and context actions. The frame header shows target name, type/purpose where resolved, observation state, and a compact Read-only preview label when expanded.

**Ctrl+click** on the completed primary click over the collapsed reference or expanded frame/body invokes **Open referenced view**. Right-click preserves that action in the context dialog. Normal click selects the wrapper. Drag, resize, text editing and connection-draft gestures suppress navigation.

Optional Inspect preview is a separate read-only mode with a breadcrumb identifying the enclosing reference and target. It can expose inner canonical identities but cannot attach parent mutation handlers to the inner SVG. Opening the target returns editing to its own view and source owner.

## 7. Specialized swimlane views

### 7.1 A common lane display, several membership meanings

A lane is a presentation band. Sometimes it corresponds to a canonical BPMN lane or pool; sometimes it is a computed bucket such as an assigned team. The header should identify its basis with text such as BPMN scope, Team assignment or View grouping. The appearance alone must not claim semantic containment.

Recommended defaults:

- Horizontal responsibility bands with process direction left to right for handoff views.
- An explicit orientation control; keep labels readable and preserve the saved order.
- Sticky headers in a specialized scrolling viewport, plus an accessible lane/member outline.
- A visible Unassigned bucket only where absence is known within the observed scope; Unknown or Ambiguous buckets for unresolved evidence.
- Lane headers with unique-member count and displayed-occurrence count when they differ.
- Stable lane order chosen by the author or declared rule; no reordering on every source refresh.
- Separate grouping, ordering and time-axis controls. A left-to-right arrangement is not a schedule unless calendar semantics are selected.
- An optional membership relation layer using the common member-to-container read interface.

Use derived lane bands for arbitrary grouping. Use actual canonical BPMN pool/lane occurrences when editing a BPMN collaboration. Both can share header, selection and member-list components while retaining different write behavior.

### 7.2 Useful lane projections

| Candidate view | Lane basis | Content and arrows | Membership/write behavior |
| --- | --- | --- | --- |
| BPMN collaboration | Resolved participant, then lane, with process/sub-process context. | Native BPMN flow nodes; sequence/message/data connections retain their distinct meanings. | Owner-backed scope fields. Explicit reassignment validates boundaries, attached activities and related flows atomically. |
| Work by team/owner | Native assignment or an accepted responsibility relation. | Canonical work items; only declared dependencies and handoffs. | Open the native assignment owner. Moving between display lanes alone does not change workflow stage. |
| Team × iteration delivery | Native SAFe team and iteration/PI assignment. | Assigned work, dependency markers and selected milestones. | SAFe assignment writes stay separate from task lifecycle and planning schedule. |
| Architecture handoffs | Explicit application/service/role ownership or responsibility. | Canonical architectural processes/services and declared flow or collaboration links. | Grouping does not turn structural relationships into an executable process. |
| Use cases by actor/role | Declared actor association plus a chosen display policy. | Use cases and their associations. | Multiple actors are normal; choose repeated occurrences, a main role or Shared rather than silently selecting one. |
| Data lineage responsibilities | Declared system, data zone or owner mapping over DFD/data objects. | Data flows and type/contract context. | Crossing a lane is a displayed handoff, not automatic transfer of legal or semantic ownership. |
| Verification responsibility | Declared test/evidence owner or verification level. | Criteria, test specifications and run/evidence results. | Planned tests, observed results and accepted evidence remain distinct. |
| Schema/package structure | Explicit package, schema, namespace or bounded-context grouping. | Class/data-type/ER objects and structural relations. | Label this grouped structure; a left-to-right layout does not imply workflow. |
| Delivery/migration roadmap | Capability/component/team plus authored planning phases/windows. | Canonical work and milestones linked to design. | Use planning's temporal rules; a calendar axis cannot be inferred from story points or generic dependency order. |

Sequence lifelines remain a separate temporal representation. They can reuse lane-header styling but must not be implemented as interchangeable responsibility bands.

### 7.3 Multiple membership and occurrence rules

Offer a deliberate display policy when an object belongs to several buckets:

| Policy | Good use | Required disclosure |
| --- | --- | --- |
| Primary lane | A declared accountable owner or explicit author-selected projection. | Show the selection basis and other memberships on inspection. |
| Repeated occurrences | Comparative responsibility or actor views. | Same-source indicator and one canonical identity; calculations deduplicate by source object/contribution. |
| Shared lane | No single relevant owner or intentional collaboration. | Keep the explicit relationships to the original lanes visible/queryable. |

A repeated occurrence can have different geometry but not divergent source attributes. Selecting one occurrence highlights the source and offers its other occurrences; source edits update all appearances. Hovering can remain occurrence-local so a large diagram does not flash unnecessarily.

For BPMN, expose direct, inherited, contextual, ambiguous, unassigned and unresolved membership separately. “Outside frame” is an occurrence observation, not absence of semantic membership. A member can remain inside a pool semantically while its current view occurrence sits outside the rectangle.

### 7.4 Container gestures

Ordinary frame movement and resize are geometry-only. The explicit header **Move with visible members** affordance translates assigned visible member occurrences in this view once each. Offer a frame-only alternative. Resizing does not scale or eject members. Fit to contents changes bounds around the selected visible membership scope.

A highlighted explicit drop can invoke Add members… or Move to… with a preview of the source changes. Sliding the container over unrelated nodes cannot recruit them. An arbitrary relates edge may qualify for the linked-overlap paint rule but does not establish membership.

Pool bodies paint behind linked overlapping members. Selection rings/handles stay in a separate overlay; selecting the pool must not raise an opaque fill above its members. Use the same deterministic order during geometry-only drags, full projection, embedded snapshots and exports. The full contract is recorded in [view-catalog.json](view-catalog.json).

## 8. Mermaid export as a designed review surface

### 8.1 Source and target are separate choices

Export starts from an explicit source: object, relationship, selection, saved view, evaluated query or preset result. The preview states which endpoint/context objects were added and which objects were omitted by the chosen scope. It must not silently broaden to an entire project.

A query/preset export records the evaluated result and parameters. Exporting a recipe definition alone is different from exporting its current result. The UI should name the selected form.

Use the UX specialist's **Scope → Target/runtime → Preview/source/diagnostics** progression. Keep it one review surface with editable choices rather than a long wizard that makes comparison difficult.

| Region | Wireframe-level specification |
| --- | --- |
| Header | “Export Mermaid” plus a compact source summary and the observed source revision/time. |
| Scope panel | Current source, endpoint inclusion, selected membership/visibility policy, linked context and any bounded expansion. Every added object has a reason. |
| Target panel | Native diagram kind or Portable flowchart, explicit runtime target/capability and export theme. Mark beta syntax next to the choice. |
| Preview | Read-only rendered output with Fit, Zoom and text alternative. Selection maps back to canonical objects/relations where possible. |
| Source tab | Generated Mermaid with line references to source objects and fidelity diagnostics. Editing makes a detached export draft; it does not patch the model. |
| Diagnostics tab | Grouped preserved, approximated, omitted, unresolved and invalid mappings with source links. Counts refer to distinct source identities. |
| Footer | Copy Mermaid, Download .mmd, Download Markdown or bundle as supported by the export proposal. Keep source scope/runtime visible near the action. |

Do not present the Mermaid canvas as the authoring surface for the canonical model. Round-trip import is a separate feature with identity, semantic validation and conflict decisions.

### 8.2 Native formats and portable fallbacks

The current official documentation includes **usecase-beta starting at Mermaid 12.0.0** and **swimlane-beta starting at 11.16.0**. Both pages warn that their beta syntax may change incompatibly. They are real native export candidates, not missing features. Enable them only against an explicitly pinned and tested runtime capability. See [use-case documentation](https://mermaid.ai/open-source/syntax/usecase.html) and [swimlane documentation](https://mermaid.ai/open-source/syntax/swimlanes.html).

| Source representation | Native candidate | Design requirement |
| --- | --- | --- |
| Use-case model | usecase-beta | Preserve actor/use-case/boundary distinction and relationship labels; report unsupported semantics. Offer a portable flowchart alternative. |
| Responsibility swimlane | swimlane-beta | Verify lane membership and duplicate-occurrence mapping against the chosen runtime. Preserve native relation semantics in labels or report approximation. |
| Class model | classDiagram | Preserve supported classifier structure and relationship endpoints; report member-level or constraint loss. |
| Data-type model | classDiagram for suitable structured types, or typed flowchart | Label this as a selected representation; a data type does not become a canonical class. |
| Explicit sequence interaction | sequenceDiagram | Require declared participants, ordering and supported fragments. Do not generate time semantics from an arbitrary graph. |
| ER model | erDiagram | Preserve supported cardinality and attribute information; report unsupported constraints or physical details. |
| General cross-subsystem graph | flowchart | Keep typed labels and true direction. Report notation approximation and any flattened grouping/embedding. |
| Planning/estimation or arbitrary results | Suitable declared adapter, otherwise typed flowchart/reference summary | Explain which numbers, relationships and scheduling meanings are represented; do not claim a generic picture is an exact domain export. |

Mermaid documents native class, sequence and ER syntaxes in its [class](https://mermaid.ai/open-source/syntax/classDiagram.html), [sequence](https://mermaid.ai/open-source/syntax/sequenceDiagram.html) and [ER](https://mermaid.ai/open-source/syntax/entityRelationshipDiagram.html) references. This proposal does not implement these new exporters.

Mermaid swimlane syntax currently gives a node one lane; listing the same ID in another lane does not create a second occurrence. Therefore a repeated-source lane view must either use an explicitly disclosed primary lane or generate distinct presentation aliases with a canonical source map. It must not silently lose a repeated occurrence. Nested lane boxes also need an adapter fidelity decision rather than an assumption that all pool/lane nesting is preserved. These constraints are documented in the [official swimlane reference](https://mermaid.ai/open-source/syntax/swimlanes.html).

### 8.3 Preview styling and fidelity

Use an explicit export theme/configuration tied to the tested runtime. Match the editor's restrained fonts, ink and line hierarchy where the target format permits it, but let native Mermaid geometry remain native. A change to Mermaid's default look should not silently change a saved export preset.

Offer two useful styles: **Workspace theme** and **Plain documentation**. Both preserve labels, roles and marker meaning. Selection highlight in the preview is temporary and excluded from downloaded output.

Use five distinct fidelity states:

- **Preserved:** the declared source meaning is represented by the selected target mapping.
- **Approximated:** a visible substitute is used, such as an actor card or generic trace edge.
- **Omitted:** an element/property is excluded, with its source and reason listed.
- **Unresolved:** required input or source identity could not be resolved.
- **Invalid for target:** the generated candidate does not satisfy the selected parser or adapter's requirements.

A successful parse does not prove semantic fidelity. Show both parser validation and mapping diagnostics. Preview failures retain the source scope, generated text and diagnostics; changing runtime/target should not reset the user's selected objects.

Use stable export aliases and a source map rather than labels as IDs. When multiple occurrences share a source, the preview can highlight all corresponding appearances while identifying the selected occurrence. Arbitrary query rows or aggregates may have only contributing-source references; do not invent a canonical object ID for them.

For an embedded reference, default to a reference card plus target metadata, or a bundle containing separately exported target diagrams. Inline expansion is an explicit option with depth, cycle, scope and fidelity reporting. A Mermaid file cannot be assumed to reproduce the editor's arbitrary nested read-only SVG scene across different diagram kinds.

## 9. Keyboard, accessibility and reduced complexity

Preserve the current action-dialog shortcut, keyboard context menu, Escape cancellation and history behavior. The baseline uses Control/Command+K for actions, Shift+F10 or ContextMenu for contextual actions, F2 for one label and arrow keys for selected-node nudging. Specialized views should follow the existing planning/estimation pattern and own their structural gestures rather than inheriting destructive freeform behavior indiscriminately. See [editor-ui.ts](../../../src/diagrams/client/editor-ui.ts).

| Interaction | Proposed accessible equivalent |
| --- | --- |
| Drag to add/reassign membership | Move to… / Add members… command with the same candidate preview and validation. |
| Drag a sequence message vertically | Move before/after or change the explicit ordering relation in the interaction outline. |
| Drag a lifeline horizontally | Reorder participants action; view order only unless a semantic role change is separately chosen. |
| Click a tiny field/endpoint | Focus a row in the structured outline/inspector; choose Connect or Reveal relation. |
| Ctrl+click a reference | Open referenced view in the context dialog and inspector. The modifier gesture is never the only route. |
| Hover-only provenance | Focusable information control or Evidence section with the same content. |
| Collapse a compartment/lane | Focusable disclosure with expanded state and a truthful hidden-member count. |
| Inspect an export | Accessible source list/table plus diagram title/description and fidelity diagnostics. |

Use one focus model per surface: canvas selection, a structured outline/treegrid, or a form. Arrow keys inside a row editor must not nudge the whole node. Text input, menus and dialogs retain the current shortcut guards.

Name objects with title, type and relevant scope; name relations with source, predicate and target. Announce membership-drop results, invalid moves and changed query counts once, rather than continuously narrating pointer motion. Restore focus to the initiating object/action after a modal closes.

Maintain contrasting text and symbols using the existing node-ink helpers, and verify compact labels, selected rows, error indicators and export themes independently. Do not communicate source status, cardinality, ownership or editability only by color. Increase practical hit regions without altering semantic glyph geometry; touch and keyboard use must not depend on precise 1-unit lines.

Mermaid supports accessible title and description output. Populate them from the export's actual subject and bounded scope, not from a generic “diagram” label. Keep a richer adjacent text/table alternative because a short SVG description is not a substitute for navigating a large model. See [Mermaid accessibility documentation](https://mermaid.ai/open-source/config/accessibility.html).

This is an accessibility design contract, not a claim that the current or proposed editor has passed a conformance audit.

## 10. Wireframe-level view specifications

### 10.1 Shared workspace

| Area | Contents and behavior |
| --- | --- |
| Existing top bar | Model/project identity, source synchronization status and existing global actions. |
| Identity header row | Current view name/type, view switcher and scope/filter chip; preserve the existing two-row header structure. |
| Action header row | Add, Connect, Layout, View, Actions and Export. Specialized controls occupy a small contextual strip below, and relationship inspection uses the shared selection/inspector actions. |
| Left panel | Existing view tree and searchable grouped palette. New element families appear only when compatible with the active view. |
| Center | The selected renderer. A compact context trail identifies the objects/view from which the user navigated. |
| Right panel | Object/Statement, In this view, Evidence; same labels across all renderers. |
| Footer/inline status | Selection counts, observation/coverage diagnostics and current revision. Do not use a success color when a result is partial or invalid. |

A derived view can retain a small original-anchor context strip or reference card when its main content belongs to another subsystem. The strip explains the relationship path. It does not force an incompatible source object into the target's native shape.

### 10.2 Structured modeling view

The center shows class/data/ER cards with selected compartments. A selected row has a narrow focus treatment inside the selected card; the outer selection ring identifies the owner. The right panel starts with the row's owner and field identity, then structured properties and supported relations.

A toolbar option selects Overview, selected compartments or a named detail preset. Row filtering leaves a visible count. Add field/operation opens an owner-aware form; Add existing type uses the canonical picker. Relations attach to stable owner/row anchors and remain identifiable when rows collapse.

### 10.3 Sequence view

The center has participant headers, lifelines and an order-aware message area. The interaction outline is a resizable companion panel within the workbench, not another global sidebar. It can be hidden when the user has enough canvas space.

During message movement, show an insertion/order preview and the affected constraints. During lifeline movement, show a horizontal reorder preview. Distinct feedback prevents the same drag gesture from appearing to mean both layout and execution order.

The inspector names the selected message/fragment, its participant references, guard and ordering context. A derived correspondence from another notation is labeled as such until accepted into an interaction owner.

### 10.4 Swimlane view

The header provides Group by, Order by and optional time-axis controls. Each lane header shows its grouping basis, name and count. The content retains each member's source-specific glyph/label or a deliberately selected compact card.

Selecting a lane offers Select members and Show membership. An explicit membership drag highlights the target lane and shows the prospective source-owner change. Ordinary dragging shows only a layout outline. Ambiguous and unknown assignment are visible; they are not silently dropped from the diagram.

### 10.5 Mermaid export review

Use a wide responsive dialog/workbench overlay: settings and scope on one side, preview/source/diagnostics on the other. On smaller screens, stack these regions and preserve the final action bar. The preview initially fits its content without shrinking labels below useful readability; allow scrolling/zoom and the text alternative.

A runtime capability failure leaves the native option visible with its reason and offers the portable fallback. The user can compare the two mapping reports before downloading. Copy/download actions use the currently displayed scope, runtime and fidelity choices.

## 11. Decisions and tradeoffs

| Decision | Recommended option | Alternative and consequence |
| --- | --- | --- |
| Structural bodies | One shared compartment/row/anchor extension with notation-specific headers and edge semantics. | Separate bespoke renderers duplicate text measurement, selection, export and accessibility behavior. |
| Sequence interaction | Dedicated order-aware adapter inside the shared shell. | Freeform graph approximation is useful only as an explicitly labeled overview; it cannot safely author ordering. |
| Swimlane authority | Derived view with owner-specific membership adapters. | A new generic editable member-of edge for every subsystem duplicates BPMN/assignment authority and creates conflicts. |
| Multiple lane memberships | Explicit primary/repeat/shared display policy. | Implicit first-match assignment loses information and makes exports unstable. |
| New type identity | Preserve canonical references and accepted owner-local member IDs. | Label-derived identity breaks rename, duplicate labels, source mapping and export selection. |
| Mermaid native beta | Available when a pinned target passes capability and fixture checks. | Portable flowchart remains useful for broader consumers, with an explicit approximation report. |
| Inline embedded export | Reference card/bundle by default; bounded explicit expansion when supported. | Unrestricted recursive flattening loses ownership, can duplicate sources and can become unbounded. |
| Fast creation | Reuse existing shapes where meaningful, then add shared structured/temporal capabilities. | Rendering every new type as a generic rectangle ships quickly but conceals important type/relationship distinctions. |

A useful first vertical slice is a selected design object opened in a related work/verification view, a reusable BPMN pool shown in a read-only reference, and a Mermaid export whose preview preserves canonical source mapping. Structured-node and sequence authoring can then expand without changing those shared contracts.

## 12. Review scenarios for implementation

These are proposed design acceptance scenarios, not tests run in this proposal.

- Reuse one data type in a class field, an ER attribute and an interface/contract view; renaming it updates source-backed labels without changing any identity.
- Collapse a field compartment while a relation targets one of its rows; the endpoint remains correct and Reveal member restores the row.
- Repeat one work item in two team-context lanes; selection identifies one canonical source and aggregate counts do not double.
- Move a BPMN activity into another pool explicitly; preview identifies affected scopes and rejects an invalid cross-pool sequence flow without committing partial source changes.
- Slide a pool over an unrelated node; only overlap painting changes, and no membership is created.
- Move a pool with its assigned visible member occurrences; resize, frame-only movement, hidden members and other views retain their distinct behavior.
- Select an inner item in an optional embedded-preview inspection mode; edits remain disabled, and Open referenced view navigates to the owner.
- Switch from a graph selection to related work and then to a roadmap; canonical focus and the original design context remain available.
- Export a repeated-occurrence swimlane to native Mermaid and portable flowchart; the fidelity report discloses alias/primary-lane choices instead of silently losing an occurrence.
- Export an incomplete or partially observed query result; the preview and downloadable report retain that scope limitation.
- Attempt to export a generic BPMN graph as a sequence diagram; unsupported ordering/message semantics are reported, not invented.
- Complete membership reassignment, compartment inspection, reference navigation and export entirely through keyboard actions.
