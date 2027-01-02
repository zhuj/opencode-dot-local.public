# Editor agent workspace: protocols and runtime configuration

The editor uses **ADP for a definition and trusted launcher binding**, **ACP for
conversation traffic**, and **MCP for direct and agent tool access**. These are
separate responsibilities. OpenCode is not presented as a native ADP workflow
runner. The adapter requires a stable OpenCode V2.7 or later in the V2 line
(`>=2.7.0 <3.0.0`) and negotiates ACP wire protocol version 1. The product
version and the wire version are independent.

This document describes the implementation and its limits. The design
rationale and earlier source investigation are in
[the proposal's protocol evidence](proposals/editor-agent-harness/protocol-evidence.md).

## Trusted profiles

The browser selects a registered profile ID. It cannot choose an executable,
argument list, environment, project root, or MCP credential. Those values come
from the JSON file explicitly supplied with `--agent-config`.

`opencode` is the documented command; `opencode2` is another possible local
executable name, not a version guarantee. Startup checks the executable's
`--version` output before accepting its ACP `initialize` response. OpenCode V1,
OpenCode V2 before 2.7.0, prereleases, and V3 are not supported. A profile probe
does not create a conversation or submit a provider prompt, and success does
not establish provider access or restricted permission enforcement.

```json
{
  "version": 1,
  "enabled": true,
  "profiles": [
    {
      "id": "opencode",
      "label": "OpenCode V2.7+",
      "kind": "opencode",
      "command": "opencode",
      "args": ["acp"]
    }
  ],
  "skillSets": [
    {
      "id": "architecture-review",
      "label": "Project architecture review",
      "description": "Illustrative set; replace the skill identity and hashes before use.",
      "skills": [
        {
          "id": "skill-000000000000000000000000",
          "digest": "0000000000000000000000000000000000000000000000000000000000000000",
          "fingerprint": "1111111111111111111111111111111111111111111111111111111111111111"
        }
      ]
    }
  ],
  "scheduler": {
    "maxActiveRuns": 2,
    "maxQueuedRuns": 100,
    "maxQueuedPerSession": 20
  },
  "defaultChangePolicy": "runtime"
}
```

Use an installed, trusted `opencode` that reports a supported V2.7+ version.
Commands are launched directly with argument arrays, without a shell. Optional
`env` values are host configuration and are not returned to the browser. Relative
executable paths and relative PATH entries resolve against the project root.

The example skill ID and hashes are syntactically valid **placeholders**, not an
approved installed skill. Replace them with `id`, `digest`, and, if desired,
`fingerprint` from the Skills inspector or
`GET /api/agent/skills?profileId=opencode`. The digest hashes the inspected
instruction body after frontmatter is removed; the fingerprint hashes the whole
source file. Do not substitute the full-file hash for the content digest. Omit
`skillSets` or use `[]` until real project references are configured. A selected
set whose placeholders do not match live project content is rejected.

Only `defaultChangePolicy: "runtime"` is enabled. OpenCode's own permissions apply
to its built-in tools and configured integrations. `discuss` and
`review_dot_local` are rejected because this implementation has not demonstrated
enforcement across native shell, filesystem, network, plugins, subagents, and
MCP paths. A prompt instruction is not a substitute for that enforcement.

OpenCode documents [`opencode acp`](https://opencode.ai/docs/cli/acp) as the
editor integration entry point. The adapter uses the trusted profile's
arguments and does not inject V1-specific network flags. Stdio ACP does not
by itself prove that the runtime or its integrations use no network listeners.

## Binding an ADP definition

The importer validates YAML or JSON against the official ADP schemas pinned at
`ccb8e5d034e985cbdbc750ce7b8d804cab238a8a`. The nine schemas needed by the root
schema are checked in with their upstream license and SHA-256 provenance in
[`src/diagrams/agent/adp-schemas`](../src/diagrams/agent/adp-schemas/README.md).
Validation resolves those schema references offline. It does not fetch ADP
imports, remote schemas, packages, or executable dependencies.

The browser inspector reports structural validation, declared runtimes, omitted
semantics, and compatibility with an existing profile. To make that definition
govern launch, add a binding to the trusted host profile:

```json
{
  "id": "opencode",
  "label": "OpenCode V2.7+",
  "kind": "opencode",
  "command": "opencode",
  "args": ["acp"],
  "adp": {
    "manifest": "editor-agent-definition.json",
    "runtimeId": "opencode",
    "launcherOnly": true
  }
}
```

The manifest path resolves against the project root. The selected ADP execution
entry must use `backend: "binary"`; its `path` and `args` must exactly match the
trusted profile's `command` and `args`. Importing a definition does not grant
permission to execute its declared command. A missing, invalid, ambiguous, or
mismatched binding prevents launch. The adapter rereads and validates the bound
definition before starting the executable. The runtime records the definition
ID, source digest, and schema commit as provenance.

A complete schema-valid launcher example follows. The flow and evaluation
placeholders satisfy the pinned schema; this adapter does not execute them or
implement the named evaluation function.

```json
{
  "adp_version": "0.3.0",
  "id": "dot-local.editor.open-code",
  "conformance_class": "minimal",
  "runtime": {
    "execution": [
      {
        "id": "opencode",
        "backend": "binary",
        "path": "opencode",
        "args": ["acp"]
      }
    ]
  },
  "flow": {
    "id": "editor-launcher-reference",
    "graph": {
      "nodes": [{"id": "input", "kind": "input"}],
      "edges": [],
      "start_nodes": ["input"],
      "end_nodes": ["input"]
    }
  },
  "evaluation": {
    "suites": [
      {
        "id": "definition-shape-example",
        "metrics": [
          {
            "id": "noop",
            "type": "deterministic",
            "function": "noop",
            "scoring": "boolean",
            "threshold": true
          }
        ]
      }
    ]
  }
}
```

`launcherOnly: true` is explicit acknowledgement that this mapping is limited.
Flow graphs, evaluation, memory, sandboxing, model selection, environment
declarations, deployment, guardrails, tool declarations, and other ADP execution
semantics remain preserved in the original source and compatibility report.
They do not silently become OpenCode configuration. Composition with `extends`,
`import`, or `overrides` is unsupported and cannot produce a launchable binding.
ADP skill declarations are metadata, not a discovery result for project
`SKILL.md` files.

The source and report are separate. The pinned root schema forbids arbitrary
root extensions and requires populated flow/evaluation structures. Successful
schema validation does not prove a conformance class, even if the definition
declares one. See the [pinned ADP schema](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/schemas/adp.schema.json)
and [conformance specification](https://github.com/casabre/agent-definition-protocol/blob/ccb8e5d034e985cbdbc750ce7b8d804cab238a8a/spec/conformance.md).

## Editor context and diagram attachments

The editor owns context capture above the protocol adapters. ADP still binds a
trusted definition/launcher; it is not used as a generic live-canvas state bus.
Each ACP turn receives the current view/selection captured at Send, explicit
diagram captures, and selected skill content. A conversation's starting view
does not restrict later turns.

The host validates saved model/view/occurrence IDs, freezes bounded semantic
graph data, and generates an inert SVG preview. Browser drag payloads contain
references only. The attachment API creates opaque capture IDs; admission
resolves the stored records and checks supplied digests against them. Browser
graph content is never accepted as captured source. Public shared types live in
[`agent/contracts.ts`](../src/diagrams/agent/contracts.ts); the HTTP routes are in
[`server/agent-api.ts`](../src/diagrams/server/agent-api.ts).

### Prompt scope and saved-source provenance

`AgentContext` contains model/view identities, revision/checksum guards,
`capturedAt`, `freshness: "latest" | "exact"`, optional selected `nodeIds` and
`edgeIds`, and optional `scope: AgentCaptureScope`:

```ts
interface AgentCaptureScope {
  kind: 'viewport';
  bounds: {x: number; y: number; width: number; height: number};
  zoom: number;
  filter?: {nodeIds: string[]; edgeIds: string[]; label?: string};
}
```

Without a scope, existing saved-view/selection capture applies. With a viewport
scope, the browser snapshots world-coordinate camera bounds, zoom, and the active
visible-filter occurrence IDs before the first asynchronous save. The host
resolves candidate objects and geometry from saved source after that save. It
includes intersecting saved node bounds and edge segments formed from saved
routing points and endpoint centers; included edges may require offscreen
endpoints. Original selection identities remain in provenance independently.
Offscreen selected nodes and edges do not expand the region and are counted in
the reported omissions.

An absent filter permits candidates from the whole saved view. A present filter
restricts candidates to its recorded visible occurrence IDs; present empty arrays
mean an empty filter. The host verifies every filter ID against that view and
rejects a missing occurrence with `CONTEXT_FILTER_CHANGED`. It does not import
filtered-out relations to fill a boundary overview.

Scope validation rejects unknown fields, nonfinite numbers, bounds outside
±1,000,000,000, nonpositive width/height, and zoom outside `(0, 1000000]`.
Each filter list is limited to 2,000 distinct IDs of at most 256 bytes, its label
to 500 bytes, and the complete scope to 32 KiB. These references constrain host
capture; they do not authorize source content supplied by a browser.

This scope is available through standard graph canvases that expose compatible
saved-coordinate viewport geometry. Specialized table, estimation, planning,
modeling, and lens renderers disable the viewport controls. The result is a
semantic saved-source excerpt with camera/filter provenance, not a screenshot or
pixel-exact clipping of dynamic renderer routes.

Latest dispatch updates source guards for the same run identities while
preserving the admitted snapshot. Exact dispatch refuses changed guards.
Missing required prompt identities still fail. Neither mode recaptures an
accepted attachment when it leaves the queue.

### Current and historical attachment references

`POST /api/agent/attachments` accepts
`AgentDiagramAttachmentInput {requestId, context, label?}` and returns a stored
`AgentDiagramAttachment`, including opaque `id`, immutable `snapshot`,
`sourceDigest`, and payload `digest`. `GET /api/agent/attachments/:id` reads that
record. A run's `attachments` field accepts both existing string IDs and explicit
references:

```ts
interface AgentAttachmentReference {
  id: string;
  policy: 'current' | 'historical';
  expectedDigest: string;
}

interface AgentRunInput {
  requestId: string;
  prompt: string;
  context: AgentContext;
  attachments?: Array<string | AgentAttachmentReference>;
  skills?: string[];
  skillSets?: string[];
}
```

A string ID means `current`. For an explicit object, `expectedDigest` is the
stored capture's exact `digest`, a lowercase 64-character SHA-256 value; it is
not its `sourceDigest` or the current model checksum. Both policies resolve the
stored capture and verify that expected payload digest. `current` additionally
checks its relevant source at admission. `historical` explicitly acknowledges
the saved payload and skips only that attachment's source freshness check, so
the old capture may differ from or outlive its original source.

An accepted run receives a copy with
`use: {policy, acknowledgedDigest}`. The original stored capture is never
rewritten with that per-run choice. Policy and expected digest participate in
the run admission identity; reusing a request ID with a different choice yields
`ADMISSION_CONFLICT`. Accepted captures stay frozen under both policies.
Refreshing an excerpt creates a new stored capture and requires a fresh choice.

Historical use does not bypass the prompt's own context validation, exact-mode
dispatch guards, source write guards, or runtime permissions. ACP instructions
identify historical data and require current reads before preparing changes.
An old snapshot revision/checksum is not a current write precondition.

ACP prompt text contains semantic source/graph data and attachment IDs, omitting
SVG markup. The run-scoped gateway exposes four editor tools:

| Tool | Context lifetime |
| --- | --- |
| `editor_context` | Immutable prompt-time saved view, selection, and granted attachment catalog, including per-run use policy. |
| `editor_selection` | Prompt-time selected occurrences, with selected-edge endpoints distinguished. |
| `editor_attachment` | One explicit capture belonging to this run, its use policy, and optional SVG preview. |
| `editor_read_current` | An explicit current-source read for this run's view or one of its attached views. |

For a historical attachment, `editor_read_current` clears obsolete selected
occurrence IDs and viewport/filter scope, reads the current whole saved attached
view, and returns the original `historicalReference` separately. A missing
current model or view is still an error. This read never overwrites the old
capture or supplies write authorization. A source link likewise opens the
current original view; it does not restore a historical layout. See
[ADR 0005](decisions/0005-editor-prompt-context-and-diagram-attachments.md).

### Context inspection API and budgets

`POST /api/agent/context/preview` accepts
`AgentContextPreviewInput {context, attachments?}` with the same attachment
reference union as a run. It has no `requestId`. The response is an
`AgentContextPreview`:

```ts
interface AgentContextPreview {
  context: AgentContext;
  snapshot: Record<string, unknown>;
  attachments: AgentDiagramAttachment[];
  warnings: string[];
  budget: {
    context: AgentSnapshotBudget;
    attachments: {
      count: number;
      maxCount: number;
      bytes: number;
      maxBytes: number;
      items: Array<{
        id: string;
        policy: 'current' | 'historical';
        budget: AgentSnapshotBudget;
      }>;
    };
    totalSnapshotBytes: number;
  };
}
```

`AgentSnapshotBudget` reports `bytes`, `maxBytes`, `previewBytes`,
`maxPreviewBytes`; `nodes`, `edges`, and `boundary`, each with `included`, `total`,
and `limit`; `truncatedProperties`, `shortenedLabels`, `omittedSelectedNodes`,
`omittedSelectedEdges`, optional `propertyByteLimit`, and `truncated`. Snapshot
bytes are exact UTF-8 `JSON.stringify` byte counts. Preview bytes measure the
raw SVG string. The serialized snapshot already includes that preview, so its
preview byte count is not added a second time. This is not a model token estimate
and does not include prompt text or skill bodies.

| Capture budget | Bound |
| --- | --- |
| Snapshot graph | 80 focus nodes, 120 edges, 40 boundary connections. |
| Individual serialized snapshot | 60 KiB, including up to 16 KiB of SVG. |
| Explicit attachments per run | 8, with at most 128 KiB of combined snapshot data. |
| Property blocks | Initially 640 bytes; reduced to 128 bytes when necessary to fit the snapshot. Truncation is reported. |

An oversized explicit selection fails instead of silently changing the selected
scope. Whole-view and viewport overviews may be bounded, with included/total
counts and omissions. Inspection can return an over-budget combined attachment
warning so the user can remove or reduce excerpts; actual run admission enforces
the limit.

The endpoint uses the host saved-source capture resolver but writes no session,
run, attachment record, admission, event, or journal data, and starts no runtime.
The browser inspector first flushes relevant editor saves. Thus the API is
read-only while opening the inspector can save pending user edits. It shows a
point-in-time observation, not a reservation for Send: Send captures its own
context. Existing attachment payloads remain their stored captures; inspection
does not revalidate current-policy source freshness. Admission does that check.

### Explicit abandoned-capture cleanup

`DELETE /api/agent/attachments/:id` accepts
`AgentAttachmentDeleteInput {requestId, expectedDigest}` and returns
`AgentAttachmentDeletion {id, requestId, deletedAt, removed: true}`. The digest
must match the saved capture's payload digest. Deletion and run admission use
the same journal transaction boundary: any reference from an accepted run,
regardless of its state or attachment policy, prevents standalone deletion.

| Result | Meaning |
| --- | --- |
| `200` with deletion receipt | The capture payload was removed; repeating this deletion request returns the same durable receipt, including after restart. |
| `409 ATTACHMENT_IN_USE` | An accepted run retains this capture. |
| `409 ATTACHMENT_DIGEST_CHANGED` | The supplied digest does not identify the stored payload. |
| `410 ATTACHMENT_UNAVAILABLE` | No stored capture exists for a new deletion request. |
| `409 ADMISSION_CONFLICT` | The deletion request ID was already used with another capture or digest. |

The original capture admission becomes a retained tombstone. Replaying its old
capture request returns `410 ADMISSION_RETIRED` rather than recapturing today's
source. Deletion can be reconciled with
`GET /api/agent/admissions/:requestId?operation=attachment_delete`. Receipts and
tombstones still count toward history storage, while cleanup can reclaim capture
data even when ordinary record admission is full. Session-history deletion
remains the path for captures owned exclusively by deleted runs.

The browser adds an explicit **Clean abandoned excerpts** action for host-known
captures removed or replaced in drafts. Its durable queue holds at most 128
identity records within 64 KiB, including a stable deletion request ID before
dispatch. Removed IDs are recorded synchronously, even when their digest still
needs a host lookup. Lookup failure retains the candidate; explicit cleanup
resolves and persists its exact digest before DELETE, preserving the request ID.
It rereads current/persisted draft references and pending submissions before each
deletion, including after an asynchronous digest lookup. Separate durable per-tab reservations protect references
that another tab may retain even after shared draft storage changes. There are
at most 32 reservation records including provisional records, 384 IDs per record,
64 KiB per record, and 512 KiB in
total. Exclusive Web Locks distinguish reloads from duplicated tab identities.
Reservations have no timeout; normal noncached departure releases only the
current owner's record, while back/forward caching retains it. Crash-left
references stay protected until their tab identity is restored and reclaimed.
A temporary per-page reservation is published synchronously before lock
acquisition and removed only after the stable reservation is established. A
crash before that handoff can leave a provisional record with no automatic
reclamation.
Unavailable storage or coordination, malformed records, and exceeded reservation
budgets pause cleanup. Reload, capture creation, and timers never start deletion.

### Agent API authentication and journal recovery

By default, the agent host binds to loopback. The config route accepts `GET`
and `HEAD` without authentication. The `GET` response contains `token: null`
unless the request supplies a valid, unexpired `X-Agent-Token`. To obtain a
token, the browser sends the code announced by the host as `{ "code": "..." }`
to `POST /api/agent/bootstrap`. Other supported routes require the token,
including reads.

In trusted-network mode (`--no-security-restrictions`), `GET /api/agent/config`
returns the current token without an `X-Agent-Token` request header. The
browser does not need the bootstrap exchange, and ordinary agent routes
bypass token authentication. The child list and start (`GET` and
`POST /api/agent/sessions/:id/children`) and receipt lookup
(`GET /api/agent/admissions/:requestId?operation=child_session`) still require
`X-Agent-Token`. See [editor-started child sessions](#editor-started-child-sessions).

Same-origin checks remain in both modes. The JSON body checks apply in both
modes as well: the bootstrap exchange and the context, capture, and cleanup
requests that submit JSON require `X-Diagram-Client: 1` and an
`application/json` body within 128 KiB. Structured errors identify failures;
no accepted run is created by inspection or cleanup.

If the agent host refuses to start with `AGENT_HOST_RUNNING` after a crash,
the journal owner may be ambiguous (for example a reused PID or a moved
journal). A same-host crash with no live PID is reclaimed automatically.
Otherwise an operator may reclaim only a stale owner by supplying the exact
`owner_id` read from the journal's `agent_owner` row to
`reclaimAgentJournalOwner(path, ownerId)` from `src/diagrams/agent/journal.ts`
(for example via `bun -e` with a dynamic import of that module). A fresh
heartbeat is never reclaimable, and a live same-host PID is never
reclaimable at any heartbeat age. Code reclaim is same-host only (dead
PID, exact owner id, stale heartbeat): a journal moved from another host
is never reclaimed by code, because this host cannot prove that PID is
dead — for moved journals, verify the original host is offline and
remove the `agent_owner` row manually with sqlite3. A displaced owner
detects the zero-row heartbeat update (or its next journal write) and
fences itself off with `AGENT_OWNER_LOST`, so reclaim cannot leave two
usable dispatchers.

## Captured proposal overlays

`GET /api/agent/proposals/:id/overlay` returns an `AgentProposalOverlay` with
`proposalId`, `modelId`, `changeSetId`, `state`, `reviewDigest`, `capture`, and
optional `currentSource`, `receipt`, and `projection`. Its browser-safe contract
is in
[`proposal-overlay-contracts.ts`](../src/diagrams/agent/proposal-overlay-contracts.ts).
`AgentProposal.overlay` stores the capture; ordinary activity, history, and
proposal-detail responses omit this geometry. Explicit overlay reads and session
exports include retained geometry.

`AgentProposalOverlayCapture` has `version: 1`, `status: "ready" | "unavailable"`,
`capturedAt`, base/proposed revisions and checksums, `operationsDigest`,
`views`, `totalAffectedViews`, `omittedViews`, `notices`, and optional `error`.
Each affected view records its ID/name, added/changed/removed action, changed
node/edge counts, hidden changes, settings changes, and an optional `scene`.
Scenes contain bounded base geometry plus before/after changes and explicit
omitted-node/edge/change counts.

Capture reads the complete contiguous native prepared operation pages, verifies
their identity and validation profile, and invokes a read-only source preview
with the prepared base guards. The preview must reproduce the exact prepared
proposed revision and checksum. Partial operation pages, a changed base/profile,
or an unreproducible result produce an unavailable capture with an explanation;
newer source is never substituted as the old base. Newly observed prepared
proposals capture when supported. Legacy records without a capture may capture
on their first overlay read if that exact base is still available. This GET may
persist capture metadata in the agent journal, but never applies source changes.

The affected-view list covers the model, shared-object occurrences, and direct
embedded references; it does not expand referring external models. It retains
up to 256 affected views and geometry for at most eight, all within a 96 KiB
capture. Each scene bounds its base to 80 nodes and 120 edges, and its change list
to 128 entries. Edges use endpoint centers and at most 32 stored bends; labels
are abbreviated to 200 characters. The layer does not reproduce automatic
routing, full notation, or renderer/filter behavior. Large models or operation
batches may be unavailable entirely. The native prepared review retains exact
intent regardless of these display limits.

The UI presents a temporary captured layer with an affected-view selector and
before/added/changed/removed markings. It does not navigate the live view or
change source, layout, or prepared apply guards. `currentSource` is a separate
observation; it never replaces the historical geometry. Source commit receipts
and projection freshness remain separate. History deletion removes retained
geometry and records `OVERLAY_HISTORY_REMOVED` so a later read cannot recreate
that deleted capture. A proposal controller without overlay support returns
`503 PROPOSAL_OVERLAY_UNAVAILABLE`; a supported host can return a capture whose
`status` is `unavailable` for the specific proposal.

## ACP conversation behavior

Each runtime instance owns one subprocess and one native conversation. The
scheduler stores queued turns separately and opens or loads the conversation
when dispatching a turn. Loading history does not resend the previous prompt;
the adapter suppresses replayed messages that are already owned by the editor's
journal. The adapter accepts one active prompt per runtime instance.

| Interface | Implemented behavior |
| --- | --- |
| `initialize` | Negotiate protocol version 1 and inspect actual capabilities. |
| `session/new` | Create a conversation with the canonical project root; prompt execution includes a run-scoped MCP gateway, explicit model discovery does not. |
| `session/load` | Load an existing native conversation only when `loadSession` is advertised. |
| `session/prompt` and `session/update` | Stream current-turn output, tool activity, and runtime updates. |
| `session/request_permission` | Preserve the runtime request identity and validate the selected option against the offered options. |
| `elicitation/create` | Support form questions, validate answers in the scheduler, and preserve accept/decline/cancel. |
| `session/cancel` | Request cancellation and wait for a terminal outcome. |
| `session/set_config_option` | Select an advertised model or its variant using the reported model- or thought-level-category config option. |
| Client filesystem and terminal callbacks | Not advertised or implemented. |
| Native fork/list/delete and other config-option actions | Runtime capabilities may be reported; these are not exposed as editor operations. |

Cancellation during startup prevents prompt dispatch and closes the initializing
child. Cancellation during a turn remains pending until acknowledged or the
connection is lost. Timeouts and forced termination are not evidence that
external effects were rolled back. The scheduler records unknown outcomes and
does not automatically replay a dispatched prompt. Hiding the dock, changing
views, or disconnecting the browser is not cancellation.

The transport bounds individual frames to 1 MiB, pending requests to 64, and
initial non-history updates to 4 MiB. Version probing has a five-second deadline;
ordinary RPC requests default to 15 seconds; prompts default to one hour.
`requestTimeoutMs`, `promptTimeoutMs`, and `cancelGraceMs` are bounded profile
settings. Closing an owned ACP process uses stdin EOF, then bounded termination
escalation. Detached processes and external services are outside that guarantee.

### Editor-started child sessions

The editor can create a linked ACP conversation; it does not invoke native ACP
forking or provider-native subagents. Only a non-archived root session can
start a child, in the same model and view as its origin. Admission requires
`context.freshness: "exact"` and matching saved revision and checksum. The
parent’s configured profile and fingerprint must still match an available ACP
profile with HTTP MCP support. The server checks the reviewed model preference
and whether the saved model and variant are available; it does not fall back
to another profile, model, or variant. The first run rechecks the exact
captured context before opening its runtime.

| Route | Contract |
| --- | --- |
| `POST /api/agent/sessions/:id/children` | Accepts `requestId`, `prompt`, optional `title`, `context`, and required `expectedModelSelection`. Pass `null` to assert the runtime default, or `{modelId, variantId?}` to assert the parent’s saved choice. Returns HTTP 202 with `{parentSessionId, childSessionId, runId}`. The link, first queued run, and admission receipt commit together. |
| `GET /api/agent/sessions/:id/children` | Lists linked children newest first, with their initial run state. Supply `limit` (1–200, default 100) and the returned `nextCursor` as `before`. The cursor belongs to the parent. |
| `GET /api/agent/admissions/:requestId?operation=child_session` | Read-only check of the original start; an accepted `recordId` is the first run ID. A retired admission is still evidence of acceptance, not permission to restart. |

All three routes require `X-Agent-Token` in both modes. The start `POST`
also requires the JSON body headers above. Retrying a retained start with
the same request ID and exact input replays its receipt. A conflicting request
ID returns `409 ADMISSION_CONFLICT`; replaying a retired start returns
`410 ADMISSION_RETIRED`. After a lost response, the browser checks the
admission, then verifies the run and linked child detail before offering
navigation. It does not resend an unconfirmed start.

The child owns its ACP conversation, prompts, permission requests, and run
scope. The parent’s history, drafts, attachments, skills, and approvals are
not copied. The receipt establishes admission only; cancellation, permission
handling, and guarded source operations follow the ordinary runtime and editor
contracts. Child navigation is read-only.

### Agent-provided thinking

Text from ACP `session/update` with `sessionUpdate: "agent_thought_chunk"` is
stored as an assistant `AgentMessage` with `kind: "thinking"`. Ordinary
`agent_message_chunk` output remains a separate assistant message without that
kind. Each channel has its own bounded message for the run, so interleaved
thought and answer chunks retain their identity. Run completion, interrupted
states, history pages, and exports keep that distinction. Native history replay
is suppressed for thinking updates as well as ordinary answers.

The browser's **Show thinking** preference defaults to off and is stored per
workspace. When enabled, thinking uses a separate collapsible disclosure whose
open state survives streamed updates. The preference does not send an ACP
configuration change or prompt, enable provider reasoning, or change its level.
There is no thinking text to display when the agent does not emit this update.
Hiding it does not remove the journal record or exclude it from an export.

### Local session-history deletion

The browser's **Delete session…** action confirms the selected session before
making a mutation. For a current session it first sends
`PATCH /api/agent/sessions/:id` with `requestId`, `expectedVersion`, and
`archived: true`. It then sends `DELETE` to the same path with a separate
`requestId`, the archived session's `expectedVersion`, and `confirmation` equal
to that exact session ID. The server independently checks inactivity, archive
state, and version. Active or queued runs, pending attention, model discovery,
running or queued direct tools, and actionable or uncertain proposals block
cleanup.

Deletion removes local session bodies and captures that no retained run uses,
while preserving source changes, request tombstones, and retained receipts. It
does not invoke the agent's native session-deletion capability. A completed
deletion is replayable by the same request ID and identical body after the
session record has gone. The browser persists the reviewed target, guarded
requests, and current archive/delete phase after explicit confirmation. Recovery
uses that saved request; loading the UI does not automatically resend it. A
version conflict requires a new review instead of silently accepting a newer
session version.

### Retry a failed turn

`POST /api/agent/runs/:id/retry` accepts an empty JSON object for a
pre-dispatch failure. A dispatched or unknown outcome requires
`{"acknowledgeUnknown":true}`. The host uses the source turn ID as the retry
identity, validates the saved diagram context, skills and attachments through
normal admission, and returns the new run with `retryOf`. It retains the original
submitted diagram excerpt and context while validating the current source at
admission and dispatch. A retry releases
the queue hold only when there are no other queued prompts. It uses the current
session model preference so a user can repair a model selection before retrying.

### LLM model and variant selection

The **Model** and adjacent **Variant** controls obtain their choices from the configured ACP agent.
They do not hard-code provider names, model IDs, effort levels, prices, or account access.
**Load models** reuses the profile catalog or opens a native session for discovery;
the host provides no editor MCP gateway for this operation. The existing profile
probe still performs initialization only, without creating a session. Neither
operation establishes that a provider will accept a later model request.

Over ACP wire protocol version 1, the adapter reads `configOptions` from
`session/new` or `session/load`, preferring the first `type: "select"` option
with `category: "model"`. Category-free options with `id: "model"` are
also recognized. Flat and grouped choices preserve agent labels, descriptions,
order, and provider groups. A selection calls `session/set_config_option` with
the advertised `configId` and `value`. The returned configuration replaces
the previous model state.
`config_option_update` notifications likewise replace that state, including an
empty list that removes the selector. Setup responses supersede earlier setup
notifications. Unknown option types and unrelated categories do not become
invented model choices.

The first select option with `category: "thought_level"` supplies the selected
model's variants. Its reported ID, label, current value, and flat or grouped
choices become `modelOptions.variant`; the ID is not assumed to be `effort` or
`reasoning`. The variant list applies only to `modelOptions.currentModelId`.
A model change replaces the list from the runtime's response. If the option
disappears, the old variants are removed. Variant selection uses the same
`session/set_config_option` method with the reported option ID and value, and
checks that both the model and variant are confirmed afterward.

The client preserves the runtime's reported current value rather than
inventing a default. Requests use ACP wire protocol version 1 without a
protocol-v2-only discriminator. If `configOptions` supplies no model selector,
the runtime keeps its own default and the UI reports that model selection is
unavailable. The editor does not use the legacy `models` session field or
`session/set_model`. See the
[ACP v1 session configuration specification](https://agentclientprotocol.com/protocol/v1/session-config-options).

The host keeps one RAM catalog per profile ID and configuration fingerprint.
It retains up to 32 integrations and 32 recently observed model-specific variant
lists per integration. Explicit refresh replaces the catalog and invalidates other
models’ variant lists. A cache hit saves only the selected session's preference.
New editor sessions reuse choices while retaining independent native identities.
Live discovery shares the configured active-operation limit with prompt runs.
Concurrent identical requests coalesce; selecting or loading models and variants
is blocked while the same session has active or queued prompts. Successful
discovery records the native identity before process cleanup, when the peer
supports `loadSession`, so a lost response can be reconciled without creating a
second conversation. A discovery from a peer without load support retains its
catalog but leaves the first prompt free to create its own native session.

The editor stores a user preference separately from the last model and variant
reported by the runtime. Prompt admission captures both in `AgentRun.modelId`
and `AgentRun.variantId`. Each runtime connection first reapplies the model,
then validates and applies the variant against the resulting options, before
recording prompt dispatch. A removed choice, unsupported selection method, or
unconfirmed change fails before sending the prompt and holds follow-up work for
inspection. Agent-initiated changes update the displayed actual values; they do
not rewrite the user's preference or an already admitted request.

Configuration requests are admitted only for choices in the session's last
advertised catalog. A variant additionally requires a confirmed matching model,
preventing a stale list from being used after a model switch. The host can save an advertised preference from memory. A runtime must
confirm it before prompt dispatch. A
model-only configuration clears the previous saved variant preference. A plain
refresh applies the saved model and valid variant preference, rather than
displaying choices for an unrelated native default. If a saved choice is no
longer offered, refresh retains that preference for explicit repair while
returning the fresh catalog.

| Editor API / field | Behavior |
| --- | --- |
| `POST /api/agent/sessions/:id/models` | Accepts `{requestId, expectedVersion, modelId?, variantId?}`. Without IDs, refreshes choices; with `modelId`, saves the selected preference, discovering model-specific variants on a cache miss. `variantId` requires `modelId`. Returns the updated session and model-dependent choices. |
| `PATCH /api/agent/sessions/:id` | Existing compatibility update accepts `modelId` to save an advertised model preference. New model/variant controls use the POST operation. Optional `requestId` preserves retry identity. |
| `GET /api/agent/admissions/:requestId?operation=session_models` | Reconciles an accepted discovery. Removed sessions retain retired admission evidence. |
| `AgentSession.modelOptions` | `undefined` means not inspected or a list summary; `null` means no advertised model selector; otherwise includes source, current ID, and choices. Full choices are returned in selected-session detail and exports. |
| `AgentSession.modelOptions.variant` | Optional `{configId, name, currentVariantId?, variants}` for the displayed model. Shared choices omit the current variant when the session value is unknown. |
| `AgentSession.modelSelection` | Durable desired `{modelId, variantId?}` for subsequent prompts. |
| `AgentRun.modelId` / `AgentRun.variantId` | Immutable model and optional variant preferences captured at admission. |
| `AgentRun.runtime.modelId` / `AgentRun.runtime.variantId` | Actual model and variant most recently reported for that run. |

By default, these model-selection `POST` and `PATCH` requests require a valid,
unexpired `X-Agent-Token`. Trusted-network mode (`--no-security-restrictions`)
bypasses token authentication for these routes. In both modes, the server
enforces same-origin checks and requires `X-Diagram-Client: 1` and an
`application/json` body within 128 KiB. See
[agent API authentication](#agent-api-authentication-and-journal-recovery).

Choice parsing is limited to 2,048 unique IDs per selector and 256 KiB per
session. Workspace activity and
session-search summaries omit full catalogs so repeated choices cannot expand
the SSE bootstrap in proportion to every retained session.

## MCP ownership and native configuration

The editor owns a broker connection per configured source and exposes its ready
tools directly. A separate authenticated HTTP gateway gives each ACP process a
fixed, revocable credential and its pinned view context. The credential and MCP
headers stay on the host. A runtime grant uses a catalog snapshot; newly
discovered tools become available to a later grant.

Native discovery inspects bounded JSON/JSONC files in known global, ancestor,
project, environment-selected, and managed configuration locations. It preserves
local command arrays, working directories, environment values, static HTTP
headers, and source provenance. Explicit editor MCP definitions take precedence
where the host permits an override. The built-in `dot-local` identity belongs to
the editor's shared source runtime. Other native sources are namespaced by
profile in the broker.

OpenCode V2 and the editor use distinct configuration shapes:

| Configuration | Server map | Disable switch |
| --- | --- | --- |
| OpenCode V2 | `mcp.servers.<name>` | `disabled: true` |
| Editor agent configuration | `mcpServers[]` | `enabled: false` |

The editor emits `mcp.servers.<name>.disabled: true` in an
`OPENCODE_CONFIG_CONTENT` overlay only for entries it can safely delegate. It
does not change project or global config files. OpenCode V2 can still read
some [older configuration forms](https://opencode.ai/docs/migrate-v1#mcp-servers);
runtime compatibility with a form does not mean the editor can discover or
broker it. Managed entries, uncertain mappings, and runtime-owned OAuth
connections remain with OpenCode. `{env:NAME}` substitution is supported in
discovered native entries; `{file:...}` substitution is reported as unsupported.
An overlay alone is not evidence that no native connection was opened.

Discovery is explicitly incomplete for organization-provided configuration,
runtime plugins, managed preferences, and effective native policy resolution.
OpenCode's OAuth credential store is not copied into the editor. Direct user
tool calls have the editor broker's authority and do not imply an ACP permission
dialog was run. Individual MCP servers still enforce their own authorization.
The UI reports unavailable or omitted connections instead of claiming native
tool parity.

Sources: [current OpenCode MCP configuration](https://opencode.ai/docs/mcp-servers/),
[current config locations](https://opencode.ai/docs/config/),
[pinned v2 config loader](https://github.com/anomalyco/opencode/blob/ecb1894e28d4907fb1a8c88a313399463265277b/packages/core/src/config.ts),
and [v2 process environment mapping](https://github.com/anomalyco/opencode/blob/ecb1894e28d4907fb1a8c88a313399463265277b/packages/cli/src/server-process.ts).

## Bundled skills over the ACP gateway

When an editor ACP grant includes the built-in `dot-local` source, its
authenticated HTTP MCP endpoint serves both tools and the bundled skills via
`io.modelcontextprotocol/skills` (SEP-2640). Revoking the grant closes access to
both. The gateway exports the entire bundled `skills/` catalog, not project or
user skill files or other MCP servers' skill catalogs.

Native discovery requires an ACP runtime whose MCP client supports SEP-2640.
Advertising the ACP HTTP transport alone does not establish that support. This
does not change the editor's project skill picker or reference attachments.

## Project skill references

The editor inspects project-local `.opencode/skills`, `.opencode/skill`,
`.agents/skills`, `.claude/skills`, and supported additional local sources
inside the project. It accepts directory `SKILL.md` files and root-level
Markdown skills, bounds depth/content, rejects ambiguous frontmatter, and
prevents source symlinks from escaping the project. OpenCode V2 derives skill
IDs from paths; the frontmatter `name` is a display label. The browser uses
an opaque editor ID, not the native skill ID or an arbitrary file path.

Selecting a skill means **attach this inspected project instruction reference**.
The editor records source, content digest, source fingerprint, and the
`local_unverified` status. It does not claim that OpenCode's native skill tool
loaded or authorized that skill. Lower-precedence local duplicates are labeled
`shadowed_local`; inherited or explicit native sources can still choose another
winner. Supporting file contents are not automatically attached. Native skill
permissions and command-name collisions remain separate from these explicit
user attachments. See [OpenCode V2 skill IDs](https://opencode.ai/docs/skills#ids).

### Explicit project skill sets and templates

Trusted configuration may add `skillSets: AgentProjectSkillSet[]`, defaulting to
`[]`:

```ts
interface AgentProjectSkillSet {
  id: string;
  label: string;
  description?: string;
  skills: Array<{id: string; digest: string; fingerprint?: string}>;
}
```

The parser permits up to 16 uniquely named sets, each with 1–8 distinct skill
references. It requires a SHA-256 content digest and accepts an optional SHA-256
source fingerprint, normalizing both to lowercase. See the valid configuration
shape and clearly marked placeholders under [Trusted profiles](#trusted-profiles).
Unknown fields and duplicate IDs are rejected.

`GET /api/agent/skill-sets` returns `{skillSets: AgentProjectSkillSet[]}`.
The config response also includes this metadata and follows the
[agent API authentication rules](#agent-api-authentication-and-journal-recovery).
Skill-set metadata contains no executable definitions, environment values,
or MCP credentials. A browser submits explicitly selected set IDs in
`AgentRunInput.skillSets`, alongside any individual `skills`. It cannot define
set membership or replace the host's pinned digests in that request.

Admission resolves configured sets, unions their skill IDs with individually
selected skills, and compares live instruction bodies and pinned fingerprints.
At most eight distinct sets may be selected, and their combined membership plus
individual skills is still limited to eight distinct skills and 64 KiB of
instruction content. An unconfigured ID fails with `SKILL_SET_UNAVAILABLE`;
conflicting versions of one skill fail with `SKILL_SET_CONFLICT`; a live content
or pinned fingerprint mismatch fails with `SKILL_SET_CHANGED`. Accepted runs
retain the selected set IDs and resolved skill references. Dispatch revalidates
those accepted references before including instructions in ACP.

The **Templates** dialog appends explicit draft text for selection explanation,
dependency review, excerpt comparison, or naming fixes. It can attach a chosen
configured set after checking the displayed skill catalog. Inserting a template
preserves existing draft text and never starts a run. Browser checks improve the
feedback; host admission remains authoritative. Sets are not silently applied
to other prompts, do not alter native skill precedence, and do not restrict
native tool permissions.

## Verification boundaries

Focused tests live in `src/diagrams/agent/__tests__`. They use a real child-process
protocol fixture with no model or tool execution. Run the runtime/config tests
without application dependencies using Node 24:

```sh
node --experimental-transform-types --test src/diagrams/agent/__tests__/profile-config.test.ts src/diagrams/agent/__tests__/runtime.test.ts
```

With the repository's dependencies installed, run these focused adapter suites:

```sh
bun test src/diagrams/agent/__tests__/profile-config.test.ts src/diagrams/agent/__tests__/runtime.test.ts src/diagrams/agent/__tests__/adp-import.test.ts src/diagrams/agent/__tests__/skills.test.ts
```

The tests cover framing, request identity, permission/form replies, MCP binding,
history replay suppression, cancellation, process cleanup, schema fixtures,
trusted ADP launch matching, native configuration precedence, and skill source
confinement.

`acp-models.test.ts` additionally covers grouped model choices, model-dependent
variant choices, load/reapply order, notification replacement, malformed choices,
and unavailable or unconfirmed selection. `service-models.test.ts` covers
prompt-free discovery, durable preferences, concurrent admission, execution
limits, and deletion tombstones. The HTTP and real editor-host suites verify
authenticated configuration, no configuration MCP grant, dependent variant
refresh, guarded retries, unavailable variants, and model/variant restoration
after a host restart. These fixtures never call a paid model provider.

The child-specific [service](../src/diagrams/agent/service-children.test.ts),
[HTTP](../src/diagrams/server/agent-api-children.test.ts), and
[client](../src/diagrams/client/agent-workspace-children.test.ts) fixtures cover
exact scope and profile/model checks, atomic admission, token enforcement,
receipt recovery without a second POST, and linked navigation. They use
controlled runtimes rather than an installed OpenCode provider. The package’s
`test:editor-agent` script covers the service fixture; to select all three:

```sh
bun test src/diagrams/agent/service-children.test.ts \
  src/diagrams/server/agent-api-children.test.ts \
  src/diagrams/client/agent-workspace-children.test.ts
```

The complete feature and browser suites also exercise the context, review, and
retention contracts described above:

```sh
bun run test:editor-agent
CHROMIUM_PATH=/path/to/chromium bun run smoke:editor-agent
```

Context/service/API coverage includes historical acknowledgement and guard
separation, viewport/filter validation and omission budgets, inspection without
journal writes, trusted skill-set enforcement, atomic deletion protection,
retired admissions, and proposal-overlay capture/retention. Browser fixtures
exercise the inspector, template insertion, historical choices, cleanup
reservations, and captured overlay interaction. The host smoke uses the real
HTTP API, saved source, and journal with a controlled ACP child; it includes
save/camera capture ordering, current-versus-historical attachment admission,
separate streamed thinking/answer records, and guarded session cleanup with
receipt replay after a lost response. Browser fixtures also verify thinking
preference persistence and deletion recovery across reload.
See the [workspace verification guide](editor-agent-workspace.md#verification)
for editor regression gates. These are coverage and command descriptions, not
live-provider validation results.

The fixtures do not establish compatibility with an installed OpenCode
release, provider account, actual native MCP startup behavior, or restricted
permission enforcement. Those require explicitly configured integration probes.
