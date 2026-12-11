# Planning scopes and Gantt views

Planning adds scopes, phases, milestones and synchronization points to the same
graph used by the rest of Model Studio. It reuses Progress-owned `task_queue`
and queued `work_item` sources; it does not copy tasks or create a second task store.
See [subsystem objects and relationships](../domain-objects.md) for source
visibility, Structree attachment, and project-wide sharing.

[MCP and HTTP](mcp.md) · [JSON/YAML interchange](export.md) ·
[Design decisions and references](design.md) ·
[Performance measurements](performance.md) · [Verification](verification.md)

## Open a plan

Open a filesystem storage containing a project and an active task queue. Create
a saved view and choose **Planning Gantt** as its view type. The **Planning**
palette is also available when starting a model. Existing models compose this
notation with their other systems.

Use **+ Scope** for a named planning population, then add **Phase**, **Milestone**
or **Sync point** objects. **Add existing task** attaches a canonical queued task
to the selected scope or phase. Its picker also offers **Create task in Sources**:
choose an existing task queue, enter the title and outcome, and optionally add an
owner and definition-of-done criteria. This calls the existing task creation
contract. The source task commits first; grouping in the plan is a separate
guarded change. If grouping fails, the task still exists and can be added through
the picker without creating it again.

Progress owns queues and task lifecycle. Native task details open the source
editor. Use `tasks_update`, `tasks_transition`, `tasks_checklist` and the existing
task readiness/evidence tools for normal workflow operations. Changing a Gantt
date does not transition a task.

In filesystem storages, scopes, phases, milestones and synchronization points
can be created in Gantt or Sources as native Progress records (`planning_scope`,
`planning_phase`, `planning_milestone`, `planning_sync_point`). The diagram owns
grouping, schedules, view placement and `relates`. Progress owns typed dependencies
on the successor and readiness inputs and decisions on the synchronization point.
Native source creation cannot be undone from the canvas: remove the placement
there, or edit or delete the record in Sources. Legacy diagram objects remain
in place until explicitly converted.

The scope selector chooses the visible plan. A task can occur in several scopes,
but has one planned date window within the shared project source domain. Changing
that window from any scope updates every project model presentation of that same
task. An explicitly isolated storage retains its own planning domain. A phase has one planning parent;
within a scope, each object has one grouping path.

## Read and edit the timeline

The left columns retain the item name, task owner/status and start/finish dates.
The timeline shows task bars, derived scope/phase summaries, milestone diamonds,
and synchronization markers. Unscheduled items stay visible with blank dates.
**Days**, **Weeks** and **Fit schedule** control the calendar scale. **List** is
available on narrow screens or when dates are easier to edit in rows. The
**Sort** control (with its ascending/descending toggle) reorders sibling rows
by name, start date, deadline, or status within their parent group; undated
rows stay last. The default order is by deadline, then start date, then title.
Sorting is view-only and never changes authored row order.

Dates use real `YYYY-MM-DD` calendar dates. A task's start and finish are both
included: 1 December through 3 December spans three calendar days. Milestones
and synchronization points are zero-duration events. A phase's dates are the
minimum start and maximum finish of its dated descendants; its coverage shows
how many descendants remain unscheduled. Summary dates cannot be authored
independently of their children.

Planned start/finish, native `scheduledAt`, actual start/completion and deadlines
have separate meanings. The task source fields remain read-only context in the
planning projection. Story points stay in the estimation subsystem; this release
does not turn SP into hours or calendar days.

| Action | Mouse | Keyboard |
| --- | --- | --- |
| Select a row/cell | Click the item or date cell | Arrow keys; Home/End; Page Up/Page Down |
| Edit dates or planning title | Double-click; **Edit schedule** | Enter or F2 |
| Open full details | Shift+click; task details action | Shift+F2 |
| Expand/collapse a group | Disclosure button | Space in the item column |
| Add an item | Scope/Phase/Milestone/Sync point buttons | Insert opens the add flow |
| Move an item to another group | **Move…** | Select the row, then activate Move |
| Propose a new date window | Drag a task bar or event, then review and Save | Edit the date fields directly |
| Remove a row from this view | **Remove from view** | Delete or Backspace; no confirmation |
| Delete an object everywhere | **Delete everywhere…** | Shift+Delete opens confirmation; source-owned tasks open source-management guidance |
| Remove a grouping membership | **Remove from scope** | Activate the separate, explicitly named scope action |
| Save/cancel an inline edit | Save/Cancel | Enter/Escape in the editor |

The **?** button documents the actual keyboard behavior. Text inputs retain
their own editing keys. The grid uses roving focus, row/column labels, expansion
state and explicit virtual row counts. A bar drag proposes dates in the same
editable overlay; it does not silently commit a new schedule.

## Dependencies and synchronization points

**Dependency…** writes a native dependency on the successor. The projected
arrow points predecessor → successor between native tasks, milestones or
synchronization points. Summary objects cannot be endpoints.
Choose finish-to-start (`FS`), start-to-start (`SS`), finish-to-finish (`FF`) or
start-to-finish (`SF`) and a signed whole number of calendar days as lag. Positive
lag delays the constrained boundary; negative lag permits overlap. Dependency
arrows are shown by default in chart mode; the **Dependencies** toggle in the
footer hides or shows them.

The finish boundary of a task is the day after its inclusive finish date. Thus a
task finishing on 3 December permits an FS successor to start on 4 December with
zero lag. An event's start and finish boundaries are its event date. The view
reports conflicting or unknown date constraints. It retains authored dates for
review; it does not run an automatic scheduling or resource-leveling solver.

Select a synchronization point and open **Prerequisites…** to add distinct task
or milestone inputs. `all`, `any` and `quorum` predicates count required inputs.
Record **accepted** or **rejected** with evidence/a reason, or return an input to
**pending**. The backend pins accepted/rejected decisions to the target’s
current source checksum. A changed target makes the decision **stale**, so it no longer
counts as accepted or rejected until reviewed. Optional inputs are displayed
without contributing to the predicate.

An empty gate, unresolved input or impossible quorum is **indeterminate**.
Readiness is separate from elapsed time, a finished-looking bar and task workflow.
It is planning information, not an authorization to execute or complete a task.
Existing task readiness, claims, verification and transition guards still apply.

## Shared graph and view membership

Planning nodes and relationships appear as ordinary graph objects in **All model**.
A saved **General** view shows the objects included in that view. The Gantt renderer
does not rewrite another view's node geometry or routing.

Gantt respects saved view membership. **Include scope** explicitly includes the
selected scope's current descendants and internal relationships. Collapsing a
phase or applying a presentation filter hides rows without changing rollups,
readiness, canonical membership or downloads. Calculations use the complete
selected scope. The summary identifies items omitted from the saved view.

**Delete**, **Backspace**, and **Remove from view** remove the selected row's
placements only from the current saved view. The canonical object, its grouping
relationships, schedule, source and other views remain unchanged. Removing a
phase row leaves its included task rows visible, including when that phase was
collapsed. Relationship actions follow the same distinction: **Remove from view**
hides that relationship's placements while retaining its graph meaning.
If an enabled view source still matches a removed object or relationship,
refresh can restore its placement. Edit the view's source rules to keep a
matching placement out.

**Shift+Delete** and **Delete everywhere…** require confirmation before removing
an ordinary planning object and its connected relationships from the model and
every view. Deleting a phase preserves its tasks and other child objects, and
their schedules; only their grouping links to the deleted phase are removed.
Deleting a scope also removes schedules owned by that scope, as the confirmation
explains. Child tasks are never silently selected for deletion. Source-owned
tasks retain the source subsystem's lifecycle and relationship guards: the
planning editor explains the restriction and offers **Open task in Sources**
without deleting their diagram data. Text inputs retain their normal Delete and
Backspace behavior; Ctrl/Cmd/Alt-modified deletion and key repeats are ignored.

**Remove from scope** is a separate semantic action that deletes the grouping edge only. It keeps the canonical
task, its native source, schedule and other scope memberships. A schedule's owning
scope may remain after membership removal; that ownership records the single
canonical schedule and is independent of the grouping hierarchy. Native tasks
are edited/deleted through their source owner.

## Export and automation

**JSON ↓** and **YAML ↓** export the full selected scope, including collapsed or
view-hidden descendants. The versioned document includes canonical node/edge IDs,
source identities, typed dependencies, date windows, summary rows, unknown values,
readiness decisions, boundary endpoint records and the model revision/checksum.
External tools can produce XLSX or other planning documents from these records.

The `diagram_planning_*` tools cover task attachment, schedules, grouping,
dependencies, decisions, calculation, validation, export and explicit legacy
diagram conversion. Writes take the original model revision and checksum;
read-only queries and conversion preview do not advance the revision. Discovery
still depends on the tool catalog and host permissions. See [MCP and HTTP](mcp.md).

## Responsiveness

The grid mounts a bounded visible row window with overscan and retains keyed row
elements. Selection and scrolling do not save geometry. Optional relationship
decoration and surrounding editor panels run through the shared idle scheduler,
which cancels/reschedules stale work after activity, diagram changes or navigation.
Canonical edits and their conflict/durability checks remain on the save path.
Unchanged planning title/date forms produce no operation.

This release implements manual calendar-day planning, shared task identity,
dependencies and evidence-bound readiness. The supplied broader design also
describes working calendars, resource pools/capacity, immutable baselines,
Monte Carlo simulation and execution/outcome contracts; those are separate future
features. The view does not claim resource feasibility or probabilistic completion
confidence.
