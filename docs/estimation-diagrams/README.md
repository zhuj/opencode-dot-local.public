# Estimation diagrams — user guide

Create work estimates as ordinary model nodes and relationships, then edit the same graph as a two-sided estimation tree or an outline. Estimates use three inputs in **story points (SP)**: optimistic, most likely and pessimistic. JSON and YAML exports retain the graph and provide spreadsheet-ready rows for external XLSX tools.

The canonical objects and relationships belong to `.local/.estimation/nodes`
and `.local/.estimation/edges`. They are available in Sources and can be related
to Structree, architecture, planning, and task objects independently of a view.
The estimation tree is an editor and presentation of those sources; its saved
membership and layout remain under the model's `views` directory. See
[subsystem object ownership](../domain-objects.md).

[Design and acceptance scenarios](design.md) · [MCP tools](mcp.md) · [Export format and schema](export.md) · [Performance](performance.md) · [Dialog Save measurements](dialog-performance.md) · [Creation and trace follow-up](../performance/editor-creation-trace.md) · [Verification](verification.md) · [Research references](references.md)

## Open an estimation view

Build and start the normal visual editor:

```bash
bun run build:editor
bun run start --project /path/to/project
```

Open the URL printed by the editor. Its default local address is `http://127.0.0.1:3210`; the shared [visual editor guide](../visual-editor.md) covers configuration and other launch options.

1. Open an existing model, or create one. **Estimation** is available as a starting palette for a new model; existing models can combine it with their other systems.
2. Click **+** beside **Views**, give the view a name, and choose **Estimation tree** as its **View type**.
3. Choose **Create view**. A new saved view starts empty.
4. Click **+ Root** or **Create root** to create the named scope. Add children using the toolbar or keyboard.

To open an existing estimation view, select it in **Views**. An existing saved view can also change its type to **Estimation tree** through the view-type control or view properties. Its underlying objects keep their identities. The computed **All model** view has its own fixed presentation; create or select a saved view for the estimation tree.

The top of the estimation view offers **Diagram**, **Outline**, a scope selector, **Focus selection**, **Fit overview**, **All model ↗**, and **?** for the current shortcut help. The scope selector lists named roots and unparented estimation components, plus **All estimation roots**. Selecting a scope changes the summary and download scope without changing source data. For an arbitrary task/section subtree, use the MCP or HTTP `rootId` parameter described under [Export](#export-json-or-yaml).

### Readable focus and overview

On a desktop, the diagram initially opens at **100%**, centered on its root/first visible node. Use **Focus selection** or Space to center the selected node at that readable scale. **Fit overview** separately fits the whole visible tree, which can make a large diagram small. Switch back to Focus selection when you want to read or edit a branch.

At an initial viewport width of **550 px or less**, the view starts in **Outline**. You can switch modes yourself. Switching to Diagram restores readable focus instead of automatically shrinking every label to fit the whole map.

Ctrl/Cmd+F opens the shared **Find in view** control. Typeahead remains available directly in the focused tree. Background model refresh preserves the outline's scroll position rather than scrolling the selected row back into view.

## Build a work breakdown

A useful starting structure is root → section → task → type/role → estimate. You may also put an estimate directly beneath a task, add categories, or decompose tasks into smaller tasks. The structure does not require a fixed number of levels.

| Kind | Editor label | Use it for |
| --- | --- | --- |
| `root` | Root | A named project or estimation scope. |
| `section` | Section | A stage or substantial part of the work. |
| `task` | Task | A work item, optionally containing subtasks. |
| `category` | Category | A component, team or other useful grouping. |
| `role` | Type / role | Analysis, coding, testing, administration or another activity/resource type. |
| `estimate` | Estimate | One optimistic / most-likely / pessimistic SP contribution. |
| `note` | Note / assumption | A comment, idea, to-do, warning or assumption. |

Select a node and choose **+ Child**. The dialog proposes a useful next kind: a section under a root, a task under a section/category, a role under a task, an estimate under a role, and a note under an estimate. The **Node type** selector lets you choose another allowed kind during creation. Existing-node editing keeps the kind fixed and edits its title and applicable properties.

Use **+ Sibling** to add after the selected sibling, or Shift+Enter to insert before it. At an unparented root, sibling creation opens another root; use **+ Child** or Insert to grow that root's branch.

For rapid keyboard entry, **Insert** creates the proposed child kind directly in the tree, **Enter** creates the next sibling, and **Shift+Enter** creates the previous sibling. A compact editor appears over the new node with a title placeholder and, for estimates, the three SP fields. You can type while creation is saving. Enter or Save commits the filled values; Escape discards those field edits. Creation is already a model change, so an escaped new placeholder remains in the tree and can be removed with Undo. The toolbar creation dialogs remain available when you want to choose another node kind before creating it.

An estimate can own notes, but cannot contain further estimated work. A note is a leaf. Roots cannot acquire parents. The editor rejects a move that would create a cycle or duplicate parentage.

Notes have a structured **Note kind**, stored as `properties.kind`, with values `comment`, `idea`, `todo`, `warning`, `assumption`. Put longer context in **Scope and notes**. A note attached directly to an estimate remains a normal graph entity and is preserved in export.

## Enter and read story points

Double-click a node, use **Edit**, or press F2 to edit directly over that node. **Shift+click** or **Shift+F2** opens the full details dialog, including descriptions, note kinds and branch-side preferences. Branch side is saved in the current view's layout: the same object can be on the left in one tree and the right in another. Historical source-side preferences remain a fallback until that view overrides them. For an estimate, fill the three labeled fields:

- **Optimistic (SP)** — the low estimate.
- **Most likely (SP)** — the central input.
- **Pessimistic (SP)** — the high estimate.

Every entered triple must be finite and satisfy `0 ≤ optimistic ≤ mostLikely ≤ pessimistic`. Decimals are accepted. Save the three values together. The editor shows the weighted estimate:

`(optimistic + 4 × mostLikely + pessimistic) / 6`

For example, Analysis `1 / 2 / 3` plus Coding `2 / 3 / 5` produces `3 / 5 / 8 SP`, with weighted SP approximately `5.17`. The display rounds for readability; exports preserve numerical precision.

Leave **all three** fields blank for an unknown estimate. Filling only some fields is invalid. `0 / 0 / 0` is an explicit, complete zero estimate and remains different from blank fields.

The summary distinguishes **Total** from **Known subtotal**. An unknown estimate, a leaf task without an estimate, or a role without estimated work makes its scope incomplete. Known values still contribute to the subtotal; they are not advertised as a complete estimate. A grouping task with subtasks is assessed through their coverage. An empty scope displays **No estimates yet**.

Only estimate nodes contribute numbers. Sections, categories, tasks and roles show derived values. If a task has its own work in addition to subtasks, put that own work in an explicit estimate child; its contribution adds to the subtasks. Do not enter a second total for work already represented by estimate descendants.

SP stays SP. The subsystem applies no time conversion, legacy 1.5 multiplier or confidence percentile. Dependencies do not generate schedules or increase effort. Folding, temporary filters and view membership do not change a scope's numerical result.

## Use the same graph in other views

Click **All model ↗** to inspect the same entities and relationships as a regular graph. The selected node is used as the navigation target. Entity IDs, labels, estimate properties and relation IDs are shared. Editing a value in one view changes that model object wherever it is used.

An estimation tree is a saved view with its own membership. **All model** automatically contains every model entity and relationship; an ordinary General view contains the objects included in it. Use the existing **Model objects / Include objects** interface or view sources to include estimation entities in a General view.

The estimation layout is derived; it does not overwrite unrelated General-view positions and routes. Collapse state is a presentation preference retained for the current browser session and model/view. It does not remove nodes, reduce totals or trim downloads.

### Include existing descendants in an estimation view

A view can contain a parent while some of its canonical descendants have not been included. The footer reports how many scoped nodes are outside the view. Calculations and exports still follow the complete canonical hierarchy, which explains why the summary may include work you cannot currently see.

1. If the parent is not visible, include it through **Model objects / Include objects**, or clear a temporary filter that hides it.
2. Select that parent in the estimation view.
3. Click **Include subtree** to include its descendants and their internal relationships in this saved view.
4. Expand any collapsed branches. **Include subtree** preserves folding, and a temporary filter can still hide included objects until cleared.

This adds view membership, not duplicate semantic nodes. **Collapse** folds a branch temporarily. **Delete** removes its placements from this saved view; **Include subtree** can restore them. **Delete everywhere…** or **Shift+Delete** asks for confirmation before removing the branch and connected relationships from the shared model and every view.

## Mouse and pointer controls

| Action | Result |
| --- | --- |
| Click a node | Select it and expose applicable toolbar actions. |
| Double-click | Edit title and applicable SP fields over the node. |
| Shift+click | Open the full details dialog. |
| Right-click | Open the node action dialog. |
| Click disclosure or Collapse/Expand | Fold or reveal descendants without changing estimates. |
| Drag a nonroot node onto another valid node | Move the whole branch beneath that parent. |
| Move… | Search and choose a new parent without dragging; the branch appends after its new siblings. |
| Toolbar ↑ / ↓ | Reorder the selected node among its siblings. |
| Drag blank diagram space with primary or middle mouse button | Pan the diagram. |
| Wheel/trackpad scroll | Pan in Diagram mode; normal scrolling in Outline. |
| Ctrl/Cmd + wheel | Zoom the diagram around the pointer. |
| Focus selection or Space | Center the selected diagram node at 100%; in Outline, reveal the selection. |
| Fit overview | Fit the whole visible tree; in Outline, reveal the selection. |
| Shared zoom controls | Change the diagram scale without changing graph data. |
| Link… | Choose an existing estimation target and a cross-relation type. |
| Remove from view | Remove the selected branch and its placements from this saved view; preserve the model and every other view. |
| Delete everywhere… | Review and confirm deletion of the selected branch from the shared model and every view. |

The drag source is anchored to the node where the pointer press began, so a refresh or scroll during native drag initiation does not switch the moved item. Moving preserves node IDs, descendants, estimate values and cross-links. Reparenting within one root changes the section subtotals but preserves the root's contributions. A named root is not draggable; create a section beneath it when work needs to move between groups.

### Relations

`parent-of` is the ordered parent → child hierarchy. The **Link…** dialog creates the other three kinds:

| Relation | Meaning |
| --- | --- |
| `depends-on` | Selected node depends on the target prerequisite. |
| `requires` | Selected node requires the target. |
| `relates` | Informational association, presented without a directional arrow on the map. |

The **Cross-links** panel lists the selected node's relations that are placed in this view. Activate a target to navigate there; a target outside the visible estimation layout opens in All model. **Show on map** overlays cross-connectors whose endpoints are visible. The × action removes only the cross-link placement from this view. **Delete everywhere…**, or Shift+Delete on a focused cross-link, asks for confirmation before deleting the shared relationship; its connected nodes remain.

Removing a branch from a saved view removes that branch's node placements and
their incident edge placements, including collapsed descendants. It preserves
every canonical node, relationship and `parent-of` connection, along with
placements in other views. A source refresh can restore any removed placement
that still matches an enabled rule, whether its original placement was manual
or generated. To keep matching placements out, edit the view's source rules.
**Include subtree** restores existing descendants and relationships to the view.
All model is an aggregate of every model object: it has no view-only removal;
open a saved view to remove placements there. Scope totals and exports continue
to include canonical descendants outside the current view.

The dedicated Link dialog targets estimation nodes. For links to another notation or a native task, use the normal graph tools and an allowed shared relationship type. These cross-system relations are retained as export context. Cross-links never add story points or change parentage.

## Keyboard controls

These bindings are implemented in the estimation client. They apply while the tree has focus; text fields keep their normal editing, selection, clipboard and Tab behavior. IME composition is ignored by structural shortcuts.

| Key | Action |
| --- | --- |
| Insert | Create a child and focus its inline placeholders. |
| Enter | Create the next sibling and focus its inline placeholders; at an unparented root, add another root. |
| Shift+Enter | Create the previous sibling with inline placeholders. |
| F2 | Edit the selected node in place. |
| Shift+F2 | Open the full details dialog. |
| Up / Down | Previous/next visible node in tree order. |
| Home / End | First/last visible node. |
| Type a title prefix | Move to the next matching visible title; a short pause begins a new prefix. |
| Space | Focus the selected node at readable 100% in Diagram; reveal it in Outline. |
| Ctrl/Cmd+F | Open and focus Find in view. |
| Alt+Up / Alt+Down | Move before the previous sibling / after the next sibling. |
| Ctrl/Cmd + / | Collapse or expand the selected branch. |
| Context Menu key or Shift+F10 | Open the node action dialog. |
| Delete or Backspace | Remove the selected branch or cross-link from this saved view only. |
| Shift+Delete or Shift+Backspace | Open a confirmation dialog for deleting the branch or cross-link from the model and every view. |
| Tab / Shift+Tab | Leave the tree and traverse ordinary controls; never create a child. |
| Escape | Cancel inline field edits or a dialog; from the tree, move focus to Add child. |
| Ctrl/Cmd+Z | Undo through the shared editor history. |
| Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y | Redo through the shared editor history. |

In **Diagram**, left/right follow branch direction. On right branches, Right is outward; on left branches, Left is outward. Outward expands a collapsed branch or enters its first visible child. Inward first collapses an expanded branch, then moves to its parent. At the central root, Left/Right chooses a visible branch on that side.

In **Outline**, Right expands or enters a child, and Left collapses or returns to the parent, independent of which side that branch occupies in Diagram. Up/Down moves through visible preorder in both modes.

**?** opens the shortcut reference inside the editor. Enter in a valid single-line form submits that edit; it does not also create a sibling. Multiline notes retain native text-area behavior. The editor uses one shared undo/redo history for semantic changes and view membership; folding and camera changes do not become estimate edits.

## Responsive editing and synchronization

Each root-to-child branch begins at the root's center, with its own curve behind the root box. Other hierarchy connectors retain their normal branch layout. Editing retains existing node elements, focus and selection; adding a node reveals it so that its inline fields remain reachable in large diagrams.

Creation, deletion, field saves and their acknowledgements run immediately. Optional work—cross-link decorations, inspector/palette refreshes and external-update reads—is coalesced after 200 ms without input and uses short idle slices. New input interrupts active optional work; a changed diagram replaces obsolete jobs, and switching views disposes the previous view's work. A pending inspector or cross-link panel is inert until it represents the current selection. Delayed responses cannot replace a newer displayed snapshot.

The saved model remains the source of truth. File conflict checks and durable writes are retained. See [performance measurements](performance.md) for the measured browser and native-storage improvements, reproduction commands and limits.

## Export JSON or YAML

Choose the desired root/component or **All estimation roots** in the scope selector, then click **JSON ↓** or **YAML ↓**. Each download reads a committed snapshot and includes canonical nodes, edges, hierarchy, numerical contributions, derived rollups, diagnostics and flat rows. Collapsed or filtered descendants are still included. If the summary is incomplete, the export preserves missing values and completeness rather than substituting zero.

For any arbitrary subtree, use `diagram_estimation_export` with its node ID as `rootId`, or request:

```text
GET /api/models/{modelId}/estimation/export?format=json&rootId={nodeId}
GET /api/models/{modelId}/estimation/export?format=yaml&rootId={nodeId}
```

The format is `dot-local.estimation`, schema version 1. External converters should sum rows where `isContribution` is true and the inputs are present. Group rows contain derived rollups and must not be counted again. Stable IDs and explicit parent/order fields allow XLSX tools to reproduce hierarchy without parsing labels. External relation endpoints remain context, not additional contributions.

See [export.md](export.md), the [JSON Schema](estimation-export.schema.json), and the equivalent example [JSON](../../examples/estimation/release.estimation.json) / [YAML](../../examples/estimation/release.estimation.yaml). These examples are interchange fixtures for consumers, not a separate estimation database or an implied import command.

## Use the MCP tools

Start the editor with `--mcp` to expose the normal HTTP MCP composition:

```bash
bun run start --project /path/to/project --mcp
```

The default endpoint is `http://127.0.0.1:3210/mcp`. The default **full** catalog includes eleven `diagram_estimation_*` tools for create, get, add, update, set estimate, reparent, reorder, link, calculate, validate and export. The compact **core** catalog does not expose the focused estimation tools. See the complete [MCP guide](mcp.md) for exact names, input examples and export byte limits.

Every estimation write uses the existing model's current revision and checksum. A conflict means reread the model and review the intended change. It does not authorize overwriting a newer edit. Read, calculation and export operations do not write a new model revision.

The standard application's **strict-read-only** host exposes **no diagram tools**, including estimation reads. A defensive test that directly composes a diagram adapter checks that mutating tools are filtered under that profile; it does not change the standard host's boundary or promise estimation read tools there.

## Verification and present limits

The latest complete diagram test set passed **391 tests across 58 files**, including **18 focused estimation tests** (9 domain, 4 layout, 2 MCP, 3 HTTP). The targeted native storage, parsing and source-file set passed **41 tests**, including overlapping source-file cases from the diagram set. The initial subsystem release also passed the compiled-editor gate, full build, stdio discovery and example interchange checks; the [verification report](verification.md) separates that baseline from this performance/editing follow-up.

The official `scripts/smoke-estimation-ui.ts` browser sequence passed inline authoring, invalid/zero inputs, immediate keyboard placeholders, delayed creation with queued draft saves, root-center connectors, folding, native Tab, reordering, deletion, note kinds, Move and drag, cross-links, shared undo/redo, external graph changes, Include subtree, downloads, General/All model views, Find, context actions, narrow editors and reload. The separate `scripts/smoke-estimation-idle.ts` passed real external-event coalescing, activity cancellation, stale-response rejection, node/palette retention and view switching. The existing workspace smoke also passed its narrow-layout and ordinary graph-drag checks. Exact results and coverage are recorded in [verification.md](verification.md).

These results are not a claim that the full repository suite or whole-repository lint is green. The broader run did not finish, and existing lint/environment limitations are recorded in [verification.md](verification.md). Browser automation also does not establish empirical usability, cross-browser coverage or assistive-technology certification.
