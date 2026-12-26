# Editor agent contracts

Status: **original proposed application contracts**, 2026-12-02. Current
implemented types and routes are in [contracts.ts](../../../src/diagrams/agent/contracts.ts)
and [agent-api.ts](../../../src/diagrams/server/agent-api.ts). This planning document
includes future fields/endpoints and does not define ACP standard methods.

The later user clarification is implemented by [ADR 0005](../../decisions/0005-editor-prompt-context-and-diagram-attachments.md):
every Send captures the current view/selection; session origin is historical;
server-resolved diagram captures are attached by opaque ID. Admitted snapshots
remain immutable while dispatch guard observations can refresh.

See [design](design.md), [protocol evidence](protocol-evidence.md), and
[UX scenarios](ux-scenarios.md).

## 1. Identity and ownership

| Record | Identity / ownership | Relevant fields |
| --- | --- | --- |
| Workspace | Opaque ID bound to resolved project and storage identities | Root, admitted storage identities, fingerprint version, journal location. |
| Profile | User-selected local configuration identity | Adapter, executable binding, declared ADP source/digest, config digest, policy revision, detected version, negotiated capabilities. |
| Session | Editor UUID; belongs to one workspace and an origin context | Title, origin model/view IDs, original label, profile ID, native session reference, archive flag, timestamps. |
| Run | UUID; one submitted prompt turn in a session | Admission key, immutable submitted payload/digest, session turn sequence, state, context versions, dispatch intent, attempt relation, outcome. |
| Context | UUID and digest; immutable per capture | Workspace/model/view, selection occurrences and source objects, observed guards, filter/query, attachments, skills, scope, freshness policy. |
| Draft | Browser-local ID keyed by workspace/session; not a job | Text, original context choices, selected skills, local attachment handles, pending admission key, last edit time. |
| Message | Stable local UUID; optional native message ID | Session/run, author, structured content, complete/incomplete state, replay generation, tool/proposal links. |
| Tool invocation | UUID, scoped qualified server/tool identity | Actor user/agent, session/run when known, arguments digest, effect policy, call state, result, external idempotency/receipt support. |
| Attention request | UUID plus runtime request identity and process generation | Question/permission/conflict/auth/review, concrete options, target, pending/resolved/expired state, decision version. |
| Proposal | Stable reference to the actual underlying prepared/native proposal | Type, owner, base guards, digest, expiry, apply request ID, receipt and projection status. |
| Event | Monotonic workspace sequence plus UUID | Session/run IDs, type, timestamp, payload, process generation, schema version. |
| Read marker | Browser/user-local cursor | Workspace/client identity, session, last observed sequence. Opening a session changes unread state, not unresolved attention. |

Editor IDs do not change when a process restarts. A native session reference is
`{adapterId, runtimeVersion, nativeSessionId, projectIdentity}`. Process
generation is a separate monotonically increasing number. Reject late live
callbacks from an old generation even if their native request IDs happen to
match. Committed journal history from earlier generations remains valid.

Multiple views can refer to one shared object. A view ID is not a transaction
boundary or proof that two jobs have disjoint write sets.

## 2. Context shape

Illustrative TypeScript describes the design. Runtime schema implementation
will use repository conventions and exact existing identifier/guard types.

```ts
interface AgentRunContext {
  id: string;
  workspaceId: string;
  modelId: string;
  view: { id: string; labelAtCapture: string; kind: "saved" | "all" | "dynamic" };
  capturedAt: string;
  observed: {
    modelRevision: number;
    modelChecksum: string;
    sources: Array<{ ref: string; checksum: string }>;
  };
  selection: Array<{
    kind: "node" | "edge";
    occurrenceId: string;
    sourceRefs: string[];
  }>;
  visibleScope?: {
    filterDigest?: string;
    queryDigest?: string;
    includedOccurrenceIds: string[];
    omittedCount: number;
  };
  attachments: Array<{ artifactId: string; digest: string; unsaved: boolean }>;
  skills: Array<{ runtimeId: string; sourceRef?: string; digest?: string }>;
  scopeId: string;
  freshness: "latest_at_start" | "exact_snapshot";
  digest: string;
}
```

Server resolution uses admitted workspace IDs. Absolute project paths come
from the host, not from a prompt payload. References and selections are checked
against the captured model/view. Missing or omitted content stays explicit.
The host enforces payload budgets and does not expand linked views or every
skill recursively.

Keep both `submittedContextId` and `dispatchContextId` when refreshing at
dispatch. A source change can update evidence for the same stable target; it
cannot silently widen the grant, replace deleted objects, or make a different
view the target. An unsaved-context discussion is labelled as such and cannot
supply authoritative mutation guards.

## 3. Execution state and transitions

### Draft and admission

Drafts are not queued runs. Store a bounded local draft cache in browser
IndexedDB, keyed by workspace plus session or unsent draft ID. Include original
context choices and the pending admission key. Restore without autosending;
clear after admission is acknowledged/reconciled, not merely after a network
request is sent. A missing browser cache never removes a server-accepted run.

A click on Send first copies the currently visible model/view and selected
occurrence IDs, then flushes/captures that target. A pending/failed save is a local **Waiting for save** draft with its
text retained. The host admits only a validated prompt/context.

An admitted run starts as `queued`, with a reason when it cannot dispatch.
Its request ID and payload digest are durable before the HTTP 202 response.
Client timeout during admission is reconciled by that request ID.

### Run state

| State | Meaning | Permitted next steps |
| --- | --- | --- |
| queued | Durably accepted; no prompt sent to runtime | Edit/cancel unsent input; dispatch when eligible; needs-context/auth hold with reason. |
| starting | Runtime/session initialization in progress; slot occupied | running, queued with explicit setup hold, failed, stopping. |
| running | Prompt dispatched; runtime has not returned terminal result | waiting_input, waiting_permission, retry_wait, stopping, completed, failed, interrupted, outcome_unknown. |
| waiting_input | Live runtime question needs an answer | running after accepted answer; stopping; terminal runtime failure/cancellation. |
| waiting_permission | A concrete live permission request awaits its real options | running after decision, stopping, failed/cancelled if runtime ends. |
| retry_wait | Runtime reports a retry/backoff for the existing turn | running or terminal; broker does not also resend that prompt. |
| stopping | Cancellation requested; final outcome is not yet confirmed | cancelled on acknowledgment; completed if it won the race; interrupted/outcome_unknown after bounded escalation. |
| completed | Runtime returned a terminal normal stop | Session can accept another run; review/projection may remain pending. |
| failed | A definite failure was reported | Inspect diagnostics; explicit new attempt, or continue with another prompt. |
| cancelled | Host removed an unsent run before dispatch, or runtime confirmed cancellation before normal completion | Already committed effects remain; stopping an active turn holds its follow-ups until Continue queued prompts or Discard queued prompts is chosen. |
| interrupted | Process/host ended; incomplete work is known, individual effects are reconciled separately | Inspect/resume conversation or create an explicit new attempt. |
| outcome_unknown | Dispatch or an external effect may have happened but cannot yet be reconciled | Inspect native history/receipts/external system; no automatic replay. |

Continue queued prompts releases held, never-dispatched follow-ups. It does
not resume a cancelled ACP prompt or imply a general Pause/Resume capability.
Removing one unsent queued item does not automatically hold unrelated later
turns; explicit dependencies, if any, determine their readiness.

An execution stop reason (end turn, refusal, token bound, cancellation, error)
is retained separately from the normalized state. A normal stop is not proof
that a requested architecture change is correct or that all proposed edits
were applied.

One prompt per session is active. The initial lane cap is two across sessions.
`starting`, `running`, `waiting_input`, `waiting_permission`, `retry_wait`,
and `stopping` count against it. An idle process can retain session state
briefly, but is evicted before it blocks a ready job; total live subprocesses
remain bounded.

A parent session with terminal output may still have native child work. The
adapter must reconcile child lifetime before claiming the owned process is
idle or releasing it. Unknown delegated work is not counted as safely stopped.

### Orthogonal state

| Axis | Proposed values | Example |
| --- | --- | --- |
| Browser/host transport | connected, reconnecting, offline | “Reconnecting · last seen Running” preserves uncertainty. |
| Review | none, pending, applied, rejected, outdated, expired, partial | A completed answer can have a pending proposal. |
| Projection | not_applicable, current, pending, failed | An applied source change can have a failed diagram projection. |
| Attention | pending, resolved, expired | Reading a question does not resolve it. |
| Unread | last-seen sequence per session/client | A read result may still need review. |
| Native configuration | verified, changed, incompatible, incomplete | A profile whose executable changed needs reprobe at a safe boundary. |

User-facing groups are **Needs you / Working / Queued / Done**. The first
group derives from unresolved attention, not from one overloaded execution
enum. Queue order and display grouping are independent.

### Activity counts

| Count | Unit and derivation |
| --- | --- |
| Active | Occupied prompt lanes: `starting`, `running`, `waiting_input`, `waiting_permission`, `retry_wait`, and `stopping`. The label is not limited to currently generating text. |
| Queued | Admitted, undispatched prompt runs, including queued follow-ups. A session with three accepted follow-ups contributes three. Unsent drafts and failed prerequisite saves contribute zero. |
| Needs you | Unresolved attention records, independent of unread state, run state, and projection state. Several concrete decisions in one session can contribute several records. |
| Sessions | Conversation records in the stated scope/filter; not the number of prompt runs. |
| Unread | Records newer than the client's stored last-seen sequence, with the displayed unit identified. Opening a conversation does not resolve its attention. |

These are not mutually exclusive totals. A session in Needs you can still
occupy an active lane and contain queued follow-ups. Keep drafts in a separate
Drafts section or outside execution grouping. Direct tool invocations appear
in the global activity snapshot and can contribute attention, but have their
own bounded execution capacity rather than using ACP prompt-lane counts.
Counts for operational activity are independent of diagram membership-count
visibility preferences. Events and snapshots use the same derivation and
sequence boundary so reconnecting does not momentarily show false free lanes.

## 4. Durable storage and scheduling

Proposed private location:
`$XDG_STATE_HOME/dot-local/editor-agent/<workspaceFingerprint>/state.sqlite`.
On Linux, use `~/.local/state` when XDG_STATE_HOME is unset. Resolve/validate
an explicit state directory if the user overrides it. Store bounded artifacts
adjacent to the database; use restrictive local permissions.

The database is an operational journal, not a graph projection. Do not mix it
with the rebuildable source index or lock database. Use short transactions;
never hold a database/source lock while waiting for an LLM or user response.

Suggested tables and constraints:

| Table | Essential constraints and access paths |
| --- | --- |
| sessions | Primary ID; workspace/profile; origin IDs; updated/archived indexes. |
| contexts | Immutable digest, workspace, capture metadata; large content in attachment store. |
| runs | Unique `(session_id, turn_sequence)`; FK contexts; indexes on state/queue position and session/time. |
| admission_keys | Unique `(workspace_id, operation, request_id)`; payload digest and resulting record ID. |
| events | Increasing workspace sequence, unique event UUID; session/run indexes; bounded retention. |
| messages | Stable message ID, session/run ownership, optional native identity/replay generation. |
| tool_invocations | Qualified connection/tool ID, actor, args digest, result/receipt reference; session/run index. |
| attention_requests | Unique live native request plus process generation; decision version; pending index. |
| decisions | One accepted decision per attention request/version; original options and actor preserved. |
| proposals | Native/prepared reference, base guards, expiry, apply intent and receipt; pending index. |
| attachments | Digest, local opaque path, mime type, byte count; explicit ownership/retention. |
| scheduler_owner | Workspace/process ownership lease and generation; short-lived acquisition heartbeat. |

Schema details are to be implemented with migrations and existing SQLite
facilities; this proposal does not add a second database framework.

The dispatcher atomically claims an eligible run and persists a dispatch
intent, then starts/sends outside the transaction. Only the elected workspace
scheduler dispatches. A stale-owner takeover first reconciles all dispatching
and in-flight runs. It cannot reset them to queued indiscriminately.

Queue cancellation before dispatch is definite. Once a dispatch intent exists,
cancel is coordinated with the owning process. A queued follow-up can be
edited using its `expectedVersion` until the claim; concurrent edit versus
dispatch is a conflict, not a race to send two different messages.

Defaults should include a finite total pending-run limit and a per-session
follow-up limit (initial trial values: 100 and 20). Reject overflow before
admission with text retained. Retention may prune completed content after a
configured interval; active/unknown/attention records and needed receipt
references are pinned. Data truncation and history deletion are explicit.

## 5. Proposed browser API

All routes below are optional, local editor routes. Require the authenticated
browser/host session and same-origin/CSRF checks for mutations. Reuse existing
request IDs/error envelopes where possible. Scope every lookup to the admitted
workspace; never authorize by guessing a UUID.

| Method and route | Input / purpose | Result |
| --- | --- | --- |
| GET /api/agent/capabilities | Host feature and contract version | Enabled status, runtime profiles, policy support, budgets, discovery state. |
| GET /api/agent/profiles | Safe profile metadata only | Names, version/probe state, supported capabilities; no env/credentials. |
| POST /api/agent/profiles/:id/probe | Registered trusted profile ID | Asynchronous probe activity; no arbitrary command/path body. |
| POST /api/agent/definitions/validate | Admitted ADP file/reference plus binding ID | Schema and compatibility report; no execution. |
| GET /api/agent/sessions | Cursor, state/origin/search filters | Bounded session summaries and authoritative sequence. |
| GET /api/agent/activity | Cursor, kind/status/origin filters; active snapshot option | Sessions/runs, unassociated direct tool calls, attention items and counts with a coherent snapshot sequence. |
| POST /api/agent/sessions | Admission key, profile, origin identity | Idempotent empty conversation; runtime launch remains lazy. |
| GET /api/agent/sessions/:id | Cursor for messages/runs | Session, transcript page, attention/proposals, next cursor. |
| PATCH /api/agent/sessions/:id | Expected version, rename/archive | Metadata only; archiving active work requires explicit stop or continues visibly. |
| POST /api/agent/sessions/:id/queue | Admission key, expected version, continue/discard held prompts | Explicitly controls never-dispatched follow-ups; does not resume a cancelled runtime turn. |
| POST /api/agent/sessions/:id/runs | Admission key, prompt, context, expected session version | 202 after durable admission; same key/digest returns same run. |
| GET /api/agent/admissions/:requestId | Operation + admitted workspace | Accepted record, or no committed admission at this observation; retry only with the same key because an earlier request may still commit. |
| PATCH /api/agent/runs/:id | Expected version, queued edit/priority | Only unsent run; 409 if dispatch claimed it. |
| POST /api/agent/runs/:id/cancel | Admission key, current run/generation | Idempotent stop intent; final outcome arrives later. |
| POST /api/agent/attention/:id/answer | Admission key, request version, real option/answer | One accepted answer; stale/expired decision returns 409. |
| POST /api/agent/proposals/:id/apply | Stable apply request ID, reviewed digest | Async application using the existing native/prepared contract. |
| POST /api/agent/proposals/:id/reject | Expected proposal version | Discards only an unapplied proposal. |
| GET /api/agent/skills | Profile/session, query/cursor | Effective skill records with origin, availability and completeness. |
| GET /api/agent/skills/:id | Opaque resolved source identity | Confined sanitized content/metadata; no arbitrary path reads. |
| GET /api/agent/tools | Server/profile/query/cursor | Namespaced tool catalog, schema, policy, protocol and completeness state. |
| POST /api/agent/tool-invocations | Admission key, qualified tool, schema version, exact args/context | 202 direct-tool activity; underlying MCP invocation runs asynchronously. |
| GET /api/agent/tool-invocations/:id | Opaque invocation ID | Status and bounded structured result/receipt. |
| GET /api/agent/artifacts/:id | Admitted artifact + range/page | Safe bounded content; validated mime/download behavior. |
| GET /api/agent/events | Workspace cursor or Last-Event-ID | Multiplexed SSE stream; snapshot-required control if cursor expired. |

These are intent-level endpoints. Browser requests do not remain open for
the whole provider turn or an arbitrary long-running external tool, which
also avoids conflating the existing HTTP request timeout with job timeout.

Typical errors distinguish malformed input (400/422), unauthenticated or
forbidden access (401/403), stale context/version (409), payload budget (413),
queue/admission limit (429), and temporary host/storage unavailability (503).
A tool's reported domain failure remains a tool result, distinct from a broken
HTTP connection.

Importing native OpenCode sessions is a separate explicit action, capability
gated and filtered by project. It must not enumerate unrelated private
conversation history by default. Import creates local metadata, not copies of
private runtime database files.

## 6. Event and replay contract

Illustrative event:

```json
{
  "schemaVersion": 1,
  "eventId": "evt_opaque",
  "sequence": 284,
  "workspaceId": "ws_opaque",
  "sessionId": "session_opaque",
  "runId": "run_opaque",
  "processGeneration": 3,
  "type": "run.state_changed",
  "timestamp": "2026-12-02T10:00:00Z",
  "payload": { "state": "waiting_input", "attentionId": "attention_opaque" }
}
```

Proposed event types include session/run creation and updates, message
deltas/completion, tool invocation/update, question/permission requests and
resolution, proposal changes, source receipt/projection updates, catalog
invalidations, and transport/probe diagnostics.

Sequence numbers order persisted events within one workspace. Native ACP
notifications lack a durable editor cursor; the broker assigns one. The
frontend deduplicates committed history by event ID/sequence, regardless of
its historical generation. The broker rejects stale live runtime callbacks
and decisions from ended generations before they alter current run state.

On reconnect, receive retained events after the last committed cursor. If
the gap exceeds retention, the server sends a reset instruction; the client
loads a coherent activity snapshot with sequence S and subscribes after S.
That snapshot includes active direct-tool invocations without a session,
unresolved attention, sessions and runs; those calls must not vanish on reload.
The server
must close the snapshot/subscription race through a retained journal, not
through timing assumptions.

Persist user prompts, terminal message content, state/attention decisions,
and publication receipts. Streaming chunks may be batched to bound writes.
If the host dies between chunk batches, retain an explicitly incomplete
message and reconcile native history; do not claim every transient token
survives. Deduplicate `session/load` history by native message IDs when
available; otherwise replace a replay generation as a whole after it is
complete rather than heuristically concatenating duplicate text.

Browser reconnect does not restart a process. ACP reconnect/relaunch does not
resubmit a prompt. Native resume/load behavior is capability dependent and
is used only after checking in-flight status and local reconciliation.

## 7. MCP ownership, attribution, and permission requests

Qualified tool identity is `(connectionId, exactToolName)`. Preserve original
server name, tool schema digest, and negotiated MCP revision. Agent-facing
name encoding must be deterministic and reversible without collisions.

An isolated ACP process receives a stable HTTP MCP gateway binding for its
own editor session/generation. The bearer credential stays in server/runtime
configuration; it is not an event payload or a URL query parameter. A direct
browser invocation is a separate actor authenticated by the browser session.

At dispatch, the gateway validates workspace, current generation, effective
scope, exact tool/arguments, and live policy. Native source/tool code performs
its own validation. Discovery, permission decision, and execution are distinct
steps. Policy changes can stop new calls without silently modifying an
already-reviewed intent.

Runtime permission requests contain concrete option IDs. Render those options
faithfully; use Allow once/Always/Reject only when actually offered and
consistent with host policy. Persist the selected option and associated
invocation digest. One user decision resolves one live request version.

External MCP input-required/elicitation and legacy callbacks are normalized
through the negotiated SDK adapter. A server asking for sampling does not
implicitly get a model: advertise only configured supported sampling
capabilities. Unsupported interactions have a precise tool error and retained
input, not a fabricated answer.

The gateway can share an external connection only when the server's own
state/auth semantics permit it. Otherwise isolate by credential/profile or
session. Do not substitute “one connection” as an invariant for servers that
require per-session context.

## 8. Proposed local configuration

The following is a **proposed dot-local format**, not OpenCode configuration
or an ADP manifest. It illustrates the separation of profile identity,
launcher binding, scheduling, and MCP ownership. Final parser field names are
an implementation choice; the behavior above is the contract.

```json
{
  "version": 1,
  "enabled": true,
  "scheduler": { "maxActiveRuns": 2, "maxQueuedRuns": 100, "maxQueuedPerSession": 20 },
  "defaultChangePolicy": "review_dot_local",
  "profiles": [
    {
      "id": "opencode",
      "adapter": "opencode-acp",
      "executable": "opencode",
      "args": ["acp"],
      "versionDetection": "probe"
    },
    {
      "id": "opencode2",
      "adapter": "opencode-acp",
      "executable": "opencode2",
      "args": ["acp"],
      "versionDetection": "probe"
    }
  ],
  "mcp": { "dotLocal": "shared_editor_runtime", "catalog": "full" }
}
```

An optional `adpDefinition` reference and a named execution binding can be
added after validation. The original manifest is preserved separately; no
invented ADP extension fields are used.

Use an explicit editor-only `--agent-config <file>` option to load such a
configuration. The filename may be a portable project proposal such as
`.opencode/editor-agent.json`; local executable/credential overrides belong
in the user's private configuration. The option and example are not currently
implemented. Starting the normal editor remains unchanged.

When enabled, compose the shared source runtime and protected agent MCP
gateway even if the existing public `--mcp` endpoint was not requested.
The old `--mcp` flag remains an independent choice. Do not add a generic
library config field or expose an unprotected public endpoint implicitly.

No example contains provider credentials, automatic model fallback, or a
promise that every OpenCode executable accepts identical launch flags.
The adapter probe must verify those details before a profile is available.
