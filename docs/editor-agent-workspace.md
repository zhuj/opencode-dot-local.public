# Editor agent workspace

The editor can run OpenCode conversations in a resizable panel while you keep
working in other views. Each prompt captures its current model, view, and selected
nodes/edges when you send it. Conversations can span views, and explicit
sub-diagram attachments retain their own previews and source links. A global
activity queue shows running and queued prompts, permission requests, questions,
completed work, and failures. Project skills and configured MCP tools are also
available directly in the panel. You can inspect the next prompt's diagram
budget, capture a visible region, retain an excerpt as a historical baseline,
and preview prepared changes in a read-only canvas layer.

This is an opt-in editor feature. Start the editor with `--agent auto` to discover
supported local runtimes, or `--agent-config` to load trusted profiles from a
file. Opening the editor without either option keeps the agent workspace disabled.

## Start with OpenCode or OpenCode 2

Use Bun 1.4.5 or later, install the repository's locked dependencies, and have
the desired OpenCode executable and provider configuration available locally.
The supported adapters are OpenCode v1 and OpenCode v2. You only need the runtime
you intend to use.

### Automatic discovery

```sh
bun install --frozen-lockfile
bun run build:editor
bun run editor --project /absolute/path/to/project --agent auto
```

Auto mode looks for the known `opencode` and `opencode2` commands on the editor's
`PATH`. It uses the first executable for each command, resolves aliases to their
real paths, and removes duplicates. Each candidate must pass a bounded version
check and ACP initialization before becoming a runtime profile. Successful
profiles are ready in the Runtime selector without a separate **Probe runtime**
step. Their identities remain stable when the editor restarts with the same
installed executables.

When both generations are installed, discovery checks their versions first and
initializes v1 before v2, using the reported version rather than the command
name. Initialization is sequential because the runtimes can share their native
database; an empty shared database must be initialized by v1 first to work with
both reported releases.

Discovery checks protocol support only: it does not create agent sessions, load
model choices, send prompts, or install agent packages. It closes the probe processes
before starting the editor. Choose **Load models** or send a prompt when you are
ready to connect using the runtime's provider configuration. Auto mode otherwise
uses the same session history, model selection, permissions, native MCP
configuration, and editor tools as a configured OpenCode profile.

The terminal shows which runtimes were found or could not be used. If no
compatible runtime is available, the editor still opens with the agent workspace
disabled. After installing or fixing a runtime, restart the editor to repeat
discovery. A different ACP agent or a command with a custom name is not discovered
merely because it is installed; automatic support is limited to the adapters
listed above.

### Explicit profiles

Use `--agent-config` when you need custom executable names, arguments, environment
variables, ADP bindings, MCP servers, or named skill sets. The example commands
are `opencode` and `opencode2`; edit them to match your installations.

From this checkout, copy the two example files into the project to edit:

```sh
bun install --frozen-lockfile
bun run build:editor

PROJECT=/absolute/path/to/project
cp examples/editor-agent.config.json "$PROJECT/editor-agent.config.json"
cp examples/editor-agent-definition.json "$PROJECT/editor-agent-definition.json"
mkdir -p "$PROJECT/scripts/voice-to-text"
cp scripts/voice-to-text/whisper-cpp.sh "$PROJECT/scripts/voice-to-text/whisper-cpp.sh"

bun run editor --project "$PROJECT" --agent-config editor-agent.config.json
```

Edit `command` and `args` to match your installations. The corresponding ADP
execution entry's `path` and `args` must match exactly. Remove any unused profile
from the configuration. The editor never installs a runtime or configures a
model provider. `--config` still selects the project's usual dot-local source
configuration; it is separate from `--agent-config`.

The copied example binds both profiles to one ADP definition. In **Agent →
Settings → Runtime profiles**, choose **Probe runtime**. A successful probe checks
the executable version and ACP handshake. Then start a session from the current
view. Provider authentication and model availability are verified by the runtime
when a prompt actually executes.

Choose either `--agent auto` or `--agent-config`; combining them is an error.
The agent host requires a loopback address. Legacy `--storage` mode is not
supported for this feature. The public `/mcp` endpoint remains controlled by the
existing `--mcp` option; editor tools use their own internal connection even when
that endpoint is disabled.

### Running agents without security restrictions (trusted networks only)

`--no-security-restrictions` is an explicit operator opt-out for trusted
networks where entering a bootstrap code or binding only to loopback is not
practical:

```sh
bun run editor --project /absolute/path/to/project --agent auto \
  --host 0.0.0.0 --no-security-restrictions
```

It disables exactly these agent security gates:

- the loopback bind requirement for `--agent auto` and `--agent-config`
  (the editor may bind any `--host`/`--port` with agents enabled);
- agent token authentication on every `/api/agent` route, including streams;
- session-token expiry and rotation (renew returns the same token) and
  bootstrap-code rotation, announcements, expiry, and failure lockout —
  a bootstrap exchange with any code string returns the current token.

The config payload then always carries the token, so the workspace connects
keylessly with no bootstrap prompt, and the reported token expiry is `null`.

It does **not** disable correctness or integrity checks: same-origin and
`sec-fetch-site` validation, the server's `Host` validation, request body
bounds, and schema/version/admission validation (including session-version
conflicts) all still apply.

The editor prints a multi-line `WARNING` to stderr at startup whenever the
flag is set. Anyone who can reach the editor can control it and run agents
with your credentials and tool access — use this only on trusted networks.
Without the flag (the default), all of the checks above behave as before.

### OpenCode version compatibility

ACP initialization advertises form elicitation as `elicitation: { "form": {} }`
and omits the unsupported URL capability. Earlier editor builds sent a boolean
for `form`, which is rejected by the strict capability schema in
[ACP SDK 0.21.0](https://github.com/agentclientprotocol/typescript-sdk/blob/v0.21.0/src/schema/zod.gen.ts),
the version pinned by
[OpenCode 1.19.6](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/opencode/package.json).
That failure occurs during the handshake, before model selection or a prompt.

[OpenCode 2.4.4](https://github.com/anomalyco/opencode/blob/v2.4.4/packages/cli/package.json)
uses [ACP SDK 1.6.0](https://github.com/agentclientprotocol/typescript-sdk/blob/v1.6.0/src/schema/zod.gen.ts),
whose schema discards invalid optional elicitation fields. A connection could
therefore appear to work on v2 while failing on v1 and losing form support on v2.
The object-shaped capability works with both schemas.

Direct checks against the official Linux release binaries
`opencode-linux-x64@1.19.6` and `@opencode/cli-linux-x64@2.4.4` reproduced this
difference: v1 rejected the earlier boolean with JSON-RPC `-32602 Invalid params`,
and both versions accepted the corrected object. Automatic discovery using the
production version check and ACP probe returned both runtimes as ready. The
compiled editor was also verified with a fresh shared data directory: both
profiles were ready, with no sessions or runs created. The
checks used isolated configuration/data directories and sent only initialization
requests; they did not create sessions or call a model provider. Regression
fixtures additionally check ordinary conversations, restart recovery, and
negotiated form questions for the reported versions.

#### Existing OpenCode v2 database

There is a separate native database compatibility issue if v2 created the shared
database before v1 was first run. OpenCode 1.19.6 can exit with
`Database is not empty and has no session table` even with the corrected ACP
handshake. Its [migration code](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/core/src/database/migration.ts)
requires a `session` table in an existing database; the
[v2 migration code](https://github.com/anomalyco/opencode/blob/v2.4.4/packages/core/src/database/migration.ts)
also accepts `session_v2`. Direct release-binary checks confirmed that fresh
v1 → v2 → v1 initialization succeeds, while v2 → v1 fails.

Automatic discovery orders initialization to support a fresh shared database.
It does not rewrite an existing database. To use v1 alongside an existing
v2-only database, choose `--agent-config` and set `OPENCODE_DB` on the v1 profile:

```json
{
  "version": 1,
  "profiles": [
    {
      "id": "opencode-v1",
      "command": "opencode",
      "args": ["acp"],
      "env": { "OPENCODE_DB": "opencode-v1.db" }
    }
  ]
}
```

The [database override](https://github.com/anomalyco/opencode/blob/v1.19.6/packages/core/src/database/database.ts)
selects a separate native history database in OpenCode's usual data directory;
its configuration and authentication locations stay unchanged. Existing native
conversation history is not copied into that database. This configuration was
verified with the exact releases after initializing v2 first.

## Session activity and recovery

Right-click a session or open its **⋯** button to open the conversation, attach a
skill to its draft, export its history, or review deletion. The menu acts on the
selected row even when a different conversation is open. The deletion dialog
shows the session title and requires confirmation.

Activity appears beside the working session, inside its conversation and on
individual tool calls. Waiting for a decision, losing the live connection, and
finishing a turn stop the corresponding animation. Reduced-motion mode keeps
the text and static indicators.

A failed turn shows the cause alongside its dispatch status. **Retry** submits
the original prompt against its original diagram/view, with its attachment
policies and the session's current model preference. Double-clicks and lost
acknowledgements resolve to the same new turn. A retry after possible dispatch
requires an explicit review. Existing queued follow-ups stay held until you
choose **Continue queue**.

## Select the LLM model and variant

In **Conversation**, the shared **Runtime / Model / Variant** row selects the trusted agent
connection, a model, and that model's advertised variant. **Variant** sits next to
**Model** and uses the agent's effort or reasoning choices. The refresh icon at the end of the row
is labelled **Load models** before discovery and **Refresh models** afterwards.
Use **Load models** before
the first prompt to open an empty session and load the integration’s catalog.
The host keeps model choices in memory per runtime profile. ACP advertises
variants for one model at a time, so choosing an unseen model discovers its
variants once. Later switches and variant selections use the cached choices.
**Refresh models** fetches fresh choices and invalidates other cached variant lists.
The saved model and variant are reapplied and checked before every request.

Model choices are discovered from ACP session configuration, with compatibility
for agents exposing the older ACP model API. The UI shows provider groups when
the agent supplies them. If the agent does not offer model selection, it displays
**Chosen by the runtime** and you can continue using its default.

Variant names, values, and the current selection come from the connected agent;
there is no fixed list of effort levels. For OpenCode, this is its ACP
`thought_level` selector. A reported **Default** value is a real runtime choice,
not an empty selection. Models without advertised variants use their runtime
behavior. Changing models refreshes the available variants and clears the old
model's saved variant preference. A selected variant is retained across editor
restarts. If the agent later removes it, refresh the choices and select an
available variant, or choose **Clear saved variant** to use the runtime's
reported value, before sending another request. Models without variant choices
show a disabled **Runtime default** control.

Finish or stop active and queued requests before changing the model or variant. If setup
loses its acknowledgement, **Check model setup** retries the saved request
identity. The draft survives reload and Send remains disabled until that choice
is confirmed. **Refresh models** reconnects explicitly; merely opening the
selectors does not poll the provider. Refresh applies the saved model and valid
variant preference before reporting choices, so the variant list belongs to the
model shown beside it.

Runtime diagnostics and agent definition inspection are in **Settings**, also
reachable through **Context & options → Settings**. **Skills** contains prompt instructions.

## Read the conversation

Your requests are right aligned. Agent responses are left aligned, and editor
events and tool activity have their own icons and names. Each message identifies
its purpose and turn; incomplete responses show receiving, waiting or partial
state. Editor/tool events start as compact expandable rows. Submitted-view links
remain inside each request's **Context** disclosure. An **Excerpt** marker in the
message header identifies shortened content without repeating a help paragraph.

The conversation and its supporting sections share one scroll area. **Needs you**,
**Prepared changes**, **Execution**, and **Session details** start collapsed and
show their latest status or context in the summary. Prepared changes keeps its
outstanding review/unknown counts visible beside the latest result. Click the
session's state badge to reveal a pending permission/question or execution details.
Expand **Execution** for Stop and queued-prompt editing.

Prompt and Send/Queue stay visible above the shared Runtime/Model row. Everything
below that row is inside **Context & options**: skills, diagram attachments,
scope/freshness, templates, context inspection, settings and thinking display.
Its summary reflects the current view, selection and attachment/skill counts.

**Context & options → Show thinking** is off by default and remembers your choice for this workspace
in this browser. Enable it to see thinking text emitted by the agent, in separate
**Thinking** disclosures alongside the answer. Expand a disclosure to read it;
its open or closed state stays in place while text arrives. Turning the option
off hides those disclosures while the run and its answer continue normally.
The control changes display only: it does not enable reasoning, change a model's
reasoning level, or produce thoughts when the agent does not emit them. Stored
thinking messages remain part of session history and JSON exports even when
their display is off.

Tabs keep their natural width in the bottom dock, with horizontal scrolling in
narrow panels and arrow-key/Home/End navigation. The initial bottom dock is 420
pixels high (bounded by workspace height); drag its divider, use its keyboard
resize controls, or expand it when more room is needed. A saved height preference
is retained within the current size limits. Wide bottom panels place the composer
beside the conversation and combine the toolbar and tabs when space permits.
Narrow bottom panels reserve enough height for the stacked composer. Empty sessions
show the prompt form once a draft is available.

See the [design, UI and UX review](agent-integration-ux-review.md) for the findings,
implementation decisions and verification scenarios.

## Work across views

1. Open a view and select any objects or edges you want to include.
2. Open **Agent**, choose a probed runtime, and start a session.
3. Write a prompt and optionally attach project skills or diagram excerpts.
   Sending saves relevant pending edits and captures that view/selection.
4. Move to another view. Start another session for independent work, or send a
   follow-up in the existing conversation using the newly current view.
   Every accepted run retains its own submitted context.
5. Use **Sessions** to return to a conversation, open its submitted view, answer a
   request, or inspect its result. The compact global control remains visible
   when the panel is minimized.

One conversation executes one prompt at a time. Different conversations run in
parallel, up to two by default. Additional prompts queue. Queued follow-ups are
editable and cancellable before dispatch. A failed or uncertain run holds its
conversation's follow-ups until you choose to continue them.

The default **latest** context refreshes source guards when the run starts,
while retaining its model/view/selection identities and immutable admitted
diagram snapshot. **Exact** context rejects dispatch if the saved revision or
checksum has changed. Missing models, views, or selected occurrences produce
an explicit failure. Reading current source is a separate agent operation.

## Attach a sub-diagram

Select nodes and/or edges, then drag **Attach selection** from the editing
toolbar into the conversation composer. Clicking the same button, including
keyboard activation, attaches the selection without dragging. The normal canvas
drag still moves objects. Dragging a view from the view tree attaches a whole-view
excerpt.

The drag carries the model/view/occurrence identities selected at drag start.
The host saves and captures that excerpt at drop, generating a graph and SVG
preview from the saved source. An edge-only selection includes its endpoints
without marking them as explicitly selected. The graph records both occurrence
IDs and shared source-object IDs, plus connections crossing its boundary.

Each card offers **Expand preview**, **Open original view**, **Refresh excerpt**,
and **Remove excerpt**. Opening the original restores its selected occurrences
in the current saved view; the card itself remains the captured version. A
request can combine the current view with excerpts from several other views.

### Current excerpts and historical baselines

By default, the host checks that an excerpt's relevant saved source still
matches when you send it. If that source changed, choose **Refresh excerpt**,
**Remove excerpt**, or explicitly **Keep captured version**. You can also select
**Use as historical baseline** before the source changes. This acknowledges the
exact stored capture and allows comparisons with an earlier state, including
when its original selection no longer exists. **Require current source** returns
the card to the default admission check. Refreshing an excerpt creates a new
capture and clears the replaced capture's historical acknowledgement.

The historical choice belongs to the draft and the accepted run; it does not
alter the stored capture. An old snapshot's revision and checksum do not grant
permission to write against today's model. The agent still needs a current
source read and current source guards before preparing a change. Opening the
original view opens its current state; a missing original view is reported
without discarding the retained preview.

Unrelated source-object edits need not invalidate a selected excerpt. Accepted
run attachments stay frozen while queued or running, under either use policy.
Capture limits are visible: 80 focus nodes including selected-edge endpoints,
120 connections, 40 boundary connections, and up to eight attachment records
within a combined 128 KiB snapshot budget. Each snapshot is at most 60 KiB,
including an SVG preview of at most 16 KiB. Large view overviews and previews
disclose truncation.

## Inspect context and capture a visible region

Open **Context & options → Inspect context** before sending to inspect the saved diagram that the
host would capture with the selected scope. The inspector shows the graph and
preview, source and selection identities, exact serialized snapshot and SVG byte
counts, included/total node and edge counts, boundary records, shortened labels
and properties, and any omitted selected occurrences. It also shows the stored
attachments, their current or historical policies, and the combined budget.
These are diagram byte budgets; prompt text and skill instructions are separate.

Inspection saves relevant pending editor edits, then reads through the same
host capture resolver used by submission. The preview API creates no session,
run, stored attachment, admission, or journal event. **Refresh inspection** takes
another observation. Inspection does not freeze a future Send: sending saves
and captures its own context, and checks current-policy attachment sources at
admission. An inspector preview is therefore useful for choosing a smaller
scope, but is not an approval or a reservation of the displayed source version.

On a standard graph canvas, set **Prompt context scope** to **Visible region and
filter** to scope the next prompt, or use **+ Visible region** to retain that
region as an attachment. The editor records world-coordinate viewport bounds,
zoom, and the active visible-filter occurrence IDs before it starts the
asynchronous save. The host resolves the graph from saved source and preserves
that camera/filter provenance. Selection identities remain recorded separately;
offscreen selections do not enlarge the region, and their omissions are shown.
Included edges can bring in their required offscreen endpoints.

Visible-region capture is a semantic excerpt of saved geometry. Membership uses
saved node bounds, saved edge routing points, and endpoint centers; it does not
reproduce every dynamically rendered curve or capture screen pixels. The
viewport controls are disabled for specialized table, estimation, planning,
modeling, and lens renderers that do not expose compatible saved-coordinate
viewport geometry. Use a saved view or selection there.

See [editor-driven scenarios](proposals/editor-agent-harness/editor-driven-scenarios.md)
for selection explanations, cross-view comparison, shared-object impact reviews,
historical baselines, visible regions, background tasks, and history management.

## Activity and recovery

| Activity state | Meaning |
| --- | --- |
| Queued / Starting | Waiting for capacity or establishing the runtime. |
| Running | A prompt is in progress. |
| Needs input / Needs permission | A runtime question or permission request is waiting. The conversation retains its lane. |
| Stopping | Cancellation was requested and termination is being confirmed. |
| Completed | The runtime returned a successful terminal response. |
| Failed / Cancelled | A definite failure or cancellation was recorded. |
| Interrupted / Outcome unknown | The host cannot establish a successful terminal result. Inspect the transcript and relevant receipts before submitting replacement work. |

Accepted prompts, attention requests, direct tool calls, and ordered events are
stored in a private SQLite journal. Browser refresh or navigating away from a
view does not cancel a run. Closing the editor host stops its owned processes.
After a host restart, uncertain dispatched work is recorded and queued
follow-ups remain held; the host never silently resends a provider prompt.

Drafts and pending submission IDs are saved in browser local storage when
available. An interrupted submission is reconciled by its request ID. Reusing
an ID with a different payload is rejected. An unsent draft is never sent merely
because the browser reconnects.

## Dock and accessibility

The panel initially opens on the right when that leaves at least 640 CSS pixels
for the canvas; otherwise it opens below. The right panel shares space with the
Inspector. The panel header provides placement, expand, minimize, and close
actions. Placement and preferred dimensions are remembered per workspace.

Drag the divider to resize. With the divider focused, arrow keys resize by 10
pixels; Shift changes the step to 40 pixels. Home and End choose the current
minimum/maximum; Enter minimizes; double-click resets the dimension. Escape
cancels an active drag. Compact screens use the expanded workspace. Permission
and question forms retain their pending state until the backend accepts an
answer, so a temporary connection failure does not appear as an approval.

## Project skills and ADP definitions

The Skills tab discovers project skill files for the chosen runtime and exposes
their source and digest. **Attach to next prompt** adds the selected skill body
as an explicit user instruction attachment. The host resolves file paths and
verifies the selected content at admission and again at dispatch. A changed
queued skill fails with a refresh explanation. This does not claim that native
OpenCode skill discovery or precedence has been verified.

The ADP inspector accepts JSON or YAML, validates the pinned official schema,
and shows compatibility with a registered profile. It does not execute commands
from pasted definitions. A trusted profile's `adp` binding governs actual
startup; changing a bound definition or effective configuration requires a host
restart and a new session. Runtime provenance records the definition digest.

The initial mapping is explicitly **launcher-only**: ADP describes the selected
binary, ACP carries conversations, and MCP carries tool calls. Flow/evaluation
graphs and the other ADP execution semantics are preserved and reported but are
not executed. The example flow and evaluation entries satisfy the pinned schema;
they do not implement an evaluation function or establish ADP conformance.
See [protocol support and configuration](editor-agent-workspace-protocol.md).

### Prompt templates and approved project skill sets

**Context & options → Templates** offers starting text for explaining a selection, reviewing
dependencies, comparing excerpts, and preparing naming fixes. **Insert template
into draft** appends the selected text while preserving what you have already
written. It does not start a run. Edit the text and choose Send when ready.

A trusted host configuration can define named `skillSets`. If any are configured,
the template dialog lets you explicitly select an **Approved project skill
set**. Each set pins opaque skill IDs to inspected content digests, with optional
source fingerprints. The browser checks the catalog when inserting the set;
the host independently resolves and checks the configured membership when you
send, then rechecks the accepted skill references before dispatch. A changed or
unavailable skill prevents submission or dispatch with an explanation. The set
is recorded separately from individually attached skills and can be removed
from the draft.

An approved set is a deliberate instruction attachment, not an automatic policy
for every conversation or an enforcement mechanism for native tools. The
[configuration example](editor-agent-workspace-protocol.md#trusted-profiles)
shows the required IDs and digest fields. No sets are configured by default.

## Direct MCP tools

The Tools tab uses the full dot-local MCP catalog from the editor's shared
source runtime, plus configured external connections. It displays server and
tool names, schemas, availability, and discovery diagnostics. A supported schema
gets a form; other schemas have a JSON editor. Invocation results and errors are
recorded in activity without starting a model conversation.

Add external servers to `mcpServers` in the trusted configuration:

```json
{
  "mcpServers": [
    {
      "id": "project-tools",
      "type": "stdio",
      "command": "/absolute/path/to/server",
      "args": [],
      "cwd": "/absolute/path/to/project"
    },
    {
      "id": "remote-tools",
      "type": "http",
      "url": "https://tools.example.com/mcp",
      "headers": { "Authorization": "Bearer REPLACE_LOCALLY" },
      "enabled": false
    }
  ]
}
```

Credentials and executable definitions stay on the host. Explicit MCP entries
override native entries with the same ID. `dot-local` is reserved for the shared
built-in connection. The host also discovers supported native OpenCode MCP
configuration and reports gaps. OAuth-owned, managed, plugin-created, or other
unresolved native connections can make the catalog incomplete; the UI does not
claim full effective runtime parity in that situation.

Configured connections are shared rather than created for every conversation.
Catalog discovery is paginated and bounded. A run receives a namespaced snapshot
of its available tools through a revocable loopback MCP credential. Its
`editor_context` and `editor_selection` tools expose prompt-time snapshots;
`editor_attachment` reads only this run's explicit excerpts; `editor_read_current`
explicitly reads newer saved source. For a historical attachment, the latter
reads the current whole saved view and reports the original historical
reference; obsolete captured selections and filters do not constrain that new
read. The stored historical excerpt remains unchanged. A later tool addition appears on the next
catalog refresh and next runtime grant. Navigation does not retarget an existing
grant.

Direct tool execution is real execution. Tool errors are recorded; transport
loss after dispatch is **outcome unknown** and is never automatically retried.
The existing source tools retain their own expected-revision/checksum guards,
prepared changes, and receipts. There is no generic transaction or rollback
across arbitrary MCP servers.

## Review prepared changes

Recognized prepared-change results from the built-in dot-local connection appear
as review cards. The host rereads the native prepared record, retains its exact
operation/validation digests and source guards, and links it to the originating
run or direct tool call. Expand **Prepared changes**, then open a card to inspect
operation pages and omissions.
Apply uses that prepared ID through the existing source service.

The review records its source request ID before dispatch. Repeated requests and
lost responses reconcile against the same durable receipt. Source commit and
projection freshness are separate; a projection problem does not turn a committed
change into a failed source write. Stale proposals require a new preparation.

### Preview changes on the canvas

Choose **Preview on canvas** to open captured before/after geometry for the
prepared batch. The temporary layer uses dashed **Before / − Removed** and solid
**+ Added / Δ Proposed** markings. Its affected-view selector can show other
views of the same model, including occurrences of shared objects, without
navigating away from your working view. Close the preview to resume editing.
Showing it neither applies the prepared change nor changes source or layout.

The host derives this geometry from the exact guarded native prepared batch and
retains it with the proposal. The layer shows that captured base even if current
source has moved on; its current-source observation and apply receipt are
displayed separately. If the exact base was never captured and is no longer
available, the overlay reports that limitation and leaves the native operation
review available.

This is a bounded projection: at most eight views retain geometry within a
96 KiB capture, with omissions shown. Boxes use saved occurrence bounds and
lines use saved bends and endpoint centers. The layer does not reproduce full
notation, dynamic routing, or renderer-specific behavior. Inspect the native
operation pages for exact intent; the overlay adds no review enforcement to
other runtime write routes.

This review surface does not enforce review-only behavior on OpenCode's other
write routes. Native runtime permission policy still applies. Reject dismisses
the local card and does not revoke the native prepared intent. Native merge and
view-evolution plans keep their own review/recovery contracts.

## History, export, and cleanup

Sessions support archive/restore, search, loading older history, and JSON export.
Exports include submitted contexts, attachments, messages, tools, proposals,
retained proposal geometry, and admission identities. Archived sessions must be
restored before new work.

Select a saved session, expand **Session details**, and choose **Delete session…**.
The confirmation names the session and explains that its local conversation,
runs, request history, and associated unsent draft will be removed. **Cancel**
leaves it unchanged. Choosing **Delete session** archives a current session first,
then deletes it with exact session and version guards; an already archived
session can be deleted directly. No session ID needs to be typed.

Active or queued work, pending decisions, model setup, and actionable or
uncertain proposals in that session block deletion. Finish or stop that work
before deleting.
Conversation bodies and attachment captures used only by deleted runs are
reclaimed. Admission tombstones and source/tool receipts remain, so a
late retry cannot dispatch deleted work again. Export before deletion when the
full conversation needs to be retained. Retained proposal receipts survive, but
their captured diagram geometry is removed and cannot be lazily recreated from
that deleted history. Committed diagram and source changes stay in place. This
cleans up the editor's local history; the agent's own transcript is managed by
its runtime.

If the host's acknowledgement is lost, **Check deletion…** remains visible in the
conversation header. It opens the saved target
and **Retry deletion** checks the same request. Its request identity and version
guards survive browser reload, even after the host has removed the session from
the list. Reloading or opening the recovery dialog does not resend the operation.
A session-version conflict requires closing the dialog and reviewing the current
session before trying again.

Removing or replacing a draft excerpt makes it a candidate for **Clean abandoned
excerpts**. Nothing is deleted merely because you remove a card, reload, or wait.
That explicit action checks references in the current and persisted drafts,
pending submissions, and durable reservations from other tabs. The host then
atomically refuses any capture referenced by an accepted run, including completed
runs and historical references. Use session-history deletion for those captures.

Cleanup keeps a stable deletion request ID, so a lost response can be retried
without deleting another capture or recreating the old one. Removed capture IDs
are saved before looking up their digests; a temporary host connection failure
leaves them available for a later explicit cleanup attempt. Other-tab
reservations survive reload and do not expire on a timer. Normal tab departure
releases that tab's reservation; browser back/forward caching keeps it. An abrupt
tab loss can leave references protected until that tab identity is restored.
Protection is published before asynchronous ownership coordination begins; a
crash at that point can leave a provisional reservation without automatic
reclamation.
Storage failures, malformed reservations, or browsers without the required Web
Locks coordination pause cleanup. These safeguards preserve unsent work; they do
not turn drafts into a shared multi-user editing system.

The browser queue is bounded to 128 cleanup candidates and 64 KiB of identity
metadata. The host retains deletion receipts and retired capture admissions so
late capture retries cannot recreate removed data. Receipt/tombstone metadata
continues to count toward the history limit.

## Voice dictation

When a voice-to-text provider is configured, the composer gains a mic
button that dictates into the next prompt: tap it (or press
Ctrl+Shift+V / Cmd+Shift+V), speak, tap Stop, and the transcript is inserted
at the caret for review and editing — it is never sent automatically.
Cancel discards the recording; an all-silent capture is reported instead of
being transcribed. Audio is sent only to the editor host's configured
provider chain (`voiceToText.providers` in the agent configuration, tried
in order); the composer status always shows which provider produced the
text (for example `Transcribed · Local whisper` or `Transcribed · Groq`), so
a cloud fallback is never silent. Two free presets are ready to uncomment
in `examples/editor-agent.config.json`: a fully local whisper.cpp wrapper
(copy `scripts/voice-to-text/whisper-cpp.sh` into the project at that
relative path, or point `command` at its absolute path; needs ffmpeg,
whisper-cli, and a model file via `WHISPER_MODEL`) and a Groq cloud fallback on its free tier
(`GROQ_API_KEY` in the editor environment). When voice is enabled and a provider
has both `actions: true` and interpret capability, short spoken commands are
interpreted into a small allowlist of editor actions:

- Export a view as SVG or open the Mermaid export dialog, optionally for a named view.
- Navigate to a named model or view. Say “find a view where the payment service appears”
  to find a saved view by node or relationship label, optionally narrowed by model or view name.
  only when exactly one view matches; no match or ambiguity leaves navigation unchanged.
- Find text in the current view, step to the next or previous result, or clear Find.
- Zoom in, zoom out, fit the view, or open the Agent, Inspector, or sidebar panel.
- Apply hierarchical layout directly, with an optional direction (down, right, left, or up).
- Select nodes (not edges) in the current view by name, type, or both. Type-only selects
  all nodes of that type. A name selects all nodes tied for the best match, with exact
  matches preferred over prefixes and the type applied as a filter when supplied. No match
  leaves the selection unchanged.

Handled actions run immediately and are announced in the composer. Unhandled commands
stay as dictated prompt text for the agent session.

`voiceToText.enabled` controls both dictation and voice actions. Use `--voice`
or `--no-voice` to override it for a run. `--no-voice` disables both features.

**Migration:** Remove `voiceToText.actionsEnabled`, `--voice-actions`, and
`--no-voice-actions`; the config parser and CLI now reject them. To keep
dictation without voice actions, remove `actions: true` from your providers
or use transcribe-only providers.

While recording, text appears live in the prompt in ~3-second chunks. See
[agent-voice-control.md](agent-voice-control.md) for dictation and
[omni-model-actions.md](omni-model-actions.md) for actions.

By default, dictation includes only spoken words. To keep non-speech sounds as
`{{{...}}}` modifiers, set `"voiceToText": { "modifiers": true }` in the agent
config or pass `--voice-modifiers`. Pass `--no-voice-modifiers` to override the
config and drop non-speech sounds. Voice-command interpretation always uses only
spoken words.

The host console logs each failed provider attempt with details such as an HTTP
status, connection error, or command exit code, never audio, transcript text, or
credentials. The editor still shows the generic provider failure message.

`omni-http` providers receive WAV or MP3 audio. The host converts other formats
to 16 kHz mono WAV, so `ffmpeg` must be installed on the host for WebM/Opus
recordings.

### Configure providers on the command line

Use `--voice-provider <spec>` with `--agent auto` to configure voice without an
agent config file. For example, point the editor at a local Ollama endpoint:

```bash
bun run editor --agent auto --voice \
  --voice-provider 'kind=omni-http;baseUrl=http://127.0.0.1:11434/v1;model=lfm3-omni:latest;label=Local omni;actions=true;capabilities=transcribe+interpret'
```

Repeat `--voice-provider` for fallbacks, up to eight providers in the order
specified. Each spec uses one of two forms:

- Semicolon-separated `key=value` pairs with a required `kind`. Use the same
  field names as in the config file. `actions` takes `true` or `false`;
  `timeoutMs` and `maxAudioBytes` take decimal integers. Separate capabilities
  with `+` or `,`. For command providers, use a JSON array for `args` and a
  JSON object for `env`, or set environment entries with `env.NAME=value`.
- A JSON provider object, for example
  `'{"kind":"command","command":"./scripts/voice-to-text/whisper-cpp.sh","args":[],"env":{}}'`.
  Use this form when values contain semicolons.

Both forms use the config file's provider validation and defaults. For HTTP
credentials, pass only the environment variable **name** via `apiKeyEnv`.
Keep the actual key in the editor process's environment, never in the command line.

With `--agent-config <file>`, CLI providers replace the entire configured chain
for that run without changing `voiceToText.enabled`. Voice defaults to on when
providers are configured, unless the config disables it; `--voice` overrides
that setting. `--no-voice` conflicts with `--voice-provider`. Provider-level
`actions=true` also requires interpret capability and voice to be enabled. If
auto-discovery finds no supported runtime or the agent config is disabled, the
editor continues without the agent workspace.

## Configuration and operational boundaries

| Setting | Default / effect |
| --- | --- |
| `enabled` | `true` in an explicitly loaded configuration or successful automatic discovery; omit both agent CLI options or set `false` in the configuration to disable the feature. |
| `profiles` | OpenCode executable profiles, either explicitly configured or verified from `PATH` by `--agent auto`. |
| `skillSets` | `[]`; optional named project skill sets with pinned content digests and optional source fingerprints, selected explicitly for a prompt. |
| `scheduler.maxActiveRuns` | 2; configurable from 1 to 8. |
| `scheduler.maxQueuedRuns` | 100 workspace-wide. |
| `scheduler.maxQueuedPerSession` | 20. |
| `stateDirectory` | `$XDG_STATE_HOME/dot-local/editor-agent`, falling back to `~/.local/state/dot-local/editor-agent`; a workspace identity subdirectory is added. A relative override resolves against the configuration file. The state parent directory is operator-trusted: keep it private to your account (a symlinked final directory is rejected, but another writer controlling an ancestor could still redirect admission). |
| `defaultChangePolicy` | `runtime`. Unsupported `discuss` and `review_dot_local` modes are rejected. |
| `voiceToText` | Optional ordered voice providers (`command` runs a local CLI filter; `http`/`omni-http` call an OpenAI-compatible service). `enabled: false` disables both dictation and voice actions. When voice is enabled, actions still require a provider with `actions: true` and interpret capability. With no voice configuration, the mic button stays disabled with a setup hint. |

History admission is bounded to 1,000 retained sessions and 64 MiB of stored
records. Activity shows recent history plus pending work; selected sessions
load recent messages with older pages available. Individual assistant messages are capped at
128 KiB, direct tool arguments at 32 KiB, and selected skill attachments at
64 KiB total. Diagram snapshots are capped at 60 KiB, including a preview of up
to 16 KiB. Truncation is shown explicitly. Archive/export/cleanup provide a
bounded retention path.

The journal is separate from authoritative source storage and rebuildable model
indexes. State overrides inside a source storage or the project's `.local` or
`.cache` tree are rejected. A workspace owner lease prevents two hosts from
dispatching the same journal concurrently. A changed journal schema requiring a
newer implementation fails explicitly.

Runtime permissions govern native shell/filesystem/network tools and MCP
execution. Prompt context and scoped MCP credentials are not a sandbox
for the whole OpenCode process. This release does not claim enforced
review-before-apply, dependency-aware scheduling, multi-user collaboration, a
detached daemon that survives host exit, or execution of arbitrary ADP workflows.
These remain expansion directions from the
[feature proposal](proposals/editor-agent-harness/design.md).

## Verification

Run the feature suite and existing editor gates:

```sh
bun run test:editor-agent
bun run test:editor-regressions
bun run typecheck
bun run biome:check
bun run smoke:editor
CHROMIUM_PATH=/path/to/chromium bun run smoke:editor-agent
```

The feature suite covers durable admission/recovery and cancellation, real
SQLite and HTTP/SSE, actual child-process ACP framing and lifecycle, offline ADP
schema validation and binding, skill confinement/provenance, MCP catalog and
dispatch behavior, and editor composition. CLI integration cases cover automatic
discovery of v1/v2 runtimes, one probe per executable, alias deduplication, ready
profiles, ordinary conversations and restart recovery, no-agent fallback,
preflight failures without launches, and cancellation of an initializing child
process. Discovery never sends a provider prompt in these tests.
The UI fixture smoke mounts production
UI, Markdown rendering, and styles with controlled HTTP fixtures; it verifies
prompt-owned context, diagram attachments, queue and attention interactions,
historical choices, context inspection, template insertion, cleanup protection,
history/review surfaces, proposal overlays, runtime probing, direct tools, resizing,
bottom/right/compact layouts, and reconnect behavior. It also checks the thinking
display preference across reload, deletion cancellation and busy-state blocking,
guarded archive/delete ordering, and recovery after a lost deletion response
across browser reload. The
separate host browser smoke launches the compiled editor on a temporary project
with the real HTTP API, source storage, journal, and controlled ACP process. It
checks pending-save ordering, work across two views, follow-up queuing, origin
navigation, and browser reload. Its controlled agent emits separate thinking and
answer updates so the test can verify live disclosure updates, persisted exports,
and display toggling. Actual session deletion and receipt replay preserve committed
source and another session's queued work. Context/service/API tests also cover historical
admission, bounded viewport provenance, exact inspection budgets without journal
growth, trusted skill-set checks, and cleanup idempotency and accepted-run
protection. The host smoke includes saved-source inspection, camera/filter
capture ordering, stale-versus-historical admission, unavailable specialized
viewport controls, and explicit capture deletion. These commands describe the
available checks, not a claim that a local provider has been exercised.

Protocol and UI fixtures do not call a live model provider. Production OpenCode
v1/v2 installations still require a successful local probe and a provider-backed
smoke prompt. Do not interpret fixture compatibility as proof that every runtime
version or native MCP integration behaves identically.
