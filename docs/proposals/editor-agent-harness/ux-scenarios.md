# Editor agent workspace: UX and scenarios

Status: original UX proposal. The branch now implements runtime integration.
The [editor-driven scenario set](editor-driven-scenarios.md) and
[ADR 0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md)
define the updated behavior: capture current view/selection per prompt and
attach independent source-linked sub-diagrams. References below to a pinned
conversation must not be used to retarget a later Send away from the current view.
Review date: 2026-12-02.
Scope: the dot-local editor, initially with OpenCode/OpenCode 2 adapters.

## 1. Product outcome

A user can open a view, give an agent a task, and move immediately to another
view. The first task retains its original target, keeps running through view
navigation, and remains visible in a workspace-wide activity list. Its question,
permission request, result, or conflict is available when the user chooses to
return. Opening its conversation does not unexpectedly move the canvas.

The proposed **Agent workspace** has four surfaces:

| Surface | Purpose | Persistent information |
| --- | --- | --- |
| Conversation | Compose prompts, read answers, inspect tool activity and results | Session title, original view, runtime, current run status |
| Sessions | Find conversations and pending runs across views | Needs you, Working, Queued, Done; unread and review indicators |
| Skills | Inspect project skills and attach an intended skill to a prompt | Name, description, source, discovery/loading state |
| Tools | Inspect and invoke registered MCP tools directly | Server namespace, availability, schema, execution history |

These are modes within one workspace, not four permanent additional panels.
The compact Agent indicator remains available in the existing action row when
the workspace is collapsed. It reports running, queued, and attention counts;
opening the workspace is always an explicit action.

### Existing behavior this design builds on

The editor already has resizable left navigation and right inspector panels,
browser-persisted dimensions, keyboard-operated splitters, and compact drawers
at widths of 760 CSS pixels or less. It also has a two-row header and searchable
Actions dialog. The proposal extends those mechanisms rather than adding a
second layout framework. See [visual editor](../../visual-editor.md),
[workflow UX review](../../editor-workflow-ux-review.md), and
[workspace layout](../../../src/diagrams/client/workspace-layout.ts).

The existing inspector flushes valid pending edits for the original object when
the user leaves it. Writes use revision/checksum guards, and an unknown write
outcome is reconciled before another attempt. The agent workflow preserves
these rules. See [agent interfaces](../../agent-interface.md).

## 2. Dock placement and resizing

**Recommended first-open behavior:** use the right dock when the visible
navigation, a 420 px Agent workspace, dividers, and at least 640 px of canvas fit.
Otherwise use the bottom dock. These dimensions are proposed starting values
for a usability trial, not measurements of the completed feature.

| Placement | Best use | Proposed behavior and trade-off |
| --- | --- | --- |
| Right | Reading prose alongside a sufficiently wide diagram | Share the current right region with Inspector/Agent tabs; remember separate preferred widths. It reduces canvas width and requires a tab switch to inspect an object. |
| Bottom | Wide diagrams, structured results, simultaneous inspector use | Span the central workspace below the view; preserve the inspector. Start around 320 px high, with a 220 px minimum and a 55% workspace-height maximum where feasible. It reduces canvas height. |
| Expanded | Long prompts, large responses, comparing a result with its transcript | Temporarily fill the central workspace. A visible Return to view action restores the previous dock and canvas state. |
| Compact viewport | The existing narrow drawer cannot fit useful chat and tool controls | Use a temporary full-workspace surface with a visible Return to canvas action. Preserve drafts and desktop preferences. |

Right and Bottom remain explicit choices in the workspace menu. After the user
chooses a placement, switching views does not redock it. A narrower viewport
uses a temporary compact presentation without overwriting the preferred desktop
placement. No auto-open, auto-expand, or auto-redock occurs because an agent
produced a response.

Resizing uses the editor's existing interaction: arrows move the focused divider
by 10 px, Shift+arrows by 40 px, Home/End reach limits, Enter collapses/restores,
double-click resets, and Escape cancels an active drag. The divider has an
accessible name, current/minimum/maximum values, orientation, and controlled
pane. The WAI-ARIA splitter pattern is supporting guidance; its page explicitly
notes that its example/review work is incomplete, so browser and assistive
technology validation remain necessary.[UX-S1]

Resizing changes the viewport only. It preserves graph zoom, logical center,
selection, manual geometry, and the user's transcript scroll position. Fit view
uses the unobscured canvas area. Inspector edits and validation messages survive
switching the right workspace tab.

## 3. Session, run, queue, and attention

Use the following terms consistently in UI, data, and support messages:

| Term | Meaning | Example |
| --- | --- | --- |
| Session | A durable conversation with a runtime and an explicit working scope | “Review checkout dependencies” in the Architecture view |
| Run | One accepted prompt execution within a session | Initial analysis, then a later request to update a relationship |
| Queued run | A submitted prompt waiting for scheduling or the preceding run | A follow-up waiting behind the current response |
| Draft | Text and attachments that have not been accepted for execution | An unsent question in the Planning view |
| Attention item | A request for human input or review linked to a session/run | Permission request, question, conflicting edit, uncertain outcome |
| Tool execution | An invocation initiated by the user or agent | A direct call to a diagram query from the Tools surface |

The top-level label **Sessions** matches how users return to their work. Inside
it, runs are visibly queued and can be expanded beneath their conversation.
Pending follow-ups do not become indistinguishable duplicate session rows.
Direct tool executions are included in Activity with their initiator and target;
they do not require a fictitious LLM conversation.

The initial architecture proposes two active prompt lanes across the workspace,
one active turn per session, and FIFO dispatch for ordinary queued runs. A lane
waiting for a question/permission answer or cancellation acknowledgement remains
occupied until a terminal outcome. The queue names that reason, so users can
answer or stop the blocking work deliberately. This is a proposed default to
validate with the selected adapters, not a claim that ACP can suspend a process
and release its resources.

The default groups are **Needs you**, **Working**, **Queued**, and **Done**.
Needs you includes unanswered questions, permission requests, failed/interrupted
work needing a decision, and results awaiting review. Status, unread state, and
change-review state remain separate: a completed answer may be unread, and a
completed editing run may still have unapplied proposals.

Queued counts refer to admitted undispatched prompt runs, not drafts or session
rows. Attention counts refer to unresolved attention requests and do not clear
when a transcript is merely read. Lane occupancy counts active prompt turns,
including those waiting for input/permission or stopping. Use **active** for
that capacity measure; list grouping does not release a lane. Unread results
and pending projection updates remain separate, and these operational counts
do not expose suppressed diagram-membership counts.

Each row shows a title, target view or project, runtime, textual status, last
meaningful activity time, and unread/attention indicators. Elapsed time is useful;
an invented percentage or completion ETA is not. Detailed tool names, token
usage, cost, and diagnostics appear on expansion only when available.

### Status vocabulary

| State shown to the user | Meaning | Available action |
| --- | --- | --- |
| Waiting for save | A local draft cannot yet capture its original saved context; no run has been admitted | Fix/retry the save or explicitly use last saved context; retain the prompt |
| Saving request… | The host has not durably accepted the prompt yet | Keep the local draft; reconcile an uncertain acknowledgement |
| Queued | Accepted and awaiting dispatch | Inspect, edit or remove the queued prompt; reorder if scheduling allows |
| Starting | Runtime/session initialization is in progress | Stop request; inspect a startup error if it occurs |
| Working | The runtime is executing the current prompt | Read streaming content; queue follow-up; Stop |
| Waiting for storage / capacity | A known resource condition blocks progress | Explain the actual reason; do not imply user approval is needed |
| Needs your answer | A specific question is outstanding | Open and answer that question |
| Permission required | The runtime or broker requires a decision for an operation | Show the exact requested action and offered permission choices |
| Stopping… | Cancellation was requested but not confirmed terminal | Wait for the acknowledged outcome; retain partial output |
| Done | Execution reached a confirmed successful terminal outcome | Read result; review proposals; send a new prompt |
| Stopped | Execution was cancelled | Read partial result and any already-applied changes |
| Failed | A confirmed execution error occurred | Inspect cause; retry as a new run when appropriate |
| Interrupted / outcome unknown | Runtime continuity or terminal outcome cannot be established | Reconcile before resubmitting possible side effects |

Connection status is orthogonal. **Reconnecting** means the editor is trying to
observe the host again; it is not evidence that the underlying agent has stopped.
Similarly, **Source saved · updating view** is distinct from an unapplied edit.
Do not offer execution Pause/Resume unless the selected adapter actually
supports it. Hiding the workspace is not an ACP session-close operation.
The table includes draft and display labels; it is not an additional protocol
state enum. [contracts.md](contracts.md) defines the normalized run states.

## 4. Context and navigation contract

The conversation header names its scope, for example:

> Working in **Architecture / Payments** · You are viewing **Delivery / Release 3**

It offers **Open working view** and **New session for this view** as different
actions. The first navigates; the second opens a new draft for the visible view.
Selecting a row in Sessions changes the conversation only. A view link is the
explicit way to move the canvas.

Before a new run is accepted, the composer presents removable context chips for
the project, model/view, selected objects, attached sources, and chosen skills.
The user can inspect exactly what will be sent. A source location is meaningful
metadata; a protocol trace or internal storage key does not belong in the normal
composer.

The accepted request records stable workspace, model, view, object/occurrence,
and source identities plus observed revisions. Labels help people recognize the
target but do not determine it. A view rename therefore updates the display
label without retargeting the run. A deleted view is shown as unavailable, with
its original identity and transcript retained; the run is never silently attached
to a similarly named replacement.

Navigation after Send cannot change the run's target. Follow-ups inherit their
session's scope, even when another view is visible. Adding another view to that
conversation is explicit. For the common A-to-B workflow, **New session for this
view** is a single direct action and preserves A's transcript and draft.

### Saved data and local drafts

Sending context first attempts to flush valid pending edits for the originating
object/view, using the existing autosave contract. If a form remains invalid,
the draft is retained and the composer identifies the unsaved data excluded
from context. The user can fix the form or deliberately continue with saved
context; the agent does not receive a mixture silently.

Capturing a context snapshot records what the prompt referred to. It does not
reserve that source revision or permit a later stale write. The agent can read
fresh data as needed, and proposed mutations still carry exact current guards.

The initial freshness default is **Latest at start**: just before dispatch,
refresh evidence for the same stable origin identities and show when it changed.
Keep the submitted and dispatch context versions separately. Changed target
meaning or removed identities need attention; freshness is not permission to
widen the scope. **Exact snapshot** is an explicit analysis option and still
cannot supply stale guards for later publication.

For dynamic or temporarily filtered views, preserve existing count-suppression
rules. Show labels such as Selected objects and Filtered view instead of adding
an exhaustive count that the current editor deliberately does not show. Hidden
objects are not implicitly attached merely because they share the model.

## 5. Prompting and answering

The composer is an ordinary multiline editor. **Ctrl+Enter** sends; Enter adds
a newline. The selected convention is a proposal and can be configurable.
The Send button exposes the shortcut. IME composition never sends a prompt.
Existing canvas shortcuts do not capture typing, selection, deletion, or
copy/paste inside the composer, tool form, transcript selection, or skill search.

While a session is idle, the primary action is **Send**. While it has an active
run, the action is **Queue follow-up**. The resulting entry reads “Queued after
current run,” and can be edited or removed before dispatch. It does not suggest
the running agent has already read the follow-up. Immediate steering is a
separate capability-gated action for a later iteration.

A draft clears only after durable acceptance. Repeated clicks use the same
submission identity while that acceptance is unresolved. A connection error
preserves the text and attachments. A queued prompt edited before dispatch gets
a new recorded version; changing it does not rewrite a previously sent message.

Responses stream as rendered Markdown with clearly labelled tool activity.
Completed tool details collapse by default; failures and required questions
remain discoverable. Streaming follows the bottom only while the user is
already there. If they scroll up, show New output instead of moving them.
Results can contain explicit links to affected views, objects, source documents,
or prepared changes; opening those links is intentional navigation.

## 6. Review, permission, and conflict UX

The proposed starting mode is **Review changes** for editor mutation workflows.
Read operations run without a repetitive review step. For dot-local diagram
changes, use the real prepared-change mechanism already available through
`diagram_preview_changes` and `diagram_apply_changes`, with the returned change
set and durable receipt identities.[UX-R3]

This mode is available only for a verified runtime profile whose alternate
native file/shell writes cannot bypass the governed dot-local path. The mode
label discloses its scope: **Review dot-local changes**. If the adapter cannot
establish that containment, show a distinct **Direct runtime access** mode with
its actual permissions; do not imply that prepared diagram previews contain all
possible agent side effects. An editor context chip alone is not enforcement.

A review card includes the target scope, operation summary, exact affected
objects where available, warnings, and **Review changes** / **Apply** /
**Discard proposal** actions. A visual diff can highlight additions, removals,
property changes, and geometry separately. Showing this card does not apply the
proposal, switch the view, or disturb the current selection.

Prepared changes expire and may become stale as the user or another run edits
the model. The card then says **Review outdated — refresh or replan**. It does
not silently rebase, force overwrite, or treat an old approval as approval for a
different operation set. A changed proposal requires a fresh review of its
actual differences. Storage contention is a temporary waiting state, not the
same failure as an edit conflict.

Some MCP tools perform immediate side effects and do not support prepare or
undo. Their cards describe the actual behavior. A generic schema form must not
claim to preview or undo such a call. Existing authorization policy applies to
direct user calls and agent calls alike; exposing a tool in the catalog grants
no additional authority.

Permission requests stay in the originating conversation and global Needs you
group. They do not open a modal over another view. Present the runtime's actual
available options; do not manufacture “Always allow” or remembered authorization
when the adapter supplies no such option. Duplicate delivery of one permission
request produces one pending decision. A resolved or expired decision cannot be
answered again from another tab.

Stop means stop further execution. It does not undo changes already published.
The terminal card lists partial results and known committed changes. If a
commit response is lost, the UI enters reconciliation and uses the existing
receipt path; it does not tell the user to blindly resend the original request.
After stopping a run, its queued follow-ups stay visibly held. **Continue
queued prompts** releases that hold deliberately; it does not resume a paused
runtime turn. Removing an undispatched prompt is a definite broker operation
and does not require the runtime to acknowledge cancellation.

## 7. Skills and direct MCP tools

### Skills

The skill browser lists discoverable project skills with name, description,
source location, scope, and availability. Opening a skill previews its
instructions and referenced resources. **Use skill** attaches the choice to
the next prompt; the conversation records the selected skill and the version or
content digest used when available.

Keep three states distinct: **Discovered**, **Selected for this prompt**, and
**Loaded by the agent**. A filesystem scan proves only the first. The last is
shown only when the runtime or broker can establish it. Large resource trees
are retrieved on demand, not silently pasted into every prompt. Duplicate names
show their source so the user can choose the intended skill.

### MCP tools

Tools are searchable by server, name, description, and scope. Names remain
namespaced by server so two tools called search are not confused. Discovery
shows all available catalog pages, with explicit Ready, Needs authentication,
Disabled by policy, or Unavailable states. A compact agent-facing tool catalog
must not be mistaken for the full editor-facing inventory.

Selecting a tool opens a schema-based input form, documentation, scope preview,
and a raw JSON alternative for unsupported schema constructs. Results retain
their content types: readable text, structured JSON, images, and resource links
where supported. Pagination/truncation is visible. Required auth or an
unavailable server is actionable; the rest of the catalog stays usable.

**Run tool** calls the tool directly without an LLM round trip. Its execution
record names the initiating user, server/tool, input, target scope, timestamp,
status, and result. **Attach result to session** explicitly includes a bounded
result or reference in a prompt. The editor does not imply that every tool an
agent privately owns is available through ACP or MCP.

## 8. End-to-end scenarios and acceptance

The following are proposed product acceptance criteria, not completed tests.

| ID | Scenario | Acceptance |
| --- | --- | --- |
| UX-01 | Ask in A, move to B, ask again | A keeps its run and context. B can start through one direct New session for this view action. Neither run changes the other's target. |
| UX-02 | Navigate during request acceptance | Navigation remains available. The host acknowledgement resolves the original submission identity; failure retains the original draft and attachments. |
| UX-03 | Return through Sessions | Choosing A opens A's transcript without moving the canvas. Open working view restores A explicitly and preserves its viewport. |
| UX-04 | Queue a follow-up | One active run per session. The new prompt is visibly Queued after current run and can be edited/removed before dispatch. |
| UX-05 | Prompt with pending inspector edits | Valid original-object edits flush before context capture. Invalid drafts stay local and excluded data is shown. Switching views cannot redirect that flush. |
| UX-06 | Background permission/question | The originating row and global indicator show Needs you; the current view, focus, and canvas selection remain unchanged. |
| UX-07 | Agent completion while typing | The response creates unread/review state without taking focus, switching views, opening the dock, or moving the transcript away from its inspected position. |
| UX-08 | Two runs touch the same source | A stale prepared change becomes Needs review. No automatic overwrite, relabelled approval, or silent target change occurs. |
| UX-09 | View renamed or removed | Stable identifiers survive rename. Removed targets remain identifiable and require a deliberate next step for any now-invalid operation. |
| UX-10 | Stop during tool execution | UI shows Stopping until the host confirms terminal state. Partial results and committed changes remain visible; no automatic undo is claimed. |
| UX-11 | Lost response after commit | UI reports an unknown outcome and reconciles the receipt. Duplicate submission cannot create a second intended change. |
| UX-12 | Browser refresh/disconnect | Drafts and view/dock preferences restore. The session list reconciles with host state; browser disconnection alone never implies cancellation. |
| UX-13 | Host/runtime restart | Durable history remains visible. Resume is offered only where capabilities and saved state permit it; interrupted work is not automatically repeated. |
| UX-14 | Run a direct tool | Input uses the actual tool schema; call executes without an LLM; activity attributes it to the user. Mutation semantics and permissions remain truthful; an unverified runtime cannot advertise contained review mode. |
| UX-15 | Missing skill/tool/server | UI shows the precise unavailable dependency and recovery action. Other sessions and catalog entries remain usable. |
| UX-16 | Keyboard-only resize/navigation | Splitter, Sessions, composer, tabs, menus, review actions, and return-to-canvas all work without moving/deleting diagram objects by accident. |
| UX-17 | Narrow/short viewport | Primary send/stop/answer/return actions remain visible or reachable by ordinary scrolling; no trapped modal or hidden footer action. |
| UX-18 | Many active and historical sessions | Filters/search work, history loads incrementally, active focus is stable as statuses update, and finished unread work remains discoverable. |
| UX-19 | Multiple browser tabs | Each tab observes the same host run/permission identities. A decision already resolved elsewhere is disabled and reconciled, not submitted a second time. |
| UX-20 | Filtered/dynamic view | Context exposes the intended scope without restoring suppressed counts or including hidden model content by accident. |

Accessibility acceptance includes text plus icons for status, visible focus,
keyboard-accessible resize, polite announcements for meaningful state changes,
and no per-token screen-reader announcements. Changes in group ordering do not
move the currently focused row while the user is interacting. Reduced-motion
preferences suppress nonessential animation. Session controls remain ordinary
buttons and links unless a complete composite-widget keyboard model is supplied.

## 9. Expansion priorities

| Priority | Expansion | Why and dependency |
| --- | --- | --- |
| Initial | View-bound sessions; durable queue and events; right/bottom/expanded dock; direct skills/tools; ADP import with an explicit OpenCode binding; review and failure states | Covers the user's A-to-B workflow, retains the requested definition layer, and makes background work inspectable. |
| Next | Saved task templates with explicit context fields | Reuses common diagram review, planning, and memory workflows without repeatedly composing boilerplate. |
| Next | Context comparison and source-drift badges | Shows what changed between the prompt snapshot, agent observation, and proposed result. Requires reliable source identities/digests. |
| Next | Searchable history and result references on views | Makes earlier answers discoverable without turning every conversation into model content. Writing a memory/task is explicit. |
| Next | Better visual change review and per-operation explanations | Makes graph/layout changes easier to assess than raw tool arguments. Uses real prepared changes. |
| Next | Optional budget/cost display and concurrency preferences | Helps users manage many independent tasks; actual runtime usage stays separate from estimates. |
| Later | Run dependencies and explicit after-this scheduling | Useful for analyze-then-edit chains. Requires durable dependency states and clear failure propagation. |
| Later | Session fork, summary handoff, and multi-view scope | Supports alternatives and larger tasks; runtime capability and context provenance are prerequisites. |
| Later | Isolated scenario/worktree execution | Supports conflicting edits and experiments. Isolation needs a real model/source boundary, not a session label alone. |
| Later | Delegated specialist sessions and consolidated review | Useful once parent/child provenance, cancellation, budgets, and permissions are observable. |
| Later | Opt-in notifications and saved recurring tasks | Notification grouping prevents interruption overload. Recurrence requires explicit user intent and separate scheduling controls. |

Do not start with automatic cross-session context sharing, implicit background
rewrites, inferred completion percentages, or a permanent wall of concurrent
transcripts. They add ambiguity before the primary scope and review contract is
reliable.

## 10. Clarifications carried into implementation

| Question | Proposed default | Reason to revisit |
| --- | --- | --- |
| Does ADP mean portable definitions, or was ACP intended? | Include pinned-schema ADP import with an explicit mapping report and OpenCode binding, using ACP for the live connection. | The user confirms a naming mix-up and selects ACP-only, or requires broader ADP execution/round-tripping than the supported subset. |
| Should a new view automatically replace the open conversation? | Keep the selected session pinned; offer New session for this view prominently. | User testing shows the extra explicit action outweighs wrong-target risk; a clearly labelled Follow view mode could be added. |
| Should edits apply while the user is elsewhere? | Review prepared diagram changes by default; support explicitly selected governed execution modes where real policies allow them. | The user prefers a specific automatic policy and accepts its concrete scope. |
| Where should the workspace open? | Adaptive first-open Right/Bottom, then honor the user's saved choice. | Real diagrams and screen sizes justify different initial dimensions. |
| What does closing the browser mean? | Background work continues while the editor host/runtime remains alive; show that boundary accurately. | A separate persistent service or external host is selected. |
| How are sessions shared across projects? | Workspace-wide list for the opened project, view and model filters; no implicit context sharing. | The user wants a multi-project supervisor with explicit project isolation. |

These questions do not block producing the design. Runtime details and policy
choices should be made concrete in the first integration spike, then the defaults
can be accepted or adjusted without changing the user workflow.

## Evidence and supporting patterns

Repository facts above were inspected against main commit `7bfcf3ac` on
2026-12-02. The dimensions, grouping, labels, and default behavior in this
document are design recommendations.

| Reference | Source | Used for |
| --- | --- | --- |
| UX-R1 | [Visual editor](../../visual-editor.md) | Existing panel, keyboard, autosave, conflict, and storage-wait contract |
| UX-R2 | [Editor workflow UX review](../../editor-workflow-ux-review.md) | Two-row header, action registry, focus preservation, preview/apply patterns |
| UX-R3 | [Agent interfaces and guarded writes](../../agent-interface.md) | Prepared changes, exact guards, expiry, durable receipts, projection outcome |
| UX-R4 | [Editor actions](../../../src/diagrams/client/editor-ui.ts) and [view UI](../../../src/diagrams/client/view-ui.ts) | Shortcut guards, explicit object/view navigation, stable source context |
| UX-S1 | [WAI-ARIA APG: Window Splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/) | Accessible resize semantics; informative guidance with an explicit unfinished-example note |
| UX-S2 | [VS Code: Manage agent sessions](https://code.visualstudio.com/docs/agents/run/sessions/manage-sessions) | Current sessions list, per-conversation drafts, status and unread concepts; checked 2026-12-02 |
| UX-S3 | [VS Code: Agents window](https://code.visualstudio.com/docs/agents/run/agents-window) | Explicit background submission and separation of conversation concurrency from file isolation; checked 2026-12-02 |
| UX-S4 | [Zed: Parallel agents](https://zed.dev/docs/ai/parallel-agents) | Grouped concurrent conversations, explicit archive/restore, runtime-dependent import; checked 2026-12-02 |

The external products are supporting patterns, not proof that dot-local's
proposal is usable or that every OpenCode adapter supports their capabilities.
