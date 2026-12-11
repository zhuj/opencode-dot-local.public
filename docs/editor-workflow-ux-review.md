# Editor workflow UX review

This review covers the compact editor header, contextual actions, and layout workflow requested after the hierarchical live-layout work. The initial source review used published revision `e4b880e`. Recommendations below are design decisions for this editor; the linked products provide supporting patterns rather than a specification to copy.

## Baseline findings (`e4b880e`)

The header repeats identity and guidance across the application bar, view-controls row, Diagram tools heading, Find row, Filter row, editing toolbar, and canvas footer. The common editing task begins below those rows even when no search or filter is active. View type, presentation mode, relationship type, grid size, and static explanations compete with the current model and the diagram.

The canvas command list is built as one flat array in `client/editor-ui.ts`. It mixes history, editing, clipboard, selection, exploration, creation, default-type preferences, layout, pinning, connection styles, six alignment commands, distribution, and removal. Availability already depends on the selection, but the list does not communicate the different purposes. Its existing editable-field shortcut guards and focus restoration should survive the reorganization.

There is a concrete layout-default mismatch. `mcp-changes.ts` describes and invokes `diagram_plan_layout` with the shared Schematic default. `client/layout-ui.ts` starts an unsaved view with classic Layered. The layout help explicitly states that the Layered variants place nodes without generating routes, whereas Schematic arranges and routes. This is a plausible explanation for better results through MCP. It does not establish that every difference comes from defaults; an LLM can also supply useful roots, relationship roles, bands, and ordering constraints.

## Two-row editing surface

The first row answers **Where am I, and what am I looking for?** Keep the model/view identity, a compact Find input, type filtering, and the applied-filter state together. Truncate long names without losing their full accessible names. Search navigation and Clear become useful when a query is present; their empty-state explanation does not need its own row.

The second row answers **What can I do here?** Keep Undo/Redo, Edit or selection actions, Layout, and connection tools together. Put view configuration and occasional display preferences behind a labelled View or Display control. Grid size belongs with Grid/Snap preferences. Help remains reachable through its button; persistent instructional sentences should appear only for an active drawing gesture or meaningful status.

On a narrow screen, retain identity, Find/Filter access, and the primary action. A compact overflow surface is preferable to wrapping every advanced control into additional permanent rows. Any open surface must fit the viewport and preserve keyboard access to its closing or applying action.

An applied filter must remain visible after its editor closes. The user needs a direct Clear action and a clear distinction between selecting matches and hiding nonmatches. Existing count-free behavior for dynamic views remains a product constraint.

## Contextual action priorities

Actions should have one shared definition for label, applicability, availability, shortcut, and behavior, even when they appear in the toolbar and context menu. This follows the useful part of tldraw's action architecture: menus and shortcuts invoke the same action definition rather than maintaining independent copies.[1]

| Purpose | Existing actions to keep together | Visibility rule |
| --- | --- | --- |
| Edit | Edit label/source, Copy, Cut, Paste, Duplicate | Common actions remain direct; temporarily unavailable relevant actions explain why. |
| Explore | Node actions/properties, Info/usage, Open referenced view, Expand view, Generate view | Show only actions that apply to the current node or selection. |
| Select | Select all, Select same types, Select neighbors | Keep these apart from mutation actions. |
| Arrange | Arrange selection, Route connections, Pin/Unpin, Fit labels, Align, Distribute | Expose primary layout actions directly; put the many alignment choices in one shallow subgroup. |
| Connections | Reverse relationships, Smooth, Straight, Orthogonal, Clear bends | Show when connections are selected. Relationship reversal must remain distinct from visual flow direction. |
| Create/preferences | Add annotation, Add view reference, Use as default type | These are occasional commands; they should not interrupt object editing. |
| Remove | Remove from view; Delete everywhere | Keep local removal and model-wide deletion separate, with their scope in the label. |

Headings alone will not fix a forty-item menu. Hide irrelevant families and use at most one level of grouping for large action families. Do not make the frequently used Edit, Duplicate, Expand, or selected-layout actions require traversing several menus. FigJam similarly exposes grouping through selection-sensitive context actions and supports alignment/tidying as operations on the current selection.[2]

## Convenient layout workflow

The primary layout operation should express an outcome such as **Arrange view** or **Arrange selection**, with its scope visible. It should use the same shared planner and compatible semantic presets as MCP. Preserve explicit saved choices. A new general view should not silently use a weaker placement-only default than the MCP tool.

Offer a small set of outcomes before exposing engine names:

| Outcome | Intended behavior |
| --- | --- |
| Recommended for this view | Use a compatible declared semantic layout when one exists; otherwise use the shared arrange-and-route default. |
| Hierarchy / directed flow | Arrange the chosen scope in a clearly selected direction and route automatic connections. |
| Arrange from selected node(s) | Explicitly use the chosen nodes as presentation roots. Show this choice rather than silently inferring it from any selection. |
| Tidy connections | Re-route the relevant automatic connections without moving nodes. |
| Grid / circle | Simple arrangements for collections whose relationships do not determine the desired reading order. |
| Live hierarchy / free layout | Enter the existing session controls for interactive adjustment. |
| Advanced options | Reuse the existing detailed dialog for relationship roles, bands, spacing, wrapping, and routing policy. |

Direction should be chosen in reading terms: Left to right, Right to left, Top to bottom, Bottom to top. Roots, selection scope, and visual direction are distinct decisions. Neither choosing a root nor changing visual direction should rewrite semantic relationship sources or targets. draw.io documents this distinction for selected roots and also provides route-only layout.[3]

Preview and Apply must use consistent options and make stale previews explicit. Preserve manual routes and pinned nodes by default. Explain when those protections constrain a result rather than silently overriding them. Keep Undo available after a successful arrangement. Incremental layout is valuable when adding a few nodes or tidying a selection because retaining the existing structure helps users recognize their diagram; yEd makes that an explicit interactive-layout objective.[4]

The code can capture useful layout intent without introducing an LLM dependency. Use declared view types and relationship roles for semantic presets; honor explicit bands, root choices, and order hints; measure actual bodies, labels, and ports; then score crossings, overlaps, and route quality. Existing order is a useful tie-breaker, but it should not permanently force an avoidable crossing. ELK distinguishes preserving model order when compatible with fewer crossings from forcing that order even when a better ordering exists.[5]

## Keyboard and focus contract

Opening an action menu with Enter or Space moves focus into it. Arrow keys navigate its actions; Escape closes it and returns focus to the invoking button or canvas. Separators and group headings are not interactive. WAI-ARIA documents these behaviors for menu buttons and menus.[6]

The Find input remains an ordinary input, with normal editing and selection shortcuts. Existing Enter/Shift+Enter search navigation and explicit Clear behavior should remain discoverable. Canvas commands must not intercept Delete, arrow keys, copy/paste, or letter shortcuts while the user is editing an input, a label, or jq.

Use `role="toolbar"` only with the corresponding keyboard behavior. A toolbar normally offers one tab stop and arrow navigation between controls; mixed search inputs and native selects should not be placed into that model accidentally. Labelled native control groups are preferable to a toolbar role with incomplete behavior.[7]

Closing a popover, submenu, dialog, or context menu restores meaningful focus without scrolling the canvas. Selection should remain intact when opening an action menu, and a context menu invoked on a different object should clearly target that object before its commands appear.

## Verification contract

| Scenario | Required result |
| --- | --- |
| Desktop, long model/view names | Two primary rows, usable canvas area, readable controls, no horizontal page overflow. |
| Narrow viewport | Primary actions and menu dismissal remain reachable; no hidden Apply/Stop action below an unscrollable edge. |
| Find and type search | Existing match semantics, next/previous navigation, Select matches, and Clear still work. |
| Temporary filter | Applied state remains visible; clearing restores the view; dynamic counts stay suppressed. |
| Single node / many nodes / edge / blank canvas | Relevant grouped commands appear, irrelevant families disappear, and selection is retained. |
| Keyboard menus | Enter/Space, arrows, Escape, and return focus work without moving or deleting selected diagram objects. |
| Primary layout | Default options agree with the shared planner/MCP path and expose the intended scope. |
| Selected layout | Unselected nodes remain protected; explicit roots and direction behave as labelled. |
| Layout quality | A known crossed hierarchy improves; nodes, labels, named ports, and protected routes obey existing geometry rules. |
| Preview/cancel/apply/undo | Preview is read-only, Cancel preserves the document, Apply uses current guarded input, and Undo restores prior geometry. |

## Implemented workflow

The editor now uses two permanent header rows. Identity, Find, and the active-filter control occupy the first row. Undo/Redo, Connect, selection actions, Layout, View, Settings, and Actions occupy the second. Find remains inline on wide screens and opens as a disclosure below 1360 pixels; the same Ctrl/Cmd+F shortcut focuses its input. Selection actions are inline where space permits and become a compact disclosure below 1000 pixels. An applied filter has a direct Clear button beside it. Connection and grid preferences have a separate Settings disclosure, while display preferences stay under View.

The contextual menu offers the relevant Edit, Explore, Arrange, and Remove actions directly. Alignment choices and the remaining commands are available through the searchable Actions dialog. Ctrl/Cmd+K opens that dialog outside editable fields. Search is case-insensitive and supports multiple words. Arrow keys move through results, Enter invokes the focused result, and Escape closes the dialog and returns focus. A routine update to the current objects refreshes action availability while retaining the search query; changing the selected object identities closes the old action context.

Layout begins with Tidy hierarchy, Live hierarchy, Route connections, or All layout options. The dialog presents four goals—Tidy hierarchy, Flow, Connections, and Live hierarchy—with scope, reading direction, spacing, and roots visible before detailed options. Generic Tidy hierarchy uses Schematic placement and routing; a new view's ordinary default agrees with the shared API's Schematic default. Explicit saved algorithms and compatible declared layouts remain available. One selected node has an explicit Arrange from here action; a multi-node selection uses Arrange selected nodes. These controls set visual roots and scope without changing relationship endpoints.

Manual routes and pins are protected by default. A finite layout opened from a temporarily filtered view defaults to **Filtered diagram**: hidden nodes remain fixed, and the preview shows that fixed context. **Entire view** remains an explicit scope choice. Finite previews are read-only and cancel safely. Switching to the Live hierarchy goal cancels pending finite-preview work. The live controls can collapse while keeping Pause/Resume, Fit, status, and Stop available. Fit accounts for the visible live panel instead of placing nodes underneath it.

## Browser measurements

The real-application fixture uses deliberately long model and view names. The two-row header measured 85 pixels, including its border, at every width below. No horizontal page overflow was observed.

| Viewport | Header height | Action row | Canvas height |
| --- | ---: | ---: | ---: |
| 1440 × 1000 | 85 px | 39 px | 890 px |
| 1024 × 768 | 85 px | 39 px | 658 px |
| 390 × 844 | 85 px | 39 px | 734 px |
| 360 × 780 | 85 px | 39 px | 670 px |

The layout fixture contains six nodes and six relationships, with a deliberately crossed hierarchy. Measurements use the full rendered endpoint-to-endpoint paths, including bends, rather than only center-to-center node links. Tidy hierarchy reduced the crossing count from 1 to 0, kept unrelated-node intersections and conflicting overlaps at 0, and reduced total path length from 1629.806 to 1013.416 model units. The longest path fell from 390.639 to 203.708 units. The direction changed from an initially crossed horizontal arrangement to the shared default's top-to-bottom hierarchy. These results show a concrete improvement on this fixture; they do not imply that every constrained graph can have zero crossings.

| Before | After Tidy hierarchy |
| --- | --- |
| ![The six-node fixture before arranging, with a crossed pair of connections.](images/editor-hierarchy-before.png) | ![The same fixture after arranging, with a top-to-bottom hierarchy and no crossed connections.](images/editor-hierarchy-after.png) |

`scripts/smoke-editor-workflow-ux.ts` writes the observations and screenshots under `.tmp/editor-workflow-ux`. Its same-fixture image pair is `hierarchy-before.png` and `tidied-hierarchy.png`; it also captures the preview, compact header, grouped action search, and live controls. `EDITOR_UX_LAYOUT_ONLY=1` runs the layout section independently for diagnosing planner and route changes; the normal invocation covers the complete workflow.

The existing workspace, query/filter, and layout-direction browser suites were updated for the new entry points and passed. Their assertions retain the prior behavior, including count-free dynamic views and unchanged semantic relationship endpoints. The review also identified two action-dialog keyboard defects: a queued native close event could steal focus from an inline label editor, and Escape with a nonempty search could clear the text instead of closing the dialog. Both now have explicit browser regressions. An additional Undo regression left derived automatic bends behind after restoring node positions; the fix preserves the history transition's route ownership, and both alignment and full-layout browser checks compare the restored edge records exactly.

The final combined browser run passed all ten workflow groups, including preview/cancel/apply/Undo, switching a pending finite preview to Live, filtered-scope protections, selected roots, pins, manual bends, and unselected geometry. At 390 pixels wide the sticky Apply and Stop actions passed visible-bounds and pointer-hit checks. The live Fit check verifies that every shown node lies within the canvas and outside the collapsed control panel. Browser error and content-security-policy violation lists were empty. The root TypeScript check and Biome checks for the new and migrated browser scripts also passed.

The combined targeted unit, HTTP, and MCP regression run passed 175 tests across 18 files. A direction-change regression also exposed a preview/apply mismatch: a planned straight route could be omitted as an unchanged empty bend array, allowing the bounds-change normalizer to reconstruct bends from the previous axis. Schematic and typed planners now retain explicit route ownership for moved endpoints. The original HTTP repeat-plan assertion remains unchanged and passes; new regressions cover saved views, All model, and typed routing enabled or disabled. The specialized-layout browser suite also verifies that reselecting Tidy hierarchy restores routing after an advanced override, and that explicitly saved classic Layered choices remain available on reopening.

An additional existing estimation-idle smoke check remains failing at its inspector `inert` assertion. The exact baseline revision `e4b880e81e0dd50bdece95cbf40d868d67c7a6ed`, built in an isolated worktree, fails at the same assertion: the current object's inspector is busy but remains editable. The relevant production functions and failing test phase are unchanged. This review does not weaken that assertion or modify the unrelated inspector policy.

The layout review remains bounded by the available constraints. Preserved manual paths, pins, and fixed nodes can prevent a crossing-free arrangement. The finite layout dialog keeps explicit scope controls; live layout remains an explicitly whole-view session. Detailed engines and relationship-role controls remain under Advanced options for cases where the simple goals need additional intent.

## Primary references

1. tldraw, [Actions](https://tldraw.dev/sdk-features/actions) and [UI components](https://tldraw.dev/sdk-features/ui-components).
2. Figma, [Select, move, and order objects in FigJam](https://help.figma.com/hc/en-us/articles/1500004292221-Select-move-and-order-objects-in-FigJam) and [Group objects in FigJam](https://help.figma.com/hc/en-us/articles/1500004414962-Group-objects-in-FigJam).
3. draw.io, [Apply layouts to organise diagrams quickly](https://www.drawio.com/docs/manual/layouts/).
4. yWorks, [Hierarchical Layout](https://yed.yworks.com/support/manual/layout/layout_hierarchic_incremental.html).
5. Eclipse Layout Kernel, [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html), [Consider Model Order](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-considerModelOrder-strategy.html), and [Force Node Model Order](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-crossingMinimization-forceNodeModelOrder.html).
6. W3C WAI-ARIA APG, [Menu Button Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) and [Menu and Menubar Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/).
7. W3C WAI-ARIA APG, [Toolbar Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/).
