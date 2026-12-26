# Filter, type picker and jq editor decisions

## User journeys

The filter editor supports two levels of authoring: structured conditions for common comparisons, and raw jq for expressions that need more control. A source combines all of its node conditions, then evaluates relationship conditions within those matching nodes. Independent sources combine as a union. The preview and Apply use the same query compiler and jq engine.

Type pickers present **Kind → Subsystem → Type name**, with a search field that matches a case-insensitive substring of the displayed type title. Hierarchy remains context around the matching names. Choosing a title stores the exact type ID; the title, subsystem and ID are separate concepts. Searching a picker only narrows its choices and does not change the selected value until a choice is made.

The shared enhancement covers single-choice dropdowns throughout the editor, including controls created later in dialogs and inspector panels. Native multi-selects and listboxes keep their existing interaction model. Type hierarchy is supplied by actual catalog metadata in Find in view, model browsing, filter conditions, view types/presets, connection types, and merge candidate types. Duplicate names in the same subsystem also show their canonical IDs; these details do not participate in name matching.

### Type-filter findings

The builder's `type equals` comparison already used exact stored type IDs. The quick Find picker instead forced a case-insensitive ID comparison, which could match two distinct types such as `work.Task` and `work.task`. It now preserves exact identity while the dropdown's name search remains case-insensitive. Opening the filter before the first deferred panel render could also capture a stale model/view state key. The filter now initializes the current view state before reading or saving its transient conditions.

Relationship conditions filter edges after the node stage; they do not implicitly remove node matches. Two different `type equals` conditions in one stage intersect and therefore match nothing. Separate sources provide the union when either type is wanted. An explicit view-type scope can exclude an otherwise valid type, and filtering a view never imports objects outside its current members. Regression tests make these distinctions explicit.

## Raw jq editing

`src/diagrams/client/jq-editor.ts` supplies a reusable multiline memo editor. It provides a visible label, a raw textarea, input/output-contract help, inline status, Validate, and Expand/Collapse. The same textarea remains mounted while expanding, retaining its value, caret and selection. Enter inserts a newline; Tab retains native focus navigation. Ctrl+Enter or Command+Enter requests validation.

The component deliberately delegates validation to its host. It does not infer jq validity with a regular expression or use another execution engine. Filter and source dialogs use the existing bounded query worker and `LatestQueryTask`; a new expression cancels its predecessor, and a late result cannot validate a newer draft. Apply and Save are unavailable while the current combined query is pending or erroneous. Submission also checks that exact current expression before using the draft.

An invalid expression remains editable. Syntax errors, execution errors, and output-contract errors are shown as diagnostics instead of silently replacing the draft. Disabled sources are identified as excluded from the preview and are not reported as validated. Retained builder predicates are identified as inactive while a custom graph expression controls the source.

Validation is evidence about the current snapshot. Successful compilation does not prove that an expression will succeed for every future input. In particular, an object predicate inside an empty node or relationship stage may never execute. The status therefore says that the query ran successfully on the current input; a valid query with zero matches is distinct from an invalid query.

### Distinct input and output contracts

| Field | Input (`.`) | Required output |
| --- | --- | --- |
| Object predicate | One normalized node or relationship | Exactly one Boolean |
| Source graph query | The graph after applying the source's view-type scope | Exactly one object with `nodeIds` and `edgeIds` arrays containing IDs in that input |
| Generated template query | Recipe-generated program and parameters | Inspectable generated reference; the recipe controls it |

The engine supports full jq. These are application result contracts, not a reduced jq grammar. A syntactically valid expression can still fail its field's result contract.

## Explicit conversion to jq

**To jq** is available at the source level and on individual structured conditions. It converts the current builder state with the existing compiler, activates raw editing, focuses the expression, and starts validation.

Source conversion uses `compileViewSourceBody()`. It does not copy the outer scope/validation wrapper into the editable expression. The view-type selector therefore continues to govern input scope exactly once. Individual condition conversion uses `compileViewFilter()` and preserves typed scalar values, exact property-key paths, case matching, existence behavior, and comparison semantics.

Conversion is one-way. The retained builder remains available, and converting over an existing raw expression offers **Restore previous jq**. A converted individual condition also offers **Restore builder**. Temporary restoration history is editor state, not persisted model data. Invalid builder values prevent conversion before any draft content is replaced.

Changing tabs only changes the visible editing surface. It does not parse arbitrary jq back into builder rules or silently change which representation is authoritative. A custom source clearly identifies jq as authoritative; **Use builder rules instead** explicitly reactivates the retained builder.

Generated recipe/prefill output remains an inspectable reference. A recipe's limits, parameters and provenance must not silently become detached through editing its generated text. Custom source authoring belongs in the source editor, where the transition is explicit.

The generated prefill query uses the same memo component for expansion, keyboard handling, and validation status; Validate invokes its existing object preview. Merge replacement queries use the editable component, with validation delegated to the guarded merge preview. A failed or incomplete merge preview is not reported as successful jq validation.

## Expand the current view

**Expand view…** is available from a node's context menu, the context menu for several selected nodes, node actions, and the selection inspector. It targets a saved view; All model already contains the loaded objects. Repeated occurrences of one model node are deduplicated into one starting node.

The dialog preselects the context selection and lets the user change it or add other existing model nodes. Starting-node and relationship-type checklists support case-insensitive title search while retaining selections outside the current search. Relationship choices use **Relationships → Subsystem → Type name**. Bulk buttons state the number of matching choices they affect, including choices on later pages, and a Selected only toggle makes the current set reviewable.

| Mode | Behavior |
| --- | --- |
| Neighbors of starting nodes | Follow selected relationship types independently along incoming and outgoing paths, with separately bounded levels. |
| Selected nodes only | Add the chosen existing nodes without discovering neighbors or relationships. |
| Connect starting nodes | Add existing connecting paths, choosing a shortest path from the connected group to another starting node at each step. Recorded arrow directions are retained. |

The Builder reuses the existing bounded selection-prefill compiler. **To jq** copies the generated query into the editable memo and switches to jq. The expression receives the full loaded model graph and `$selected`, the current starting-node IDs. It must return one `{nodeIds, edgeIds}` object. Raw jq is authoritative; retained builder direction and type choices become inactive. Starting-node selection and result limits remain live. Prior jq can be restored, and **Use builder rules instead** returns authority to the retained builder.

Preview runs through the existing cancellable query worker. The application checks returned identities, relationship endpoints, destination view compatibility, and result limits before calculating additions. Bounds apply to the full result including endpoint context and matches already present. The preview separates missing nodes and relationships from existing view members. Empty or already-present results are valid but cannot trigger an empty Apply.

Apply uses the exact reviewed query and model snapshot. Navigation, catalog changes, edited settings, and stale model snapshots prevent an obsolete result from being applied. Only missing references are added. Existing node occurrences, geometry, and source rules are retained; model entities and relationships are reused. For generated views, additive membership decisions preserve the support of already-present endpoints instead of promoting those nodes to manual membership as a side effect of adding an edge. The expansion is a one-time addition, not a new saved source query.

## Options researched

| Option | Relevant capabilities | Decision |
| --- | --- | --- |
| [jq-studio](https://github.com/tai42ai/jq-studio/blob/main/README.md) | Embeddable React visual node editor, raw jq conversion, sample preview, host validation hook | A viable future dedicated visual editor. Its React UI needs framework integration in this vanilla DOM application. Its default `jq-web` worker would add another execution path; a custom worker adapter could instead reuse the existing evaluator. The existing builder plus validated memo meets the current editing needs without those additions. |
| [jq-studio embedding guide](https://github.com/tai42ai/jq-studio/blob/main/docs/embedding.md) | Round-trip guard and explicit handling of valid expressions the visual graph cannot represent | Supports retaining raw jq as authoritative; do not promise arbitrary jq-to-builder round trips. |
| [Official jq Playground](https://github.com/jqlang/playground) | Browser-local `jq-wasm` evaluation and query/input/output workflow | Adopt the direct editing and preview interaction while retaining the application's existing engine and workers. |
| [CodeMirror lint integration](https://codemirror.net/examples/lint/) | Diagnostics supplied by a host linter, marked error ranges and a diagnostic panel | Suitable if future syntax highlighting, completion and line diagnostics justify a richer editor. It still needs the authoritative jq validator. |

The [jq manual](https://jqlang.org/manual/) explains that jq expressions can emit zero, one, or many values. This is why the field help must state the stricter Boolean or graph-selection contract. The [jq-studio worker guide](https://github.com/tai42ai/jq-studio/blob/main/docs/worker-csp.md) also documents the need to terminate long-running evaluations; this application already isolates jq in bounded workers and preserves that design.

## Verification

`src/diagrams/__tests__/jq-editor-state.test.ts` executes converted source and condition queries through the real shared engine. It checks membership equivalence, relationship intersection, view-type scope, typed values, literal dotted keys, Unicode/case behavior through the compiler, and atomic conversion failure. It also checks retention of previous raw drafts and exclusion of temporary editor history from persisted sources. Existing `query-ui-state` coverage verifies cancellation and obsolete-result handling.

`type-filter-regression.test.ts` covers canonical ID matching, view scope, node and relationship stages, case-distinct type IDs, and conversion parity. `select-option-model.test.ts` covers title matching and hierarchy metadata.

Run the browser regression group with an installed Chromium executable:

```sh
CHROMIUM_PATH=/path/to/chromium bun run smoke:filter-ux
```

The three scripts cover dropdown focus and dismissal, dynamic option changes, duplicate labels, retained selection, jq validation and cancellation, reversible conversions, and actual Filter/Find behavior using the production worker. They use disposable local fixtures and check for browser errors and CSP violations. `scripts/smoke-query-ui.ts` additionally covers the existing source-review workflow, query errors, filtering/clearing, attributes, and narrow viewport layout.

`CHROMIUM_PATH=/path/to/chromium bun run smoke:expand-view` covers the searchable checkbox sets and the current-view expansion journey. The pure `view-expansion-state.test.ts` regressions exercise the real jq engine and membership operations, including multiple seeds, relationship-type sets, directions, raw conversion, view-type restrictions, limits, and preservation of existing generated support.

`scripts/smoke-jq-editors.ts` runs in Chromium with the real browser jq worker. It covers Expand/Collapse caret and focus retention, Ctrl/Command+Enter validation, native Tab navigation, both conversion levels and restoration, syntax and output-shape errors, replacement of a running non-terminating query, disabled-source status, and closing a dialog during evaluation. It also checks for page errors and content-security-policy violations.
