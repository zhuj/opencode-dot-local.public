# Editor agent workspace

Status: **original design proposal** · Date: **2026-12-02**

The feature is now implemented on this branch; see the [launch guide](../../editor-agent-workspace.md)
and [implementation status](implementation-plan.md). The user's editor-driven
clarification is captured in [ADR 0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md)
and [12 scenarios](editor-driven-scenarios.md): each prompt captures the current
view/selection, conversations may span views, and explicit excerpts retain their
own source links. This replaces session-wide context pinning where proposed below.

Repository baseline:
[`7bfcf3ac`](https://github.com/zhuj/opencode-dot-local/commit/7bfcf3ace796bf87a728bbc5343876d677bd3322).
The proposal is based on current `main`; it does not merge sibling feature
branches. In particular, work on embedded memory content and balanced edge
routing can later supply context/result renderers without changing this
session contract.

## 1. Product outcome

An editor user opens a diagram, asks an agent to inspect or improve it, and
continues working in another view. The first job keeps its original context.
The user can see what is queued, what is executing, what needs an answer, and
what produced a result. Returning to a session restores the conversation,
scope, selected skills, tool activity, and any proposed changes.

The feature also makes project capabilities accessible without a conversation.
The editor can browse project skills and execute MCP tools through typed forms.
The same capability catalog informs agent sessions, so the user can understand
which tools an agent can use.

### Primary example

1. Open **Architecture / Services** and select three nodes.
2. Choose **Ask agent about selection**. The composer shows the view and the
   three selected occurrences, together with the underlying object references.
3. Send “Find missing dependencies and propose the relationships.” The editor
   durably accepts the prompt and immediately returns control.
4. Open **Delivery / Release plan** and start a different conversation:
   “Find tasks without a dependency or owner.”
5. Services continues in the background. The global control shows both jobs.
6. A question from Services becomes **Needs input**, with its original view
   visible. Answering it does not navigate away from Release plan.
7. Review the Services proposal in its conversation. **Open view** is an
   explicit navigation action. Apply supported changes against their reviewed
   version, then inspect the receipt and projection status.

Navigation, agent execution, and source publication are independent operations.
The proposed contracts describe how they remain associated without sharing
mutable “current view” state.

## 2. Scope and requirements

| ID | Requirement | Intended first delivery |
| --- | --- | --- |
| EAH-01 | Optional feature owned by the editor host and browser client. | No agent startup, provider requests, extra listener, or new server capability when disabled. |
| EAH-02 | Initial OpenCode and OpenCode 2 profiles. | Resolve the configured executable, detect its version, negotiate ACP capabilities, and test actual support. A binary named `opencode2` is not a version guarantee. |
| EAH-03 | Integrate the requested Agent Definition Protocol. | Import a pinned-schema ADP manifest through an explicit OpenCode binding; report supported and unsupported semantics. |
| EAH-04 | Stream prompts and answers. | Markdown, tool activity, structured questions, permission requests, supported attachments, and final stop reason. |
| EAH-05 | Expandable and resizable interaction surface. | Right and bottom docking, collapse, expand, restore, keyboard resizing, persistent browser preference. |
| EAH-06 | Continue across views. | Immutable submitted context; session remains pinned when canvas navigation changes. |
| EAH-07 | Global sessions queue and status. | All editor-created sessions and submitted runs in the current host/workspace, including queued follow-ups and direct-tool activity. |
| EAH-08 | Expose project skills. | Discover, inspect, select, and invoke with origin and effective runtime identity. |
| EAH-09 | Expose all available MCP tools directly. | Exhaust paginated discovery for configured/admitted servers; searchable schema-based forms and raw JSON fallback; no model required. |
| EAH-10 | Preserve existing source rules. | Shared runtime, checksums, prepared batches, durable receipts, native subsystem invariants, and scope checks. |
| EAH-11 | Recover without duplicated actions. | Durable admission IDs, event replay, explicit uncertain outcomes, receipt lookup; no automatic replay of ambiguous prompts or arbitrary external writes. |
| EAH-12 | Remain usable while work runs. | Bounded parallelism, background rendering, no focus stealing, no automatic canvas refit or switching, visible attention items. |
| EAH-13 | Respect existing authorization. | Reuse configured allow/deny/ask decisions; explain additional review only when that selected mode or a runtime permission requires it. |

The first delivery is one local editor host serving one configured project.
All its views and browser tabs share the activity registry. Aggregating
unrelated projects, remote multi-user execution, arbitrary agent frameworks,
and automatic scheduled work are later extensions.

**Editor-only** describes the feature's ownership. The browser still needs the
existing local server to launch a process and reach stdio MCP servers. There
is no proposed browser subprocess API. Agent lifecycle code belongs in editor
application modules, not in reusable `src/lib`, semantic object schemas, or a
mandatory OpenCode plugin.

## 3. Protocol decision: ADP, ACP, and MCP

The named protocols solve different parts of the request:

| Layer | Responsibility in this proposal | Explicit limit |
| --- | --- | --- |
| ADP — Agent Definition Protocol | Import a portable agent definition and retain its identity, version, runtime references, declared tools, and declared policies as inspectable configuration. | It does not by itself provide OpenCode's interactive session stream. No native OpenCode ADP runner or full conformance is assumed. |
| ACP — Agent Client Protocol | Negotiate an agent runtime, create/load a conversation, send prompts, receive updates/questions/permissions, and request cancellation. | It does not provide a complete MCP tool catalog to the browser or guarantee durable exactly-once prompt dispatch. |
| MCP — Model Context Protocol | Discover and invoke tools, prompts, and resources through supported server transports. | Tool availability, authorization, idempotency, and transactionality are distinct properties. |
| dot-local editor API | Own admission, activity indexing, context capture, queue policy, event replay, user review, and direct tool invocation. | These are local product contracts, not extensions falsely presented as standard ACP methods. |

Primary evidence and version differences are recorded in
[protocol-evidence.md](protocol-evidence.md). Current OpenCode documentation
describes `opencode acp`; ACP's current v1 and its v2 preview are independent
of OpenCode's own major version. The website and ADP specification disagree on
the maturity label for ADP 0.3.0, so implementation is pinned to source/schema
revisions rather than relying on a marketing label.

### ADP import behavior

The import screen displays the original definition, its schema version, and
an explicit **OpenCode binding**. The binding is dot-local configuration stored
alongside the original manifest; it is not an invented root field in ADP.

The importer validates the entire manifest against its pinned schema. It then
produces a mapping report: **used**, **preserved but not executed**,
**requires configuration**, or **blocks launch**. Selecting a supported binary
execution entry can define the executable and arguments. Models, tool
references, and policies require an adapter mapping to the detected OpenCode
version and current local setup.

Preserving an unsupported evaluation, flow graph, hook, guardrail, telemetry,
or packaging field does not mean the editor executes it. Unsupported mandatory
runtime or policy semantics block the corresponding launch/profile. The user
may explicitly choose a reduced integration after reviewing the difference;
the profile is then labelled as that supported subset, not as full ADP.
Unknown schema fields are rejected by schema validation, not silently deleted.

Import never executes a binary, installs a package, resolves arbitrary remote
imports, or rewrites the user's OpenCode configuration. The user chooses a
local trusted executable during profile setup. Existing trusted profile
bindings do not require approval on every prompt.

If “ADP” in the request was intended to mean “ACP,” disabling the manifest
import surface leaves the runtime/session design intact. Keeping the two
layers separate avoids making that clarification a prerequisite for the rest
of this design.

## 4. Recommended interaction design

### Dock placement

The UI/design review recommends an **adaptive first-open default with a
persistent explicit choice**:

| Situation | Behavior |
| --- | --- |
| Desktop with at least 640 CSS pixels of canvas remaining | Open Agent in the right workspace panel. |
| A wide diagram or insufficient horizontal space | Open below the canvas. |
| User chooses Right or Bottom | Retain that preference. A viewport resize temporarily constrains dimensions without overwriting the preference. |
| User chooses Expand | Use the workspace area for the conversation and activity list; retain canvas state and provide Restore. |
| User collapses the surface | Keep a compact Agent/activity control with active, queued, and attention counts. |
| Compact viewport, currently at or below 760 pixels | Use one temporary workspace surface with an explicit Return to canvas action; do not stack unusable narrow panes. |

The right panel has **Inspector** and **Agent** tabs, with independent
preferred widths. This reuses the existing editor shell. It also makes the
trade-off explicit: the user chooses the bottom dock if they need the
Inspector and conversation visible simultaneously. No third permanent sidebar
is proposed.

Initial design dimensions are a 420-pixel right dock and a 320-pixel bottom
dock. The bottom dock has a 220-pixel minimum, is normally capped at 55% of
available workspace height, and yields to Expand when space is insufficient.
These are proposed usability defaults, not measured optimum sizes. Exact
responsive rules and keyboard behavior are in [ui-design.md](ui-design.md).

### Conversation anatomy

The header displays the conversation name, agent/runtime, execution state,
and origin view. Context chips expose selection, additional references, and
selected skills. The transcript distinguishes the user's prompt, answer,
tool activity, questions, permission decisions, and change proposals.

The composer preserves drafts per conversation or per unsent view draft.
Enter inserts a newline; Ctrl/Cmd+Enter sends, with composition/IME protection.
When a run is active, the primary action becomes **Queue follow-up**. The
queued prompt can be edited or removed until dispatch begins; a running prompt
is not silently edited in place.

The context header uses direct language:

> Working in Services · Viewing Release plan

**New session for this view** starts a separate conversation. **Open origin
view** navigates deliberately. Selecting a queue entry opens its conversation
without changing the canvas.

Following the current view automatically is acceptable only for a new,
unsubmitted draft explicitly marked **Follow current view**. Submission freezes
its context. Existing conversations never change their origin implicitly.

### Global activity

The persistent Agent control belongs in the existing header actions, with no
extra permanent header row. Opening it reveals the session/activity list.
Filters include **Needs you**, **Active**, **Queued**, **This view**,
and **History**. Attention entries remain visible until resolved, not merely
until opened.

A row identifies the session, origin view, current prompt summary, runtime,
elapsed time, and explicit status text. Parent sessions can expand to show
prompt runs, queued follow-ups, and runtime-reported child sessions.
User-initiated MCP calls appear as **Direct tool** activity with a **User**
actor and optional attached conversation.

Counts have distinct units. **Active** counts occupied prompt lanes, including
startup, questions, permission waits, runtime retry waits, and stopping.
**Queued** counts admitted, undispatched prompt runs, including follow-ups;
unsent drafts are separate. **Needs you** counts unresolved attention records,
independently of unread messages and execution state. An item can need input
while still occupying a lane. Direct tool calls have their own activity state
and do not silently consume a prompt lane. These operational counts remain
available even where diagram membership counts are intentionally suppressed.
The exact rules are in [contracts.md](contracts.md#activity-counts).

The interface does not show invented percentages. It may show a provider's
reported phase, plan step, token usage, or cost only with its source and
availability. **Unknown** is preferable to a fake zero or estimated completion
percentage presented as fact.

## 5. Context capture and view identity

A submitted run carries a server-validated context envelope:

| Field | Why it is needed |
| --- | --- |
| Workspace identity and admitted project root | Prevents a browser-supplied path from changing the runtime's project. |
| Model/storage identity and view ID | Resolves the original diagram independently of the currently displayed tab. |
| View label at submission | Keeps history readable after renaming or deletion. |
| Model revision, checksum, and relevant source checksums | Describes the observed baseline and supplies existing mutation preconditions. |
| Selected occurrence IDs and underlying semantic object IDs | Distinguishes a visible card from the shared object it represents. |
| View/filter/query identity and observed membership | Distinguishes a saved/dynamic view from its current visible subset. |
| Context attachments and skill identities/digests | Makes submitted evidence and chosen instructions reviewable. |
| Declared target/write scope | Separates useful context from actual authorization to change sources. |
| Captured timestamp, freshness policy, and digest | Supports queued-run stale-context handling and audit. |

Before capture, use the editor's existing pending-edit/inspector flush path.
Capture the target identity before awaiting that operation. If save fails,
retain the prompt as **Waiting for save** with Retry or **Use last saved
state**; never substitute whichever view is now open. Read-only discussion may
use an explicit unsaved attachment, labelled as unsaved. Source mutations still
require an authoritative saved baseline.

For dynamic views, retain stable view/query identity plus the bounded observed
membership and omissions. Do not equate “selected nodes” with every semantic
object in the model. Include text/semantic references first; attach a bounded
SVG/image only when useful and supported. Existing
`diagram_resolve_view` supplies identity-aware text/SVG; it is not a full
pixel capture of editor decorations. See
[the current handoff contract](../../agent-interface.md#project-resume-discovery-and-view-handoff).

Two freshness policies are proposed. **Latest at start**, the default, rereads
the same origin IDs immediately before dispatch and records a second context
version if the source changed; the prompt shows that update. Deleted targets
or changed target meaning require attention. **Exact snapshot** retains the
captured material for analysis; later publication must still reread and satisfy
current guards. Neither policy changes the scope to the current canvas.

Continuing a conversation captures context for that turn. Attaching view B to
a conversation about A adds an explicit reference; it does not rewrite A's
origin or silently broaden its write grant. Choosing to retarget produces a
new session or an explicitly recorded scope change at a turn boundary.

## 6. Project skills and tools directly in the editor

### Skills

The catalog opens from the composer and from the global Actions surface.
It lists skill identity, display name, summary, source, scope, runtime
availability, and any conflicts or shadowing. Project skills are prominent;
global/inherited sources remain inspectable.

Prefer the runtime's effective discovery. An ACP command announcement can
identify invocable commands/skills, but it does not necessarily give complete
frontmatter, file provenance, or supporting assets. A versioned OpenCode
adapter can supplement it through documented native discovery or confined,
explicitly admitted skill roots. A filesystem-only result is labelled
**Discovered locally — runtime availability unverified** until reconciled.
Do not treat every slash command as a skill.

Selecting a skill adds an explicit reference/instruction choice to the prompt.
Loading follows the runtime's supported mechanism; supporting files remain
relative to the owning skill. Avoid injecting every skill body into every
prompt. Show **Selected**, **Available**, and **Loaded/reported by runtime** as
different facts. A duplicate display name is resolved through the actual skill
ID and source precedence, not an arbitrary alphabetic choice.

The design reuses existing `.opencode/skills` content. No rewritten skill pack
or mandatory plugin is part of this feature.

### MCP catalog

The editor owns a catalog keyed by configured server identity plus tool name.
Identity is not the server's self-reported display name. Discover all pages,
respect protocol/cache versions, and refresh after supported list-change
events or a user request. Every admitted server displays **Ready**, **Needs
authentication**, **Disabled**, **Unavailable**, or **Discovery incomplete**.

“All tools” means every tool returned by the effective configured/admitted MCP
servers within the user's authorization. The catalog does not silently use
dot-local's compact `core` catalog while claiming completeness. The local
full catalog, discovery completeness, server connection status, and runtime
exposure are separately visible. Tool metadata is not authority to execute.

Each tool page provides a schema form, advanced JSON, target/context chips,
input validation, and structured result rendering. Omitted values remain
omitted; empty values are not substituted for absent optional fields.
Unsupported complex schemas fall back to validated JSON. Results retain
text, structured content, images/resources, errors, and explicit truncation.
Large results become bounded previews with retrievable local references.

**Run tool** calls MCP through the editor broker without an LLM. **Ask agent
to use this tool** attaches its qualified identity to a prompt. **Attach result
to session** lets a direct tool result become explicit conversation context.
Direct calls use the same policy and source guards as agent-mediated calls;
they are not an authorization bypass.

### Server ownership and completeness

For dot-local, reuse the existing application MCP composition and model
service. Do not start a second dot-local process with an unrelated configuration.
The current project OpenCode config contains a stdio `dot-local` entry;
the versioned launcher must replace/reroute that entry for the isolated editor
runtime before its first provider turn.

For external MCPs, import effective OpenCode configuration through a tested
major-version adapter or an explicit editor connection definition. ACP alone
cannot enumerate all inherited, plugin-created, or private native tools. If
effective configuration cannot be established, the UI reports the exact
discovery gap; an incomplete catalog is not labelled complete.

The preferred ownership is a broker-managed connection per server,
configuration, and credential scope, with per-run authorization and attribution.
An agent sees a broker-scoped HTTP MCP facade. The implementation needs to
translate supported protocol revisions with SDKs; it must not forward old/new
wire payloads blindly. External server auth stays in its existing credential
flow or the broker's scoped credential store, never in the browser transcript.
Explicit native passthrough is possible for incompatible servers, but its
activity and enforcement limits remain visible.

## 7. Runtime architecture and repository seams

```mermaid
flowchart TD
  UI["Editor: canvas, Agent dock, activity"] --> API["Editor agent API"]
  ADP["ADP definition + OpenCode binding"] --> Broker["Editor broker"]
  API --> Broker
  Broker --> Journal["Local activity journal"]
  Broker --> R1["Isolated ACP runtime: session A"]
  Broker --> R2["Isolated ACP runtime: session B"]
  R1 --> Gateway["Session-scoped MCP gateway"]
  R2 --> Gateway
  API --> Gateway
  Gateway --> Local["Existing dot-local MCP and model service"]
  Gateway --> External["Configured external MCP servers"]
```

The editor broker is an optional application component. It owns profile
resolution, subprocess lifetime, the queue, ACP adaptation, MCP routing,
permissions/questions, durable activity, and browser events.

| Existing source | Reuse or extension |
| --- | --- |
| [editor-cli.ts](../../../src/editor-cli.ts) | Optional feature composition, project identity, lifecycle, clean shutdown. |
| [server/api.ts](../../../src/diagrams/server/api.ts) | Agent API registration and authenticated same-origin event stream alongside existing routes. |
| [server/network.ts](../../../src/diagrams/server/network.ts) | Preserve Host/Origin checks and CSP; add capability protection for agent execution routes. |
| [mcp-runtime.ts](../../../src/app/mcp-runtime.ts) | Share the native source facade instead of competing indexing/writing runtimes. |
| [mcp-http.ts](../../../src/app/mcp-http.ts) | Reuse the pinned SDK transport and modern/legacy compatibility; new agent gateway remains separately scoped. |
| [materialization-server.ts](../../../src/materialization-server.ts) | Compose the existing full set of application tools with the same model service. |
| [main.ts](../../../src/diagrams/client/main.ts) | Thin composition, stable view/selection capture, navigation and refresh integration; do not grow the large entry module into the whole agent feature. |
| [workspace-layout.ts](../../../src/diagrams/client/workspace-layout.ts) | Shared splitter interaction and layout invalidation. |
| [workspace-layout-state.ts](../../../src/diagrams/client/workspace-layout-state.ts) | Versioned preference migration with separate Agent dimensions. |
| [editor-actions.ts](../../../src/diagrams/client/editor-actions.ts) | Discoverable Ask agent, New session, Show activity, and Tools actions. |
| [markdown-ui.ts](../../../src/diagrams/client/markdown-ui.ts) | Existing safe Markdown rendering for responses and skill previews. |
| [prepared-changes.ts](../../../src/diagrams/prepared-changes.ts) | Exact prepared changes, expiry, summaries, and receipt contracts. |

The existing `/api/events` stream invalidates diagram state; it is not a
durable agent message journal. Add a dedicated replayable agent stream instead
of forcing token-level chat updates through graph refresh notifications.
Similarly, `editor-activity.ts` reports short advisory layout leases; it is
not a job queue and must not become one.

### Process isolation

Initially launch one ACP subprocess per active editor conversation, with a
fixed project directory, profile, and session-scoped MCP endpoint/lease.
Default to two active prompt lanes. This trades startup/memory overhead for
unambiguous tool attribution, independent cancellation, and stable permission
scope. OpenCode can technically host multiple sessions in one process, but
its injected MCP configuration is not guaranteed session-isolated.

One ACP conversation has one active prompt. Follow-ups are dispatched in order.
Waiting for input/permission and Stopping continue to occupy their active lane
until the runtime reports a terminal result. The UI explains when attention
requests occupy both lanes. No unverified pause/resume abstraction releases a
still-running prompt.

Idle subprocesses can close after a short configurable grace period; they
count toward the same live-process cap and can be evicted to start ready work.
Loading a conversation reuses its native runtime session only when the agent
advertises and passes the relevant capability. Keep stable editor IDs separate
from runtime IDs and process generations.

Agent-reported child sessions appear beneath the parent. A child conversation
or delegated subagent does not silently acquire a new root queue slot, tool
scope, or direct MCP identity. In the first design, its tool calls are
attributable to the isolated root session unless native metadata proves a
finer attribution. Root cancellation requests a stop and reconciles child
lifetime. A bounded escalation can terminate actually owned descendants;
detached or external effects may remain uncertain. Per-child controls are
capability-dependent.

## 8. Queue, status, persistence, and recovery

The list displays sessions, but the scheduler queues **prompt runs**. Keeping
these separate avoids showing a completed prompt as the end of a conversation.
Run states, transport state, review state, and projection state are independent.
Their exact proposed vocabulary is in [contracts.md](contracts.md).

Default scheduling is FIFO across ready sessions and FIFO within a session.
Two active lanes are a proposed conservative starting point, configurable
after measuring memory and provider limits. A queued item shows its reason:
capacity, earlier turn, missing authentication, or changed context.
Waiting for save is a local draft condition before durable admission.
Priority changes only reorder unsent work. Aging prevents lower
priority items from waiting indefinitely if priority lanes are added later.

Admission and execution are separate. A prompt is **Queued** only after the
broker has durably saved its request ID and payload digest. A retry of that
same admission returns the same run. A different payload with that ID is a
conflict. A disconnected browser can reconnect to the accepted run.

Before dispatch, persist a dispatch intent. There is still an unavoidable gap
between writing to ACP and observing the agent's acknowledgment/result.
Standard ACP does not give the editor exactly-once prompt delivery. After a
crash in that gap, reconcile the native conversation when possible; otherwise
mark **Outcome unknown** and require an explicit new attempt. Never silently
send the same prompt again.

### Local ownership

Use a private editor-agent state directory under
`$XDG_STATE_HOME/dot-local/editor-agent/<workspaceFingerprint>/`, falling back
to `~/.local/state` on the initial Linux host. The state database and bounded
attachment store are authoritative for queue admission and editor activity.
They are separate from reconstructable `.local/.cache/index.sqlite` and from
versioned semantic objects. Explicit export to project memory or a task is a
user action, not an automatic side effect of chatting.

The fingerprint binds the resolved project root and admitted storage
identities. Workspaces moved or relinked after creation require an explicit
recovery mapping, not a guess based on a matching display name. The broker
allows one scheduler owner per workspace journal; another browser or server
connects to that owner or gets a clear already-running result.

OpenCode remains the owner of its native conversation store. The editor keeps
run metadata, context versions, user-visible messages/events needed for its
queue, outcomes, and references to native session IDs. It does not scrape or
edit OpenCode's private database.

Browser preferences contain docking and local presentation choices only.
Keep unsent drafts in bounded browser IndexedDB, keyed by workspace and
session/local-draft ID, including original context choices and any pending
admission key. Restore drafts after refresh without autosending; clear them
only after admission is acknowledged or reconciled. A session draft cache
is separate from authoritative queued runs.
Queued prompts and approval decisions are not solely in localStorage. Browser
close does not cancel accepted work while the local editor host remains
running. Host termination interrupts owned active runs; restart restores
history and reconciles outcomes. A surviving autonomous daemon is a later,
explicit feature.

### Bounded delivery

Use one agent event stream per browser connection, carrying workspace sequence
numbers, session/run IDs, event IDs, and process generations. Reconnect from a
cursor; if the retained event window is gone, fetch a snapshot and continue
from its sequence. Deduplicate committed journal events by sequence/ID,
including valid history from older process generations. Reject late live
runtime callbacks that try to update current state after their generation
ended. Commit terminal events before announcing them. Coalesce streaming deltas and render only the
visible conversation; an inactive view receives status summaries.

Set payload, queue, attachment, and history budgets. The journal must never
prune active jobs, unresolved decisions, or receipt references needed for
unknown outcomes. Completed history has a configurable retention policy;
truncation is visible. No per-session tight polling loop or full model fetch
on every token is proposed.

## 9. Applying changes while other work continues

The user can choose the session policy:

| Policy | Expected behavior | Conditions |
| --- | --- | --- |
| Discuss / inspect | Answer from admitted context and read-capable tools. | Mark as enforced read-only only if tested runtime settings block shell/file/native/external write paths too. |
| Review changes — recommended initially | Produce supported prepared dot-local changes and a review card; apply after the user's review action. | Gateway policy controls the relevant tools; alternate writes are restricted by the verified runtime profile. |
| Apply within granted scope | Perform configured, already-authorized operations and report receipts; request input only where runtime/broker policy returns ask. | Scope and effective permissions are visible before submission; there is no blanket new permission grant. |

A browser label or prompt instruction is not an enforcement mechanism.
If an OpenCode version/plugin cannot restrict an alternate write route, the
editor either disables the corresponding constrained mode or labels the
profile's actual direct-runtime behavior. It never promises that every change
waits for review while native shell tools can already modify the sources.

For supported diagram mutations, use the existing exact
`diagram_preview_changes(..., prepare:true)` result. A review card records the
change set ID, source/view impact, base guards, expiry, and operation summary.
**Apply** submits that ID and one stable mutation request ID. It does not ask
the model to regenerate an approximation of the approved change.

The review must disclose affected shared semantic objects and other known
views. A layout change to one occurrence is different from editing the shared
memory/task/class represented by several views. Source-specific changes use
their own existing proposals/guards and may produce partial outcomes rather
than a cross-subsystem atomic transaction.

Model/storage publication uses existing write coordination and checksum
guards. No model lock is held for an entire LLM turn. Two sessions may reason
in parallel; their writes can conflict even when their views differ. The
losing proposal becomes **Outdated — refresh and review**, not an automatic
last-writer-wins update.

A missing HTTP response after apply is reconciled with the existing durable
receipt. Source commit and diagram projection remain separate: **Applied ·
View updating** is legitimate. A failed projection is not a reason to repeat
the source mutation.

Stop requests cancel future/active computation. They do not undo already
committed changes or unsend external actions. Discarding an unapplied proposal
does not alter sources. Reverting an applied result is a new guarded operation,
offered only where the underlying subsystem provides a valid reversal. The
browser's current-view undo stack is not a reliable global agent rollback log.

Generic external MCP tools need their own semantics. If a tool has no
prepare/preview contract, show its exact invocation and required authorization;
do not manufacture a reversible preview. An ambiguous timeout is
**Outcome unknown**. Retry only when an actual idempotency/receipt contract or
verified read-only operation makes that safe.

## 10. Permissions, execution exposure, and local configuration

An opt-in editor host can execute a configured runtime and MCP tools, which
is more powerful than rendering diagrams. Keep initial support loopback-local,
preserve existing Host/Origin/CSP controls, and add an authenticated
browser/host session and CSRF protection for agent routes. The existing
non-loopback editor warning is not authentication.

Launcher/process-control endpoints accept registered profile/server IDs and
admitted workspace IDs, never arbitrary executable paths, launcher commands,
credentials, or unrestricted working directories. A legitimately exposed
MCP tool can have a command-like schema argument; that remains exact tool
input governed by the tool's policy, not a bypass into the launcher.
Spawn executable plus argument array with no shell
interpolation. Profile configuration changes are treated as executable setup,
not silently trusted text imported from a repository or an ADP URL.

Create random short-lived gateway credentials bound to the owning workspace,
session, process generation, and effective grants. Revoke them on process
termination or policy change. Keep credentials out of URLs, logs, artifacts,
and frontend responses. MCP transport uses an authorization header; a route
may include an opaque nonsecret session handle for routing.

Both direct and agent-mediated calls obey host/broker policy, their explicit
caller or session grant, server authorization, and source invariants.
Agent-mediated calls additionally obey runtime permissions. A direct tool
call has no native agent permission request; any imported OpenCode-policy
equivalence must be verified, or the UI uses an explicit separate direct-tool
policy. Unknown mappings never masquerade as permission parity. A manifest
can narrow or describe permissions but cannot grant them by itself. Existing
allow decisions do not gain a redundant click at each hop. A permission request
is deduplicated and answered once with its real runtime choices; unknown
choices are not invented as “allow always.”

Questions and permission requests identify the session, target, tool, and
requested action. They persist as attention items. If the originating runtime
dies or cancels, their buttons become expired; a late response cannot authorize
another run. Multi-tab responses use a compare-and-set decision version.

Render answers, skills, and tool content through the existing sanitized
Markdown path. Resource links require an admitted scheme and explicit fetch;
text returned by tools cannot add privileges, change the selected view, or
silently start a profile.

No model/provider is installed or selected by the editor. Reuse the user's
OpenCode configuration and credentials. Model/effort controls appear only
when reported by the runtime. No telemetry or remote export is introduced by
this proposal. Network connections remain those required by explicitly
configured runtimes, providers, and MCP servers.

## 11. Error and edge-case decisions

| Situation | User-visible behavior and recovery |
| --- | --- |
| OpenCode missing or incompatible | Keep editor working; show executable/profile diagnostics and Setup. No automatic download. |
| Provider login required | Keep the queued prompt. Run only a supported native auth flow; then renegotiate and continue the same queued admission. |
| Browser reload or second tab | Load the same activity registry; restore events by sequence, not by resending prompts. |
| Runtime crash | Mark affected in-flight outcome interrupted/unknown; preserve transcript, receipts, and queued follow-ups. |
| Source/view renamed | Resolve by stable IDs and retain the original label in history. |
| Origin view deleted | Conversation stays readable; Open view explains unavailable target; follow-up mutation requires an explicit new target. |
| Save pending or invalid inspector edit | Keep draft and original target; require saved context or an explicit last-saved/unsaved-read choice. |
| Provider rate limit | Show reported retry delay; avoid simultaneous broker and runtime retries. |
| One session needs permission | Show global attention; other available lanes keep working. |
| Both lanes need input | Explain capacity is occupied; answer or stop a session. No hidden infinite processes. |
| Prepared change expires | Disable apply and offer refresh/replan with a new review. Existing committed receipt remains valid. |
| Source lock contention | Show Waiting for storage with the existing bounded retry policy; distinguish it from a stale-content conflict. |
| External tool timeout after dispatch | Outcome unknown; inspect the external system or its receipt before starting another mutation. |
| Runtime skill/MCP configuration changes | Mark the profile/catalog stale; refresh at a safe turn boundary, retaining exact run provenance. |
| Direct MCP call while agent writes | Reuse authorization, serialization, and source guards; actor remains User. |

## 12. Expansion proposals

Priority is based on this user's cross-view workflow and existing repository
capabilities, not on measured usage statistics.

| Priority | Expansion | Value | Dependency / constraint |
| --- | --- | --- | --- |
| High | Ask about selection, current view, memory card, source object, or edge | Precise prompts without manually reconstructing context. | Stable semantic/occurrence references and bounded context. |
| High | Visual before/after review with affected-view links | Makes background changes easy to inspect. | Prepared changes and shared-object impact disclosure. |
| High | Save useful answer as memory, decision, annotation, or task | Connects conversation outcomes to project work. | Explicit action through existing native MCP tools and provenance. |
| High | Batch the same prompt over selected views | Directly extends “ask here, move on.” | One independent run/context per view, bounded concurrency and clear conflicts. |
| High | Session search, bookmarks, labels, and per-view history | Makes many parallel conversations manageable. | Durable journal, retention policy, stable links. |
| High | Follow-up dependencies: run B after A succeeds/applies | Supports review then implementation workflows. | Explicit dependency state, no implied success from model completion alone. |
| Medium | Specialist presets: architect, reviewer, planner, diagram assistant | Reduces repeated agent/skill setup. | Ordinary reusable profiles and project skills; no hidden extra agents. |
| Medium | Compare/fork proposals from two agents | Supports alternative architecture or layout choices. | Advertised native fork or explicit new-session context; separate change sets. |
| Medium | Budget controls and resource-aware concurrency | Keeps local hardware/provider consumption predictable. | Reliable usage reporting, explicit unknown costs, admission limits. |
| Medium | Unified queues across multiple local project hosts | Useful once per-workspace behavior is stable. | Explicit workspace ownership and authentication; no shared mutable cwd. |
| Medium | Detached local daemon | Keeps work running after editor host exit. | Separate lifecycle, auth, recovery, upgrade, and shutdown design. |
| Medium | MCP resources/prompts and optional richer result apps | Makes tool results more useful than raw JSON. | Capability negotiation, safe rendering, isolated UI contracts. |
| Later | Full ADP runner/conformance, composition, packaging and evaluations | Broader agent portability. | Actual framework mappings and conformance work; not an OpenCode launch synonym. |
| Later | Remote/shared team sessions and approvals | Collaboration across users. | Identity, authorization, attribution, storage isolation, and conflict model. |
| Later | Scheduled or event-triggered sessions | Repeatable checks on model changes. | Explicit user configuration, deduplication, cost bounds, and loop prevention. |

## 13. Decisions needing owner direction

These are nonblocking design choices with proposed defaults:

| Question | Recommended default | Alternative |
| --- | --- | --- |
| Did ADP mean manifest support or only editor connectivity? | Preserve ADP import/binding plus ACP transport in the design. | Ship ACP-only first if “ADP” was a naming mix-up. |
| Right or bottom as the usual dock? | Right when useful canvas width remains; bottom fallback; remember explicit choice. | Prefer Bottom everywhere for especially wide diagrams. |
| How should background writes finish? | Review supported changes initially, with an explicit Apply within granted scope mode. | Default to configured automatic writes after runtime enforcement is verified. |
| How much parallel execution? | Two active sessions, configurable. | One for constrained resources, more after profiling. |
| What does “all sessions” include initially? | All editor-created sessions/runs in the current project host; optional import of native sessions. | Aggregate unrelated projects/runtimes in a later global hub. |

No human specialist approval is implied. Architecture, visual design/UI, and
UX were reviewed by parallel assistant specialists; their findings and remaining
uncertainties are recorded in the accompanying files. Proposed implementation
and verification work is in [implementation-plan.md](implementation-plan.md).
