# Planning JSON/YAML interchange

Both formats serialize the same `planning.v1` object from a committed model
snapshot. They do not export pixels or depend on the current zoom, fold state,
filter or saved-view membership. Scope selection defines the population; outgoing
and incoming boundary relationships retain endpoint context.

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Literal `planning.v1` |
| `model` | Model ID/name, canonical revision and checksum |
| `scopeId`, `scopes`, `roots` | Export selection and available scope identities |
| `calendar`, `dateConvention` | `calendar-days`, `inclusive` |
| `nodes`, `edges` | Exact canonical planning/task graph objects and relationships, including metadata |
| `rows` | Stable flat row IDs, kind, display parent/depth/order, children, dates, summary flag and coverage |
| `rows[].task` | Native source ID, queue, owner/status, deadline, scheduled/actual timestamps |
| `rows[].scheduleId`, `scheduleScopeId` | Canonical schedule edge and its owning scope |
| `rows[].gate` | Predicate, threshold, accepted/rejected/unknown counts and individual input decisions |
| `links` | Typed semantic links, dependency kind/lag and boundary flag |
| `boundaryNodes` | Canonical endpoint records outside the selected population |
| `summary` | Unique tasks/events, scheduled/unscheduled counts and known date extent |
| `diagnostics`, `valid` | Structural errors and incomplete/conflicting schedule or readiness warnings |
| `semantics` | Explicit task ownership, date, SP and readiness interpretation |

For a spreadsheet, create a row for each selected `rows` entry. Use numeric
`depth` for indentation, IDs for cross-references, and ISO date strings for
date cells. Convert dates without applying a local-time offset. Task duration
is `finishDay - startDay + 1`; event duration is zero. A blank/unknown date stays
blank. Scope/phase rows contain derived summaries and should not be treated as
additional scheduled work.

The export has one canonical node record per task. In a whole-forest export, a
task shared by several scopes has one flat row at its first deterministic
traversal position; all `contains` edges preserve every membership. Export one
scope at a time for a simple tree-shaped workbook, or reconstruct each scope
from the grouping edges when producing several sheets. Do not duplicate native
task identities or add summary rows into work totals.

`precedes` uses start/finish boundaries. Task finish is the day after the inclusive
finish date, while a milestone/syncpoint boundary is its event date. A constraint
requires the successor boundary to be on/after predecessor boundary + signed
calendar-day lag. `requires` readiness decisions retain their pinned target and
evidence in metadata; stale inputs do not count as accepted.

The JSON and YAML examples in [examples/planning](../../examples/planning/) are
generated through the same model and serializer. The generation script creates
an isolated native storage and uses the real tasks subsystem. They are interchange
examples, not a second database or an implied import protocol.

```sh
bun scripts/generate-planning-examples.ts
```
