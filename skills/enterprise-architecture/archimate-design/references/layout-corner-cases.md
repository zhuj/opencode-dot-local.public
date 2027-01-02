# ArchiMate layout corner cases

Use this guide when a layout symptom calls for a **design** decision, not just
a new route. Start with the [view brief](layout-workflow.md). Prefer a change to
projection over a change to the semantic model.

## Decide when composition must change

| Symptom | Design decision |
|---|---|
| A sparse view remains confusing | Revisit the question, axis meanings and narrative relationships before optimizing space. |
| Dense shared access dominates the story | Use a [scoped matrix and focused views](advanced-layout-scenarios.md#2-turn-shared-dependencies-into-a-matrix-and-detail-views) when coverage matters, rather than hiding in-scope claims. |
| Same-name boxes may be one service or several deployed instances | Resolve identity from meaning and evidence before permitting repeated view occurrences. A different representation, deployed instance, or proposed replacement may have a different ID. |
| Nesting can be read as more than one relationship | Decide whether it represents an actual relation, a view-only group, or an explicitly labeled custom convention. Keep the important relationship explicit if interpretation remains ambiguous. |
| Feedback and parallel paths imply execution guarantees | Keep the known participation claims and [name missing guarantees](advanced-layout-scenarios.md#3-separate-parallel-participation-from-execution-guarantees). A Junction is semantic; verify edition and endpoints before proposing one. |
| Mixed states or granularity obscure the claim | Use a [state comparison](advanced-layout-scenarios.md#5-compare-states-without-manufacturing-continuity) or overview/detail pair. Label any transition assertion and explain refinement. |
| A 3.2 example is requested in v4 | Check the language mapping and relationship rules separately. Do not relabel a fixture or replace unknown edges with Association. |

Treat matrix cells with no modeled assertion differently from unknown or
excluded evidence. Check view scope and semantics before signing off on a new
composition, and keep stakeholder acceptance separate from render checks.

## Route geometry repairs

For concrete collision, branch, port, nesting, repeated occurrence or pin repairs:
Load skill `dot-local:archimate-diagram-layout`, then read `references/layout-repairs.md` from its returned base.
If unavailable, report the blocked repair and continue the supported design
review. For an unchanged example inventory and its image variants, see the
[layered example](layered-layout-example.md) and [source register](layout-sources.md).
