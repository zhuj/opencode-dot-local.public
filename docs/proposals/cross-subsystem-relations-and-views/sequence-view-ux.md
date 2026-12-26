# Sequence view: interaction design and authoring scenarios

Research date: 2026-12-01. Exact repository baseline: `8c8b30520c3439849133c322247243aa35e3df92` on `proposal/cross-subsystem-relations-and-views`.

This is a proposal grounded in source inspection and official product documentation. The competitor interactions below were documented by their vendors; they were not hands-on usability tests. The proposed application behavior is our own adaptation.

## 1. Concrete baseline and gaps

Inspected source: `src/diagrams/client/modeling-canvas.ts`, `src/diagrams/modeling-operations.ts`, `src/diagrams/modeling-scene.ts`, and `src/subsystems/sequence/model.ts` at the commit above.

The specialized editor already offers an interaction selector, Diagram/Rows toggle, Fit, All model, generic node/relation editing, Message, Fragment, and Order messages commands. Enter/double-click/F2 edit; Delete removes the selected appearance from the view. Rows is a generic table of entities and relationships. Message authoring uses Sender/Receiver selectors, an interaction/operand owner, optional signature/payload/reply references, and an explicit after-message constraint. Fragment creation creates the initial operands. Ordering adds receive-of-A → send-of-B; a conflict currently directs the user to repair it in Rows.

The operation builder already creates one message edge plus two addressable event nodes, their ownership and lifeline relations, in one batch. Endpoint editing updates the event-to-lifeline slots. The order model combines authored `precedes`, send-before-receive, call-receive-before-reply-send, and execution boundaries, then topologically ranks events. Independent events remain independent.

The sequence-specific gesture methods currently return idle/no preview; this finding applies to this specialized editor, not to the application's entire graph UI. Relevant improvement opportunities are:

| Source-evidenced behavior | User-facing consequence | Proposed improvement |
| --- | --- | --- |
| Modal sender/receiver and owner selectors | Repeated navigation for routine calls; context must be reselected | Draw a message from a role anchor or add it at a selected message/operand, with compact inline completion |
| Generic Rows replaces Diagram | Hard to inspect a branch and the picture together | Optional synchronized message/operand outline beside or below the canvas |
| Every event receives a separate 48-pixel vertical slot | Even an ordinary cross-lifeline call is drawn diagonally; long scenes grow quickly | Message-oriented layout, packing compatible endpoints into one display band while preserving distinct events |
| All fragment frames span the interaction width | Scope is visually broad, regardless of participating roles | Derive the minimum span from covered roles; optionally support an explicit coverage relation when semantic coverage matters |
| Activation boxes use the same x-position | Overlapping/nested execution scopes are difficult to distinguish | Execution nesting lanes with stable event-anchored ends |
| Fixed role spacing and one Fit action | Wide/long scenarios are awkward to navigate | Sticky role headers, fit-width/fit-selection, minimap, branch focus, and search-to-selection |
| Signature selector lists canonical operations globally | Easy to choose an unrelated operation | Rank/filter by receiver classifier and inheritance, with explicit unresolved/cross-contract choices |
| Ordering only adds one causal link; repair happens elsewhere | Reordering a developed scenario requires graph-level bookkeeping | A causality editor with a preview of constraints added/removed and reasons for rejection |

No new message node, parallel copy of an operation, or separate participant subject object is needed for these improvements.

## 2. Documented patterns from established tools

Vendor behavior is separated from the proposed application adaptations below.

| Product and primary source | Documented interactions | Pattern to adopt |
| --- | --- | --- |
| [Visual Paradigm: drawing sequences](https://www.visual-paradigm.com/support/documents/vpuserguide/94/2577/7025_drawingseque.html) | Resource Catalog can create a new lifeline together with a connecting message, followed by inline naming. Activations extend automatically. Sweeper and Magnet open/close space. Selecting messages can create a combined fragment; covered lifelines and operands have dedicated editors. Its bottom quick editor has Lifelines/Messages panes, linked canvas/list selection, keyboard creation, message swapping and direction reversal, and collapse/expand. Numbering can be diagram- or frame-based. | Contextual creation; synchronized outline; wrap selection; explicit coverage/operand editing; dedicated spacing tools. Adapt ordering to our partial-order model. |
| [StarUML: sequence diagram](https://docs.staruml.io/working-with-uml-diagrams/sequence-diagram/) | Dragging an existing classifier from Explorer creates a lifeline. Messages are drawn between lifelines, with self-message support. QuickEdit opens with double-click/Enter; it exposes operation/signal selection or creation and Add Reply. Fragment QuickEdit adds operands; operand QuickEdit edits guards. Message kinds include synchronous/asynchronous calls, signals, creation, deletion and replies. | Reuse existing model objects; inline message editing; receiver contract suggestions; Add Reply; direct operand guards. Do not copy all UML constructs merely because a competitor has them. |
| [StarUML: diagram editor](https://docs.staruml.io/user-guide/diagram-editor/) | Wheel/touchpad scroll, modified horizontal scroll and drag-panning are documented. A minimap shows the whole diagram plus current viewport and allows click-to-jump. Selection supports area/multiple selection. Keyboard controls cover movement and zoom; fit-window and actual-size are available. | Discoverable navigation, overview and zoom controls. Retain the application's existing shortcut conventions when choosing exact bindings. |
| [Enterprise Architect: sequence layout](https://sparxsystems.com/enterprise_architect_user_guide/17.2/modeling_languages/layoutofsequencediagrams.html) | Vertical dragging moves later messages/fragments together to retain spacing. Reorder Messages or Shift-drag swaps across another message instead. Tooltips explain the reorder mode; an Alt variant has platform restrictions. | Make spacing and semantic ordering separate, visible intentions. Our order command additionally checks causal constraints and branch scopes. |
| [draw.io: UML sequence diagrams](https://www.drawio.com/docs/diagram-types/uml/sequence-diagrams/) | Templates and UML libraries provide lifelines, activations, calls and frames. Dropping an activation onto a highlighted lifeline attaches it, so it follows that lifeline. Activation ends can be resized; connector highlighting distinguishes fixed/floating attachments. Compound synchronous invocation, callback and self-call shapes reduce construction work. Labels are editable directly. Complex fragments can link to separate diagram pages. | Strong attachment feedback, compound actions, inline labels, and linked detail views. Geometry remains presentation; semantic ownership must be explicit in this app. |
| [Lucidchart: UML markup](https://help.lucid.co/hc/en-us/articles/16262874090900-Create-a-sequence-diagram-with-UML-markup-in-Lucidchart) | Markup lives in a side panel, and Build generates the diagram. Selecting a generated diagram reopens markup. Manual adjustment/ungrouping prevents continued markup editing; styling individual blocks requires ungrouping. | Source plus preview is useful, but a source/native conversion boundary needs to be explicit. Preserve the source object and review extraction rather than promising arbitrary lossless two-way conversion. |
| [WebSequenceDiagrams: official VS Code extension](https://marketplace.visualstudio.com/items?itemName=WebSequenceDiagrams.websequencediagrams) | Live side-by-side preview, pinned participant headers, syntax highlighting, Markdown fences, and snippets support text authoring. Errors appear in a collapsible panel with line numbers while partial rendering remains visible. Commands expose preview/export/share. Its documented MCP integration can generate, explain and modify diagrams. | Sticky headers, source snippets, navigable errors and a stable preview pane. Source extraction into shared canonical models remains a separate reviewed workflow. |


## 3. Proposed workspace

Use the application's existing typography, controls, checkbox treatment, spacing, focus states and inspector patterns. Borrow interactions from the products above, not their branding or Mermaid's website styling.

Keep the canvas dominant. Add a collapsible **Messages** panel with a scope tree: interaction → fragment → operand → messages/executions. Each message row shows sender, receiver, label, kind, and optional operation/payload chips. A row is a projection of the canonical message edge; selection, edits and diagnostics are shared with the canvas. A separate **Relations** section exposes event-level causality and cross-subsystem links when needed. Existing generic Rows remains available for full model inspection.

Place everyday creation near selection: a role header offers Add message, Add self-call and Add role; a selected call offers Add reply and Show operation; a fragment offers Add branch, Edit guard and Focus. The main toolbar can become Add participant, Message, Fragment, Order, Layout, and More rather than showing all low-level node kinds at equal priority. Existing advanced node/relationship operations remain reachable.

Use a persistent inspector for common edits and a compact inline editor for names/labels/guards. Keep modal forms for larger structural operations and import reviews. “Show more properties” can expose stable IDs, event references and uncommon facets without requiring them during ordinary authoring.

### A. Participant reuse and role creation

Search across the existing model for an actor, application component, class, agent or tool supported by the composed profile. Choosing one creates a scenario-local lifeline role and its `represents` or `typed-by` link. The role editor displays **Role name**, **Represents**, and **Classifier** separately; their values answer different questions. Dragging a model object into the sequence offers the same action. Two roles can represent the same object without merging them.

Rebinding an existing role previews affected signature selections and messages. Renaming a role changes that role label; editing the represented object remains an explicit source-owner action.

### B. Message creation at the point of work

Hover/focus a lifeline to reveal a message anchor; drag to another role or choose a recipient from a keyboard-accessible picker. Preview valid targets and the current operand. A small composer defaults sender/receiver/scope from that context and asks for label plus message kind. Receiver operations and shared payload types are suggested from canonical references. A user can keep an unresolved draft with a diagnostic instead of inventing a contract.

Commit one operation batch using the existing creation helper: message edge, send/receive events, ownership, lifeline links, and only the explicitly chosen order constraints. Displaying an insertion ghost between two rows does not silently add an order across otherwise independent branches. The composer exposes **After completion**, **Before**, or **No additional order**, with the inferred context clearly selected.

Add Reply derives reversed endpoints and `replyToMessageRef`, then lets the user choose the reply label, return binding and optional execution closure. Creating a call/reply pair can be a single compound command; automatically drawn activation is either an explicit execution creation option or a view decoration, never an unannounced execution object.

### C. Order and layout as separate actions

The default layout handle adjusts spacing or role placement without changing ownership, message meaning or `precedes`. A dedicated **Change order** action displays affected message/event IDs and proposed causal relations. Every move is checked against send→receive, reply, execution and authored constraints. Incomparable messages can change presentation order without becoming causally ordered.

Offer simple language over the graph: “After this call is received”, “Before that reply is sent”, “Keep independent”, and “Explain this order”. Advanced users can inspect actual event endpoints. Reversing an existing authored order requires an explicit preview of the old edge removed and new edge added; unrelated constraints are preserved. A failure explains the cycle or scope conflict and selects its participating messages.

The current fixed per-event layout should become a constrained message layout. Pack a send and receive into one visual band when their constraints allow it; retain both IDs and send-before-receive semantics inside the message. Where required intermediate events prevent compact packing, separate the endpoints. Self calls reserve a small loop. Neither distance nor slope claims measured latency. Show optional display numbering as a navigation aid, with branch prefixes where useful; it does not create ordering facts.

### D. Fragments and execution scopes

Multi-select complete messages and choose **Wrap in…**. Preview event/ownership changes before committing. For the common same-scope case, move both endpoint events into the new operand together; show surrounding executions and cross-boundary constraints that need attention. Do not infer semantic gates from crossing lines. Nested fragments appear in the outline and canvas; adding an operand exposes an inline guard and an empty insertion area. Geometry resizing only changes appearance. Moving content into another operand is a named semantic action.

Derive a fragment's visual role span from its contents. If explicit coverage is added to the canonical model, edit it through a role checklist and validate it separately; a rectangle's overlap never supplies that meaning. Collapsing a fragment shows operator, guard summary, message count and unresolved diagnostics while retaining its contents.

Create an execution by choosing a lifeline and start/finish events, or through the call/reply compound action. Dragging an activation end snaps to valid event anchors and previews which canonical boundary would change. Nested executions receive separate offsets. Creation/destruction commands, once supported, start/end the scenario role's lifetime within its branch. They do not delete the represented application/class/agent object.

### E. Navigation, large scenarios and accessibility

Pin role headers during vertical scroll and preserve horizontal alignment. Provide fit width, fit selection, actual size, minimap, and search by role/message/operation/payload. A branch focus state prominently reports hidden context and gives a single action to restore it. Hide-unused-role and filter features show counts of omitted messages/relations so a simplified view is not mistaken for a complete scenario.

The message outline is also the keyboard and assistive-technology route. Preserve current Enter/F2 editing and Delete-to-remove-appearance behavior. Expose all new operations as named commands; tooltips show their chosen shortcuts. Arrow/tab behavior follows the current app's focus conventions, and Esc cancels a preview without mutations. Do not require drag or color perception to create a message, choose scope, or resolve a diagnostic.

One completed user intent produces one undoable operation batch. Previewing a drag does not persist intermediate semantic states. Validation and stale-snapshot checks apply before commit; a rejected batch leaves no orphan send/receive event or half-created message.

## 4. Concrete design scenarios

These are proposed acceptance scenarios, not claims about existing behavior.

| Scenario | User flow | Success condition |
| --- | --- | --- |
| Start from an existing use case | Open use case → Create interaction scenario → select existing actor/component roles → choose happy-path template | Interaction links to the scenario's existing source; roles reuse subjects; template choices remain explicit |
| Add a request and reply | Draw Client→Service, select a receiver operation, choose Add reply | Two message edges, four event IDs, correct reply linkage and one coherent undo; operation stays owned by Class |
| Insert validation before persistence | Select the persistence call → Insert before → choose validation receiver | Preview shows the intended local predecessor/successor constraints; unrelated concurrent work remains independent |
| Model parallel data lookups | Wrap two valid message groups in `par`, one operand each | Groups remain distinct; no global total order is added by their vertical display |
| Add an error path | Wrap selected behavior in `alt`, edit success guard, add failure operand and reply | Explicit ownership and guards are visible; add `break` only when its model support is present |
| Show a temporary worker | Add a role with creation message, execution, reply, destruction | Lifetime is branch-aware; object in the shared agent/component model survives |
| Make space for an annotation | Use a spacing handle between two existing bands | Message endpoints/ownership/causality unchanged; only view layout changes |
| Change an intentional causal dependency | Select two calls → Change order → inspect proposed replacement | Cycle paths and branch conflicts are explained in place; no unrelated order edges removed |
| Inspect a 200-message scenario | Search an operation, jump to match, focus enclosing branch, use sticky headers/minimap | User can identify sender/receiver and restore full context without losing selection; scale is a design test fixture, not a measured performance claim |
| Review a contract change | Select a message's operation/payload chip → inspect linked member → show affected interactions | Shared IDs drive impact navigation; no copied signature/type drifts silently |
| Reuse an authentication interaction | Insert `ref` to an existing interaction; open its source; optionally inspect a bounded preview | Reference remains to one canonical interaction; advanced argument/role binding is explicit if supported |
| Import Mermaid and extract | Upload source object → source/preview → Extract → match participants and operations → review diff | Raw source remains available; unresolved semantics survive; canonical edits do not silently rewrite source |
| Work without a mouse | Open Messages panel, add role/message/reply/operand using commands, edit guards, move focus to diagnostic | Same model operations as the canvas; no drag-only essential actions |

## 5. Mermaid source object implications

The source object and canonical interaction are different editable artifacts linked by provenance. A rendered source view can be useful before any semantic extraction succeeds. Preserve the exact source revision and parser/runtime capability result. LLM suggestions should identify source spans and distinguish parsed facts, matched references, inferences, and unresolved candidates.

For sequence import, preserve `par`/operand structure and explicit lifecycle/activation declarations. A textual line order must not flatten concurrent operands into a total causal order. Labels and aliases are not canonical IDs. Bidirectional or half-arrow glyphs are insufficient to invent two method calls or a gate. Destruction affects a scenario lifeline, never its represented subject. Re-extraction presents a diff against the prior mapping; it cannot safely rematch everything by current label.

For Class, existing property/operation/parameter nodes retain identity and ownership. A textual member signature can produce proposed typed parameters; unresolved type names remain unresolved. Ambiguous generic syntax must not manufacture distinct type definitions from labels.

For ER, PK/FK/UK decorations do not determine an ordered composite key, the referenced key, or a full source-to-target mapping. Extraction can create proposed membership or a diagnostic requiring mapping; it must not guess columns or relationship implementation. Group edges remain group context until a user supplies entity-level meaning. These limitations are reasons for a review surface, not reasons to reject the uploaded diagram object.

## 6. Priorities and validation

**First slice:** message-oriented layout, sticky role headers, synchronized Messages panel, contextual participant reuse, inline message creation, Add reply, and clear order-versus-layout commands. These address repetitive authoring and reading without requiring a broader UML metamodel.

**Second slice:** wrap selection in fragments, operand/guard editing, event-anchored activations, filter/search/minimap, contract context, and source/extraction comparison. Add `break` and lifecycle semantics together with validation and export capability checks.

**Later, demand-led:** advanced gates, formal interaction bindings, extract-selection-to-reusable-interaction refactoring, and runtime-trace overlays. Extracting a subinteraction must preview ownership moves, lifeline rebinding and cross-boundary constraints; it cannot be a visual cut/paste operation.

Validation should target meaningful risks: a layout-only edit changes no causal relations; parallel branches survive reorder/import; compound commands leave no orphan events on failure; source identity survives rename and re-extraction; reply/lifecycle/activation constraints reject invalid commits with actionable locations; keyboard actions produce the same canonical operations as pointer actions. A short realistic usability exercise can compare time and corrections for request/reply, insertion, nested failure branch and contract-impact review against the present modal flow. No performance or usability gains have yet been measured.

## 7. Proposed command and interaction contract

The names below are proposed command IDs, not existing APIs. Every semantic command uses the same revision-guarded operation path from canvas, Messages panel and MCP. Layout commands edit occurrence presentation only.

| Command | Primary interaction | Semantic effect |
| --- | --- | --- |
| `sequence.addRoleFromSubject` | Drag existing object or search Add participant | Create a lifeline role and explicit subject/classifier binding |
| `sequence.addMessage` | Role anchor drag, contextual plus or Messages row | Create message, events, scope and chosen local order atomically |
| `sequence.addReply` | Selected call's Add reply | Create reverse message and explicit reply linkage |
| `sequence.insertMessageBefore` | Message menu or insertion gutter | Preview required local order and commit only selected constraints |
| `sequence.changeOrder` | Named reorder handle or command | Preview added/removed causal edges; preserve unrelated order |
| `sequence.explainOrder` | Message/event menu | Read-only path explanation, including implicit constraints |
| `sequence.wrapFragment` | Multi-select messages then Wrap in | Validate common scope; create fragment/operands; move owned events coherently |
| `sequence.moveToOperand` | Outline move action | Explicit scope/ownership operation; never inferred from overlap |
| `sequence.setExecutionBoundary` | Event-snapped execution handle or picker | Change a start/finish reference under lifetime/order validation |
| `sequence.bindContract` | Operation/payload chip | Resolve existing source reference; show incompatibilities |
| `sequence.spaceBands` | Layout spacing handle | Presentation only |
| `sequence.reorderRoles` | Horizontal role-header drag | Presentation only |
| `sequence.focusScope` | Fragment/outline Focus | Transient visibility/navigation only |

Preserve established shortcuts rather than assigning new conflicting letter keys. Enter/F2 edit, Escape cancels a preview, and Delete removes an appearance as today. Show named actions in context menus and the command palette. A shortcut configuration can map additional bindings after checking the whole application's map.

### Acceptance details for a semantic move

A semantic move previews its current and proposed owner, the endpoint/event identities affected, and each causal relation added or removed. Automatically maintained ordering constraints carry provenance so a later move can distinguish them from independently authored constraints. Do not remove a user's explicit edge merely to make a drag succeed. If a valid result requires revising that edge, make it an explicit selected change in the preview.

For display compaction, keep a sub-order inside one visual message band. A horizontal message does not assert simultaneous send and receive. Event-level causality remains available in the inspector. Preserve split endpoints when explicit interleaving requires them. Use the same layout result for live display and embedded/exported previews.

### Shared application design

Use the existing compact fields, checkbox class, typography, focus treatment and selection accents. Standard arrowheads and frame operators convey notation; form chrome remains the application's design. Keep canonical IDs and event references in advanced details. Default message labels show a readable action or selected operation, with optional payload and evidence chips. Relation overlays have a legend and a hide/show control, so cross-subsystem context does not obscure the interaction.

[Back to the subsystem proposal](diagram-expansion-2026-12-01.md) · [Mermaid source objects](mermaid-source-objects.md)
