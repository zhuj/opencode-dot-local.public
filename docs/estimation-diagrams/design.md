# Estimation diagrams

Design version: 1. Research date: 2026-11-28.

Estimation diagrams add three-point story-point planning to the existing model graph. An estimation root, section, task, category, type/role, estimate and note are ordinary semantic entities. A specialized estimation view arranges those entities into a readable tree; the same identities remain available as nodes and edges in general views and the computed **All model** (`@all`) view.

This document specifies domain behavior, UI decisions and acceptance scenarios. It is not a record that every scenario has passed. The implementation inventory near the end distinguishes source-verified contracts, implemented editor behavior, test evidence and remaining research recommendations. The [verification report](verification.md) records executed gates and their limits. The [references](references.md) record source provenance, and [Original-to-new decisions](#11-original-to-new-decisions) separates original behavior from the adaptation. Consult [diagram ownership](../diagram-architecture.md), [the visual editor guide](../visual-editor.md) and [the MCP contract](../glsp-mcp.md) for shared storage, concurrency and presentation rules.

The capitalized keywords MUST, MUST NOT, SHOULD and MAY express the requirement levels described by RFC 2119 and RFC 8174. A requirement is not a claim of verification; evidence belongs to tests or an explicit implementation record.

## 1. Scope and the main workflow

A user creates an estimation root, decomposes its scope into sections and tasks, optionally divides task work into types/roles, and supplies optimistic, most-likely and pessimistic estimates in story points. The tree immediately exposes the known subtotal, missing estimates and complete totals. The user can relate estimated work to other modeled concepts, inspect the same graph through other views, and export a committed root or subtree as JSON or YAML for external spreadsheet conversion.

The first version covers graph-backed authoring, the estimation tree/outline presentation, three-point calculations, subsystem-specific MCP operations and structured interchange. It does not introduce a calendar, scheduling engine, automatic SP-to-hour conversion, probability promises, a second task lifecycle or a built-in XLSX writer. An estimation `task` is a model notation entity; it is not implicitly a native `work_item` or a task-queue record. Use relationships when a modeled task and a native task describe connected work.

The source project is a Python mindmap-to-workbook converter, with authoring performed in a separate mindmap editor. The interactive editor here is new design work. Its requested visual reference is the supplied central-root diagram with branches, roles, numeric leaves and callouts; source code does not supply an existing interactive editor to transplant. See sources R01–R06 in [references](references.md).

### Requirements that define the subsystem

| ID | Requirement |
| --- | --- |
| EST-001 | Authored estimation concepts MUST use canonical subsystem node and edge sources, projected through the `Entity` and `Relationship` collections with the same existing identities. |
| EST-002 | Estimation records MUST remain ordinary graph records in `@all` and when included in a general view. |
| EST-003 | The specialized view MUST derive its hierarchy from typed `parent-of` relationships and MUST NOT maintain a second authoritative tree. |
| EST-004 | The only numeric contributions MUST be explicit estimate entities with values in SP. |
| EST-005 | Each contribution MUST be counted at most once in a scope, regardless of how many views or cross-links mention it. |
| EST-006 | Three-point values MUST be finite, nonnegative and ordered; missing values MUST NOT be treated as zero. |
| EST-007 | View filtering, folding, layout, selection and navigation MUST NOT change numerical scope or totals. |
| EST-008 | Specialized editor and MCP mutations MUST use the existing guarded graph mutation path. |
| EST-009 | Export MUST expose source identities, hierarchy, relations, authoritative inputs, derived results and diagnostics in a versioned format. |
| EST-010 | Root and subtree export MUST operate on a committed graph snapshot independent of canvas visibility. |
| EST-011 | Keyboard commands MUST leave a reliable route into and out of the editor and MUST respect native text-field editing. |
| EST-012 | Every implemented drag action MUST have a usable pointer alternative without dragging. |

## 2. Authority and integration boundaries

`src/subsystems/estimation` owns the vocabulary, structural contracts, validation, calculations and export semantics. It accepts structural graph interfaces and does not import diagram presentation code. `src/diagrams` owns model operations, view state, layout, rendering, HTTP transport and the presentation-facing MCP composition. This follows the existing direction of dependencies in [diagram architecture](../diagram-architecture.md).

The estimation subsystem owns canonical type, label, properties, and relationship endpoints in `.local/.estimation`. Its schemas and semantic validators apply independently of the selected presentation. An estimation view owns membership, camera, local collapse state, and presentation arrangement. Branch-side preferences belong to `view.nodeHints[occurrenceId].branchSide`; new specialized edits MUST NOT store them in canonical node properties. Historical `properties.side` remains a read fallback until a view overrides it. Automatic estimation positioning MUST NOT overwrite unrelated saved positions or routes in a general view. See [subsystem object ownership](../domain-objects.md).

`@all` automatically includes the model's semantic graph and renders estimation objects as graph nodes and edges. A saved general view still controls its own membership; adding an estimation object does not force it into every unrelated saved view. The existing **Include objects** or source-rule mechanism makes it available there. Switching presentation preserves semantic IDs, three-point inputs and relations.

The generated tree, rollups, flat export rows and browser display are derived. Any cached results must be disposable. A new result must be calculated from the source revision being exported; refreshing an estimation view cannot become a source mutation merely to update a total.

### Authored state versus derived state

| Authored in canonical graph | Derived or presentation state |
| --- | --- |
| Node ID, notation type and label | Hierarchy walk and depth |
| O/M/P numbers on an estimate entity | Componentwise subtotal and weighted mean |
| `parent-of` source/target and order | Ordered child lists and paths |
| Notes and descriptions | Bounded note preview |
| Cross-relationship type and endpoints | Routed cross-connectors and relation counts |
| No branch-side source field on new objects | Per-view branch-side preference and computed layout rectangles |
| Existing graph metadata and cards | Focus, temporary filter, camera and collapsed display |

## 3. Seven explicit node types

The notation system is `estimation`, version `1.0.0`. The following are local type identities; model profile composition may qualify their IDs. Consumers should resolve notation identity through the profile, not guess a concatenated qualified ID.

| Local type | User-facing meaning | Valid content and calculation role |
| --- | --- | --- |
| `root` | Estimation root | Named diagram scope; no numeric inputs of its own; cannot be a `parent-of` child. |
| `section` | Section | A stage or broad part of the decomposition; derives the sum of its estimate descendants. |
| `task` | Task | An estimated scope of work, optionally decomposed; numeric work is represented by estimate children or descendants. |
| `category` | Category | Optional grouping such as component, team or work category; carries no contribution by itself. |
| `role` | Type / role | Activity or resource type such as analysis, coding or administration; derives totals of its explicit estimate descendants. |
| `estimate` | Three-point estimate | One authoritative contribution containing `optimistic`, `mostLikely` and `pessimistic`; unit is SP. |
| `note` | Note / assumption | Context such as an assumption, question, to-do, idea or scope qualification; never numerical effort. |

All types have an optional description. Their occurrences can have independent branch-side preferences in each view. Estimate values are typed number properties, not a parser convention in the title. A generated `1 / 2 / 5 SP` display is a rendering of those values; renaming the title does not recalculate or erase them. Notes use `properties.kind`; its values are `comment`, `idea`, `todo`, `warning` and `assumption`. A question or scope qualification can be expressed in the note text/description with the applicable kind.

The source converter recognizes role, estimate and comment syntax, while section, task and category meaning is mostly inferred from arbitrary topics. There is no separately verified legacy “type” class distinct from role. The explicit `role` type is therefore labeled to include both work type and role. A stage uses `section` and its title/metadata rather than an eighth mandatory depth-specific type. Category is optional; the hierarchy MUST NOT require every task to pass through a fixed number of levels.

### Parenting grammar

The vocabulary allows `root`, `section`, `task`, `category` and `role` to parent a `section`, `task`, `category`, `role`, `estimate` or `note`. An `estimate` can parent only a `note`, preserving callouts attached to numeric leaves. `root` is never a child. A `note` is a strict hierarchy leaf. An estimate cannot parent another estimate or work subtree.

A usual path is root → section → task → role → estimate, but the vocabulary is deliberately less rigid: tasks may have subtasks, and a task may have a direct estimate without a role. Sections/categories can be inserted where they help explain scope. An estimate-attached annotation can use `parent-of` from the estimate to a note, or `relates` when it is contextual association. Either preserves the note as an ordinary entity without adding effort. A note attached to a grouping/work node can also use `parent-of` so it appears beside the work in the tree.

A task with both direct work and subtasks uses a separate estimate child for its own work. This is explicit additive scope. The task's displayed rollup is never an editable contribution. Users who intend a whole-task estimate instead of decomposition should remove or move the superseded contributions deliberately; the application does not infer this from labels.

Repeated titles are legal, including several tasks named “Improvements” and many roles named “Analysis”. The same role name on different branches represents different work allocations. IDs, not labels, preserve identity.

## 4. Relationship semantics and forest validation

| Type | Direction and meaning | Hierarchy effect | Calculation effect |
| --- | --- | --- | --- |
| `parent-of` | Parent → child; ordered decomposition | Establishes sole parent | Traverse toward contributions |
| `depends-on` | Dependent → prerequisite | None | None |
| `requires` | Requiring element → required element | None | None |
| `relates` | Association; nondirectional presentation | None | None |

The `parent-of` subset forms a forest: each node has at most one incoming parent relationship and there are no cycles. A workspace may contain several named estimation roots and temporary unattached estimation nodes. Named roots are convenient diagram scopes; a selected nonroot estimation node can also be used as an explicit subtree scope. An unattached task is not discarded because it lacks a named root.

A whole-model estimation read traverses the estimation forest. A root/subtree read traverses only that node's `parent-of` descendants. Cross-links are returned as context where relevant but do not pull additional effort into scope. A subtree export may therefore mention an external prerequisite without estimating its work a second time. Whole-model totals deduplicate contribution IDs across all traversal entry points.

Each hierarchy edge may specify nonnegative integer `order`. Lower values sort first; stable entity IDs break ties deterministically. Equal order numbers are allowed and do not make traversal nondeterministic. Reorder operations can renumber affected sibling edges atomically. Labels and canvas coordinates are not ordering keys.

### Invalid and incomplete graphs

The shared graph path enforces registered forest constraints for normal edits. The estimation reader also validates what it receives so an older or externally edited document cannot cause unbounded recursion or quiet duplicate counting.

The following need diagnostics with involved element IDs: hierarchy cycles, multiple parents, invalid endpoint/type combinations, a root with a parent, invalid order, partially specified estimates, nonfinite or unordered values, and invalid scope IDs. Readers SHOULD preserve inspectability of valid records while clearly marking affected results invalid. Export may include diagnostics, but MUST NOT label an invalid subtotal as a complete total.

Dependencies can form cycles without being hierarchy cycles. In this subsystem they are informational relations and do not start a scheduling computation. Their semantics must remain distinct from `parent-of`. A cycle among cross-links cannot make the hierarchy recursive.

Universal graph relations remain useful for connections outside the estimation notation, subject to the host profile's endpoint rules. Dedicated estimation relations are registered against estimation node types; do not promise that a strict profile-specific edge can connect every arbitrary type. Use the shared applicable relation when linking to a native task, requirement or architecture entity.

## 5. Three-point estimates in story points

The three numbers mean optimistic (O), most likely (M) and pessimistic (P). The source wiki calls its middle value “E”; this implementation uses `mostLikely` to distinguish an input from a computed weighted estimate.

For a complete contribution:

`weighted = (optimistic + 4 × mostLikely + pessimistic) / 6`

For a scope, O, M and P sum componentwise over unique complete estimate entities. Because the weighted formula is linear, the weighted sum equals the formula applied to summed inputs. Derivation MUST use unrounded input values; rounding belongs to display formatting.

Every contribution MUST satisfy `0 ≤ O ≤ M ≤ P`, with finite values. Decimal values are permitted. There is no implicit Fibonacci quantization or snap-to-sequence behavior. `0 / 0 / 0` is a complete explicit zero contribution. Omitting all three numbers represents an unestimated contribution. Supplying only one or two is invalid, not a partial numeric contribution.

### Completeness is part of the result

The domain contract exposes statuses `complete`, `partial`, `unestimated`, `empty` and `invalid`, together with counts and diagnostics. `knownSubtotal` reports the sum of available valid inputs. It becomes null on numeric overflow, with `estimation_total_overflow` and an invalid result instead of Infinity or a fake zero. `total` is nullable so missing or invalid work does not masquerade as a complete estimate. Consumers should display both the status and the relevant estimate/unestimated/unallocated-task counts; a bare number hides useful uncertainty about completeness.

A leaf task without an estimate allocation needs attention even when no blank estimate node has yet been created. A grouping task with subtasks is assessed through their coverage. A role with no estimate descendant is unestimated even if a sibling role has valid numbers. Results expose `unestimatedTaskIds`, `unestimatedRoleIds`, `unallocatedTaskCount` and `unallocatedRoleCount`. A note-only branch is not estimated work. Empty scopes, unestimated work and deliberate zero work are different conditions. The reader and export should preserve those distinctions.

Example: coding `2 / 3 / 5` and analysis `1 / 2 / 3` produce `3 / 5 / 8 SP`, weighted `31/6 SP`. If a third estimate has all fields absent, those values are a known subtotal and the scope remains incomplete. Adding a dependency or folding the missing branch cannot change that status.

### Deliberate calculation limits

The original workbook used correction factors and probability-style bounds. They are not activated by adoption of its node presentation. This subsystem applies no implicit 1.5 multiplier, no P95/P99 label, no SP-to-hours conversion and no derived finish date.

The attachment's detailed uncertainty audit also shows that summing roles before squaring their spread differs from summing per-role variances. Standard deviation is outside the baseline arithmetic contract here. A future uncertainty extension needs a separately named, versioned policy, explicit grouping assumptions and fixtures. It must not infer statistical independence from graph links.

## 6. The estimation view

The specialized view is **Estimation tree**, local view ID `tree` under the `estimation` notation. Composed models obtain the qualified view identity from their profile. It renders the same graph with a central root and left/right branches, with an outline alternative for conventional hierarchical navigation. General graph layouts remain available separately.

The visual hierarchy follows the supplied reference: prominent compact root; subdued section labels; small work topics; emphasized type/role labels; compact O/M/P labels; distinct notes. Colors are roles in the host token system, not evidence that a contribution is valid. Errors also need text and an icon; missing estimates need an explicit unknown state rather than the appearance of zero.

### Layout policy

Automatic layout is derived from the forest and sibling order. Measure/wrap topic labels, compute subtree envelopes bottom-up, allocate sibling vertical space, and center each parent over its direct visible children. Pack left/right first-level branches independently. Persisted side preference breaks layout ambiguity without changing semantics. A multi-root view must keep the trees visually separate.

A collapsed branch displays its label, disclosure state and useful aggregate/completeness information. Its descendants remain in calculations and export. Long notes use bounded previews with their full content available in the editor. Connectors and labels should not overlap because a note is considered an overlay. Cross-links are visually secondary and also available through a selected-node relation list, so dense relation graphs do not make the hierarchy unreadable.

The UI SHOULD retain the selected node's screen anchor when an edit or expansion causes reflow. Desktop initial load uses 100% centered on the root/first visible node. Focus selection or Space restores that readable scale; Fit overview is a separate explicit whole-tree camera action. An initial viewport at or below 550 px starts in Outline, and switching to Diagram uses readable focus. Automatic layout MUST NOT write unrelated general-view geometry. Passive model refresh retains outline scroll and does not scroll the focused item into view; stale/duplicate observations are ignored.

### Main controls

The implemented surface includes a root/component scope selector, Diagram/Outline switch, known/complete SP summary, invalid-state explanation, zoom/pan, Focus selection and Fit overview controls, selected-node actions and JSON/YAML downloads. Arbitrary subtree selection is available through MCP/HTTP `rootId`; the current browser selector lists named roots and unparented components. Selected-node actions cover Add root, Add child, Add sibling, Edit, Move, Link, reorder, Collapse, Remove from view, Delete everywhere and Include subtree. Full structured diagnostics are available through domain reads and validation; a dedicated navigable browser issue list remains a possible refinement.

Delete removes the selected canonical branch's node occurrences and their incident edge occurrences from the current saved view, including collapsed descendants. It preserves canonical entities, `parent-of` relationships, cross-links and every other view. Removing a relationship occurrence also suppresses that hierarchy connector or cross-link in the tree presentation; idle routing and refresh MUST NOT recreate an omitted occurrence. Canonical hierarchy continues to determine estimates and scope exports. Include subtree restores existing placements. All model has no local hide operation, so plain Delete explains that a saved view is needed. Shift+Delete opens an explicit confirmation dialog before deleting a branch or cross-link from the model and every view. Local removal and confirmed global deletion enter the optimistic queue immediately and preserve subsequent selection and edits while synchronization proceeds.

The compact node editor overlays the selected node and supplies title and applicable O/M/P fields. Double-click, F2 and Edit open it; Shift+click or Shift+F2 opens the full details dialog with description, side preference and note kind. Type is chosen in toolbar creation dialogs and remains fixed when editing an existing node. Keyboard Insert/Enter/Shift+Enter creates the proposed kind immediately with an editable placeholder. The creation write is issued immediately while draft typing stays available; a submitted draft follows the successful creation receipt. Escape discards the field draft and retains the created placeholder, which shared Undo can remove. Estimate editing exposes three individually labeled numeric inputs with SP units, validates the triple together, and commits the values together. A title change cannot change type or estimate semantics by parsing punctuation. Any future type-conversion control must validate children, incoming hierarchy and stored values rather than silently remove data.

Root-to-child paths originate individually at the root center and curve behind its opaque box, matching the supplied mind-map reference. The root does not route all children through a shared outside joint. Other parent connectors keep the ordinary branch layout.

### UI states

| State | Visible behavior |
| --- | --- |
| No estimation nodes | Explain how to create a root and present an Add root action. |
| Root with no work | Show an empty-scope status and Add child; do not imply a completed zero estimate. |
| Work without inputs | Show “Unestimated”/missing count and a route to the relevant task or estimate. |
| Mixed known and unknown work | Show known subtotal with incomplete status, never a lone total. |
| Valid complete scope | Show O/M/P and weighted SP, with contribution count. |
| Invalid graph or triple | Show diagnostics tied to IDs; keep readable data and disable invalid mutations. |
| Selected node | Expose only context-valid commands and applicable fields. |
| Active text/number editor | Native caret, selection, clipboard and Tab take precedence over canvas shortcuts. |
| Pending guarded save | Prevent duplicate submission; keep the edited values visible. |
| Stale revision/conflict | Keep the draft and explain that the source changed; require fresh observation before retry. |
| Failed export | Show an error and retain current scope and draft state. |
| Collapsed branch | Preserve focus on the branch, expose disclosure and hidden-context count where available. |
| No filter matches | Explain the active filter and provide Clear; do not change export scope. |

## 7. Mouse, keyboard and accessible navigation

Official XMind documentation provides familiar rapid topic creation, reorder and editing patterns. The browser adaptation uses **Insert for Add child** and leaves Tab as normal focus traversal. This is a deliberate difference from XMind's Tab-to-create convention, avoiding a keyboard trap and a hidden authoring mode. See R07–R12 in [references](references.md).

The following bindings were checked against `estimation-canvas.ts` and the shared editor history handlers on 2026-11-28. Source implementation and automated domain/layout checks are distinct from browser verification; see the implementation record below. The [user guide](README.md) is the operational control reference.

| Context | Binding | Implemented action |
| --- | --- | --- |
| Focused tree, selected node | Insert | Create an allowed child with inline placeholders. |
| Focused tree, selected node | Enter | Create the next sibling with inline placeholders; at an unparented root, add another root. Use Insert for a root child. |
| Focused tree, selected node | Shift+Enter | Create the previous sibling with inline placeholders. |
| Focused tree, selected node | F2 | Edit title and applicable estimate fields over the node; existing kind stays fixed. |
| Focused tree, selected node | Shift+F2 | Open the full details dialog. |
| Focused tree, selected node | Alt+Up / Alt+Down | Reorder among siblings. |
| Focused tree | Up / Down | Previous/next visible item. |
| Focused tree | Home / End | First/last visible item. |
| Diagram, left or right branch | Inward arrow | Collapse an expanded branch first; otherwise return to parent. Direction mirrors with branch side. |
| Diagram, left or right branch | Outward arrow | Expand a closed branch or enter its child. |
| Outline | Right | Expand or enter first child. |
| Outline | Left | Collapse or return to parent. |
| Focused tree | Type-ahead | Find next visible label matching typed characters. |
| Focused tree | Space | Center selected node at 100% in Diagram; reveal selected row in Outline. |
| Editor | Ctrl/Cmd+F | Open and focus the shared Find in view control. |
| Any focusable control/tree | Tab / Shift+Tab | Normal focus traversal; never add a node. |
| Focused tree | Ctrl/Cmd+/ | Collapse/expand selected branch. |
| Focused tree | Context Menu or Shift+F10 | Open node action dialog. |
| Focused tree or cross-link | Delete/Backspace | Remove the branch or cross-link placements from this saved view only. |
| Focused tree or cross-link | Shift+Delete/Shift+Backspace | Review and confirm deletion from the model and every view. |
| Inline editor, dialog or focused tree | Escape | Discard inline field edits, cancel the dialog, or move tree focus to Add child. |
| Shared host history | Ctrl/Cmd+Z | Undo. |
| Shared host history | Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y | Redo. |

Ctrl/Cmd+/ folding is implemented. Inline editing keeps quick title/SP entry at the node; the full dialog remains available for detailed properties. Visible Collapse, Edit and details actions expose the operations without remembering shortcuts. Structural keyboard commands do not run while a field is being edited.

Tree roles and focus need the conventional accessible behavior in outline mode. Expose names, selection, expanded state and level. Diagram left/right navigation is spatial; the outline remains a predictable alternative when a diagram's left-side direction would be surprising. Character-only typeahead is active only within its focused tree component. All key handlers MUST ignore IME composition and text-editing targets and avoid globally capturing browser controls.

### Pointer actions and equivalents

| Pointer action | Implemented result | Accessible equivalent |
| --- | --- | --- |
| Click a node | Select; inspector/toolbar follows | Arrow keys/typeahead select the same ID |
| Double-click a node | Open the inline title/SP editor over the node | F2 or Edit button |
| Shift+click a node | Open the full details dialog | Shift+F2 or the details action |
| Click disclosure/Collapse | Fold/unfold descendants | Focusable action button; outline arrows |
| Click Add child/Add sibling | Choose type/details, save and reveal the new item | Insert/Enter quickly creates the proposed kind in place |
| Drag a node onto a valid parent | Reparent while preserving identity | Move dialog with parent picker |
| Reorder controls | Change sibling order | Alt+Up/Down |
| Link action | Pick relation type and target | Focusable Link dialog |
| Select a cross-link in the relation list | Navigate to the related node | Keyboard focus and activation in the list |
| Remove from view / cross-link × | Remove only current-view placements | Delete/Backspace |
| Delete everywhere… | Confirm deletion of shared objects from every view | Shift+Delete/Shift+Backspace |
| Pan/zoom/Fit controls | Change camera only | Focusable controls; existing host gestures |

Drag anchors its source identity on pointerdown, highlights a destination and validates parent eligibility before committing. A passive refresh/scroll between pointerdown and native dragstart cannot silently substitute a different row as the drag source. The Move dialog supplies a searchable parent choice without precision coordinates; moving appends after existing siblings, and reorder controls then choose the exact position. A successful move updates parent edge/order and preserves descendant IDs, estimates, notes and cross-relations. A richer drag preview with the intended destination label and insertion marker remains a recommended refinement. The click-based alternative is necessary even when keyboard moving exists because pointer users may not be able to drag.

## 8. Concrete user flows

### F01 — Build a first estimate

Open/create a model with the estimation notation available. Create an estimation root and its estimation view. Add a section, a task and an estimate, or a role followed by an estimate. Enter `2 / 3 / 5 SP`; see a complete single-contribution result. Add a second task with a blank estimate; see the known subtotal retained and completeness change. Fill its triple; the total becomes complete again.

The graph contains the same entities throughout. A failure to create the parent edge cannot leave half of the specialized Add-child command committed.

### F02 — Estimate a task by work type

Select a task. Add role “Analysis” with `1 / 2 / 3`, and role “Coding” with `2 / 3 / 5`. See the task aggregate `3 / 5 / 8 SP`. Rename Coding to Implementation; its ID and values remain the same. Collapse the task; totals do not change. Open the task in `@all`; both roles and estimate leaves appear as ordinary entities.

### F03 — Edit rapidly with keyboard

Focus the tree, use Insert to create a child with inline placeholders, fill its title, save, then Enter to create a sibling. Use F2 to edit the selected node in place or Shift+F2 for details. Tab moves between O/M/P fields and out of the editor normally. Escape cancels an unsaved field draft; an already-created placeholder remains and can be undone. Arrow navigation does not enter a text field unexpectedly, and IME composition never creates nodes.

### F04 — Reorganize without losing work

Move a task between sections by dragging or the Move dialog; its subtree, IDs and related entities remain intact. Reorder the task by Alt+Up/Down. The root total stays identical; section totals change to reflect the new ownership. A move into the task's own descendant is rejected before commit. Shared undo restores the previous semantic relationship and order.

### F05 — Add dependency and requirement context

Create `depends-on` from dependent task to prerequisite; add `requires` for a required modeled element and `relates` for general context. Inspect their direction in the relation list and general graph. None changes SP totals. A cross-link crossing the export scope appears as external context instead of pulling the target's effort into the tree.

### F06 — Inspect a large or incomplete diagram

Choose a root/component scope, switch to Outline, collapse unrelated work and use typeahead/visible-order navigation. Inspect the unknown count or invalid-state explanation; domain get/validate also supplies diagnostics with entity IDs. Locate the affected node and correct its values. If canonical descendants are not saved view members, select their parent and use Include subtree. View membership and temporary filtering remain distinct from the numerical scope. Arbitrary subtree calculations/exports use MCP/HTTP `rootId`.

### F07 — Export for a workbook

Select a root/component in the browser, commit valid edits, and choose JSON or YAML. For an arbitrary subtree, pass its ID as `rootId` through MCP/HTTP. The download represents one revision and includes hierarchy rows, contribution flags, triples, totals and diagnostics. An external converter can make worksheets for decomposition, contributions and cross-relations without guessing topology from indentation or adding subtotals twice.

### F08 — Collaborate through MCP and editor

An agent reads a diagram with revision/checksum, previews a domain operation and applies using the original guard. The user sees the same new nodes in the editor. A concurrent user edit causes the stale operation to conflict, preserving the user's state and the agent's proposed change for re-observation. Reading, calculating or exporting does not change graph or geometry.

## 9. MCP and HTTP contracts

Subsystem-specific MCP operations should expose common estimation intentions while reusing graph commands. The transport's discovered schemas remain authoritative for exact fields and bounds. The registered tool names inspected during implementation are listed below.

| Operation family | Required behavior |
| --- | --- |
| List/read | Identify available estimation roots/subtrees; return typed tree, inputs, rollups and diagnostics. |
| Create diagram | Create root and appropriate view using the shared atomic graph operation mechanism. |
| Add node | Create typed entity plus intended parent edge in one guarded batch. |
| Set estimate | Validate and set all three values together, or deliberately clear the full triple. |
| Move/reorder | Preserve IDs and cross-relations; validate forest; modify parent/order atomically. |
| Link | Explicit source, target and applicable relation type; no implicit hierarchy change. |
| Validate/calculate | Read-only result with completeness and diagnostic IDs. |
| Export | Versioned JSON/YAML for a whole forest, named root or explicit subtree. |

### Registered tool catalog

Every tool takes `modelId`. Every write additionally requires the original `expectedRevision` and `expectedChecksum`. Read tools accept optional `rootId` to select a root or any estimation subtree. Use `diagram_estimation_get` without a scope to inspect the forest and its roots; there is no redundant list-roots tool.

| Tool | Additional main inputs and behavior |
| --- | --- |
| `diagram_estimation_create` | `rootId`, `label`, `viewId`, optional `viewName`; atomically creates the root and specialized view inside an existing model. Use `diagram_create_model` separately if storage/model creation is needed. |
| `diagram_estimation_get` | Optional `rootId`; returns tree, calculation and observation guards. |
| `diagram_estimation_add_node` | `id`, `kind`, `label`; optional `parentId`, `properties`, `viewId`, `beforeId`/`afterId`. Supply `relationshipId` with a parent. Node and parent link are one batch. |
| `diagram_estimation_update_node` | `nodeId`, optional `label`, merged scalar `properties`, `unsetProperties`; field updates use the shared graph validation. |
| `diagram_estimation_set_estimate` | `nodeId`, `points: {optimistic, mostLikely, pessimistic}`; `points: null` clears the complete triple to unknown. |
| `diagram_estimation_reparent` | `nodeId`, `parentId`; existing parent-edge identity is retained. An unattached node needs `relationshipId`; optional `viewId` includes the endpoints/link. Appends at the destination. |
| `diagram_estimation_reorder` | `parentId`, `childIds` containing every child exactly once; writes only changed sibling orders. |
| `diagram_estimation_link` | `id`, `kind` (`depends-on`, `requires`, `relates`), `sourceId`, `targetId`; optional label/view. Dedicated link operation connects estimation nodes; use allowed generic relations for cross-system targets. |
| `diagram_estimation_calculate` | Optional `rootId`; returns unadjusted SP calculation, completeness and diagnostics. |
| `diagram_estimation_validate` | Optional `rootId`; returns `valid`, `complete` and diagnostics with observation guards. |
| `diagram_estimation_export` | `format: json|yaml`, optional `rootId`, `maxBytes`; returns full serialized content and metadata without writing a file. |

MCP export defaults to a 262,144-byte limit, with an allowed maximum of 8,388,608 bytes. An oversized response fails with `ESTIMATION_EXPORT_TOO_LARGE`; it is never truncated into an invalid document. Select a smaller scope, increase the bound explicitly, or use the editor download. The result includes format, MIME type, filename, byte count and content alongside the observation guards.

The default full catalog exposes these tools; the compact core catalog retains its existing generic subset. The standard `strict-read-only` host does not initialize or register any diagram tools, including estimation reads. A direct adapter-composition test defensively checks read-only mutation filtering when a supplied diagram service is registered explicitly; it does not change that standard host boundary.

Mutations MUST respect the existing observed revision/checksum, prepared-change/preview workflow and durable receipt semantics where applicable. Do not automatically advance a guard across a conflict, retry an already committed operation, or bypass source recovery rules. An export must not trigger a write just to synchronize the camera or layout.

The source-inspected HTTP adapter provides `GET /api/models/:modelId/estimation` and `GET /api/models/:modelId/estimation/export`, with optional `rootId`; export accepts `format=json|yaml`. A supplied `rootId` can identify a named root or any estimation subtree. Reads return model revision/checksum with tree and calculation. Downloads identify revision/checksum in response headers. Method and duplicate-query checks prevent accidental mutation or ambiguous scope. The shared server owns host exposure and authentication limitations described in the visual editor guide.

## 10. JSON/YAML export and external XLSX conversion

Both formats MUST serialize the same logical versioned document. Numbers remain numbers and IDs/text remain strings. Do not encode graphs using YAML object aliases or executable tags. Preserve Unicode, quotes, multiline notes, zero values and strings that YAML may otherwise interpret as booleans or numbers.

### Version 1 wire structure

The export uses `schema: "dot-local.estimation"`, `schemaVersion: 1` and `unit: "SP"`. `model` contains `id`, `name`, `revision`, `checksum`; `scope` contains `rootIds` and `requestedRootId`. No wall-clock timestamp is added, so identical source snapshots serialize deterministically.

`policy` declares `hierarchyRelationship: "parent-of"`, `aggregation: "unique-estimate-nodes"`, the weighted formula, null handling, the `knownSubtotal` policy, `crossLinksContribute: false`, `conversionToTime: null`, and identity `correctionFactor: 1`. Top-level `valid` and `diagnostics` accompany canonical `nodes`, `edges`, `externalNodes`, `boundaryEdgeIds`, `hierarchy`, `calculation`, and flat `rows`.

`nodes` retain full canonical source records. `hierarchy` supplies parent relationship IDs, children, order, depth, ID/label paths and side separately. `edges` includes hierarchy, incident cross-links and boundary hierarchy edges. When a selected subtree has an original parent outside scope, that parent edge is explicitly listed in `boundaryEdgeIds` and its endpoint appears in `externalNodes`; consumers need not guess whether a parent ID was dropped.

Each flat row includes `isContribution`, input `optimistic`, `mostLikely`, `pessimistic`, `weighted`, completeness `status` and full `rollup`. Input fields are null for grouping rows and unestimated contributions. Nearest in-scope root, section, task, category and role are exposed as ID/label pairs for workbook grouping. A human-readable slash-delimited `path` is only display convenience; use `pathIds` and `pathLabels` to preserve labels containing slashes. A subtree may have a null nearest root/section if that ancestor is outside scope.

### Required information

| Export information | Why the external converter needs it |
| --- | --- |
| Schema/version and unit `SP` | Detect compatibility and label columns correctly |
| Model ID, revision/checksum and scope root IDs | Identify the committed observation and included scope |
| Canonical entities and relationships | Retain stable identities and exact graph meaning |
| Ordered hierarchy with parent IDs | Rebuild decomposition without parsing titles |
| Cross-links and external endpoint context | Build dependency/requirement sheets without inventing missing records |
| Authoritative triples on estimate entities | Fill editable contribution cells |
| Per-node rollups and completeness | Show section summaries and incomplete work |
| Explicit weighted formula/policy | Reproduce arithmetic consistently |
| Diagnostics with affected IDs | Avoid silently exporting broken data as complete |
| Flat rows in deterministic preorder | Make simple spreadsheet conversion possible |

A flat row should identify its node, parent, type, depth, order, path and label. An estimate row has authoritative numeric inputs; grouping rows have derived results. An explicit contribution flag or equivalent row kind MUST distinguish them. A workbook that SUMs every row would otherwise count both estimates and their rollups.

The exporter includes a known subtotal and nullable complete total. A converter may show incomplete known amounts, but should retain the incomplete status and missing counts. Export is not permission to replace unknowns with zero. Derived weighted values can be full-precision numbers accompanied by a formula description; presentation rounding should not overwrite the authoritative inputs.

For subtree export, `rootId` selects its actual descendant hierarchy even when the canvas has collapsed or filtered it. Include outgoing/incoming context links as supported by the exporter and clearly distinguish endpoints outside the estimation scope. External nodes are references, not extra numerical contributions. Whole-forest export must count each contribution once.

### Suggested workbook mapping

| Worksheet | Input data | Notes |
| --- | --- | --- |
| Decomposition | Flat preorder rows | Indent by `depth`; show section totals and completeness. |
| Contributions | Only authoritative estimate rows | Editable O/M/P cells; weighted formula uses the documented policy. |
| Relations | Cross-link records | Keep source/target IDs, labels and semantic direction. |
| Notes | Note entities and ownership/context links | Preserve multiline content as literal text. |
| Validation | Diagnostics | Surface unresolved/missing/invalid data. |

The XLSX adapter should write user-authored titles and notes as literal strings, not infer formulas from a leading equals sign. That conversion behavior belongs to the external tool; this subsystem preserves the source text and exact numerical types.

## 11. Original-to-new decisions

| Original or attached proposal | Adaptation | Reason |
| --- | --- | --- |
| Arbitrary topic text carries most semantics | Explicit seven notation types and typed properties | Rename safely; discover types in editor and MCP. |
| `estimate=O/E/P` title grammar | Three numeric SP properties; M is most likely | Avoid conflating input with derived expectation. |
| `(role)` topic syntax | Regular `role` entity, labeled Type / role | Keep source visual meaning while sharing graph identity. |
| Attached standalone proposal uses allocation projections | Role and estimate are persistent entities | Current user explicitly requires all authored notation elements as graph nodes. |
| Section/category classification inferred by depth | Explicit optional grouping types, flexible depth | Support category semantics without a rigid level template. |
| Some estimate-attached callouts lost by old parser | Permit an estimate to parent note entities only; also support context relations | Retain assumptions without introducing more numerical descendants. |
| Legacy correction factors and P95/P99 bounds | No implicit correction or probability labels | SP triple is the requested contract; uncertainty policy needs separate design. |
| XMind Tab creates a child | Insert creates a child; Tab traverses focus | Browser accessibility and predictable form editing. |
| Workbook is the main output | Versioned graph-plus-row JSON/YAML | External tools can choose XLSX layout and formulas. |
| Cross-links become report comments | Typed `depends-on`, `requires`, `relates` | Preserve semantics for graph views and machine consumers. |
| Separate mindmap authoring tool | Specialized view over the existing graph | Reuse identity, guarded mutation and general-view visibility. |

## 12. Acceptance scenarios and evidence

These are verification requirements, not prechecked claims. Tests should use stable semantic IDs and inspect actual persisted/read results where possible.

| ID | Scenario | Expected observable result |
| --- | --- | --- |
| A01 | Create all seven types in one model | They are normal entities and appear in `@all`; general-view membership can include the same IDs. |
| A02 | Create section/task/role/estimate hierarchy | Tree follows `parent-of` direction and deterministic order. |
| A03 | Add two estimate roles to a task | O/M/P and weighted values reconcile without duplicated owner totals. |
| A04 | Add all three cross-link types | Graph relations exist; numerical result is unchanged. |
| A05 | Estimate `0/0/0` | Complete explicit zero, distinct from unknown. |
| A06 | Leave one estimate blank | Known subtotal remains available; complete total/status is not falsely complete. |
| A07 | Supply only O/M or unordered/negative/nonfinite values | Mutation/validation rejects the malformed triple with actionable details. |
| A08 | Create a leaf task or role without any estimate | Missing work is visible in completeness instead of silently producing a complete zero, including a missing role beside an estimated peer. |
| A09 | Reparent a task within a root | Root total and IDs remain; parent section totals and hierarchy change. |
| A10 | Reparent into own descendant or give a second parent | Atomic failure with no partial graph mutation. |
| A11 | Read malformed legacy hierarchy directly | Bounded traversal and diagnostics; no stack overflow or duplicate total. |
| A12 | Fold/filter every branch | Calculation and export remain unchanged for the same explicit scope. |
| A13 | Switch estimation/general/All model views | Same entity/relationship IDs; unrelated graph geometry remains intact. |
| A14 | Use Insert/Enter/F2 and field Tab | Commands act once in correct context; Tab never creates nodes; IME ignored. |
| A15 | Navigate left-side diagram then Outline | Spatial diagram behavior mirrors; outline retains conventional tree arrows. |
| A16 | Reparent without dragging | Move dialog completes the same semantic operation. |
| A17 | Concurrent edit invalidates a guard | Stale write conflicts; current state is not overwritten. |
| A18 | Export root and task subtree | Scope IDs, descendants and external relation endpoints are distinguishable. |
| A19 | Parse JSON and YAML exports | Same logical data for Unicode, multiline text, leading-zero IDs and ambiguous scalar strings. |
| A20 | Build a simple workbook from flat rows | Contribution sum matches known subtotal; group rollups are not counted as inputs. |
| A21 | Export while branch is collapsed | Hidden descendants and notes are retained. |
| A22 | Invoke read/calculate/export | No semantic or general-view geometry mutation. |
| A23 | Sum individually finite values beyond finite aggregate precision | `valid:false`, `estimation_total_overflow`, null subtotal/total; no Infinity or false zero. |
| A24 | Export a subtree whose parent is outside scope | Boundary edge IDs and external parent records preserve its original graph context. |
| A25 | Attach a note directly to an estimate | The note remains visible and exported; no extra effort is counted. |
| A26 | Existing descendant is absent from saved view membership | Include subtree adds its actual ID/relations to the view; totals do not change; general graph retains the same record. |
| A27 | Open a desktop diagram and a narrow viewport | Desktop initially focuses at 100%; an initial width ≤550 px starts in Outline. Focus selection and Fit overview remain distinct. |
| A28 | Refresh/scroll near native drag initiation | Drag preserves the pressed node identity; passive refresh preserves outline scroll. |
| A29 | Press Ctrl/Cmd+F with tree focus | Shared Find in view receives focus. |
| A30 | Inspect root-to-child connector geometry | Every root branch begins at the root center and diverges individually. |
| A31 | Delay quick creation, type and press Enter | Inline fields appear before the receipt; the queued title/SP save follows successful creation. |
| A32 | Switch views immediately after queued Enter | Navigation settles the submitted edit before disposing its canvas. |
| A33 | Keep input active while external changes arrive | Optional reads/panels wait; a quiet interval coalesces the latest update. |
| A34 | Interrupt a held background read with new input and another edit | The read aborts, its obsolete result cannot publish, and the latest state appears after quiet. |
| A35 | Change source bytes while preserving file size and modification time | Fresh-byte validation detects the change and the guarded write rejects the stale read set. |

### Implementation and verification record

Source inspection confirmed the seven-type vocabulary, forest constraint, estimate-attached note rule, calculation/completeness contracts, version 1 export structure, eleven named MCP tools and HTTP read/export adapter. Implemented browser controls were checked against the client source and exercised through the browser sequence. The [user guide](README.md) describes the controls; [verification.md](verification.md) owns detailed commands, results and limitations.

The latest complete diagram set passed 391 tests across 58 files, including 18 focused estimation tests: 9 domain, 4 layout, 2 MCP and 3 HTTP. The targeted native-storage set passed 41 tests, including source-file cases shared with the diagram suite. The initial subsystem release also passed its compiled-editor gate, full build, stdio discovery (300 tools) and example interchange checks; the verification report distinguishes that baseline from the current follow-up. The focused tests cover contribution uniqueness, unknown/zero coverage, invalid inputs/graphs, stale guards, scoped external context, format equality, storage reopen, deterministic two-sided layout, partial membership and deep chains. The direct adapter read-only test is defensive; the standard strict-read-only host still registers no diagram tools.

The official `scripts/smoke-estimation-ui.ts` browser sequence passed all phases without console/page errors, with 39 final nodes and weighted SP 26.166666666666668. It covers lifecycle, immediate keyboard placeholders, inline editing, queued saves during creation, root-center connectors, invalid and zero estimates, keyboard/pointer edits, folding, native Tab, sibling order, deletion, notes, Move/drag, links, shared history, external generic graph edits, Include subtree, download parity, General/All model navigation, Ctrl+F focus, context menus, narrow dialogs and reload. The existing `scripts/smoke-workspace-ui.ts` sequence also passed, including no-overflow checks at 700 px and 390 px and a 40 px pointer drag producing a 40-unit model move. The additional idle-work browser sequence verifies external-event coalescing, cancellation of a held fetch, rejection of obsolete responses and retained node/palette elements. Detailed commands and results belong in the verification report.

The whole-repository suite did not complete and whole-repository lint retains unrelated baseline findings. Do not turn the successful scoped gates into an all-repository-green claim. See the verification report for the interrupted broad run, environment restrictions and exact baseline. The browser checks are automated application evidence; no empirical user study, cross-browser guarantee, screen-reader certification or live XMind account inspection is asserted.
