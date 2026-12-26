# SAFe editor review

The editor supports all eleven SAFe record types in the source-backed workspace
alongside projects, features and work items. In the Library, choose **Subsystem
→ SAFe** to narrow the list and graph overview. Planning records use the existing
source inspector; dated observations are appended from an objective's history.

## Implemented in the workspace

Choose **PI planning** in **Workspace view**, or open a Planning Interval and
choose **Open PI planning**. The matrix uses ART team lanes and dated iteration
columns. **Unassigned** and **Unscheduled** retain cards without those declared
placements. Cards link to both canonical work and its assignment. Switching the
PI changes assignments, objectives and risks even when the ART and teams recur.

| Review task | Implemented behavior |
| --- | --- |
| Review a larger PI | **Team**, **Iteration**, and **Work status** filter assignments before paging. Counts distinguish matches from all observed assignments. Objectives and ROAM risks stay PI-wide and have their own pages. Changing filters or the PI clears obsolete results. |
| Follow cross-team or cross-PI prerequisites | Dependencies include incoming and outgoing declarations involving the filtered work. **Source** and **Target** retain canonical title, status and typed ID, plus observed assignment/PI/team/iteration links. Placement state distinguishes observed, absent in a complete read, and unknown in incomplete discovery. |
| Record a measured outcome | **Observations → Add observation** captures a finite value, timezone-bearing timestamp, author and typed evidence citation. It can link existing follow-up work. The source writer records the reviewed target and checksum in a separate immutable entry. History pages preserve earlier readings and show current and legacy values separately. |
| Recover from a failed save | Validation keeps an editable draft. Checksum conflicts request a current source review. An uncertain save retains its original request and offers an idempotent retry. Entry drafts use navigation/unload guards; a pending save cannot be abandoned by opening another record. |
| Create planning records | Date inputs, structured metric/assessment/estimate/WSJF controls and conditional guidance keep common edits in the form. Identity suggestions fill empty ID/name fields; collision checks inspect the selected source type. |
| Assign canonical work | A single chooser selects a feature or work item. Switching target type clears the previous draft link. Related records display titles and typed IDs, retaining unresolved state when necessary. |
| Browse at narrow widths | The board confines matrix scrolling to its own region. Read-only status remains visible. Inspector tabs, links and paging controls support keyboard use. **Browse outline** supplies readable names at low graph zoom. |

Each board or history request reads a bounded, non-transactional source
observation. The interface shows freshness, partial coverage and omitted counts;
it does not treat an incomplete read as proof that an endpoint or placement is
missing. **Diagnostics** opens affected sources and fields where available.
Plan edits use the source inspector's checksum checks. Observation appends use
the reviewed objective checksum and preserve its bytes.

The reusable browser receives generic board and history descriptors. SAFe types,
rules, field meanings and validation remain in the application adapter. An
unrelated host can supply its own history schema and canonical references.

## Browser automation and verification

The **Editor browser smoke** GitHub Actions workflow installs the locked
Playwright Chromium build and runs the same disposable-source flow used locally.
It includes three board filters, objectives and risks beyond the first 24
entries, consecutive PIs, cross-PI dependencies, two dated observations including
zero, typed evidence, follow-up links, target preservation, and read-only browsing
at 320 px. Opt-in artifacts include screenshots, trace, logs and versioned results.

```sh
bun test --timeout 60000 src/editor src/lib/editor src/subsystems/safe \
  src/lib/__tests__/library-boundary.test.ts
DOT_LOCAL_BROWSER_EXECUTABLE=/path/to/chromium \
  DOT_LOCAL_BROWSER_ARTIFACTS=test-results/editor-smoke bun run smoke:editor
```

Unit and integration checks additionally cover bounded/incomplete discovery,
custom registry isolation, independent paging, cancellation, stale view recovery,
same-origin HTTP guards, read-only append rejection, exact request retries,
concurrent observations and append-only enforcement across application writers.
The browser check uses the actual application schema: its timestamp and evidence
path controls accept plain text without JSON quoting. See the
[verification record](visual-editor.md#pi-expansion-and-observation-history-verification--2026-11-25)
for executed results and environment limits.

Visual inspection of the passing desktop and 320 px screenshots confirmed that
the dependency endpoint panels remain readable, history measurements and their
reviewed targets remain distinct, and the page itself does not overflow. At
320 px, the Source tab extends into the locally scrolling tab strip, and the
full objective checksum occupies several lines. Clearer tab overflow cues and
a compact revision disclosure/copy control would improve this dense view.

## Remaining improvements

| Priority | Opportunity | Acceptance check |
| --- | --- | --- |
| 1 | Preserve a drafted observation while explicitly reloading a changed objective target. | Show the old and current reviewed targets, require a deliberate choice, and issue a new request ID only after the user accepts the new baseline. |
| 2 | Expand typed graph relationships directly from Outline. | Select relation kinds with the keyboard, retain selection when returning to the canvas, and verify at 320 px and low fitted zoom. |
| 3 | Summarize outcome history for Sense and Respond reviews. | Compare readings against their own target revisions, show missing evidence and units, and link proposed adjustments to canonical follow-up work without inferring business value from task completion. |
| 4 | Offer saved board views and clearer dense-plan scanning. | Restore a named filter selection, keep current PI identity obvious, and preserve keyboard focus and source coverage while paging. |

Capacity/utilization views need authored capacity and comparable estimate scales
before presenting numbers. External tracker imports need stable external IDs,
field ownership, provenance and conflict handling. These are extensions to the
implemented local planning and measurement flow.
