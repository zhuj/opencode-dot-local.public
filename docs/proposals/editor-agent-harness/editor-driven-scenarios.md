# Editor-driven agent scenarios

Updated 2026-12-03 with the six enhancements originally marked **Next**, following
the prompt-time current view/selection and source-linked diagram attachments.
These scenarios refine the original
[UX scenarios](ux-scenarios.md). The controlling context decision is
[ADR 0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md),
extended by [ADR 0006](../../decisions/0006-explicit-historical-editor-evidence.md).

## Working model

A conversation can span views. Every Send freezes the view and selected
occurrences visible when that action begins. Navigating after Send does not
retarget queued or running work. An explicit excerpt is separate: it keeps the
identities selected at drag start and the saved content captured at drop.

The composer shows the next prompt's context, and each accepted run shows its
submitted context. Session start remains a navigational/history reference.
Clicking a session does not automatically navigate the canvas. Open submitted
view and Open original view are deliberate navigation actions.

The scenarios below describe supported interaction contracts and useful prompt
examples. Agent answer quality and proposed source changes still depend on the
configured runtime, model, tools, skills, and native permission settings.

## 1. Explain the selected part of a diagram

Select an application, its database, and a relationship. Ask:

> Explain what these selected components do together. Call out assumptions and
> any missing information.

The prompt contains the current view and selection at Send, including occurrence
IDs and shared source IDs. The agent can use editor_selection for the precise
focus, editor_context for the captured view, and ordinary MCP reads for more
source detail. No separate file path or object ID copy/paste is required.

The user can immediately select other objects or open another view. The accepted
request still means the original selection. If no objects are selected, the
request uses a bounded whole-view overview and explicitly has an empty selection.

## 2. Review an edge without selecting its endpoints

Select only a connection and ask:

> Does this relationship express the intended dependency? Explain its direction
> and suggest a more precise name if needed.

The excerpt includes both endpoint occurrences, marked as included for the edge.
The original selected edge remains the only explicitly selected occurrence.
The agent can distinguish view occurrence endpoints from semantic source/target
IDs, including when the same object appears more than once.

This is useful for architecture dependency reviews, data flows, responsibility
assignments, and traceability links. It avoids an incomplete attachment showing
an edge with no surrounding objects.

## 3. Carry an excerpt from A into a request about B

Select a subsystem in A and drag Attach selection into the session window.
Open B, select the corresponding area, and ask:

> Compare this current selection with the attached subsystem. Which
> responsibilities overlap, and which dependencies are missing?

The request contains B's prompt-time view/selection plus the frozen A excerpt.
The attachment card has a preview, source revision, Expand preview, and
Open original view. The source action returns to A and restores the selected
occurrences; the preview remains the captured diagram.

The click/keyboard Attach selection action is equivalent to dragging.
Dragging a view from the view tree attaches its bounded whole-view excerpt.
Attachments never recursively pull in every linked view.

## 4. Compare several views before consolidating a model

Attach excerpts from business, application, and technology views, then ask:

> Identify inconsistent names and ownership across these excerpts. Produce a
> proposed change list, grouping changes to shared objects separately from
> presentation-only changes.

Each excerpt carries its own model/view IDs and source-object IDs. Two drawings
of one entity remain one authoritative object; similarly named objects with
different IDs remain distinct. The agent can inspect usage through the existing
source tools before recommending edits.

The initial request supports up to eight captures and a combined size budget.
An oversized selection asks for a smaller excerpt. Preview/content omissions are
visible; the UI does not imply that an abbreviated picture is a complete model.

## 5. Improve a selection and inspect the proposed changes

Select a cluttered region and ask:

> Propose clearer names and layout for this region. Keep the same source
> identities, and show the affected views before applying a prepared change.

The existing dot-local tools can prepare an exact change set. The editor observes
trusted prepared references and presents a review card linked to the originating
run. Review uses the native prepared ID, operation digest, base guards, and exact
operation pages. Apply commits that prepared intent through ModelService.

If source changes after preparation, the stale proposal cannot silently apply
against a new revision. A successful source receipt is shown separately from
projection refresh state.

Choose **Preview on canvas** to inspect captured before/after geometry and its
affected-view list. Added, changed, and removed occurrences have distinct labels
and line styles. Shared-source changes can affect several occurrences and views;
the overlay discloses hidden changes and any omitted geometry. It is a read-only
captured preview with its own view selector. Closing it returns to the editor's
current canvas. Apply remains in the prepared-change review, using its original
guards.

The current native runtime policy is still in force: asking an agent to prepare
first is not an enforced restriction on its alternative tools. Local Reject
dismisses an editor card; it does not revoke a prepared intent available to the
runtime. A fully enforced review-only runtime is a future adapter capability.

## 6. Understand the impact of editing a shared object

Select a source object drawn in a local view and ask:

> Before renaming this component, find every view and relationship that uses
> the same source object. Summarize the impact and prepare the rename.

The selected shape provides an occurrence ID and an entity ID. The agent can
follow the entity's uses through MCP without confusing it with a local shape
rename. The review card is associated with the request context while showing the
native prepared model and affected changes.

Selection is context, not a write boundary. A shared-source change can affect
views that are not currently open or attached. This broader impact needs to be
visible in the proposal and its operation detail.

## 7. Walk through views and leave work running

In A, start a session and ask for a dependency review. In B, start another session
and ask for naming improvements. Continue to C and submit a third task.

Two sessions run concurrently by default; the third queues. Each task retains
its own submitted view and selection. The global Sessions surface shows Working,
Queued, Needs your answer, Permission required, Done, Failed, and uncertain
outcomes. Opening a conversation keeps the current canvas until the user chooses
to open its submitted view.

A follow-up in an existing conversation queues behind that conversation's
current run. If sent while B is visible, that follow-up captures B even when
the conversation started in A. Use a new session when the work should proceed
independently.

If a task is stopped after it may have changed source, stopping does not undo
that change. Inspect its receipt or uncertain outcome first. Later prompts in
that conversation remain held until Continue queued prompts is chosen; an
already dispatched prompt is never silently replayed.

## 8. Answer a background question without losing current work

While editing C, the agent working on A asks whether a dependency should be
retained. The global attention count changes; the editor does not open A, move
the canvas, or steal keyboard focus.

Open the relevant session, inspect the captured context and question, then
answer its specific request. An answer is associated with that attention ID and
version. It does not become a new prompt about C. The runtime retains its active
lane while waiting, making the concurrency cost visible.

## 9. Navigate or change selection while Send is saving

Click Send in B with two nodes selected, then navigate to C while a pending
inspector edit is being saved.

The submission has already copied B's model/view/occurrence identities. It waits
for the relevant saved source and admits that context. It cannot accidentally
capture C. If the save fails or the selected occurrences disappear before
capture, the draft remains available with an explanation.

A lost admission response is reconciled by the same request ID and frozen
payload. Reconnecting or retrying reconciliation does not submit the prompt
again or recapture whatever view is now open.

## 10. Deal with changed or deleted attachment sources

Attach a selection, then edit one of its source objects before sending.

The card retains its captured image and revision. Admission compares a digest
of the relevant excerpt. A changed selected object, connection, boundary link,
or geometry requires an explicit **Refresh excerpt**, **Remove excerpt**, or
**Keep captured version** action.
An unrelated model-object edit can pass without replacing the capture.

If the view or selection was deleted, Open original view reports the source
problem. The stored preview remains historical evidence. Previously accepted
runs keep their original captures; their source tools still enforce current
guards. **Keep captured version** binds this draft's historical choice to the
capture digest and labels it as a historical baseline. It can be compared even
after the original source disappears. It does not relax the current prompt's
freshness setting or authorize a stale source write. **Require current source**
restores the default attachment policy; refreshing creates a new capture.

## 11. Resolve an uncertain change without doing it twice

An Apply response is lost, the editor restarts, or the projection needs repair
after a successful source commit.

The proposal retains its native prepared ID and durable source request ID.
Reconcile reads the source receipt instead of generating another operation.
Repeated Apply with the admitted request returns the same record. An unknown
outcome remains unknown if a receipt cannot be established; it is not reported
as a rollback or automatically redispatched.

This matters when the user continues in another view: the original receipt is
still associated with its run even if its source view has since disappeared.
External MCP systems may lack a receipt protocol; those outcomes require
inspection in the external system.

On host restart, never-dispatched queued work can be scheduled once its session
is eligible. A previously dispatched run without a terminal result becomes
uncertain and holds its conversation's follow-ups; old permission requests
expire with their runtime generation. An unsent browser draft remains a draft.

For a legacy queued run accepted before snapshot support, editor_context reports
that a captured graph is unavailable. It preserves the submitted identities and
requires an explicit current-source read instead of fabricating historical data.

## 12. Preserve useful history and clean up completed work

After a review campaign, search the sessions, open older transcript pages,
export a conversation with run contexts/attachments/proposals, and archive it.
Restoring an archive makes it available for later follow-ups; a later Send still
uses the current canvas.

Deletion is an explicit action for an archived, inactive session. Pending,
applying, or uncertain proposals prevent deletion. Conversation bodies and
exclusive attachment captures can be removed while admission tombstones and
side-effect receipts remain, so an old network retry cannot dispatch the deleted
work again. Export first when the complete discussion needs to be retained.

## 13. Inspect the context budget before sending

Choose **Inspect context** before submitting a large selection or several
excerpts. The inspector shows the saved graph records and properties, previews,
source identities, included and total counts, payload bytes, limits, and explicit
omissions. Each attachment shows whether it requires current source or is an
acknowledged historical baseline.

Inspection can flush pending editor input so it describes saved source. It does
not create an agent session, submit a prompt, or retain another capture. It is an
observation: **Send** captures again and can reject a source race. Reduce the
selection or choose a smaller viewport if a budget omits useful detail.

## 14. Ask about the visible region

On a graph canvas, choose **Visible region** as the prompt scope or **+ Visible
region** to create an excerpt. The action copies the world-coordinate viewport,
zoom, and active visible-filter occurrence IDs before awaiting any save. Panning,
changing the filter, or navigating during that save cannot retarget the capture.

The host selects saved node bounds and stored edge routes intersecting that
region, including offscreen endpoints needed for crossing connections. It
distinguishes these endpoints from explicitly selected objects and reports
selected objects omitted by the scope. The preview is a semantic saved-source
excerpt, so live renderer routing or clipping can look different. Specialized
canvases such as estimation do not expose this coordinate contract; the UI
disables visible-region capture there and offers saved-view capture.

## 15. Start with a prompt template and approved instructions

Choose **Templates** and one of **Explain selection**, **Review dependencies**,
**Compare excerpts**, or **Prepare naming fixes**. Insertion appends the template
to existing text and leaves an editable, unsent draft. The dialog can also attach
a project-approved skill set configured by the host.

A set names discovered skills by exact ID, content digest, and optional source
fingerprint. The host resolves its current content and validates it at admission;
queued dispatch retains the normal change checks. Removing the set detaches its
instructions while keeping any skills separately attached by the user. A
template's wording does not grant tools or enforce a native review-only policy.

## 16. Clean up excerpts removed from unsent drafts

Removing or refreshing an excerpt, or discarding its unsent draft, records a
cleanup candidate. Choose **Clean abandoned excerpts** to request deletion.
The browser protects all its drafts and pending submissions, freshly persisted
drafts, and reservations held by other tabs. A last-writer update of the shared
draft list cannot erase another tab's protection.

The host refuses deletion if any accepted run still references the capture. A
stable deletion request can be retried after a lost response, and the original
capture admission tombstone remains. Cleanup does not run automatically on
reconnect. Missing cross-tab coordination, invalid local metadata, or an
unresolved reservation conservatively blocks cleanup; closing a live tab releases
its reservation, while a crashed tab can leave protection until safely recovered.

## Delivered enhancements and future work

| Priority | Expansion | Useful scenario / design question |
| --- | --- | --- |
| Implemented | Preserve historical baseline explicitly | A per-prompt digest acknowledgement preserves historical evidence; current source guards remain enforced. |
| Implemented | Context budget inspector | Read-only inspection shows host-resolved records, exact snapshot sizes, limits, and omissions before Send recaptures. |
| Implemented | Visible-region capture | Standard graph canvases provide frozen viewport/filter provenance and bounded saved-source excerpts. |
| Implemented | Proposal overlay on the canvas | Exact prepared operations produce bounded captured before/after geometry, affected views, and separate source receipt status. |
| Implemented | Prompt templates and skill sets | Four templates append unsent text; configured approved sets use validated skill digests. |
| Implemented | Abandoned excerpt cleanup | Explicit cleanup protects drafts across tabs and accepted runs, with durable retry receipts and admission tombstones. |
| Later | Region/lasso and path attachments | Capture a spatial region, selected dependency path, or named neighborhood without changing normal node drag behavior. |
| Later | Visual prompt capability | Send rendered image content to runtimes that actually advertise and pass image capability tests, alongside the semantic graph. |
| Later | Dependent task groups | Queue a review after another task's source receipt, with visible dependencies and fresh-source admission rather than implicit ordering. |
| Later | Conflict-aware concurrent work | Warn when active tasks intend to change the same authoritative objects; serialize or rebase only through explicit guarded proposals. |
| Later | Reusable context collections | Save a named bundle of cross-view references, choosing recapture or historical use when attaching it to a new prompt. |
| Later | Outcome notifications and review inbox | Group completed results and pending decisions without moving the canvas; let users choose notification prominence. |

## Specialist review decisions

Architecture review favors per-run ownership, explicit current-source reads,
server-resolved captures, revocable run grants, and native source receipts.
It also calls out cross-model proposals and the distinction between selected
occurrences and broader shared-object impact.

UX review favors a visible next-prompt context, separate session-start history,
source-linked attachment cards, no output-triggered navigation, and persistent
attention requests. The UI/design review favors a dedicated drag handle plus
keyboard equivalent, inert image previews, right/bottom docking, and explicit
refresh rather than silently replacing an excerpt.

The remaining product choices concern the **Later** items above. Executed checks
and the limits of the implemented enhancements are recorded in
[enhancement validation](next-enhancements-validation.md).
