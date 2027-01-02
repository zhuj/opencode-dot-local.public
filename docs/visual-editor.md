# Eclipse GLSP editor

Run `bun run build:editor`, then `bun run start --project /path/to/project`.
`bun run editor` and the compiled `bun dist/editor-cli.js` accept the same options.
Omit `--project` to open the current project. The editor starts without MCP unless
`--mcp` is supplied; `bun run start --host 0.0.0.0` selects a non-loopback listener.
Open the URL printed by the CLI. The default is `http://127.0.0.1:3210`; use
`--port 0` for an available port. `--assets` overrides the browser asset directory.
A relative `--config` filename resolves against the selected project. Relative
object and SQLite paths inside that JSON resolve from the JSON file’s directory.
The project’s `.local/.config.yaml`, if present, overrides that configuration.
Keep the editor on loopback: it is writable and does not authenticate remote users.

The filesystem modeler currently requires Linux `/proc/self/fd` descriptor
confinement for its journal and writes. If it is unavailable, model storage
fails closed rather than switching to path-based writes.

Use **Sources & index** to edit canonical Markdown and subsystem YAML/JSON objects through schema-driven forms,
inspect source checksums, and query read-only table projections. Canvas placements,
pins, routes, filters, and estimation branch side belong to a view. Saving geometry never rewrites a
canonical source record. Editor commands carry an observed revision and checksum;
the server checks those guards before publishing a write. Stale versions require
a fresh observation and review of the edit. Native commands also retain their source checksum and remain subject
to dot-local's workflow guards. The editor exposes models with Structree,
Memory, Progress, Tasks, SAFe, BPMN, WBS, ArchiMate, and DFD palettes and supports
multiple pinned systems in one model.

Add `--mcp` to serve the same stdio tool composition over stateless HTTP at
`/mcp` on this editor's host and port. `--tool-catalog core` selects compact
discovery; the compatibility default is `full`. See
[agent interfaces and guarded writes](agent-interface.md) for setup,
prepared MCP changes, durable receipts, and the editor's write guards.

For generated-view maintenance and model changes, use **View → Check
view updates…**, **Review affected views…**, and **Evolve model…**. The
[model evolution guide](model-evolution.md) covers reviewed keep/exclude choices,
placement, automatic policies, durable Undo history, snapshots, and isolated
target scenarios with three-way conflict resolution.

Use **Generate equivalent concept…** on any node, or select concepts and choose
**Convert concepts / create specialized copies…**. The conversion preview checks
links and all saved views before applying. **Continue to merge…** then opens a
separate survivor/conflict review. See [object equivalence, conversion and merge](object-equivalence-and-merge.md)
for the modes, property preservation, source-reference constraints and HTTP/MCP interfaces.

## Workspace panels and palette

Drag either vertical divider to resize the left navigation or right inspector.
The arrow in each panel heading collapses that panel to a narrow rail; clicking
it again restores the preferred width. Drag the horizontal divider above
**Objects** up or down to change the palette height. Navigation, palette, and
inspector content scroll independently, including in short windows.

The small chevrons beside **Models**, **Views**, and **Objects** collapse their
contents. Palette categories and Relationships also have disclosure headings.
Searching or selecting palette filters reveals matching categories; resetting
the filters restores their previous expansion choices. The palette count and
empty state describe the matching creation types, not objects in the model.

All three dividers work with a keyboard: Tab to a divider, use its directional
arrow keys to resize by 10 pixels, or hold Shift for 40-pixel steps. Home and
End select its minimum and maximum size. Enter collapses its panel or palette;
the heading control expands it again. Double-click a divider to restore its
default size. Escape cancels an in-progress pointer resize. Panel dimensions,
main section expansion, and desktop collapse choices persist in this browser.
**View → Reset panel layout** restores the defaults. These preferences
do not change model files.

At 760 pixels wide or less, both sides start as collapsed rails and open as
drawers over the canvas. Escape or a click outside a drawer closes it. Desktop
panel preferences return when the window grows.

The header has two permanent rows: model/view identity, Find, and Filter first;
Undo/Redo, Connect, selection actions, Layout, Export, View, and Actions second.
Find is inline on wide screens and opens as a disclosure on narrower screens.
Ctrl+F (Command+F on macOS) opens it and focuses Find in view. Connection and grid
preferences and display controls share one **View** menu. Familiar toolbar
actions use compact icons with hover labels, accessible names, and visible
keyboard focus. Dialog actions and ambiguous or destructive commands retain text.
The old collapsed-tools preference never hides the essential action row.

The **Export view** icon next to Auto layout opens a format menu. **Export SVG**
downloads an image of the current logical view, including off-screen members.
Graph views retain their positions, routes and active display choices; supported
modeling views use the same derived scene as the canvas. A temporary visibility filter
limits that image to its visible members. Local pending edits are exported as a
working snapshot with sync metadata; exporting does not save or change the model.
Graph exports also retain rendered Markdown, structured content, expanded attributes,
and embedded view references. The editor waits for pending content previews and
packages referenced-view images into the SVG, so reopening the file does not depend
on the running editor. It includes off-screen objects and captions hidden by overview
zoom, while omitting selection handles and other editing controls. If the view changes
while the file is being prepared, export asks you to try again with the current view.
Markdown and structured content use styled XHTML inside SVG `foreignObject` elements;
use a browser or another viewer with XHTML-in-SVG support to retain their appearance.
The headless HTTP/MCP exporter keeps its existing static renderer. See
[preview and SVG export behavior](editor-preview-svg-export.md) for limits and scope.
Unsupported view renderers and exceeded export limits produce an explanation
instead of a truncated image. **Export Mermaid…** opens the existing scope,
representation and review dialog before downloading source files. Both formats
are also available through **Actions…** and the workspace menu. Arrow keys move
through the format menu; Escape closes it and returns focus to the Export icon.

Right-click a node, selection, connection, or the canvas for a short grouped
menu of relevant actions. **Actions…** or Ctrl+K (Command+K on macOS) searches all
available commands by name and purpose. Arrow keys navigate results, Enter runs
an action, and Escape closes the dialog and returns focus. Normal text-editing
shortcuts remain available inside inputs, labels, and jq editors.

Right-click a view in the left panel, use its **More actions** icon, or press
Shift+F10/the Menu key while its row is focused. Open, Rename, Duplicate,
Properties, Sources, and Delete target that row. Opening the menu does not
switch the active diagram. Rename, Properties, and Sources keep the current
diagram open; Duplicate opens the new copy. Computed All model actions explain
why an unavailable operation cannot be used. Escape returns focus to the row.

### Creating Structree source objects

The creation dialog pre-fills a generated ID before you start entering the
object's fields. Required marks identify fields that actually need a value;
nullable lifecycle fields such as `retiredAt` can remain blank. The source writer
normalizes an omitted retirement date to `null`.

Leaving a required but nullable field blank saves an explicit `null` for it,
including object fields cleared with their Include toggle. Array fields without
a reference target open as an editable list: scalar items get one control per
row, and object items get a table with one editable control per subfield, plus
Add and Remove buttons that honor the schema's item limits.

`createdAt` and `updatedAt` are managed by the source writer and are absent from
both the form and its Advanced JSON editor. Creating a source stamps both times
internally. Editing preserves its creation time and refreshes its update time;
client-supplied timestamps cannot override these rules. Other authored date
fields retain their normal form controls.

## Browsing and editing views

To create a populated typed view, choose **New view**, choose its type, and use
the optional **Fill with existing objects** selector. Each query asks for its
existing anchor and exposes the supported parameters and compatible type
choices. **Preview objects** shows matching identities and new references before
creation. Query or parameter changes require another preview. The same dialog
is available under **View → Fill with existing objects…** for an existing
saved view. A fill reuses canonical objects and preserves existing placement.
The computed **All model** view already contains all objects and has no fill action.

Choose **Keep this query for future updates** only when the view should keep
its generated membership from the saved query. The default adds the current
matches once; new query-backed views use **Review updates** (see the
[prefill guide](typed-view-prefill.md)) rather than refreshing silently. **Reuse last settings** restores browser-local parameters; **Copy
standalone query** includes parameters for the existing source editor. The
[prefill guide](typed-view-prefill.md) describes the recipes, boundaries, and how
to add a descriptor without writing a new UI.

Saved views are strict source objects as well as presentations. They appear as
the `view` source type in **Sources & index**. Their identity includes the owning
model and view ID; their source contains occurrences and layout, without copies
of the semantic objects they display. **Add to view** creates a typed reference
to that saved view. Its **Open referenced view** action opens the correct model
and view, and relationships can attach to the reference like other graph nodes.
Choose **Open referenced view in new window** in its context menu or inspector
to keep the current canvas open. The node actions dialog shows the referenced
diagram first, followed by the views using the reference node. Both the target
and each usage view have an **Open in new window** action. Cross-model references
retain their owning model address.
See [views as referenced objects](domain-objects.md#views-as-referenced-objects).

Opening a model or view shows a readable, borderless loading message in the
center of the diagram area, with a looping progress bar and spinner from the
start. It clears when loading finishes, fails, or is cancelled by navigation.
Reduced-motion preferences keep the indicator static.

The left **Views** list is a nested tree of parent views and subviews. Use the
arrow beside a parent to expand or collapse its subtree, or **Expand all** and
**Collapse all** to change the entire tree. The current view stays open when
its ancestor is collapsed; that branch is marked to show where the open view
lives. Opening a different view reveals its ancestor path automatically.
Right-click a view for **Open in new window**, including the current view and
**All model**. The view manager provides the same action on each row; opening
another window preserves its property draft. The browser decides whether the
new browsing context appears as a tab or a separate window.

Browser **Back** and **Forward** restore the model, view, and selected node or
relationship occurrences. Following an object's usage opens its destination
and selects its occurrence in one history step. Selection changes, including
clearing or extending a selection, are navigable within the current canvas.
The URL includes this selection, so copying it or reloading restores the same
location. Repainting the diagram and replaying history do not add navigation
entries. If a saved destination was deleted, navigation falls back to
**All model**, while unavailable selection occurrences are omitted.

Click the **Views** heading or choose **View → Manage views…** to open
the model's complete view tree with property columns. **Group by → Hierarchy**
is the initial display: parents contain their indented subviews, including
children from other subsystems. Both trees remember collapsed branches per
model in this browser, including after reopening the dialog or reloading the
editor. These preferences do not modify shared views or layouts.

In either tree, Up/Down moves through visible views, Right expands a branch or
moves to its first child, Left collapses it or moves to its parent, and Home/End
moves to the first/last visible view. Enter or Space opens the focused view in
the sidebar. Tree navigation does not affect selected canvas objects.

Searching the dialog by name, ID, type, or
subsystem keeps each match's ancestor path visible; clearing search restores
the previous collapsed branches. Only views explicitly parented to **All model**
appear beneath it; independent roots stay separate.

Choose **Group by → Subsystem** for the subsystem groups. General views and the
computed **All model** view share **General & shared**. Each group can collapse.
Changing grouping or searching preserves any unsaved property draft.

The table shows view names and IDs, types, enabled/total source rules, parent
views, and layout preferences. Manual views also show object/link counts and
hidden-member totals. Source-backed views, **All model**, and the current
temporarily filtered view show **Dynamic** instead. Their node/relationship
totals are also omitted from hovers, hints, usage previews, layout notices, and
specialized canvases; effort, dates, costs, and other business values remain.
Click a name to open that view. **Properties** edits a saved view's name and
type; **Layout & labels** exposes relationship captions, direction, arrangement,
spacing, and routing space. **Edit sources…** opens that view's
existing source-rule editor. Direction applies on the next Layered or Schematic
arrangement; the other routing preferences apply to Schematic. Saving properties
does not move objects.

Dynamic views have a separate **\*** marker with the accessible name **Dynamic
view**. It appears in navigation, the view manager, usage and reference dialogs,
source lists, and diagram nodes that reference a known dynamic view. The
navigation icon also has a dashed border. **All model** is dynamic; a saved view
with source rules remains dynamic while all of its rules are paused. A temporary
filter hides membership totals without marking an otherwise manual view as a
saved dynamic view. The marker is a display element, not part of a saved name.

### Global display mode

The single display selector in the header applies across all views and model
storages in this browser. It remembers the selected mode when the editor reloads.
A new browser starts in **Subsystem**. The choices are:

| Mode | Object appearance | Named slots |
| --- | --- | --- |
| **Subsystem** | Each object's subsystem notation, including native Structree shapes and colors; specialized estimation and planning editors | Hidden, with no per-node **+/−** controls |
| **Structree** | Native Structree type notation; other vocabularies use generic source cards and reference edges in an ordinary graph editor | Collapsed initially; individual objects can be revealed temporarily |
| **Structree with slots** | The same native Structree notation and generic source cards | Expanded initially; individual objects can be collapsed temporarily |

Native Structree objects retain their family colors, type shapes, marks, and
labeled status badges in all three modes. The collapsed **View settings →
Structree shapes & colors** legend explains the families. See
[Structree shapes and colors](structree-notation.md) for all 15 native types,
the palette, and the distinction between type identity and status.

Native SAFe objects use the existing notation mappings in Subsystem mode.
Annotations and view references retain their recognizable shapes in every mode.
Switching back to Subsystem restores the specialized estimation and planning
editors. A native SAFe reference can use an inverse arrow in its subsystem
notation; Structree displays the stored reference direction.

The mode is a browser preference, not a view or source setting. Views, the view
manager, and the inspector have no separate representation or slot-visibility
selectors. Older saved view representation and slot-visibility fields are kept
unchanged for compatibility and have no effect on the displayed mode.

Changing the mode preserves shared identities, source types and properties,
relationship endpoints, membership, coordinates, sizes, and saved routes. It
creates no model edit of its own and does not rerun dynamic-view source rules.
Any edits already in progress finish before the mode changes.

### Temporarily reveal or collapse an object's slots

In either Structree mode, a node with named slots has a translucent **−** or **+**
in its internal top-right corner. Activate it with the pointer, Enter, or Space
to change that object's slot visibility temporarily. The choice applies to every
occurrence of the same object in the current model, including other views. It
survives navigation but clears when you change the global mode or reload the
editor. It never changes saved view hints or source records.

Collapsed nodes show no slot tabs, and bound edges meet the node body. Expanding
shows the named tabs and restores their endpoints. Slot definitions, endpoint
bindings, and manual bends remain stored. The semantic port editor still edits
the object's connection definitions independently of their temporary visibility.
The canvas, usage thumbnails, layout previews, and existing-link previews use
the current display mode and temporary object choices. Layout calculations
account for tabs only when they are displayed.

Each saved view also has a **Delete…** action. Confirmation names the view
and explains that its placements and layout will be removed while shared nodes,
relationships, and other views remain. Child views remain and lose their parent
link to the deleted view. Deleting the active view opens its surviving parent,
or **All model** if there is no available parent. All model itself cannot be
deleted. Cancelling confirmation sends no deletion.

A view with retained reference nodes cannot be deleted until those references
are removed. Those references keep their target model and view IDs when copied
or included in other project model presentations.

Edits retain membership, geometry, source rules, parent lineage, and advanced
layout settings. Saving preserves unrelated live changes and reports a
conflict if the same property changed elsewhere. The draft remains available
on a failed save; **Reload properties** loads the current values and
**Cancel changes** discards the local draft. Closing or switching views asks
before discarding unsaved properties. The computed **All model** view has a
read-only details panel because its name, type, and membership are automatic.

## Finding objects and filtering the canvas

Use **Find in view** for text and type conditions. **Filter view…** opens the
advanced conditions dialog. Its sources are combined as a union, then the top
text/type conditions narrow that union. The **Include objects** browser uses
the same query engine when searching the whole model.

Choose **Select matches** to select matching occurrences while keeping the full
view visible. Choose **Show matches only** to temporarily hide other occurrences.
Matching relationships retain their endpoint nodes as context; selecting a node
does not automatically select its relationships. If an object appears more than
once in the view, every matching occurrence is included. Hidden objects are also
excluded from selection and canvas interactions.

**Clear filter** restores all members of the current view, including their saved
positions and routes. Temporary filters do not change saved view membership.
They always query the complete view, so changing a filter can reveal objects
hidden by its previous result. The editor keeps temporary rules separately for
each open model/view.

## Saved view sources

Open an ordinary view and choose **View → View sources…**. Add one or
more named sources. Each source can be enabled independently and can first
restrict its input by **View type**. In **Builder**, add node conditions and
relationship conditions: all conditions in a group must match. The source
selects relationships whose endpoints are in its node result and whose
relationship conditions match. Results from the enabled sources are unioned and
deduplicated; their display order does not affect membership.

Conditions support type, title, searchable text, IDs, properties, metadata,
tags, and flex cards. Choose the value type explicitly when comparing a number,
boolean, or null. Paths use one box per exact key; a dot inside a box is part of
that key. **matches regex** uses jq's regular-expression syntax. **Add a card
condition** selects one card type and an optional typed field comparison; both
conditions must hold on the same card.

The **Expression · jq** tab shows the query generated by the builder. Choose
**Customize jq** to make an editable graph-selection expression authoritative.
The builder draft remains available, but it does not overwrite custom jq.
Returning to builder execution requires **Use builder rules instead**. The
source's View type remains a separate input restriction in either mode.
Per-object predicate conditions receive one node or relationship; a custom graph
query receives the scoped graph and returns `nodeIds` and `edgeIds`. See
[shared graph queries](graph-queries.md) for examples, query inputs, and limits.

The preview shows sample matching objects from the captured model
revision. It runs in a worker, shows a spinner immediately, and adds an
indeterminate progress bar after three seconds. Editing rules cancels obsolete
work. **Apply filter** and **Save sources** remain available during preview;
they use the current draft without waiting for an older preview. Saving sources
checks the observed model version, and a failed save keeps the dialog draft.

Saved sources add generated membership alongside manual placements. Refresh
removes generated membership that no longer matches while retaining manual
membership and surviving geometry. Choose **View → Refresh view
sources** to request a refresh; opening a saved-source view also refreshes only
that view when its update policy is **Refresh on open** (existing views) —
views created with saved queries use **Review updates** instead, and propose
changes in the header status until you review them. Model/source events,
startup, and idle timers do not recalculate saved
membership. Closed views keep their saved membership until opened or explicitly
refreshed. Leaving a pending opening cancels its refresh request.
Removing a placement does not change its source rules. A refresh can restore
any removed placement whose object or relationship still matches an enabled
rule, including a previously manual placement. Edit the rules to keep the
matching placement out.
Removing every source removes the generated union. The computed **All model**
view does not have a saved source list.

## Editing in the inspector

The node and relationship inspector saves automatically; it has no Save button.
Text and valid numeric edits save after **350 ms** without further typing.
Selectors and toggles save promptly. Leaving a field, selecting another object,
or opening another view flushes valid pending edits for the original object.
Each typing burst is one edit and one Undo step.

The status reads **Changes pending…**, **Saving…**, or **Saved**. Saved means the
backend has confirmed the change. Fields remain editable while a save is in
flight; a newer edit follows the previous receipt without replacing the newer
text or moving the caret. Unrelated remote fields are retained when a draft is
rebased against the latest model.

An incomplete or invalid field keeps the whole coherent form as an unsaved
draft. Correcting it resumes autosave. A rejected save retains the draft and
shows its error with **Retry** and **Reload values**. If the save outcome is
uncertain, use **Sync status** to reconcile it before retrying; autosave does not
replay a write whose result is unknown. View preferences also save automatically.
Layout dialogs retain their explicit Apply action because they preview an
arrangement before changing the diagram.

## Metadata, tags, and flex cards

Select a node or relationship and choose **Attributes & cards…** in the
inspector. Metadata accepts nested JSON values; tags are a string-to-string map.
The JSON/YAML selector changes the editing notation for the same values.
Add, remove, or edit cards using the applicable card types, and inspect their
schemas in the dialog. Saving retains the captured version guard; an intervening
edit leaves the draft open for review instead of overwriting newer state.

Choose **View → Card types…** to manage the model's named JSON Schema
draft-07 definitions. **Add example type** inserts an editable example. Bind a
definition with `nodeTypes` and/or `edgeTypes`, or omit both to allow every object
type. Definitions and their versions are scoped to the model. Changed cards
must validate against an applicable definition; unchanged unavailable native
cards remain present and are shown as unvalidated.

Metadata, tags, and cards on native nodes belong to their canonical source
record and follow that record across models. Saving them preserves the record's
other fields and Markdown body and checks its captured source checksum. Native
relationship attributes annotate that relationship within the model. Attributes
on subsystem-authored nodes and edges belong to their canonical domain source
and follow that source across project model presentations. **Open full source
record** opens the source record in **Sources & index** when its other fields or
body need editing. Standalone annotation nodes are shared `.annotations`
objects; native relationship attributes share their relation's identity and live
under `.local/objects/graph/shared/edge-attributes` without a separate node or edge definition.

## Node grid snapping

**View → Snap to grid** aligns node centers with the selected grid spacing.
Dragging, palette creation, direct creation, connected-node creation, adding an
existing object, paste, and duplicate use the node's dimensions to calculate its
center. Stored X/Y values still describe the top-left corner, so those values
need not be grid multiples. For example, a 172 × 62 card centered at (300, 200)
has top-left coordinates (214, 169).

Moving or placing a selection snaps one reference node's center and translates
the other selected nodes and their internal routes by the same offset. This
preserves their relative arrangement. Arrow keys align the center along the
requested axis; the other coordinate stays fixed.

Resizing normally snaps the moving center while keeping the opposite edge fixed.
**Alt** keeps the original center fixed. **Shift** preserves the aspect ratio and
uses the dominant resize axis for snapping, since arbitrary aspect ratios cannot
always put both center coordinates on the grid at once. Minimum sizes still apply.
Manual edge joints snap their own points.

Center snapping aligns connection centers and orthogonal routing lanes. The
visible endpoint remains on the node outline, so a diagonal connection or curved
shape need not end at a full grid intersection. Automatic layout continues to
use the chosen layout algorithm's geometry.

For annotation content, see [Markdown notes and visual editing](markdown-object-content.md#annotation-notes).

## Connection shapes and automatic routing

The default edge shape of a new view is **Smooth**. New edges use **View default**,
so they follow the view without storing an individual shape override. Existing
explicit Smooth, Straight segments, or Rounded orthogonal shapes keep their
individual choice. Selecting **View default** in an edge's inspector removes its
override; it does not remove its bends or change its route protection.

Open **View → Connections** to choose **Smooth**, **Direct (straight)**, or
**Automatic perpendicular** as the view default. Applicable layout dialogs also
offer **Default edge shape** and save it when you apply the layout. Changes to
saved preferences in View save automatically: selectors save promptly, while
distance inputs wait briefly for valid input. The status reports server
confirmation, retains errors for Retry, and protects newer input while a previous save completes. Only
changed fields are submitted. Shape settings belong to the view, including
**All model**, and survive reopening the model.

Set **Default edge label** under **View → Connections**. **Label or type** uses
the type when the relationship has no label. **Label** shows only the label,
**Type** shows the type, **Label and type** combines them, and **None** hides
the caption. In the edge inspector, **Caption → Show in this view** lets you
choose **View default** (with the current mode), **None**, **Label** or **Type**
for just that occurrence.

**Default label position** and **Caption → Position** share the same automatic
choices. **Auto** uses the standard automatic placement.
**Auto horizontal** and **Auto follow** show unboxed text, either level or
aligned with the edge. **Auto follow with background** puts a white box around
the text and centers it on the edge at zero curve offset, even after rerouting.

In the edge inspector, choose **Caption → Position → Custom** to edit the
segment, percentage and offset. Only **Custom** shows **Alignment** and
**Background** side by side. The first option for each selector is **View
default**, with the current value in parentheses. Choosing an automatic
position clears custom placement without editing bends or shared text.

Expand **Routing strategy** below **Display & grid** in View settings. It starts
collapsed and offers the same choices as Auto layout. The three ordinary choices save the sharing preference for
automatic perpendicular paths at common endpoints; **Balanced routes…** opens
a preview for review.

| Choice in View → Routing strategy | Result |
| --- | --- |
| **Separate paths (standard)** — default | Save the preference for separate parallel tracks with the minimum gap, apart from the unavoidable common attachment point. |
| **Balanced routes…** | Open the Connections preview with nodes kept in place. Favor short, separate perpendicular routes and allow clear point crossings when they avoid long detours. |
| **Share near nodes by type** | Save permission for short shared endpoint paths only when the edges have the same exact relationship type. |
| **Share near nodes across types** | Save permission for short shared endpoint paths regardless of relationship type. |

Choosing **Balanced routes…** does not save a new view default. The panel returns
to its current saved or retained draft choice while the layout dialog opens with
Balanced routes selected. Valid pending settings finish saving first; invalid
input or a failed save blocks the preview until resolved. Preview and Cancel
leave the diagram unchanged. Apply changes route and caption geometry while
keeping nodes and saved view preferences fixed, with manual routes protected by
default. A temporary filter keeps the preview scoped to **Filtered diagram**;
**Entire view (including hidden nodes)** remains an explicit alternative.

**View → Routing strategy** and the layout dialog expose three minimum distances, in diagram units:

| Distance | Default | Range | Effect |
| --- | --- | --- | --- |
| Node to node | 24 | 4–240 | Minimum space between node envelopes, including visible port tabs. |
| Node to edge | 10 | 4–120 | Clearance between automatic perpendicular routes and unrelated node envelopes. |
| Edge to edge | 18 | 4–120 | Minimum separation of parallel perpendicular tracks. |

**Layer spacing**, under Advanced layout options, can add space between levels;
the node minimum remains a lower bound. Changing a view distance saves the
preference without moving nodes. A layout applies node spacing; automatic
perpendicular routes can update when their clearance changes. The saved sharing
choices retain the gap between parallel tracks away from shared endpoint fans;
they do not permit arbitrary shared middle runs. Automatic perpendicular edge
overrides also use this view preference. Routing preserves protected manual
paths. The layout preview reports constraints that prevent the requested
separation and measures point crossings separately. The editor does not
rescan connections for spacing issues after edits.

Open **Reset edges…** below the connection defaults. Each action affects the
entire view, including edges hidden by a temporary filter:

| Action | Result |
| --- | --- |
| **Reset all edge defaults** | Use the view’s shape, caption mode, position, alignment and background. Clear custom caption positions but keep bends and manual routing. |
| **Reset all edge shapes** | Reset every shape to **View default**, keeping its middle points, caption settings, and manual route protection. |
| **Reset all edge label modes** | Restore the view’s caption mode only. Keep shape, caption placement and styling. |
| **Reset shapes and remove all bends** | Reset every shape, remove old bends and caption placement, and return routes to Automatic. A perpendicular default can generate fresh automatic paths. |

Changing a default preserves individual shape overrides and manual paths.
Each automatic settings save or reset action is one guarded edit and one Undo
step. Undo restores the prior
preferences, overrides, bends, and route ownership together. The edge inspector
and **Actions → Connections** also offer **Clear bends & reset** for an individual
edge or selection. A shape reset always means **View default**.

Moving or resizing nodes never switches an edge to a different shape. Existing
automatic perpendicular paths can adjust their geometry while retaining both
their explicit-or-inherited shape choice and route ownership. Smooth and Direct
edges keep their shape, and manual paths keep their protection. Body attachments
continue to face the node's current center; named ports retain their bindings.

## Applying a layout

Open **Layout → Tidy hierarchy** for semantic levels with routed connections,
**Route connections** to keep positions fixed, or **Live hierarchy** for a
continuous directed arrangement. The dialog also offers **Flow** to follow
the saved or selected relationship order, **Target → source** by default. Scope, reading direction, spacing,
roots, and protections are shown before **Advanced options**, which contains
individual algorithms and detailed controls. **All layout options** opens those
controls directly and retains an explicitly saved layout choice. A new view uses
the same Schematic arrange-and-route default as MCP.

For one selected node, **Arrange from here** uses it as a presentation root.
For several nodes, **Arrange selected nodes** limits scope to that selection.
Roots and scope are separate controls, and visual direction never reverses
model relationships. A temporary filter defaults to **Filtered diagram**;
hidden nodes stay fixed. **Entire view (including hidden nodes)** is an explicit
alternative. See [layout actions and MCP examples](layout-actions.md) for the
shared presets, protections, and scope rules.

Choose **Routing strategy** in the basic controls: **Separate paths (standard)**,
**Balanced routes**, **Share near nodes by type**, or **Share near nodes across
types**. This single dropdown replaces the separate overlap and crossing
controls in Auto layout. The sharing choices allow short common-endpoint runs;
Balanced routes keeps paths separate and permits clean point crossings when they
avoid long detours. The initial selection reflects the explicit strategy or
saved sharing preference.

With a standard or sharing strategy, **Apply layout** is available when the
chosen scope is valid. It uses the current options, closes the dialog, and
calculates the layout in the main view; an unfinished preview is cancelled.
**Balanced routes** requires a current completed preview before applying its
reviewed changes. Stale or failed previews must be refreshed, and partial results
identify unresolved edges. Layered, enhanced Layered, Radial hierarchy, Grid,
Circle, Schematic, and specialized typed-layout calculations run in a worker,
leaving the editor available while the plan is computed.

Both Layered modes and Schematic **Arrange and route** offer four **Direction** choices:

| Direction | Saved value | Hierarchy progression |
| --- | --- | --- |
| Left to right → | `right` | Earlier levels appear to the left |
| Right to left ← | `left` | Earlier levels appear to the right |
| Top to bottom ↓ | `down` | Earlier levels appear above |
| Bottom to top ↑ | `up` | Earlier levels appear below |

Applying either arrangement saves its direction for the view. Switching
algorithms in the dialog preserves the selected direction. Direction changes
placement only: it does not swap a relationship's semantic source and target.
The separate **Relationship direction** control chooses which endpoint establishes
the hierarchy. Its default is **Target → source**, while saved explicit choices
and per-type relationship-role overrides take precedence. Direction is disabled for Radial, Grid, Circle, and Schematic
**Route only**. Route only leaves the saved arrangement direction unchanged,
even if its layout request includes a direction. Live force layout also runs
independently of this setting.
Pins and preserved manual routes retain their existing priority.

The dialog preview, schema preview, and main view show a translucent spinner
while calculating. After three seconds, they also show a progress bar. It
remains indeterminate during phases that cannot report a measurable total;
route checks and caption placement show actual completed work for that phase.
The bar describes the current phase, rather than an estimated time remaining.

The main view offers **Cancel** while calculating. Panning, zooming, and selection
remain available. Starting an edit, changing views, or receiving a newer model
cancels an obsolete calculation. Applying again plans against the current
snapshot after buffered geometry has been saved. The completed plan retains
that snapshot's revision and checksum guards; it never advances an old plan's
guard to cover newer node positions. Preview caching also distinguishes local
working documents that share the same last-confirmed revision and checksum.
The accepted layout enters the optimistic queue, so pointer editing can
continue while it saves; an already dispatched write cannot be cancelled.

The browser console records layout job IDs, model/view IDs, the algorithm,
input revision/checksum, completion time, warnings, and failures. Preview
failures also appear there. Calculation progress does not write model state;
the completed plan uses the editor's existing guarded write and undo history.

### Preserve groups and swimlanes

Enable **Preserve groups and swimlanes** in Auto layout to keep the existing
frames fixed while arranging their members inside them. The helper reads
“Keep group boundaries and membership; rearrange nodes inside each group.”
This optional setting starts off, applies to every finite arrangement algorithm,
and keeps its value when switching presets. **Connections** disables it because
that goal already keeps every node fixed. Live layout does not use it, and it is
not saved as a view preference.

The planner uses the current enclosing occurrences and their recognized
ownership facts. An ordinary parent card does not become a large group just
because it has children. Frame positions, sizes, nested boundaries, and lanes
stay fixed; originally enclosed members can move within the available content
area. Semantic children shown outside remain ordinary linked nodes. Pins,
protected manual-route endpoints, and hidden or unselected nodes keep their
existing protections. Each membership region uses the chosen algorithm. If its
candidate cannot fit safely, that region retains its original geometry with a
warning. The planner does not change ownership, clamp individual nodes, or
substitute a different algorithm to make it fit. A failed final routing or
containment audit can discard the arrangement and retry routing in place.
Apply is disabled when a completed group preview has no proposed changes.

Recognized frames render behind connections and child cards on the canvas, in
previews, and in exported SVG. Their own title and icon move to an upper band
with a divider; native BPMN pools and lanes keep their vertical title rails.
This frame presentation does not depend on the preservation checkbox. Internal
owner connections attach to the title region unless an explicit named port
specifies their attachment. Headers remain reserved space for routing.

This option applies to graph group and pool/lane occurrences. Generated table,
matrix, kanban, and swimlane lenses have their own layout and no freeform stored
frame geometry. A group-preserving request returns no changes with a warning for
those renderers; it does not route edges, reassign rows, or change query membership. It also does
not create frames from every source hierarchy or turn embedded and schema
previews into editable views. See [group preservation and subsystem containment rules](layout-actions.md#preserve-groups-and-swimlanes)
for the API option, ownership directions, and excluded reference relationships.

### Live layout

**Layout → Live hierarchy** opens direction and spacing controls before
**Start hierarchical live layout** starts the session. Free force layout remains
under **Advanced options → Start live layout**. Live sessions use the entire
saved view, including nodes hidden by a temporary filter; the dialog states
that scope before starting. Enable
**Keep settling** to repeat gentle reheating while the arrangement continues to
improve. Stable motion stops simulation work while leaving the option armed for
later changes. Uncheck it for natural cooldown, or use **Pause layout** to freeze
the session temporarily.

The live panel can collapse while keeping Pause/Resume, Fit, status, and Stop
available. It starts collapsed on narrow screens, and Fit places the diagram
in the canvas area that is not covered by the panel.

**Stop and keep layout** and **×** both save and retain the final arrangement.
The panel closes after the editor confirms its positions. If a save fails, the
layout stays visible and paused with **Retry save and stop**. See the
[live-layout guide](live-layout.md) for control behavior, convergence, and recovery.

### Layered enhanced

Classic **Layered** places each hierarchy level in a single row or column.
**Layered enhanced** groups occurrences by type and looks for shorter links to the
immediately preceding level. Enhanced and eligible specialized layouts offer **Wrap wide layers**.
The **Advanced connection layout** controls set a target span across each layer
and an explicit maximum-versus-total length priority. The preview compares
whole-view connection lengths and provides per-occurrence incident measurements,
including fixed and unselected endpoints. Saved views retain these preferences.
See [compact layered layout](layered-layout.md) for the wrapping and objective rules.

### Specialized typed layouts

Saved SAFe and ArchiMate typed views offer compatible choices under
**Specialized for this view type** in the Algorithm selector. Examples include
SAFe delivery lanes and PI boards, and ArchiMate process spines, organization,
realization, application cooperation, and deployment layouts. General and
computed All model views retain the generic algorithms.

Selecting a specialized algorithm shows its composition principles and source
links, and starts with its natural direction. All four directions are available.
**Route connections** routes the existing edges after placement; disabling it
clears stale bends on moved endpoints while retaining protected manual routes.
Unselected nodes remain protected. **Respect pinned nodes** and **Preserve manual
routes** are off by default; enable them to keep saved pins or manual endpoints
and their route corridors fixed. A routing failure rejects the whole plan before
any movement is saved.

The view remembers its last applied algorithm, direction, and spacing. Applying
a layout is explicit and changes geometry only. Creating or filling a view does
not run it automatically. See the [typed-layout guide](typed-view-layouts.md)
for the full catalog, ownership and timebox rules, reusable workflows, extension
interface, and API example.

## Schematic routing

Choose **Schematic** in the layout dialog. **Route only** recomputes connections
at the current node positions; **Arrange and route** can also reposition nodes.
The view default and each edge's explicit override determine its shape. Effective
Smooth and Direct edges retain that style; routing does not implicitly convert
them to perpendicular paths. Automatic perpendicular routes have rounded bends,
including short terminal fans next to named slots. The canvas, previews, and
exported SVG use the same route anchors and saved caption positions.

Perpendicular routing uses the selected **Routing strategy** or the view's saved
sharing preference, together with **Edge to edge distance**. Shared paths, when enabled, are
bounded to the physical endpoint escape area. Distinct middle tracks stay
separate even when edges have identical relationship types or captions. Named
ports retain their exact attachment coordinates; separate short departures lead
into padded tracks. The router avoids node bodies and visible port tabs.

For overlapping lanes or long crossing-avoidance detours, choose **Routing
strategy → Balanced routes** directly in Auto layout. This works with every
finite algorithm: keep the chosen placement algorithm, then balance its routes.
Choose **Connections** or Schematic **Route only** to keep node positions, sizes,
and saved view preferences fixed. An arrangement proposes node placement and
normal layout settings before the balanced routing pass. If those positions
cannot support a complete valid result or would move protected attachments, the
planner keeps the original nodes and settings and retries routing in place. The
preview explains why that arrangement was discarded.

Balanced routes compares rendered length with finite crossing and bend costs
while rejecting shared segments, node/caption collisions, and ambiguous joins.
It selects and locks Automatic perpendicular and uses no shared segments. Clean
crossings can remain when they make a relationship easier to follow. The
arrangement comparison is labeled **After placement → After routing**; it
measures the routing pass at the newly placed nodes. A retry at the original
positions and route-only work compare current and proposed routes instead. Partial
results there use **Apply valid routes** without applying the discarded placement.
Read unresolved-edge
warnings separately from valid proposed changes. See [balanced
routing](layout-actions.md#balanced-routing) for the controls and API equivalent.

The existing selection, pin, **Preserve manual routes**, and **Preserve groups and
swimlanes** options still apply. Protection checkboxes start off in standard
layout; choosing **Balanced routes** enables manual-route protection, which can
be explicitly unchecked.
Enable these protections to retain saved pins or authored paths; automatically
routed edges are checked against preserved and unselected
paths. Loading an
older view does not rewrite its saved geometry. Apply **Route connections** or
the explicit reset actions when you want to update existing automatic paths.

## Storage and compatibility

| Path | Owner |
| --- | --- |
| `.local/models/<id>/model.yaml` | Diagram identity, revision, pins and modeler settings |
| `.local/models/<id>/views/` | Saved occurrences, geometry, filters and layout hints, including `%40all.yaml` |
| `.local/objects/graph/<owner>/nodes/` and `edges/` | Canonical semantic sources in YAML or JSON |
| `.local/objects/graph/shared/` | Generic nodes and edges, `annotations/`, and projected `edge-attributes/` |
| `.local/.transactions/` | Shared domain/view transaction journal and writer lease |
| `.local/models/<id>/.transactions/` | Model-local transaction and recovery data |
| `.local/models/<id>/.cache/studio.sqlite` | Rebuildable projection tables, never a write source |
| Configured dot-local vault and index | Canonical Markdown objects, official search index and native writer lock |

New models created by the managed project editor share the project's Markdown
records, subsystem node/edge sources, and guarded writers. They still have separate views, layouts, checksums
and Studio indexes. Use `diagram_create_model` with `sourceScope: "isolated"`
to create a model with separate records. Only the primary model has no source
binding. A shared child records its primary model ID and cannot
be opened against a different primary model by automatic discovery.
Creation checks the 128-mount limit before allocating a child directory. Models
with a pending initialization journal reserve a slot until explicitly recovered.

The default native vault is `.local/objects`. File Memory and Progress remain
separate adapters at `.local/.memory` and `.local/.progress`. Existing custom
native roots keep their paths. No sources are moved at startup. See the
[offline upgrade instructions](../documentation/storage-and-maintenance.md#upgrade-a-v2-project-to-storage-layout-v3).

For a trusted standalone v3 storage, pass `--storage` with the directory
containing `model.yaml`. The directory and manifest must already exist.
Standalone runtime settings may enable integrations.
Automatically discovered children only supply model identity and view settings;
their manifests cannot enable native extensions, network providers, or Git automation.
Saving a view preserves other authored manifest settings without activating them.

### Automatic storage retries

One user can still have overlapping editor requests, background indexing, or
MCP operations. These operations share the model's storage lease. Requests in
the same server queue by storage; another process holding the lease triggers
exponential backoff with jitter. The total wait, including queue time, is bounded
to 10 seconds. Temporary contention clears without an error or warning.

Only acquiring the lease is retried. Once an operation starts, its callback is
executed once, so a failed or uncertain write is not repeated by this mechanism.
Revision and checksum guards still apply after the lease is acquired.

If the lease remains unavailable, `SOURCE_BUSY` (HTTP 503) reports that the
automatic wait expired. This temporary storage condition is separate from an
edit conflict (HTTP 409). When the lock contains a valid owner record, the error details include
its recorded process ID and hostname. The lock is
`<model-storage>/.transactions/write.lock`; for the default model this is
`.local/.transactions/write.lock` for shared project source writes. Legacy and
isolated model journals retain their own locks. A lock does not identify a different
user. A confirmed dead local process's lock is reclaimed automatically; a live,
foreign-host, or unrecognized lock is retained for inspection.

### Failure diagnostics

Application log records include the emission time as Unix epoch milliseconds.
Structured JSON diagnostics carry a numeric `timestamp` field (for example,
`1795939200123`); plain-text CLI and browser diagnostics start with the same
value in brackets. Performance events also carry `timestamp`, independently of
their monotonic `durationMs` measurements. The configured GLSP logger writes
timestamped JSON to stderr. This does not change MCP protocol frames, HTTP
responses, CLI help, or command-result JSON.

The browser console records failed API requests with their method, path, HTTP
status, server error code, message, and details. The banner and failed-load status
also keep the error reason. A rejected GLSP request settles the load and reports
its underlying detail instead of producing a missing-action-handler error.
Every HTTP response has an `X-Request-ID`; failed-request console entries and
server error records carry that same ID for correlation.

The server writes HTTP failures and background index failures to stderr, with
context and error codes. GLSP warnings and errors are logged there too. Unexpected
server failures include a stack in the server log; their public HTTP response
remains generic. Successful automatic retries do not emit warnings. Keeping
diagnostics on stderr also preserves stdio MCP's protocol stream on stdout.

### Recover an interrupted diagram write

When a model reports `SOURCE_RECOVERY_REQUIRED`, do not retry the edit. With the
exact existing model directory, run:

```bash
bun dist/cli.js diagram-recover --storage /path/to/model-storage
```

This settles only the confined diagram journal. It does not load runtime
integrations or change native Markdown. If recovery finds conflicting disk
contents, preserve the journal and resolve that conflict before retrying. Reopen
the editor or rebuild the diagram index once the journal is settled. Ordinary
model reads, writes, and index queries do not recover a journal implicitly.

The previous editor API, graph boards, `--open`, and browser `--read-only` mode
are not part of GLSP. For source-only use, start the canonical MCP server with
`--profile strict-read-only`; that profile does not expose diagram tools or open
a diagram cache. Use `diagram_*` from the ordinary MCP host for model operations
and the existing object/workflow tools for native object changes. Native lifecycle
operations can hide a referenced object independently of a diagram edit. GLSP
then hides and reports orphaned placements and edges without rewriting their
stored definitions. Edits to a view with hidden placements are rejected until
its referenced sources are available again, so unrelated edits do not lose saved geometry.

## Definitions and verification

The GLSP profile pins and visual styles come from the imported catalog. Live
source forms and typed source columns are derived from this project's Effect
registry. Diagram type tables derive from the composed profile, and cross-system
tables expose sources, nodes, relations and occurrences. See the [MCP tool
reference](glsp-mcp.md) for filter and projection contracts.

- `bun run typecheck` checks the imported GLSP code with its upstream compiler
  settings, then checks the rest of dot-local with the stricter root settings.
- `bun run smoke:connections` checks saved shape inheritance, overlap settings,
  default-only protection, bulk reset/clear, exact Undo, and layout dialog defaults.
- `bun run smoke:inspector` checks autosave batching, focus, invalid drafts,
  incoming remote changes, in-flight edits, selection changes, and failure recovery.
- `bun run smoke:structree-creation` checks generated IDs, required marks,
  optional retirement, managed timestamps, Advanced JSON, and saved source edits.
- `bun run smoke:editor` opens the compiled GLSP executable against a managed
  project, checks an asset and a guarded edit across restart, and exercises HTTP
  and WebSocket protocol paths without running a browser.
- `bun test src/__tests__/diagram-host.test.ts src/__tests__/diagram-mcp.test.ts`
  tests shared native writes, table projection, and MCP registration and changes.
- `CHROMIUM_PATH=/path/to/chromium bun run smoke:editor-workflow` builds the editor
  and checks the compact header, searchable actions, keyboard focus, filtered
  layout scope, route quality, exact Undo, and mobile/live controls. The
  [UX review](editor-workflow-ux-review.md) includes the findings and before/after
  screenshots; the smoke writes its observations under `.tmp/editor-workflow-ux`.
- `CHROMIUM_PATH=/path/to/chromium bun run smoke:view-navigation` builds the editor
  and verifies new-window actions, referenced-view previews, property draft
  preservation, and browser Back/Forward/reload for graph and specialized
  canvases. It covers occurrence selection, cross-model reference follow, and
  deleted destinations. Results are written to `.tmp/view-navigation-actions-smoke`
  and `.tmp/browser-navigation-smoke`.
- After building, `CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-workspace-ui.ts`
  exercises panel dragging and keyboard controls, persistence, palette and menu
  behavior, view-property editing, and compact layouts in a real browser using
  a disposable model. Screenshots and measurements are written to
  `.tmp/workspace-ui-smoke` (or `WORKSPACE_UI_ARTIFACTS`).
- After building, `CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-view-presentation-ui.ts`
  verifies the three global display modes, browser persistence, temporary
  entity-wide keyboard toggles, bound endpoints, mode changes across views and
  models, specialized editor transitions,
  and dynamic-view markers. It checks that source objects, bindings, membership,
  and saved routes remain unchanged and that display changes trigger no source
  refresh requests. Evidence is written to `.tmp/view-presentation-ui-smoke`
  (or `VIEW_PRESENTATION_UI_ARTIFACTS`).
- After building, `CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-insecure-query-ui.ts`
  tests Find, object browsing, filter previews and saved-source queries with
  `crypto.randomUUID` and `crypto.subtle` disabled in the page and query worker,
  matching the crypto API availability on ordinary HTTP origins. The loopback
  test retains real cryptographic randomness, query execution and integrity
  checks. Evidence is written to `.tmp/insecure-query-ui-smoke` (or
  `INSECURE_QUERY_UI_ARTIFACTS`).

The [import provenance and third-party notices](glsp/THIRD_PARTY_NOTICES.md)
cover the GLSP dependencies, notation data, and replaceable libavoid WASM.
