# SAFe editor review

## Current workflow

The former HTML PI board and dated-observation panel were retired when GLSP
replaced the earlier editor. In GLSP, use **Sources & index** to inspect
native SAFe projections. The SAFe palette models views and relationships;
it does not create native planning records.

Use `safe_pi_board` for native PI planning data, `safe_outcome_history` for
dated readings, and `safe_record_observation` to append a measurement with
the reviewed objective checksum. See the [SAFe tool surface](safe-subsystem.md#tool-surface)
and the [GLSP editor guide](visual-editor.md).

## Historical walkthrough of the retired workspace

The former source-backed workspace showed all eleven SAFe types alongside
projects, features, and work items. Its Library’s **Subsystem → SAFe** filter
narrowed the list and graph overview. The source inspector edited planning
records, and the objective history panel appended dated observations.

The old board opened from **PI planning** in **Workspace view**, or through
**Open PI planning** on a Planning Interval. Its matrix used ART team lanes
and dated iteration columns. **Unassigned** and **Unscheduled** retained cards
without those placements. Cards linked to canonical work and its assignment.
Switching the PI changed assignments, objectives, and risks even when the
ART and teams recurred. The table describes the old interface, not current
GLSP controls.

| Review task | Behavior in the retired editor |
| --- | --- |
| Review a larger PI | **Team**, **Iteration**, and **Work status** filter assignments before paging. Counts distinguish matches from all observed assignments. Objectives and ROAM risks stay PI-wide and have their own pages. Changing filters or the PI clears obsolete results. |
| Follow cross-team or cross-PI prerequisites | Dependencies include incoming and outgoing declarations involving the filtered work. **Source** and **Target** retain canonical title, status and typed ID, plus observed assignment/PI/team/iteration links. Placement state distinguishes observed, absent in a complete read, and unknown in incomplete discovery. |
| Record a measured outcome | **Observations → Add observation** captures a finite value, timezone-bearing timestamp, author and typed evidence citation. It can link existing follow-up work. The source writer records the reviewed target and checksum in a separate immutable entry. History pages preserve earlier readings and show current and legacy values separately. |
| Recover from a failed save | Validation keeps an editable draft. Checksum conflicts request a current source review. An uncertain save retains its original request and offers an idempotent retry. Entry drafts use navigation/unload guards; a pending save cannot be abandoned by opening another record. |
| Create planning records | Date inputs, structured metric/assessment/estimate/WSJF controls and conditional guidance keep common edits in the form. Identity suggestions fill empty ID/name fields; collision checks inspect the selected source type. |
| Assign canonical work | A single chooser selects a feature or work item. Switching target type clears the previous draft link. Related records display titles and typed IDs, retaining unresolved state when necessary. |
| Browse at narrow widths | The board confines matrix scrolling to its own region. Read-only status remains visible. Inspector tabs, links and paging controls support keyboard use. **Browse outline** supplies readable names at low graph zoom. |

Each board or history request read a bounded, non-transactional source
observation. The interface showed freshness, partial coverage, and omitted
counts; an incomplete read was not proof that an endpoint or placement was
missing. **Diagnostics** opened affected sources and fields where available.
Plan edits used the source inspector’s checksum checks. Observation appends
used the reviewed objective checksum and preserved its bytes.

The former reusable browser received generic board and history descriptors.
The application adapter owned SAFe types, rules, field meanings, and
validation. A different host could supply its own history schema and
canonical references.

## Browser automation and verification

The current [GLSP editor smoke workflow](../.github/workflows/editor-smoke.yml)
uses Bun 1.5.0 and runs protocol, contract, and compiled-editor checks. It
does not install Chromium or run the SAFe board flow in a browser. Run the
focused SAFe source, MCP, and projection tests separately with:

```sh
bun test --timeout 60000 src/subsystems/safe src/__tests__/safe-integration.test.ts \
  src/diagrams/__tests__/safe-notation.test.ts \
  src/lib/__tests__/library-boundary.test.ts
```

The current fixtures cover scoped PI reads, incomplete and ambiguous
observations, history paging, concurrent appends, target snapshots, exact
request retries, immutable observations, read-only write rejection, and
custom registry isolation. The notation and library-boundary tests cover
presentation and ownership separation, not the former board or panel.

### Historical browser results (2026-11-25)

The original verification record is in
`1096c6c:docs/visual-editor.md` under “PI expansion and observation history
verification”. The earlier report also described checks for independent
paging, cancellation, stale view recovery, same-origin HTTP guards, and
append-only enforcement across writers.

Earlier disposable-source browser checks covered board filters, objectives and
risks beyond the first 24 entries, consecutive PIs, cross-PI dependencies, and
dated observations (including zero) with evidence and follow-ups. They also
checked target preservation, plain-text timestamp and evidence inputs, and
read-only browsing at 320 px. The local smoke produced screenshots, a trace,
logs, and versioned results. Those checks are historical, not current CI
coverage.

Visual inspection of the earlier desktop and 320 px screenshots confirmed that
the dependency endpoint panels stayed readable, history measurements and their
reviewed targets remained distinct, and the page did not overflow. At 320 px,
the Source tab extended into the locally scrolling tab strip, and the full
objective checksum occupied several lines. The review proposed clearer tab
overflow cues and a compact revision disclosure/copy control.

## Historical improvement proposals

These were proposals from the review of the retired editor, not a current
GLSP roadmap or a claim that any item was implemented.

| Priority | Opportunity | Acceptance check |
| --- | --- | --- |
| 1 | Preserve a drafted observation while explicitly reloading a changed objective target. | Show the old and current reviewed targets, require a deliberate choice, and issue a new request ID only after the user accepts the new baseline. |
| 2 | Expand typed graph relationships directly from Outline. | Select relation kinds with the keyboard, retain selection when returning to the canvas, and verify at 320 px and low fitted zoom. |
| 3 | Summarize outcome history for Sense and Respond reviews. | Compare readings against their own target revisions, show missing evidence and units, and link proposed adjustments to canonical follow-up work without inferring business value from task completion. |
| 4 | Offer saved board views and clearer dense-plan scanning. | Restore a named filter selection, keep current PI identity obvious, and preserve keyboard focus and source coverage while paging. |

Capacity/utilization views need authored capacity and comparable estimate scales
before presenting numbers. External tracker imports need stable external IDs,
field ownership, provenance, and conflict handling. The review identified
these as possible extensions to the planning and measurement flow.
