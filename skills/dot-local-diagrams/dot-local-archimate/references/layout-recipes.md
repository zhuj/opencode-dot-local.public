# ArchiMate layout in dot-local

Use this adapter after defining the view's question and checking its language
edition. The typed recipes describe repository behavior inspected on **2026-12-05**;
discover the connected host's schema before using an option. A typed layout is
a presentation convention over the visible occurrence graph, not a normative
ArchiMate viewpoint or relationship validator.

For the placement contract and rendered acceptance (including when a caller links
this recipe directly):
Load skill `dot-local:archimate-diagram-layout`, then read `references/geometry-workflow.md` from its returned base.
If unavailable, stop placement, route repair, and visual acceptance. Schema and
capability inspection can continue without preparing geometry edits.

## Contents

- [Discover the actual controls](#discover-the-actual-controls)
- [Implementation views with explicit positions](#implementation-views-with-explicit-positions)
- [Choose an available typed layout](#choose-an-available-typed-layout)
- [Process, information, and component example](#process-information-and-component-example)
- [Handle layout exceptions](#handle-layout-exceptions)
- [Preview, apply, and inspect](#preview-apply-and-inspect)
- [Implementation evidence](#implementation-evidence)

## Discover the actual controls

1. Read the model and full intended saved view at one revision/checksum. Resolve
   the composed profile and view type through the returned `systemId`,
   `localTypeId`, and exact IDs. Keep semantic IDs separate from occurrence IDs.
2. Call `diagram_get_operation_schema({"sections":["layout"]})`. Inspect
   `typedLayouts`, `typedLayoutOptionsSchema`, and the action/other algorithm
   schemas. Match a typed layout's `systemId` and `viewTypes` to the current view.
   The global catalog does not mean every listed layout is valid for every view.
3. Use `diagram_plan_layout` with `options.algorithm:"typed"` and a compatible
   `options.layoutId` when the recipe matters. `preset:"hierarchy"` selects a
   saved compatible recipe, or the only compatible recipe; ambiguous view types
   can fall back to the general planner. An explicit recipe avoids that ambiguity.
4. Use occurrence IDs in `nodeIds` for a selected scope. Omission means the whole
   view, including content outside a temporary browser filter. `rootIds`, where
   supported, chooses presentation roots; it does not restrict scope.

Typed layouts require an ordinary compatible view; `@all` and the `general`
view type do not supply a typed viewpoint. Do not change a model's profile pin
or silently change its view type to make a recipe available. Create a suitable
saved view using existing semantic objects when that is part of the task, or
use supported occurrence geometry operations for the current view.

Arbitrary ELK/Graphviz options and conceptual `row`, `rank`, or `column` fields
are not `diagram_plan_layout` options. The internal typed arrangement computes
cells; clients use only the advertised schema. `direction` rotates/reflects
presentation; `relationDirection` is presentation ordering and never rewrites
stored endpoints. Keep the recipe's natural direction unless another reading
order is wanted.

## Implementation views with explicit positions

For `event-service-data-access`, use columns for achieved event, mutating
service, information and reading service. They represent roles, not sequence.
`component-service-data`, `command-query-separation`, `service-realization` and
`storage-ownership` are also design names, not `layoutId` values. Use a typed
recipe only when it actually fits the question. Otherwise size and place the
occurrences explicitly, then route at those positions. Include the caption
choice in the initial view batch when supported, not in the routing options.
For operation shapes, see “Example: show existing objects in a view”:
Load skill `dot-local:dot-local-diagrams`, then read `references/recipes.md` from its returned base.

## Choose an available typed layout

These are catalog IDs, not qualified entity types. Check the live catalog for
the exact recipe version and compatible view types; the inspected recipes are
version 2.

| Concern | Layout ID; natural direction | Placement and important limit |
|---|---|---|
| Process/event sequence with performers and data | `archimate.process-spine`; `right` | Rank explicit **Triggering** between visible behaviors. Put active performers/roles above, accessed information and services below. Flow and Association do not establish process order. |
| Domain allocation and service realization | `archimate.realization-layers`; `down` | Use business/application/technology rows and structure/role/behavior/service/information columns. Common behavior without one visible allocation remains in a shared band; position is not a new allocation assertion. |
| Application providers and consumers | `archimate.application-cooperation`; `right` | Follow visible allocation, realization, Serving and behavioral Flow/Triggering. Put accessed information near its recorded neighbors. Cyclic cooperation remains a peer group with authored directions. |
| Logical application to implementation/runtime | `archimate.deployment`; `down` | Separate application/data, artifact, system software, device, node/facility, and network context. Preserve explicit same-type decomposition; bands do not infer deployment relations. |
| Capability structure and realization | `archimate.capability-map`; `down` | Keep explicit capability/value-stream/course-of-action decomposition, strategic context, resources, behavior and performers distinct. Do not turn a capability map into process time order. |
| Organization and responsibility | `archimate.organization`; `down` | Follow explicit decomposition, role allocation and supported behavior; keep independent structures separate. Association does not imply ownership. |
| Stakeholders, drivers, results and requirements | `archimate.motivation`; `down` | Separate motivation categories and explicit same-type decomposition. Influence does not become causal execution order. |
| Work packages, deliverables and transitions | `archimate.implementation`; `right` | Rank explicit Triggering and attach recorded realization/assignment context. Names and positions do not create dates or transitions. |

For a mixed process/support view, do not substitute generic `preset:"flow"`
just to obtain left-to-right placement: that action promotes non-annotation
relationship types into presentation hierarchy and can make Access, Serving,
or Assignment look like process sequence. Select a typed spine or define
explicit occurrence positions instead. Preserve the user's chosen general
algorithm when that choice is deliberate, and explain its presentation limits.

## Process, information, and component example

Suppose the saved view already includes Receive order, Check order, and Fulfil
order; their supported Triggering sequence; the application components/roles
performing the work; accessed data; and supporting services. Use this sequence:

1. Verify the existing relationships and include only the information needed to
   explain this process. Use the mounted vocabulary, not guessed v3.2 names in
   the local v4 profile. Missing performers/data remain missing evidence.
2. Select `archimate.process-spine` for sequence-first reading. Its stock
   arrangement places performers above the process and information below it.
   If the required contract is process on top, data in the middle, components
   below, use schema-discovered occurrence geometry operations for those rows,
   then route-only. This exact custom row order is not a typed-layout parameter.
3. Plan a compatible stock view with the following argument shape. Substitute
   actual model/view IDs; the names here are illustrative.

```json
{
  "modelId": "architecture",
  "viewId": "order-support",
  "options": {
    "algorithm": "typed",
    "layoutId": "archimate.process-spine",
    "direction": "right",
    "spacing": 72,
    "respectPins": true,
    "preserveManualRoutes": true,
    "routingStrategy": "balanced"
  }
}
```

`spacing:72` is a starting canvas setting, not a readability guarantee or
language rule. Balanced routing runs after placement and uses perpendicular
connections without shared segments. Its constraints may prevent the requested
arrangement; inspect the result instead of claiming it succeeded.

For an information-transfer question without a Triggering spine, select an
appropriate cooperation view or an explicitly ordered transfer layout. Do not
add Triggering solely to force ranks. If two processes share a data object,
keep one semantic object; reuse view occurrences only through supported
operations and make repeated identity visible. A repeated box is not a new
data copy, owner, service instance, or inferred dependency.

## Handle layout exceptions

- **Cycles and missing order:** process cycles share a rank and generate a
  warning; multiple unconnected behaviors remain parallel. Review the cycle or
  draw a feedback corridor manually. Do not reverse/delete a relation or impose
  a sequence from labels to improve the picture.
- **Common v4 behavior:** allocation rows use visible recorded assignments and
  realizations. Hidden or multiple allocations can leave an occurrence in the
  shared band. Expand relevant evidence or retain the uncertainty; never assign
  a domain from color, proximity, or a familiar behavior name.
- **Pins, manual routes and groups:** explicitly use `respectPins:true` when
  pins matter; the typed schema defaults it to false. Preserve protected manual
  routes and use `preserveGroups:true` when existing enclosing frames must stay
  fixed. A no-fit warning requires a bounded repair or a different view, not a
  silent relaxation of the user's constraints.
- **Two independent axes:** process rank across the page and context category
  down the page form a matrix. `layerWrapping`/`maxLayerSpan` only affect eligible
  bands; they do not fold a semantic matrix into arbitrary rows. Split the view
  or adjust supported geometry when a matrix becomes too wide.
- **Dense relations:** prefer a focused service/consumer slice or access matrix
  over repeatedly widening a many-to-many graph. Shared near-node routes, where
  explicitly selected, are geometry and do not create a semantic junction.
- **Labels:** preserve meaningful custom text. When notation conveys type,
  prefer the generic label-only view recipe over filling blank captions. Keep
  text clear of arrowheads, bends, ports and unrelated lines.
- **Fixed positions:** use `preset:"route"` for connection-only repair after
  deliberate manual placement. Keep node position, dimensions, model endpoints,
  membership, and other views intact. Do not describe rerouting as rearrangement.

For exact group and routing policies:
Load skill `dot-local:dot-local-diagrams`, then read `references/recipes.md` from its returned base.

## Preview, apply, and inspect

A layout plan is not a prepared change. Review its operations, warnings and
geometry diagnostics against the original guard. For persistence and recovery:
Load skill `dot-local:dot-local-diagrams`, then read `references/changes.md` from its returned base.

Verify that a layout-only batch preserves semantic object IDs/types, relation
IDs/endpoints/properties, and view membership. Check the affected saved view,
run `diagram_validate_model`, and render through the supported SVG export when
available. Inspect readability at the intended size, custom captions, connection
direction, same-object aliases, and nesting. Tool validation and a clean render
do not establish full ArchiMate conformance or architecture correctness.

If balanced routing discards the proposed arrangement and retries at the original
positions, describe the returned route repair accurately. Report unresolved edge
IDs, retained geometry, and incomplete scope. The typed planner's bounded search
can return its best verified checkpoint or no improvement; neither result proves
global optimality. A transient working preview and a saved view are different
verification targets.

## Implementation evidence

The following are repository primary sources at the inspected commit. Refresh
them when adapting this guide to a different build; the connected schema wins.

- [MCP discovery and planning](https://github.com/zhuj/opencode-dot-local/blob/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/mcp-changes.ts).
- [Accepted layout options and defaults](https://github.com/zhuj/opencode-dot-local/blob/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/layout-planning.ts) and [action selection](https://github.com/zhuj/opencode-dot-local/blob/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/layout-actions.ts).
- [Typed-view compatibility](https://github.com/zhuj/opencode-dot-local/blob/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/typed-layout/availability.ts) and [ArchiMate recipes](https://github.com/zhuj/opencode-dot-local/tree/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/packs/archimate/layouts).
- [Visible allocation and shared layout helpers](https://github.com/zhuj/opencode-dot-local/blob/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/packs/archimate/layouts/shared.ts), [routing constraints](https://github.com/zhuj/opencode-dot-local/blob/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/layout-routing-strategy.ts), and [caption interpretation](https://github.com/zhuj/opencode-dot-local/blob/96a06576c5a7f56d13f40e4ed42cb7e3caf565a4/src/diagrams/projections.ts).
