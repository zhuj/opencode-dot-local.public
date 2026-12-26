# Agent workspace: UI design and component contract

Status: original UI proposal. Date: 2026-12-02. The current branch includes a
production runtime/UI; see the [launch guide](../../editor-agent-workspace.md).
[ADR 0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md)
and [editor-driven scenarios](editor-driven-scenarios.md) refine context ownership:
next Send uses the current view/selection, while accepted runs and explicit
sub-diagram captures retain their own context.

The recommended interface is one **Agent workspace**, dockable beside or below
the view, with a persistent activity entry in the existing header. The right
placement shares space with the inspector. Sessions, skills, and tools are
pages within this workspace. They do not consume additional permanent canvas
columns.

The [interactive prototype](prototype.html) demonstrates the layout and the
main asynchronous workflow using local illustrative data. The
[UX scenarios](ux-scenarios.md) define the behavioral contract; that document
and the architecture specification govern implementation where the prototype
deliberately simplifies persistence, scheduling, and execution.

## 1. Evidence from the current editor

The design was checked against repository source at base commit `7bfcf3ac`.
It extends the actual editor shell and visual language.

| Existing source | Observed behavior | Reuse in this feature |
| --- | --- | --- |
| [workspace-layout-state.ts](../../../src/diagrams/client/workspace-layout-state.ts) | Browser-local presentation state; left panel defaults to 240 px, inspector to 280 px; collapsed rails are 36 px; dividers are 6 px; compact threshold is 760 px | Extend the existing state with agent placement, preferred size, expanded/collapsed state and active right-side page. Keep those preferences outside model data. |
| [workspace-layout.ts](../../../src/diagrams/client/workspace-layout.ts) | Pointer resizing, keyboard sizing, bounded panel geometry, reset, focus return, `workspace-layout-change` events | Generalize its panel model and preserve its input conventions. Do not mount an independent competing splitter system. |
| [workspace-layout.css](../../../src/diagrams/client/workspace-layout.css) | A five-track workspace grid, unobscured canvas, narrow-screen drawers | Add an optional bottom row or right workspace page. Preserve the canvas as a measured region. |
| [index.html](../../../src/diagrams/client/index.html) and [topbar.css](../../../src/diagrams/client/topbar.css) | Existing header actions, navigation, workbench, inspector, and canvas status | Add the Agent entry to the existing action row. Keep navigation, save status, and agent execution status distinct. |
| [style.css](../../../src/diagrams/client/style.css) | Light surfaces, blue action color, compact controls, 4/8/12/16 spacing roles | Reuse the current tokens and typography. Add semantic status tokens rather than a separate agent theme. |
| [editor-actions.ts](../../../src/diagrams/client/editor-actions.ts) | Searchable editor commands | Register Agent, New session for this view, Sessions, Skills, Tools, Move dock and Expand commands here. |
| [status-notifications.ts](../../../src/diagrams/client/status-notifications.ts) | Avoids duplicating normal progress as GLSP overlays | Keep agent progress inside the workspace/activity surface. Send only actionable errors through the established notification route. |
| [markdown-ui.ts](../../../src/diagrams/client/markdown-ui.ts) | Existing Markdown presentation behavior | Inspect and reuse safe rendering, source navigation, and copying where compatible. A streamed transcript still needs its own update and scroll lifecycle. |

The current shell's hard canvas width floor is 320 px. That is a compatibility
constraint, not the recommended width for a diagram beside a conversation.
The proposed first-open heuristic retains approximately 640 px of canvas.

## 2. Placement decision

On first open, choose the right placement only if the visible navigation,
dividers, a 420 px conversation, and 640 px of canvas fit. Otherwise choose the
bottom placement. Once the user chooses a placement, preserve it until they
change it. A temporary compact-screen presentation does not overwrite that
preference.

| Mode | Proposed starting geometry | Consequence |
| --- | --- | --- |
| Right | 420 px preferred width; 340 px minimum; 680 px maximum, additionally bounded by available canvas space | Long answers remain readable beside the view. Inspector and Agent share the same region through tabs; their preferred widths are separate. |
| Bottom | 320 px preferred height; 220 px minimum; normally at most 55% of usable workspace height | Wide diagrams and the inspector remain visible. Conversation and composer may sit beside each other inside a sufficiently wide dock. |
| Expanded | Use the workspace content area below the existing header | Long prompts and structured output gain room. A visible Return to view action restores the previous size and placement. |
| Minimized | 36 px rail, aligned with the existing shell's collapsed rails | Sessions continue; their counts and attention entry remain visible. |
| Compact, at 760 px or below | Temporary full-workspace surface with a visible Return to canvas action | Chat and forms avoid being squeezed into the current narrow inspector drawer. View selection remains available outside the workspace. |

These are design starting values, not measured usability results. At short
window heights, preserve access to the transcript and composer through internal
scrolling and offer Expanded. Do not force impossible simultaneous minimum
sizes or extend the entire application beyond the viewport.

Right placement shows **Inspector / Agent** page controls. Switching to
Inspector retains the agent's draft, scroll position, selected session, active
run, and preferred width. Switching back restores those values. An agent result
does not switch the inspector to Agent or reopen a collapsed workspace.

Bottom placement keeps the inspector in its existing region. It is the preferred
explicit choice when the user wants to inspect objects while reading a
conversation. The initial feature does not introduce a third permanent side
column; simultaneous inspector/agent subpanes can be evaluated later.

### Resizing and focus

Use the existing editor behavior: dragging the divider, 10 px arrow steps,
40 px Shift+arrow steps, Home/End limits, Enter collapse, double-click reset,
and Escape cancellation of an active drag. Focus returns to a visible restore
control when the pane is collapsed. Reopening does not move focus into a
background session automatically.

The divider is a focusable separator with the appropriate orientation, current
size, limits, and controlled pane. These semantics follow the WAI-ARIA
[window splitter pattern](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/).
Its page notes unfinished example/review work, so it remains guidance to verify
with the target browsers and assistive technologies.

Canvas resizing preserves the logical center, zoom, selected objects, and model
geometry. Fitting the graph is a separate explicit action. Neither opening a
conversation nor resizing it reruns graph layout.

## 3. Persistent activity entry

Place **Agent** in the existing header action region. Display compact visible
counts for **Active** execution slots, admitted **Queued** prompts, and attention.
Active includes runs waiting for input, permission, or cancellation, so it is
not labelled Running. The accessible name states the full breakdown, for example:

> Open agent sessions: 2 active of 2 slots, including 1 running and 1 waiting or stopping; 3 admitted queued prompts; 2 need attention.

Use separate icon-and-text treatments for activity and attention. A color change
alone is insufficient. Opening the entry shows Sessions, grouped by the work
requiring attention, working runs, queued runs, and finished conversations.

Counts describe actual known state. A disconnected observer shows connection
uncertainty without changing every run to Failed. Completed unread responses
are counted separately from requests requiring a decision. A run waiting on a
permission request still occupies its configured execution lane.

The header entry is independent of the current view and remains visible with
Inspector selected or Agent minimized. Changes to other sessions never move
the canvas or steal focus.

## 4. Component anatomy

### Agent header and navigation

The first row contains the workspace name, placement control, Expand/Restore,
and Minimize. Expand/Restore has a visible label when the workspace is expanded
or in compact mode. Minimize does not cancel execution.

Four pages follow: **Conversation**, **Sessions**, **Skills**, **Tools**. Use
standard tab semantics, one tab stop in the tab list, arrow navigation, and
Home/End. Panels remain addressable from the existing Actions command picker.
Do not bind a new global shortcut that conflicts with the editor's existing
commands; command IDs should precede optional shortcut assignments.

### Conversation header

Show the session title, working view/project, runtime, current state, and New
session action. Clicking the working view is an explicit navigation action.
Selecting a session row only changes the conversation.

When the visible view differs, show a compact persistent line:

> Working in Memory landscape · Viewing Deployment map.

Offer **Open working view** and **New session for this view**. Keep the existing
session's target stable. The prompt composer repeats its target so a reply
cannot silently apply to the currently visible view instead.

### Transcript

Use a continuous readable document with role labels, timestamps where useful,
rendered Markdown, source links, and collapsible tool cards. Do not render every
token or tool argument as a top-level visual event. Tool details include the
server namespace, operation, status, target, readable arguments, and result.

Keep the viewport anchored while the user is reading earlier output. New
content adds an **N new updates** control that returns to the latest message.
When the reader is already at the bottom, follow completed blocks or measured
streaming updates without moving surrounding UI.

The WAI-ARIA [log role](https://www.w3.org/TR/wai-aria-1.2/#log) describes ordered
new messages and a polite live region. For token streaming, use a separate
polite announcer for completed messages or phase summaries so a screen reader
does not repeatedly announce partial fragments. The prototype uses an explicit
status announcer and a non-live transcript for this reason.

### Composer

Show target context and removable attachments above the input. The first
release needs a multiline field, explicit Send button, project skill picker,
and selected-object/context attachments. Enter inserts a newline;
Ctrl+Enter/Command+Enter submits. IME composition must complete before a
keyboard send is accepted.

When a run is active, label submission **Queue follow-up**. The user can inspect,
edit, or remove a queued follow-up before dispatch. The accepted prompt is
distinct from an unsent draft and from a running tool request. A successful
host acknowledgement is the point at which the UI reports the prompt as
accepted; uncertain submission retains a stable request ID for reconciliation.

Changing view does not send, discard, or rebind a draft. The header target and
composer target remain consistent. New session for this view is the explicit
way to move a task to another view.

### Sessions list

Each row contains the title, textual status, working view or project, runtime,
last meaningful activity, unread marker, and queued-follow-up count where
applicable. Show run detail beneath its session rather than duplicating the
conversation row for every follow-up.

Use **Needs you / Working / Queued / Drafts / Done** groups. Drafts are unsent
local work and appear separately from execution. They consume no execution
slot and do not increase the queued count; only accepted undispatched prompts,
including accepted follow-ups, do. Filtering does not remove
the global attention summary. Long lists should preserve stable positions
while the user is interacting; update the row state in place and defer large
reordering until focus leaves or the user refreshes the sort.

Expose Stop for work that can be cancelled, Remove for undispatched work, and
Retry only when retry semantics are clear. A Stop request becomes Stopping
until a terminal acknowledgement arrives. Partial answers and already applied
effects remain visible. Closing or archiving a conversation is separate.

### Permission, question, and result cards

| Card | Visible content | Action contract |
| --- | --- | --- |
| Permission | Session/run and target, requested operation, exact scope, available runtime choices | Preserve the choices supplied by the adapter. Do not invent a permanent allowance or approve other outstanding requests. |
| Question | Full question, relevant context, offered choices and free text where supported | Associate the response with that question, not a new unrelated session prompt. |
| Proposed dot-local change | Affected sources/objects/views, exact preview, revision basis, validation, current applicability | Show Apply only for the supported guarded path. A stale proposal requires refresh/reconciliation. |
| Direct runtime effect | What is known to have run or changed, its scope and available receipts | Do not label already applied writes as an unapplied proposal. Explain available review/recovery, without claiming rollback of arbitrary external effects. |
| Error or interrupted outcome | Last confirmed state, cause if known, retained output, safe recovery action | Do not retry potentially mutating work automatically when outcome is unknown. |

These cards live in the transcript and are reachable from the global attention
list. No card for another view opens a modal over the user's current diagram.

## 5. Skills and tools as direct editor capabilities

### Skills page

List discovered project skills by name and description, with source path,
origin, availability, and discovery/loading state. Search should match names,
descriptions, and subsystem terms. Inspect opens the exact source content and
linked resources within the editor's safe document presentation.

**Add to next prompt** records the user's intent to use a skill. It does not
claim the runtime has already loaded it. Loaded or unavailable states require
adapter evidence. Project instruction text and skill content are reference
material; they do not themselves grant tool permissions.

Recommended follow-up enhancements are recent skills, favorites, subsystem
grouping, and relevant suggestions based on an explicitly selected task. Keep
the complete catalog searchable when suggestions are displayed.

### Tools page

Group by server namespace, then search across tool names and descriptions.
Availability is separate from permission. A disconnected server or missing
capability remains visible with a useful reason when the user has configured
it. Do not manufacture an inventory from the model's memory.

Provide **Run directly** and **Ask agent to use**. The first opens a form from
the discovered input schema and displays an explicit target context; the
second attaches tool intent to the composer. Both share permission handling
and observable execution history.

Forms need required indicators, descriptions, validation errors, sensible
widgets for common schema types, and an advanced JSON view. Complex schemas
must remain usable through the JSON view even when a specialized form widget
is unavailable. Secret arguments stay masked in history. Returned content can
include text, JSON, resources, or images; unknown content types receive a safe
fallback rather than broken markup.

The direct invocation result identifies **You** as the initiator. It does not
require a fabricated agent conversation. Where a tool changes a model, surface
its source result and subsequent projection state separately.

## 6. Visual language

Reuse the existing editor palette and spacing. The values below are observed
in the current source, not a new theme.

| Role | Current value |
| --- | --- |
| Application background | `#f7f8fb` |
| Panel | `#ffffff` |
| Primary text | `--ink: #202b3c` |
| Secondary text | `--muted: #64748b` |
| Divider | `--line: #e4e9f1` |
| Primary action | `--blue: #2458bf` |
| Selected/soft action | `--blue-soft: #edf3ff` |
| Space scale | `4 / 8 / 12 / 16 px` |
| Editor radius | `--edit-radius: 8px` |
| Base type | `14px`, Inter with system fallback |

Use 13–14 px for conversation prose, 12 px for controls and session titles,
and 11–12 px for metadata where practical. The existing editor has smaller
labels, but long responses should not inherit the densest inspector text.
The prototype uses compact typography to make relative layout review possible;
production text sizing needs visual/accessibility review at 100% and 200% zoom.

Add status color roles for working, waiting, successful, failed, and neutral.
Each has an icon and label. Keep amber for actionable waiting, blue for active
work, green for successful outcomes, and a distinct error treatment. Attention
and success are not opposites: a successful editing run can still require
review.

Avoid continual animation across many background rows. A single subtle active
indicator is sufficient; honor reduced motion. Do not invent a progress
percentage or ETA when the adapter only reports activity.

## 7. Prototype coverage and limitations

The self-contained HTML is a design simulation. It loads no remote scripts,
fonts, images, agent processes, or MCP servers. Fixture prompts, skill choices,
and tool results remain in page memory; Reset restores the sample data.

It demonstrates both placements, splitter controls, expansion/minimization,
shared inspector space, view navigation, pinned session context, drafts,
simulated queued follow-ups, session status filtering, permission responses,
proposal cards, and skill/tool discovery. The Demo controls advance fixture
states explicitly, without suggesting actual background computation occurred.

It does not prove process isolation, durable queueing, runtime compatibility,
exact scheduling fairness, server permissions, safe Markdown rendering,
revision-guarded writes, reconnect, complete schemas, or production
accessibility. Those remain architecture and implementation acceptance work.

### Review questions with proposed defaults

| Question | Proposed default |
| --- | --- |
| Prefer one fixed dock across all monitor sizes? | Adaptive first open, followed by a remembered explicit choice. |
| Must the inspector remain visible while chatting? | Choose Bottom; evaluate split inspector/agent panes later. |
| Should opening a session navigate the view too? | Keep conversation selection and canvas navigation separate. |
| Should completed sessions open automatically? | Keep a passive indicator and unread marker; open only on request. |
| How much tool detail belongs in the conversation? | One readable summary per operation, with arguments/results expandable. |
| Can several prompts run concurrently? | Use the architecture's bounded project scheduler and show the actual waiting reason. Never imply that changing views cancels work. |

The parent proposal and specialist review record should resolve these defaults
before implementation if the user requests different behavior. They do not
block a coherent initial design.
