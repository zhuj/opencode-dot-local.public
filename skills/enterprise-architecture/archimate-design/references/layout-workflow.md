# Design and lay out an ArchiMate view

Define the view before placing boxes. This is advisory design guidance; the
language edition and the approved semantic model govern what can appear.

## Choose the question and axes

1. Write one reader question and completion condition. Choose the intended
   viewport or export size. Use evidence to distinguish current from proposed
   architecture; do not let a tidy diagram disguise unknowns.
2. Select the smallest useful model subset. Include the relevant relationships,
   not every reachable node. Record important omissions and link a detail view.
3. Choose a recipe from [layout patterns](layout-patterns.md). Decide whether the
   story is progression, support, decomposition, information, or comparison.
4. State what horizontal and vertical position mean. If position has no domain
   meaning, say that it serves readability only.

| Phrase in the request | Resolve into a drawing decision |
|---|---|
| “Layered, left to right” | Usually x = progression, y = support/information bands; confirm from the question |
| “Process, data, component from left to right” | May mean x = those three categories, with related items aligned by row; no implied temporal sequence |
| “Application landscape” | Choose domain/ownership groups or integration neighborhoods, not an invented total order |
| “Show dependencies” | Name the relationship kinds and traversal direction; do not treat every edge as sequence |
| “Make it cleaner” | Preserve meaning and existing anchors; diagnose collisions and ambiguity before moving everything |

Prefer an explicit reasonable assumption over stopping for a trivial choice.
Ask only if the interpretation changes the model or the decision being answered.

For 3.x, business/application/technology bands are a familiar convention. A
layered viewpoint need not have a fixed number or order of bands; the older
[Visual Paradigm guide](https://s.visual-paradigm.com/support/documents/vpuserguide/4455/4456/86488_layeredviewp.html)
explicitly describes its example as non-prescriptive. For v4, distinguish
geometric bands from the language's domains and common behavior vocabulary;
see [the version explanation](https://bizzdesign.com/blog/archimate-4-changes).
Never relabel a 3.2 template as v4 without mapping and validation.

## Brief the layout

Use the [layout brief](../assets/layout-brief.md) for substantial work. Provide
selected model IDs and occurrence mappings, narrative relationship IDs,
meaningful labels, where omitted context is found, the target size and any
geometry constraints. Say what the reader must be able to trace. In a repair,
establish whether the question or selected subset needs to change before asking
for a new layout. Authorize semantic repair separately.

For placement, routing, protected geometry or rendered verification:
Load skill `dot-local:archimate-diagram-layout`, then read `references/geometry-workflow.md` from its returned base.
If unavailable, deliver the composition and brief, but stop the affected layout
or visual verification. See [layout sources](layout-sources.md) for the version
and authority of examples.
