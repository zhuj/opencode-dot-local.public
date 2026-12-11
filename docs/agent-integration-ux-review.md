# Agent integration: design, UI and UX review

## ACP and session review, 2026-12-05

| Finding | Implemented change |
| --- | --- |
| Model and variant selections each started a child process and reloaded the transcript. | The host owns the profile catalog in RAM. The browser saves the choice against its loaded session version. The live runtime confirms the preference at dispatch. |
| Row actions required opening the conversation, risking loss of place or action on the wrong session. | One menu serves right-click, keyboard and the visible actions button. Skill attachment opens the chosen session’s draft. Export and deletion target the clicked session ID. |
| ACP updates can omit a tool’s previous status. An animated indicator could outlive a failed call or show execution during a permission wait. | Preserve tool status across incremental updates. Drive activity labels from the tool, run and connection states, including reduced motion. |
| The execution drawer could show a queue reason in place of the actual exception. | Show the failure and dispatch phase in the conversation. Execution history retains both reason and error. RPC failures identify the method and code. |
| Repeating a prompt from the composer could capture a different view or repeat an uncertain side effect. | Retry uses the original turn’s context and a single admission identity. Possible prior dispatch requires acknowledgement. Other held follow-ups retain their queue state. |

The visual review adopted the lightweight shared progress indicator from the
[OpenCode app guidance](https://github.com/anomalyco/opencode/blob/dev/packages/app/AGENTS.md#loading-indicators)
and its [spinner implementation](https://github.com/anomalyco/opencode/blob/dev/packages/ui/src/components/spinner.tsx).
The UX review used the scoped actions and task trace described in the
[Ocra Cloud manual source](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/manual/en/cloud.mdx).
It also reviewed [Orca’s row menu implementation](https://github.com/stablyai/orca/blob/e4a8de52646bb902500e7c6259b4f9b9b8800935/src/renderer/src/components/bots/BotChatRowMenu.tsx)
for the shared right-click and overflow action list.

### Follow-up regression findings

| Reproduction | Fix |
| --- | --- |
| Retry a failed turn after editing its diagram under latest-at-execution freshness. | Reuse the original submitted excerpt and context. The host still validates current source and records the dispatch revision separately. |
| Use a variant in one session, then choose the same model in another. | Share advertised choices. Display a current variant only if it is known for the target session or was observed as its fresh-session default. |
| Let a slow discovery finish after a newer profile refresh. | Give each runtime observation an order. Older connections can update their own session but cannot replace newer shared catalog data. |
| Lose a model write, change the session version, then choose **Check model setup**. | A definite stale-version response unlocks the composer and preserves the draft. A new request refused at the runtime limit also leaves the composer editable. |
| Leave focus in the execution drawer while the session version changes. | Preserve the focused edit, refresh the drawer on focus exit, and use the current session version for **Continue queue**. |

## Earlier compact-panel review

Updated 2026-12-04 against `main` at `779c803`, followed by the compact-panel
implementation. Three separate review roles assessed product/visual design,
UI layout and implementation, and UX interaction/accessibility. Evidence is the
user-supplied screenshot and the agent workspace source. This is a source and
screenshot review, not an external usability study or live-provider evaluation.

The previous integration already separated **Settings** from **Skills**, sized
tabs to their labels, and introduced identifiable conversation participants.
The new review found that supporting panels and repeated helper rows still
competed with the conversation and produced several simultaneous scrollbars.

## Product design decisions

| Finding | User impact | Implemented decision |
| --- | --- | --- |
| Transcript, prepared changes and composer controls each occupied substantial permanent height. | Too little conversation was visible, with several competing scroll regions. | Use one conversation scroller containing messages and collapsible supporting sections. Keep the primary composer visible. |
| Runtime and model occupied separate rows. | Frequent controls consumed unnecessary height. | Place visibly labelled **Runtime** and **Model** fields on the same row. |
| Skills, context scope, freshness and attachments were always expanded. | Secondary configuration dominated the primary task. | Put controls below the runtime/model row inside **Context & options**, initially collapsed. |
| Repeated shortcut, policy, attachment and preview hints occupied full rows. | Repetition reduced reading space. | Remove routine visible hint rows. Keep shortcuts in accessible button metadata, descriptions in tooltips/accessibility text, and actual blocking states visible. |
| Session title, origin, status and history repeated information. | The header grew without adding useful context. | Keep the title and status compact; move origin and history management into **Session details**. |
| Configuration was historically inside Skills. | Connection setup was difficult to find. | Retain a dedicated **Settings** page for runtime diagnostics and agent-definition inspection. Skills remains the instruction catalog. |

### Supporting sections

All supporting disclosures start closed. Their summaries retain enough current
information to decide whether to open them; the conversation itself stays open.
Empty sections are omitted where appropriate.

| Section | Closed summary | Expanded content |
| --- | --- | --- |
| Context & options | Current context and selected attachment/skill information | Context scope/freshness, skill and diagram actions, templates, context inspection, attachments and thinking preference |
| Needs you | Pending question/permission count and latest request | Required answers, permission choices and request details |
| Prepared changes | Total count, most recently updated status and operation count, plus review/applying/unknown counts | Compact proposal cards and existing exact-batch review/receipt actions |
| Execution | Latest turn/status and queue information | Run details, Stop, queued-prompt editing and queue controls |
| Session details | Session history/origin summary | Origin, archive/export/history management and related session information |

A latest-item summary is chronological; it does not simply reuse the first item
of a list sorted by attention priority. Pending and uncertain outcomes remain
visible in the summary without automatically reopening the section. The session
status provides a direct route to the relevant attention or execution controls.
Ordinary **Delete session** is inside Session details. An unconfirmed deletion
keeps **Check deletion** in the header so recovery remains immediately available.

## UI and conversation decisions

| Area | Implemented decision |
| --- | --- |
| User and agent messages | Keep requests expanded on the right and agent responses expanded on the left. Use readable bounded bubbles. |
| Participant identity | Retain icons plus visible **You**, **Agent · runtime**, **Editor** and **Tool** labels. Identity does not depend on colour or alignment alone. |
| Message purpose | Retain Request/Response identity, turn and time information. Streaming, partial and waiting states remain distinguishable. |
| Editor and tool activity | Use compact disclosures with event summaries; full text and operation details remain available inside. |
| Shortened content | Use a compact **Excerpt** marker instead of a repeated full-row truncation paragraph. It must remain clear that content is incomplete. |
| Density | Reduce unnecessary padding and duplicate rows while retaining the main transcript's readable type size and visible focus. |
| Navigation | Keep tabs at their natural width. Do not stretch five labels across a wide bottom dock. |
| Right/expanded layout | Use a compact composer beneath the conversation; auxiliary sections share the conversation scroller. |
| Bottom layout | Adapt to the actual panel width. Wide panels place conversation and composer side by side; narrower panels stack them. |
| Connection status | Integrate connection state and refresh into the shell controls rather than reserving a permanent footer row. |

Expanded advanced options may use a bounded scroll area when space is limited.
This is deliberate disclosure of extra content; the default view does not show
separate scrollbars for every supporting section. Submitted-view links, captured
context and attachment inspection remain associated with the original request.
Narrow bottom docks reserve enough height for the stacked composer: preferred
minimums are 380 px below 720 px panel width, 280 px below 880 px, and 220 px for
wider panels, bounded by the available workspace height.

## Interaction and accessibility

Native disclosures support keyboard expansion. Stable outer disclosure and
summary nodes preserve open state during streaming and polling. Proposal cards
retain their action nodes, and reordering restores focus when necessary. Updates
must not silently reopen sections or remove an in-progress queue edit.

Tabs retain arrow-key/Home/End navigation and a roving tab stop. Panels have
accessible names. Runtime and model fields retain visible labels; compact
refresh controls have accessible names. Routine model descriptions remain
available through accessibility text and tooltips, while unconfirmed setup or
an unavailable selected model produces a visible status.

Closing Context & options does not clear selected skills, attachments, scope or
freshness. The conversation preserves its scroll position while the reader is
above the latest message and continues to offer **New updates**. Navigating the
editor does not change the submitted context of an accepted request.

## Settings and model behaviour retained

Settings does not accept arbitrary executable commands from the browser. Host
configuration remains authoritative for trusted runtime profiles. Diagnostics
and agent-definition validation remain available on Settings.

Model discovery is an explicit **Load models** action and creates a saved empty
session without sending the draft. A selected model is a preference for the
**next request**; the host applies and confirms it before prompting. Advertised
provider groups remain grouped, and agents with no model selector display a
runtime-managed state rather than an invented catalog.

A lost session or model acknowledgement retains its exact request identity in
draft storage. **Check model setup** reconciles that identity, preserves typed
text through reload, and blocks Send until setup is confirmed. Model changes
remain disabled during active/queued work, for archived sessions and while only
a history summary has loaded. Proposal presentation changes do not alter exact
batch inspection, application, rejection, receipt reconciliation or permissions.

## Validation evidence

The integrated deterministic browser fixture passed with **34 expected fixture
mutations and zero browser errors**. The editor-agent suite passed **176 tests,
0 failures**. `typecheck:diagram` and `build:editor` passed. The compiled editor,
CLI, SQLite and local ACP protocol peer also passed **12/12 end-to-end host checks**,
with zero browser errors and zero CSP violations. Those checks cover permission
reachability, streaming, saved-context capture, queue persistence, attachment
provenance and guarded deletion recovery. These results validate application
behaviour with local fixtures; they do not claim an external provider run or
external usability study.

| Layout evidence | Observed result |
| --- | --- |
| 340 px and 420 px right panels | Runtime and Model remain on one row; no horizontal page overflow; prompt and Send/Queue remain visible. |
| Right panel, 955 px tall | Conversation scroller is 691 px: **72.4%** of panel height. |
| Bottom panel, 420 px tall | Conversation scroller is 311 px: **74.0%** of panel height, with the context-mismatch notice present. |
| Prepared changes | Attention badge stays visible separately from the latest chronological status; a newer rejected record does not hide an older proposal awaiting review. |

The height measurements refer to the shared conversation scroller, including its
supporting disclosure rows, not just message text. Sparse fixture conversations
leave usable reading space; the layout no longer reserves large empty composer
or proposal regions above the input.

The browser coverage includes disclosure defaults and keyboard operation,
streaming/focus preservation, context retention, same-row selectors, compact
navigation and role presentation. It also exercises proposal inspection, history,
model discovery without sending a prompt, lost-acknowledgement recovery and model
locking during active/queued work. Ordinary deletion is reached through Session
details; uncertain-deletion recovery remains in the header.

Final visual inspection covered the right panel, bottom panel, prepared-change
summary and 340 px right dock. No remaining visual blocker was identified.
Routine helper rows are absent; concrete status, error and recovery information
remain available. The slight wrapping of participant metadata at 340 px preserves
readability without introducing horizontal overflow.

### Reviewed fixture screenshots

These captures are generated by
[`scripts/smoke-agent-workspace-ui.ts`](../scripts/smoke-agent-workspace-ui.ts).
Names, messages, permissions and execution states are test data. The amber
connection indicator/reconnecting label reflects the fixture connection state,
not a live-provider connection result.

![Compact right panel with expanded requests and responses](images/agent-workspace/conversation.png)

![Bottom panel with adjacent composer and content-sized tabs](images/agent-workspace/bottom-dock.png)

![Prepared changes retaining attention beside the latest status](images/agent-workspace/prepared-changes.png)

![340 px right dock with runtime and model sharing a row](images/agent-workspace/right-narrow.png)

Setup/recovery tests are in
[`agent-workspace-state.test.ts`](../src/diagrams/client/agent-workspace-state.test.ts).

## Implementation references

- [Workspace composition, disclosures and navigation](../src/diagrams/client/agent-workspace.ts)
- [Conversation participants](../src/diagrams/client/agent-conversation-ui.ts)
- [Model controls and request recovery](../src/diagrams/client/agent-model-ui.ts)
- [Prepared changes and receipt review](../src/diagrams/client/agent-proposals-ui.ts)
- [Dock and conversation styling](../src/diagrams/client/agent-workspace.css)
- [Draft persistence](../src/diagrams/client/agent-workspace-state.ts)
