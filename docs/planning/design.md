# Planning design and references

## Scope of this implementation

The supplied task-management design and its Gantt workbench reference distinguish
task workflow, planned/actual time, readiness and business acceptance. This
implementation adopts those boundaries for a graph-based planning subsystem.
The task-management document's broader resource engine, outcome contracts,
calendars, simulation and baseline mechanisms are not implied by a Gantt bar.

| Decision | Reason and resulting behavior |
| --- | --- |
| Reuse native queued `work_item` | A task's source, queue, lifecycle, evidence and identity stay authoritative in the tasks subsystem. |
| New scope/phase/milestone/syncpoint graph types | Every planning object works in ordinary graph views and generic graph tooling. |
| Explicit native type references in notation composition | Planning edges reference the existing canonical native task type without cloning its definition; partial mounted catalogs do not advertise missing endpoints. |
| Task dates on one `schedules` relationship | A canonical `.planning` relationship holds the shared plan across project model presentations without editing native task timestamps or copying the task. |
| `contains` is independent grouping | Planning scope membership does not change source parent, home project, queue or authority. |
| Inclusive calendar-date task windows | The interface and exports have an explicit unit and endpoint convention. No timezone arithmetic, working-calendar or resource-calendar assumptions are hidden. |
| Derived summaries with coverage | Unknown children remain visible as missing schedule coverage rather than being treated as zero work. |
| Separate predecessor and readiness edges | A temporal constraint and an accepted input answer different questions. Neither silently completes a task. |
| Revision-bound explicit decisions | Accepted/rejected inputs have evidence and an exact target binding; changed input revisions require review. |
| Virtualized treegrid and keyed rows | Large plans keep the DOM bounded, while canonical identity, focus and scroll position survive edits. |
| Idle relationship rendering | Optional decorations can yield, be superseded or be cancelled during activity; authoritative save receipts remain reliable. |
| Drag proposes; explicit Save commits | Keyboard and mouse users share the same date validation, conflict handling and undo path. |

## Interaction references

The grid follows the W3C ARIA Authoring Practices treegrid guidance: one active
cell in the Tab sequence, arrow-key movement, explicit expansion state and
row/column indexing for a partially rendered grid. Text-entry controls retain
their native editing behavior. The help panel documents this editor's bindings
rather than requiring users to infer shortcuts from another product.

- [W3C APG: Treegrid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/treegrid/)
- [W3C APG: Treegrid example](https://www.w3.org/WAI/ARIA/apg/patterns/treegrid/examples/treegrid-1/)
- [W3C APG: Developing a keyboard interface](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/)
- [Microsoft Project: Link tasks in a project](https://support.microsoft.com/en-us/project/link-tasks-in-a-project)
- [Microsoft Project: How Project schedules tasks behind the scenes](https://support.microsoft.com/en-us/project/how-project-schedules-tasks-behind-the-scenes)

The four dependency types use the familiar FS/SS/FF/SF boundary relationships.
This editor explicitly uses whole calendar days and manual authored windows;
Microsoft Project's calendar, scheduling mode and resource algorithms are not
assumed to be present.

## Attachment trace

The implementation used `design.md`, the planning engine/outcome/UX research,
planning review resolutions, the default planning preset, synchronization-point
and schedule examples, and the supplied Gantt workbench image from
`task-management-design-and-references-2026-11-28(1).zip`. The reference guided
the scope selector, sticky item/date columns, timeline, separate status context,
readiness inputs and explicit incomplete-plan feedback. It was not treated as
authorization to duplicate task storage or bypass existing workflow guards.
