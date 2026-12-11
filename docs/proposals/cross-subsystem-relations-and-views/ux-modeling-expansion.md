# UX proposal: reusable models, specialized views, and Mermaid export

Status: proposal, not implemented behavior. This review uses commit `c376b90064efc0c0d5f8986eab89380c0badf4b4` as its product baseline. It covers the requested use-case, data-type, sequence, class, and ER subsystems; swimlane presentations; common group/pool interactions; and exporting any selected model scope to an honest Mermaid representation. The companion [visual design proposal](design-modeling-expansion.md) specifies the common visual language. Backend contracts and relation definitions belong to the parent proposal.

## 1. Recommendation

Keep one modeling workspace with a shared view navigator, object picker, relationship chooser, inspector, command search, and export surface. Specialized canvases should change how people work with the same identities, while retaining the workspace's navigation and source ownership rules. Users should not have to learn five new applications to add five modeling languages.

Make two transitions explicit:

| Action | User's question | Identity behavior |
| --- | --- | --- |
| **Show these objects in…** | “Can I inspect this selection as a diagram, table, hierarchy, or another compatible view?” | Keep the selected canonical objects. Only offer representations that admit them. |
| **Follow related work/design…** | “What work implements this design? What interaction explains this use case?” | Follow recorded relationships to existing target objects. Keep the starting objects in the context trail when the destination cannot render them. |

These are routes within **Generate view from selection…**, which already exists, rather than unrelated new commands. Add **Create related work…** as a separate mutation when the requested work does not exist. Its preview names the new objects, owners, and proposed links. Navigating into Planning should never itself create tasks, assign dates, copy an architecture element, or equate two differently typed objects.

The recommended initial behavior is a transient result preview followed by **Save as view**. Existing saved views that answer the same question can be offered first. Keep the current one-time fill default; retaining a query and refreshing its generated membership remain explicit choices.

## 2. Current foundations to preserve

The following are existing product behavior, not additional promises:

| Current foundation | Consequence for the expansion | Evidence |
| --- | --- | --- |
| Model/view identity, Find/Filter, an action row, nested view navigation, subsystem grouping, and responsive side panels already form a common shell. | Extend that shell; do not make a subsystem switch replace the entire application. | [Visual editor](../../visual-editor.md), [editor UI](../../../src/diagrams/client/editor-ui.ts) |
| **Generate view from selection…** preserves original identities as manual members and requires every original object to fit the destination type. It previews existing paths and does not invent a shortcut. | Keep that guarantee for **Show these objects in…**. Introduce the related-object route separately so incompatible architecture seeds can remain contextual to a schedule. | [Selection-generated views](../../selection-generated-views.md), [selection compatibility](../../../src/diagrams/view-prefill/selection.ts) |
| Prefill uses an existing-object recipe, parameters, an executable query, and a reviewed preview. One-time additive fill is the default. | New subsystem recipes should use the existing descriptor and preview workflow. Expose a useful question first; keep query details available. | [Typed-view prefill](../../typed-view-prefill.md) |
| The inspector separates **Object/Statement**, **In this view**, and evidence. Source projections open their owning editor; relationship objects open the backing relationship. | Reuse the inspector in diagrams, tables, sequence rows, and compartment rows. A renderer should not become a second source editor with different ownership rules. | [Semantic workspace](../../semantic-workspace.md), [main inspector](../../../src/diagrams/client/main.ts) |
| The identity picker searches labels, types, owners, and IDs and preserves choices across pages. Typing a label does not create an object. | Use it for lifeline participants, field types, class references, ER targets, pool membership, and view references. | [Identity picker](../../../src/diagrams/client/identity-picker.ts) |
| Current specialized renderers are graph, estimation, and planning. Purpose and renderer are separate from membership restrictions. Global display mode is browser state. | New representations need additional renderer/interaction capabilities. A view-type label alone does not supply a working sequence, class, ER, or swimlane editor. | [View contracts](../../../src/diagrams/contracts.ts), [display modes](../../visual-editor.md#global-display-mode) |
| Planning distinguishes changing dates, removing a row from a view, removing a scope membership, and deleting an object. Estimation supports semantic editing plus diagram/outline representations. | Extend the same distinctions to containers, compartments, interaction fragments, and export scopes. | [Planning](../../planning/README.md), [estimation canvas](../../../src/diagrams/client/estimation-canvas.ts) |

One documentation detail needs reconciliation when implementation starts: the estimation canvas currently describes unsent creation drafts that Enter creates and Escape discards; some estimation documentation still describes immediate placeholder creation. Use the actual source behavior as the expansion's draft model. This proposal does not change those files.

## 3. Shared shell, navigation, and selection

### Workspace structure

Retain the two existing header rows. Put the active **View**, **Scope**, and temporary **Filter** in the identity row; keep **Add**, **Connect**, **Layout**, **View**, **Actions**, and **Export** in the action row. Specialized controls occupy a small contextual strip below them: sequence ordering, class compartments, ER detail level, swimlane grouping, or estimation scope. Do not scatter equivalent export, source, and navigation commands inside each canvas.

The left navigator keeps **Hierarchy** and **Subsystem** grouping. Add purpose search and a restrained **Related views** section for the current selection. Label a result with its type, source model, scope, and relationship explaining why it is relevant. “Related” should not mean “has a similar title.” A suggested destination that needs new links should say so instead of appearing as an existing result.

Changing only representation preserves the focus object, available selection, scope, and temporary filters where their meanings still apply. A table sort does not carry into a sequence's semantic event order. A filter that cannot be translated remains visible as “not applied in this view,” with an action to clear it. Avoid quietly changing the result population.

### Context trail and return behavior

Opening related work adds a breadcrumb such as `Checkout design → Implements → Delivery plan`. The trail records navigation context, not a new domain relationship. **Back to design** restores the prior selection and camera/scroll position. Preserve source-specific unsent drafts with a visible draft indicator; navigating should neither submit them nor lose them. Revalidate a draft against a changed source before applying it.

When a selected object is absent from the destination, keep it in a compact **Starting from** rail. The rail provides **Open source**, **Show relationships**, and **Return**. Do not insert an incompatible object as a fake Gantt task merely to keep it visibly selected.

Selection has two levels: canonical object/relationship identity and the focused appearance. An object reused in two groups is selected once for semantic actions, while move/resize targets its particular occurrence. A class member, ER field, sequence message, or fragment needs a stable address if it can be independently linked; row number and screen position are insufficient. Surface the containing class/entity/interaction alongside that address.

For a relationship rendered as a node, display **Relationship: A — verb → B** and route semantic edits to its backing edge. For a view reference, selection targets the reference; opening targets the addressed view. Do not disguise either as an ordinary new domain object.

## 4. Creation and connection should feel the same everywhere

Use the common **Add** entry with **Existing objects**, **New object**, and **View reference**. In reference fields, lead with choosing an existing identity. On an empty canvas, lead with the subsystem's few primary creation types. Keep advanced types searchable instead of presenting the whole global vocabulary as a flat menu.

A quick creation draft appears immediately where it will be placed. Enter/Create commits the minimum valid object; Escape cancels the unsent draft. More properties stay in the shared inspector. Avoid a mandatory multi-step wizard for creating one class or one use case. Creating a linked set, choosing a source owner, or resolving multiple compatible targets can use a reviewed batch.

The creation form says where the object will live and distinguishes that from where it will appear. **Add existing** reuses identity. **Duplicate as new…** is explicitly separate and shows which linked objects are reused. Existing unsupported native cloning remains unsupported rather than being bypassed by a specialized renderer.

The relationship chooser should show sentences with named endpoints and direction, for example “Checkout scenario describes Place order” or “Implementation task implements Payment service.” Display domain-legal choices first, then permitted cross-subsystem/contextual choices. A plain visual connector is not presented as a validated domain relation. Reversal shows its resulting sentence before applying when the meaning changes.

Provide a **Why unavailable?** explanation for a rejected relation or membership: wrong endpoint kind, wrong process scope, missing owner capability, ambiguous pool, or unsupported source edit. Offer the relevant repair or contextual relation. Do not hide all evidence of the user's intended action, and do not propose an arbitrary universal edge as if it satisfies the requested formal meaning.

## 5. Experiences for the five additional subsystems

These are recommended product behaviors. They do not assert that the baseline contains these subsystems or that every option must ship together.

| Subsystem | Primary specialized view | Essential editing experience | Reuse and boundary |
| --- | --- | --- | --- |
| **Use case** | Actor/use-case diagram with subject boundaries; companion catalog and coverage matrix | Add actor, use case, or boundary. Edit goal, primary actor, preconditions, outcome, and scenario references in the inspector. Relation chooser distinguishes actor participation, include, extend, and generalization with directional descriptions. | A boundary may reference an existing system; an actor role may reference an existing participant. That reference does not silently retype the architecture source. A scenario can open a sequence view or reference a process. |
| **Data type** | Schema table with expandable fields; optional type dependency diagram | Add primitive, enum, record, or alias; choose each field's existing type; edit required/optional, multiplicity, defaults, and constraints separately. Offer union/collection/generic editors when their contracts exist. | Canonical type definitions can be used by class members, operation parameters, ER fields, and messages. A type definition is distinct from a runtime value, database instance, or same-named architecture data object. |
| **Sequence** | Lifelines/messages with an event table as an equivalent editing surface | Add a participant by selecting its referenced identity or creating an explicit local role. Insert messages at a chosen position, select message kind, add replies and fragments, and inspect send/receive endpoints and ordering. The event table supplies keyboard reorder and fragment membership actions. | Lifelines belong to an interaction and reference participants; two lifelines may refer to the same real participant in different roles. Architecture edges or BPMN sequence flows do not automatically supply a temporal message trace. |
| **Class** | Compartment diagram with member table | Add class/interface/enum, then attributes and operations; pick data types and parameter directions; edit visibility, multiplicity, and relationship ends through structured fields. Compartment collapse is a view setting. | Classifiers and reusable data types are linked deliberately. Do not clone one type because a second renderer needs a compartment. Class ownership, association, dependency, and generalization have different meanings. |
| **ER** | Entity/relationship diagram with entity-field table and key matrix | Add entity, attribute, and key; author cardinality, optionality, identification, and foreign-key mapping explicitly. Show conceptual/logical/physical scope and database-specific details only where supplied. | A conceptual entity may be mapped to a class or architecture data concept; that is a correspondence until a stronger mapping is explicitly established. A displayed relationship does not create a database constraint. |

### Concrete interaction choices

For classes, ER entities, and record types, a single click selects the whole object; a click on a member selects that member while keeping its parent visible in the inspector header. Enter/F2 edits the selected label or cell. **Open details** shows full properties. **Show usages** lists typed references to that precise member or type. There must be a non-pointer path into every compartment.

For sequence diagrams, horizontal movement of a lifeline is layout. Moving a message vertically can alter order, so its drag shows an insertion preview and any fragment changes; confirming that operation applies a validated ordered edit. Repositioning should not manufacture timestamps. Concurrent branches remain concurrent unless the author explicitly adds ordering. Reply arrows do not imply successful completion or verified behavior.

For use-case boundaries, distinguish moving the boundary's frame, moving its visible contents, and assigning a use case to a subject. Reuse the common container verbs described below. An included use case may appear in several views without becoming a different use case.

For ER and class detail levels, use **Overview / Members / Constraints**, with a clear count of hidden member details. A constraint hidden for readability remains part of the source and can still be exported. Search should locate and reveal a collapsed member without changing shared source data.

## 6. Groups, BPMN pools, and swimlanes

### One interaction vocabulary; explicit membership meaning

Put frames, reusable collections, BPMN pools/lanes/subprocesses, use-case boundaries, and sequence fragments under a common **Containers** palette heading. Give each a visible type label and its own membership adapter. Shared interaction is valuable; a universal write operation that ignores domain semantics is not.

| Action | Effect |
| --- | --- |
| **Add members…** | Choose existing objects; preview the applicable membership change and source owner. |
| **Move to…** | Replace an exclusive parent/scope where the container contract requires exclusivity; show affected relationships and inherited memberships. |
| **Remove membership…** | Remove the selected authoritative membership or guide the user to the inherited source that supplies it. |
| **Select members** | Select applicable member appearances in this view; report members not present rather than creating appearances silently. |
| **Show membership** | Reveal member-to-container relationships and provenance without storing a second copy of the same fact. |
| **Move frame / Move with visible members** | Change occurrence geometry only. Resizing changes the frame, not source membership. |

Ordinary node dragging remains positional. **Move to…**, **Add members…**, or an explicit membership drop target performs semantic assignment. A drop preview names the intended action before release; complex consequences open a review overlay. This keeps frequent movement fast and prevents overlapping frames from deciding membership by accident. Every drop operation has the same keyboard/picker action.

A generic frame is a view-local enclosure. A reusable group/collection has authored membership. A BPMN Group artifact is a separate domain type whose current vocabulary only has a category field; meaningful reusable membership would require a new contract. Label these choices at creation rather than asking users to infer semantics from identical rectangles.

### BPMN-specific behavior

The current general graph is flat: node shape hints are not reparentable, and graph bounds changes update occurrences. Pools and lanes have appearance support; this is not yet a full container interaction. BPMN membership instead comes from `processId`, `participantId`, `laneId`, and boundary attachment, resolved by the domain context and validator. See [model hints](../../../src/diagrams/glsp/model.ts), [operations](../../../src/diagrams/glsp/operations.ts), [vocabulary](../../../src/subsystems/bpmn/vocabulary.ts), [scope resolution](../../../src/subsystems/bpmn/model-context.ts), and [validation](../../../src/subsystems/bpmn/validation.ts).

Expose a derived **Belongs to pool** relationship from a node to its effective pool, with **Explicit**, **From lane**, **From containing process/subprocess**, or **From attached activity** provenance. `Participant.processId` can also establish a uniquely inferable pool. Display **Ambiguous pool** when multiple participants fit, and **Unassigned** when no effective pool is known. A process-to-pool relation is an inverse reference and need not be unique. Do not draw an asserted membership arrow for an unresolved candidate.

An assignment writes the existing authoritative fields through the BPMN adapter. Do not save an additional generic `member-of` edge and try to keep both copies synchronized. Clearing an explicit pool field may leave the same inherited pool; the UI explains that path instead of claiming the node was detached. Clearing a reference uses the source's removal operation, not an empty string.

Moving into another pool can conflict with an existing lane, subprocess, boundary attachment, or sequence/message/data relationship. Show the proposed changed fields and affected relationships in one review, then validate the final batch. A black-box pool with no process offers **Keep as external participant** or an explicit process assignment. Do not invent a process during a geometric drop. Cross-subsystem reference cards can be displayed within a pool as context without becoming executable BPMN flow members.

### Swimlane views beyond BPMN

Treat swimlanes as a specialized representation, not a new competing source owner. Choose a **Lane meaning**: BPMN participant/lane, assigned team, responsible actor, system, workflow stage, or planning phase. The chosen adapter supplies membership, allowed reassignment, and relationship interpretation.

For BPMN, use effective validated scope. For delivery work, lanes by assigned team can expose assignment edits only if the task owner supports them. Lanes by status require a valid lifecycle transition; dragging cannot bypass workflow rules. A lane grouping by a query or tag may be read-only. Display **Grouping only** versus **Drag changes assignment/status** beside the lane selector.

Overlapping memberships need an explicit policy: **Show one appearance per membership**, **Choose a primary lane**, or **Unresolved/Multiple**. Do not silently choose the first value. Each repeated appearance retains the same canonical object ID, and selecting it makes its other appearances discoverable. Membership counts and distinct-object counts have different labels.

## 7. View references and embedded specialized views

The baseline already addresses a view by `(modelId, viewId)`, reuses a canonical pointer, and offers **Open referenced view**. The target of a canonical pointer cannot be retargeted in place. These rules should remain; appearance and target expectations are separate from identity. See [view references](../../../src/diagrams/view-references.ts) and [node actions](../../../src/diagrams/client/node-action-ui.ts).

Offer three presentations for an existing reference: **Link card**, **Live preview**, and **Snapshot attachment**. Link card is the default. A live preview is a read-only rendering of the resolved target; its header states view type, model, dynamic state, and freshness. A snapshot is explicitly dated and revision-bound, with a link back to the live target. Neither duplicates the target source objects.

Single click selects the wrapper. **Open referenced view** works from its visible header action, context menu, and keyboard command. **Ctrl+click is required by the user** and invokes that same action for both collapsed references and expanded frames; Command+click can be added as a platform-appropriate equivalent. Double-click retains the established node-actions entry point. An optional **Inspect preview** mode permits read-only object selection and drill-down without sending edits through a nested canvas. Escape returns focus to the wrapper. Keep the breadcrumb back to the containing view.

A typed reference can express an expected view kind or required capability. If the target changes from a schedule to another kind, keep the target identity and report **Expected schedule; target is now …**. Offer **Open current target**, **Change expectation**, or **Choose another view**. The last action creates/uses a different canonical pointer; it does not mutate the old pointer's address.

Use bounded preview depth and show a link card at a recursive reference. Missing/unavailable targets retain their identity and a clear repair action. A group can contain a view reference, but this does not add every object in the referenced view to the group's semantic membership. An arrow to a view means a relation to that view artifact; targeting an object shown inside requires selecting that object's canonical identity explicitly.

## 8. “Export anything as Mermaid” interaction

### Product promise

Make Mermaid export available for every readable object/view/query scope, using a supported specialized mapping or a generic typed-object/relationship representation. Do not label every mapping lossless. The result is a diagram projection of a reviewed scope; it is not automatically an editable replacement for native sources or a round-trip interchange format.

Current specialized estimation and planning exports already expose JSON/YAML, and estimation exports mark a working snapshot separately from its confirmed source version when edits are pending. Retain those exports and extend their source/scope clarity to Mermaid. See [estimation export action](../../../src/diagrams/client/estimation-canvas.ts) and [working export metadata](../../../src/diagrams/client/working-export.ts).

### One dialog, progressive details

Use **Export → Mermaid…** from the common shell and contextual **Export selection…**. The default dialog has three sections, not three mandatory pages:

1. **Scope.** Current view, selected objects, semantic scope, saved query result, or whole model. Show the exact scope name, applied filters, hidden/collapsed inclusion, related endpoints, and source revision/working-copy state. Preserve the specialized context: invoking export from an estimation scope selects that scope; exporting a current graph view selects its represented scope. Do not silently expand through view references or external models.
2. **Representation and destination.** Recommend a compatible Mermaid diagram and a pinned runtime profile. Offer a portable flowchart fallback. Destination capabilities are known or explicitly unknown; a successful local preview does not certify every Markdown host. Advanced controls select detail, identity mapping, reference expansion, and companion data.
3. **Review and export.** Preview, source, and diagnostics share a panel. **Copy Mermaid**, **Download .mmd**, and **Download Markdown package** are the primary outputs. A package can include multiple diagrams, a mapping/diagnostics manifest, and native JSON/CSV companions when chosen.

Do not silently export pending changes as confirmed. Offer the current working snapshot with an explicit label or the last confirmed snapshot. An ordinary synchronized export needs no extra approval dialog. When a chosen mapping has limitations, the primary action can say **Export with 3 limitations** after those limitations are visible; only a condition that prevents a truthful/valid chosen output should block that representation.

### Mapping choices and honest limits

Mermaid's official documentation currently includes native `usecase-beta` from 12.0.0 and `swimlane-beta` from 11.16.0; both remain beta. Offer them when the selected runtime supports them, and retain a portable approximation for other targets. The runtime/version requirement belongs next to the choice. See the official [use-case](https://mermaid.ai/open-source/syntax/usecase.html), [swimlane](https://mermaid.ai/open-source/syntax/swimlanes.html), and [syntax reference](https://mermaid.ai/open-source/intro/syntax-reference.html) documentation, consulted 2026-12-01.

| Source representation | Recommended export UX | Limitations the preview should explain |
| --- | --- | --- |
| General graph, mixed subsystem graph, or selected objects/edges | Typed flowchart with labels and directed relationships; offer split diagrams when scope is large. | Domain notation, edge constraints, ports, edge-as-object presentation, and layout may need approximations. A relation with an out-of-scope endpoint needs an explicit reference stub or an explicit omission. |
| Use-case view | Native use-case mapping for a capable runtime; flowchart fallback otherwise. | Unsupported extensions and boundary/detail mappings are listed. A fallback is not represented as full UML fidelity. |
| Sequence view | Sequence diagram from authored interaction ordering and message kinds. | Partial order, fragment semantics, unsupported endpoint kinds, and invalid/ambiguous order need specific diagnostics. A dependency graph alone cannot supply an interaction trace. |
| Class, ER, and data-type views | Class/ER mapping where applicable; record/enum schema projections for data types. | Member constraints, type expressions, keys, and cardinality details depend on the target grammar. Report each unsupported field/constraint; retain chosen companions. |
| BPMN or other swimlane view | Native swimlane mapping when supported; flowchart with lane groups otherwise. | A lane rendering is not full BPMN exchange. Process scope, event/gateway variants, boundary attachment, and message/sequence distinctions may require labels or companions. |
| Planning/Gantt | Gantt mapping of explicit scheduled items and supported dependencies. | Unscheduled items remain a listed section/companion; no fabricated dates. Unsupported dependency kinds, lag, calendar, actual-vs-plan, and resource constraints need diagnostics. Story points never become durations. |
| Estimation diagram/outline | Hierarchical mindmap or flowchart with explicitly selected estimate fields. | Unknown stays unknown. Rollup, overlap, confidence, and cross-links require clear mapping. A cost/effort tree does not become a timeline. |
| Table, matrix, coverage report, or comparison | Diagram projection of selected row/column identities plus optional table/CSV companion; show a mapping preview. | Arbitrary cells, sorting, aggregation, and multidimensional measures are not all diagram edges. Preserve their meaning in the companion instead of suggesting complete table fidelity. |
| Embedded reference or dashboard | Export reference cards by default; optionally produce one diagram per resolved child view with an index. | Recursive references, inaccessible models, live query membership, and unsynchronized child revisions require explicit treatment. Inline expansion is bounded and cannot imply one flattened semantic graph. |

Mermaid swimlanes assign each node ID to one lane; repeated placement can be suppressed, and nested subgraphs are boxes rather than additional lanes. Therefore detect overlapping memberships before export. Offer appearance aliases mapped back to one canonical ID, split views, or a chosen primary lane. Do not let the target renderer silently decide which membership survives. This limitation comes from the official [swimlane syntax](https://mermaid.ai/open-source/syntax/swimlanes.html).

Use diagnostic categories **Represented**, **Approximated**, **Omitted from diagram**, and **Blocked**. Show object/relationship counts and semantic feature counts separately: “all objects included” does not mean all constraints were preserved. Each diagnostic links to the affected object or field and explains the offered alternative. Incomplete source reads or query limits must appear as incomplete coverage, not as zero missing relationships.

Keep export ID mapping stable and independent of display labels. Source IDs, source paths, hyperlinks, metadata, notes, and evidence are separate inclusion controls so the user can see what is being shared. Editing copied Mermaid text does not update the model. A later Mermaid import would be a separate reviewed mapping feature, not an implied side effect of export.

## 9. Keyboard, accessibility, and focus contracts

Keep the existing command search and context menus across renderers. All new actions must be searchable by the same label used in the visible UI. Context menus opened with Shift+F10/Menu operate on the focused item and return focus there on dismissal.

| Common action | Proposed consistent behavior |
| --- | --- |
| Select/navigate | Graph spatial navigation, tree navigation, and grid navigation use their own appropriate arrow behavior; the active interaction mode is announced. |
| Edit | F2 edits the selected label/cell; full details remain a named action and use Shift+F2 where already established. Enter has a documented renderer-specific role. |
| Create | Insert opens a local draft or minimal add flow; text inputs retain normal text behavior. |
| Container membership | **Move to…** and **Add members…** provide picker alternatives to drag/drop, including sequence fragment membership. |
| Remove/delete | Delete removes appearances from the view where supported. **Remove membership…** is distinct. Shift+Delete opens the shared-object deletion review, consistent with current specialized views. |
| Open reference | Required **Ctrl+click** and **Open referenced view** button/context/command actions invoke the same navigation; the modifier gesture is never the only route. |
| Cancel/return | Escape cancels an unsent local edit, exits preview inspection, or closes a dialog; restore focus to the invoking object/control. |
| Undo | Use shared history for supported edits, with a meaningful operation description. Explain when an owning source cannot participate rather than presenting a nonfunctional Undo. |

Do not normalize every Enter/arrow shortcut across incompatible interactions: estimation already uses Enter for a sibling draft, while planning uses Enter to edit. Consistency means discoverable actions and shared edit/ownership rules, not breaking working shortcuts. Each specialized canvas has a **?** panel generated from its actual active actions. Ignore structural shortcuts during text composition.

Provide an outline/table alternative for content whose only graphical access would otherwise be a small port, edge, or compartment row. Announce scope/filter changes, hidden selections, validation failures, and completed moves without repeatedly interrupting typing. Match visible labels with accessible names. Type, membership provenance, status, and export loss must be distinguishable without color. Preserve reduced motion and responsive drawers from the existing shell.

## 10. Decision options and staged delivery

| Decision | Options | Recommendation and tradeoff |
| --- | --- | --- |
| Cross-subsystem navigation | Independent subsystem applications; one universal untyped canvas; shared shell with typed renderers | Shared shell with typed renderers preserves domain editing and reusable identity. It requires renderer adapters but avoids fragmented navigation. |
| Switching from architecture to planning | Convert selection; place everything in every view; follow links with retained context | Follow links. Show same-object representations only when compatible. This makes gaps visible and avoids accidental duplicate tasks. |
| Container interaction | Geometry determines membership; every drag opens a dialog; explicit membership drop targets and actions | Explicit membership targets. Simple moves remain quick; consequential scope changes get a focused preview. |
| Embedded views | Fully editable recursive canvases; link cards only; read-only previews with explicit drill-down | Read-only previews plus link cards initially. They support reusable context without competing focus, write ownership, and nested history. |
| Mermaid compatibility | Latest syntax only; lowest-common-denominator only; capability profiles with fallback | Profiles with fallback. Beta native diagrams are useful, while portable exports stay available for hosts with older renderers. |

First deliver the common actions, identity-aware transition preview, source/occurrence inspector reuse, export scope/fidelity UI, and bounded view-reference previews. Next add data-type reuse, class/ER compartment/table editing, and use-case authoring. Sequence ordering and semantic swimlane reassignment should follow their validated adapters, rather than shipping a visually complete editor that guesses source semantics. Read-only specialized views can precede mutation support when their limits are clearly shown.

### End-to-end review scenarios

1. Select an ArchiMate service, choose **Follow related work/design → Implementation work**, review existing linked work, then open its schedule. The design remains in the context rail. No task or date is created. If none exists, **Create related work…** previews a deliberate source write and link.
2. Open a use case's recorded scenario, choose its sequence view, select a message, then inspect its payload type and the corresponding class/ER mapping. Each step retains the actual source owner; similarly named concepts are not auto-merged.
3. In a BPMN swimlane view, move a task to another lane using the keyboard. The preview identifies changed scope fields and affected flows. Save validates the final batch. **Show membership** displays the resulting effective member-to-pool relation without a duplicate authored edge.
4. Open an embedded planning view, return to its containing architecture view, and resize the reference card. The schedule remains unchanged. A missing target or changed expected type produces a repairable reference state.
5. Export a filtered estimation scope, a Gantt with unscheduled tasks, and a multi-lane object to Mermaid. Each export states its selected scope, mapping, omissions, and source/working revision. No unknown estimate becomes zero, no unscheduled task acquires an invented date, and no repeated membership disappears without notice.

These are proposed UX acceptance scenarios, not tests reported as executed. This document changes proposal documentation only.
