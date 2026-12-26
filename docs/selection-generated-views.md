# Generate a view from selected objects

Use **Generate view from selection…** to turn one or more existing objects into a focused saved view. Choose a compatible view type, choose a query template, inspect its parameters and executable query, and preview the existing objects it will include.

The original selected objects become **manual members** of the new view. The query adds context around them. This keeps the starting objects present when a saved query is checked again and its surrounding results change. Creating the view stores occurrences of existing objects and relationships; the query does not create semantic objects or invent connections.

![Choosing a compatible view and a template from an existing selection](assets/selection-generated-view.png)

## Open the workflow

The action is available in the canvas context/Edit menu, in the multiple-object inspector, and in the **Node actions** dialog opened by double-clicking a node. A node-detail action starts from that object; the selection action uses the selected objects. Repeated occurrences of one object contribute one canonical starting ID.

The **Generate view from selection** dialog uses this sequence:

1. **1. Choose a compatible view type.** The chooser contains destinations that can display every original selected object. Compatibility uses the actual canonical node types and the profile's view allowlists, including native origins and composed namespaces. Matching labels do not establish compatibility. **General** is available for a mixed selection that does not fit a narrower preset.
2. **2. Choose a query template.** **Expand neighborhood** is the initial choice. **Only selected objects (no expansion)** creates a view containing the original selection. Specialized templates appear when their required anchor types can be supplied from the selection. **Connect selected objects** is available for compatible selections of one or more objects.
3. **Review the bound objects and parameters.** One matching selected object automatically fills a single-object anchor. When two or more selected objects could fill the same anchor, it remains at **Choose an existing object…** until a choice is made. Both generic templates use a searchable checkbox list: every originally selected object is checked and marked **Originally selected · required**, and you can add or remove additional objects. Searches show labels, types, and IDs so similar names remain distinguishable.
4. **Choose node and relationship types to add.** The lists contain types admitted by the destination. Keep the anchor/seed types selected. A query cannot return a relationship unless both of its endpoints are included and compatible.
5. **Inspect Parameters and executable query.** This section shows the actual jq program and its separately bound `$params` values. **Copy standalone query** copies an executable expression with the current values embedded, ready for reuse in View sources.
6. **Preview objects.** Inspect the node and relationship counts and the existing-object lists. Both generic templates must include every original selected object in their results. A specialized template also reports any original selected objects that will remain as manual members outside its query result. Any change to the query, parameters, included types, or observed model requires another preview.
7. **Create view.** Creation uses the reviewed result and checks that its model observation is still current. A disconnected search, a limit error, or an invalid parameter does not produce an applicable partial result.

**Starting objects** and **Objects to connect** always include the original selection in this workflow. You can add other roots or remove those additions; the original checked items are required. To start with fewer original objects, cancel and select those objects again. Reusing generic settings combines their saved roots with the current original selection. A specialized single-object anchor remains editable, while any other original selected objects stay as manual members.

The implementation of compatibility and anchor binding is in
[`selection.ts`](../src/diagrams/view-prefill/selection.ts); the generated dialog is in
[`view-prefill-ui.ts`](../src/diagrams/client/view-prefill-ui.ts).

## Expand neighborhood

**Expand neighborhood** (`any.expand-neighborhood`) has a multi-object **Starting objects** parameter and two independent depth controls:

| Control | Meaning | Default and range |
| --- | --- | --- |
| **Incoming levels** | Follow each recorded relationship toward its source, beginning at the starting objects. | Default 1; 0–12 |
| **Outgoing levels** | Follow each recorded relationship toward its target, beginning at the starting objects. | Default 1; 0–12 |
| **Connections to include** | **Query links only** includes relationships followed by the search. **All existing links between result nodes** also includes selected relationship types already recorded between the result nodes. | Query links only |

Each direction starts from the same seed set. Incoming traversal does not subsequently turn outward from each discovered object, and outgoing traversal does not turn inward. For example, with two incoming levels and one outgoing level, a process can show its recorded predecessors and immediate successor without expanding into every other process served by a discovered predecessor.

A depth of zero adds no context in that direction. Two zero depths produce the query's seed objects; **All existing links between result nodes** can still show recorded links between those seeds. Cycles terminate because previously visited nodes do not become a new frontier again.

For this generic query, the selected node and relationship types constrain both the search and its output. Removing a relationship type can stop traversal through that kind of link. Removing an intermediate node type can remove paths that would otherwise be available. These semantics are declared in the separate
[`expand-neighborhood.ts`](../src/diagrams/view-prefill/generic/expand-neighborhood.ts) descriptor and executed by the shared
[`generic/query.ts`](../src/diagrams/view-prefill/generic/query.ts) program.

## Connect selected objects

**Connect selected objects** (`any.connect-selected`) looks for recorded paths between its **Objects to connect**. It treats a relationship as traversable in either direction for connectivity, while preserving the relationship's stored source, target, type, and arrow in the result. This is often called *weak connectivity* in a directed graph.

The algorithm is deterministic:

1. Sort the seed IDs and begin with the first seed as the connected group.
2. Search outward from all nodes already in that group using breadth-first traversal of the selected compatible relationships.
3. Find the nearest remaining seed or seeds. When several seeds occur at the nearest distance, include their deterministically chosen paths together.
4. Add those existing path nodes and relationships to the connected group and repeat until every query seed belongs to it.

Stable node IDs, sorted relationship IDs, and a fixed traversal order settle ties. Each search chooses shortest paths from the current connected group. The complete result is not promised to be a globally smallest connecting subgraph. A connecting path also does not establish causality, ownership, requirement coverage, implementation, or test success; those meanings depend on the actual relationship types along it.

**Maximum path length per connection** defaults to 6 and accepts 1–12 relationships. The bound applies to each search from the growing connected group. For example, three selected objects can be connected by two successive two-link paths even when the path between the first and last objects contains four links. A single query seed is already connected and requires no connecting edge.

**Query links only** returns the chosen connecting paths. **All existing links between result nodes** additionally shows selected existing relationships among those nodes. Neither choice creates a shortcut between disconnected objects.

The descriptor is
[`connect-selected.ts`](../src/diagrams/view-prefill/generic/connect-selected.ts).

### Understand a search that stops

| Result or diagnostic | What it establishes | Useful next step |
| --- | --- | --- |
| Successful preview | All query seeds are connected by the returned existing paths under the chosen type restrictions. | Inspect the path's actual meanings and create the view if it answers the intended question. |
| `PREFILL_DISCONNECTED` | The available search was exhausted without connecting every seed in the loaded graph using the selected types. The message lists unconnected seed IDs. | Check the selected types, choose a different compatible scope, or use a smaller selection. A missing path in this loaded graph is not evidence about unrecorded external relationships. |
| `PREFILL_PATH_DEPTH` | The configured depth was reached while further unexplored neighbors remained. Global disconnection has not been established. | Raise the path-length bound within its allowed range, add an appropriate intermediate seed, or choose a narrower question. |
| `PREFILL_SEARCH_LIMIT` | Repeated path searches exceeded the fixed work budget before completing the result. | Choose fewer seeds or restrict the node and relationship types being searched. |
| Output/traversal limit error | The complete query or its search would exceed a declared bound. | Narrow the query or raise an editable output bound where the dialog permits it, then preview again. |

In **Generate view from selection**, the connecting guarantee covers **every originally selected object**, together with any additional **Objects to connect**. Required original seeds cannot be removed by editing or by reusing another query. The UI also checks result coverage before creation; an original object missing from the query result blocks creation. Specialized templates may add context around only one chosen anchor while other original objects stay manual. Outside this selection-generated workflow, the ordinary prefill dialog still lets you choose the generic query's seed set freely.

### Current bounds

Both generic queries share the existing prefill limits:

| Bound | Current value |
| --- | --- |
| Query seed objects | 1–500 distinct existing objects |
| **Maximum nodes** in the result | Default 100; editable from 1 to 500 |
| **Maximum relationships** in the result | Default 200; editable from 0 to 1,000 |
| Traversal/search nodes | Fixed maximum 2,000 distinct inspected nodes |
| Traversal/search relationships | Fixed maximum 5,000 distinct inspected relationships |
| Repeated connection-search work | Fixed maximum 100,000 link inspections across searches |

The shared query runtime also enforces its normal input, memory, and execution-time limits. A bound is checked before an applicable result is returned. The UI never presents an incomplete path search as a successfully connected view.

## Useful starting scenarios

### Review Structree requirements that have no recorded scenario commitment

Select a native Structree **project**, choose **Requirements coverage**, and choose **Requirements traceability and recorded-link gaps**. The selected project fills **Project or requirements record**. Set **Question** to **No recorded scenario commitment**.

The query selects the project's PRR records with no incoming recorded `scenario.commitment.requirements` link. **Include child requirements records** controls the bounded PRR hierarchy. Optional prerequisite and supersession history are context, so they can include PRRs that do not themselves match the missing-link predicate. The project also remains as context when the gap set is empty.

Gap checks inspect the complete loaded model before display filters. Hiding scenarios from the output does not turn an existing scenario commitment into a gap. Relevant partial source records or unavailable relationship vocabulary stop the check rather than manufacturing an answer.

A PRR is a whole requirements record. This view does not treat identifiers inside its Markdown body as independent graph nodes or classify a missing link as an implementation failure. If a specific PRR was an original manual seed, it remains visible even when it does not match the gap question; preview match counts and manual/context members must be read separately. See the
[`requirements-coverage.ts`](../src/diagrams/view-prefill/structree/requirements-coverage.ts) descriptor and the broader
[Structree typed-view guide](structree-typed-views.md).

### Prepare a Structree scenario for a verification discussion

Select a native **scenario**, choose **Scenarios and verification**, and choose **Scenario criteria and verification records**. The scenario is bound automatically when it is the only compatible selected anchor. Leave **Question** at **Show criteria and verification records** to follow its criteria and the recorded acceptance-test, scenario-test, and unit-test links.

For a narrower review, choose **Criteria with no acceptance-test record**. This checks for the absence of an incoming `acceptance_test.commitsTo` link to each criterion. The scenario remains context, including when no criteria match. **Include directly tested implementation** and **Include related experiments and runs** add the explicitly recorded context described by their controls.

Selecting two scenarios keeps both as manual members, but the specialized template's single **Scenario** anchor remains an explicit choice. To inspect their shared recorded neighborhood together, use **Expand neighborhood**. To find how they are connected, use **Connect selected objects**, then inspect whether the path consists of scenario dependencies, shared project ownership, or another relationship. Generic reachability alone is not verification coverage. The exact specialized paths are in
[`scenario-verification.ts`](../src/diagrams/view-prefill/structree/scenario-verification.ts).

### Explain the process context around an ArchiMate event

Select an existing event and choose **Event and process context**, then **Process chain from an event**. The event fills **Starting event or process**. The template follows outgoing Triggering relationships within **Traversal depth** and can add recorded performers/roles, accessed information, realized services, and supporting services. **Follow flow relationships too** is an explicit optional expansion.

The dedicated process template keeps its chain and surrounding context separate, so a shared performer or service does not become an unrestricted frontier into other processes. Use **Expand neighborhood** when independent incoming and outgoing distances are the actual question. See
[`event-process.ts`](../src/diagrams/view-prefill/archimate/event-process.ts).

### Review application support or explain a recorded cross-layer connection

Select a process or function, choose **Application usage**, and choose **Application support for a business process**. It follows the recorded serving service, realizing behavior, assigned role, and application component chain. The template offers accessed information and application interfaces as optional context. It does not infer a direct component-to-function assignment or expand every other consumer of a shared service.

For a selected process and application component together, choose a compatible destination that admits both and use **Connect selected objects** to inspect their existing connection. Restrict relationship types when a particular meaning matters: a path through an unrelated association or shared annotation answers a different question from a service/realization/assignment chain. To begin at a service instead, use **Service realization** with **Service realization and consumers**. These templates are defined in
[`application-usage.ts`](../src/diagrams/view-prefill/archimate/application-usage.ts) and
[`service-realization.ts`](../src/diagrams/view-prefill/archimate/service-realization.ts).

## Reuse and subsequent model changes

Enable **Keep this query for future updates** to save its executable source and structured recipe metadata. A new query-backed view uses **Review updates**: later matches are proposed before membership changes are applied. Original selected objects remain independent manual members, even when they also match the source. The standard reconciliation workflow manages source membership, durable exclusions, placement reuse, and reviewed updates; see
[model evolution and view reconciliation](model-evolution-and-view-reconciliation.md).

**Reuse last settings** restores recent settings for the current model and view type from this browser. Local history is bounded; an unusually large draft can be omitted with an explanatory hint. **Reuse a saved query…** restores the structured settings attached to a compatible saved source. In this workflow, either reuse action unions a generic query's saved seed IDs with every originally selected object; current originals remain required, and added seeds remain editable. A saved source is the durable way to reuse a larger query or revisit it after reopening the model. Restored values still require a fresh preview against the current model.

The stored recipe includes its ID, version, parameters, selected node/relationship type IDs, and a digest of the executable query. Multi-object seeds are stored as an array of canonical IDs. During a reviewed object merge, an attached supported recipe remaps scalar anchors and every seed-array entry to the surviving IDs, removes duplicates, recompiles the query, and updates the digest. A connection query with two seeds that become one survivor consequently becomes a one-seed query. Existing manual/source contributions are repaired independently; historical snapshots remain unchanged.

Edited opaque jq, a detached recipe digest, or an unavailable recipe version requires an explicit merge decision: replace the expression, retain it unchanged, or materialize that source's current membership. The merge does not perform blind text substitution inside arbitrary queries. The implementation is in
[`object-merge/sources.ts`](../src/diagrams/object-merge/sources.ts).

## Descriptor architecture

Each query owns a separate TypeScript descriptor, and the UI is generated from that descriptor's parameter schema. New query-specific forms do not need a parallel hand-maintained dialog implementation.

| Module | Responsibility |
| --- | --- |
| [`generic/expand-neighborhood.ts`](../src/diagrams/view-prefill/generic/expand-neighborhood.ts) | Neighborhood labels, seed parameter, incoming/outgoing depths, defaults, and limits. |
| [`generic/connect-selected.ts`](../src/diagrams/view-prefill/generic/connect-selected.ts) | Connection labels, seed parameter, path bound, defaults, and limits. |
| [`generic/query.ts`](../src/diagrams/view-prefill/generic/query.ts) | Inspectable bounded jq traversal and deterministic path search, with explicit failure diagnostics. |
| [`contracts.ts`](../src/diagrams/view-prefill/contracts.ts) | Boolean, enum, integer, single-node, and multi-node parameter types. |
| [`selection.ts`](../src/diagrams/view-prefill/selection.ts) | Destination compatibility, selected-anchor binding, and typed decoding of connection failures. |
| [`engine.ts`](../src/diagrams/view-prefill/engine.ts) | Existing-object validation, type/origin resolution, parameter normalization, and executable request compilation. |
| [`catalog.ts`](../src/diagrams/view-prefill/catalog.ts) | Registration of the generic and subsystem-specific descriptors. |
| [`view-prefill-ui.ts`](../src/diagrams/client/view-prefill-ui.ts) | Generated controls, parameter/query display, preview, reuse, and reviewed creation integration. |

The generic queries inspect the whole loaded model as input while limiting search and output to the selected compatible types. Saved sources retain that input scope. Specialized templates keep their own declared traversal rules and coverage semantics; a generic connection search does not replace an exact recorded-link question.

Real jq and helper regressions cover directed neighborhood levels, cycles, deterministic reverse-arrow paths, successive connections, disconnected/depth diagnostics, type exclusions, strict limits, saved-source replay, and seed-array remapping in
[`selection-view-prefill.test.ts`](../src/diagrams/__tests__/selection-view-prefill.test.ts). Merge and all-view preservation regressions are in
[`object-merge-core.test.ts`](../src/diagrams/__tests__/object-merge-core.test.ts).
