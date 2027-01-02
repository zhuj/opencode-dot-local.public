# Agent interfaces and guarded writes

The editor and MCP share native sources, model services, and validation. Their
writes retain revision and checksum guards. Prepared batches add durable
receipts for an exact reviewed intent. Markdown remains authoritative; indexes and diagram
projections are derived observations.

## HTTP MCP next to the editor

Build the entry points and start a project host:

```bash
bun install --frozen-lockfile
bun run build:editor
bun run start --project /path/to/project --mcp --tool-catalog core
```

The editor is at `http://127.0.0.1:3210` and MCP is at
`http://127.0.0.1:3210/mcp`. Both follow `--host` and `--port`; `--port 0` prints
the selected addresses. Without `--mcp`, the editor does not expose that endpoint.
The legacy `--storage` mode cannot be combined with `--mcp`.
`bun run start` and `bun run editor` select this editor entry point; the compiled
equivalent is `bun dist/editor-cli.js`. The standalone stdio server remains
available through `bun run start:stdio` or the explicit `cli.ts serve` command.

The endpoint uses the SDK's stateless HTTP handler. Each protocol instance is
request-scoped, while the host's source runtime and model service are shared.
There is no second tool implementation: HTTP and stdio call the same
`createMaterializationServer` composition. Runtime shutdown closes pending HTTP
exchanges, editor services, source watchers, and the shared facade.

For stdio, the corresponding compact setup is:

```bash
bun src/cli.ts serve --config examples/fulltext.config.json \
  --profile ordinary-capture --tool-catalog core
```

`--tool-catalog full` is the compatibility default for both transports. `core`
exposes a fixed set of context, generic object, discovery, and diagram tools. It
does not progressively add tools during a conversation. Workflow profiles still
control permissions independently; selecting `core` grants no new write access.
The editor remains a writable host with its existing host/origin checks and
loopback default.

`dot_local_capabilities` defaults to the same bounded live summary on every catalog.
It reports host/profile information, backend readiness and selected entry-point
availability. Use `detail:"full"` explicitly for diagnostics or the complete
descriptor. When exposed, the deprecated `structree_capabilities` defaults to
full detail only on the `full` catalog; it defaults to summary on other
catalogs. See the [tool catalog guide](tool-catalog.md) for server-side
exposure; a client host may still hide tools from its model.

Static contracts live in the dot-local skill’s generated
[tool schema index](../skills/dot-local/dot-local/references/tool-schemas.md)
and [workflow routes](../skills/dot-local/dot-local/references/workflow-routes.md).
Follow the tool link for its signature and description. Read the linked input
or output section only for the corresponding constraints. `bun run build` regenerates
these references; `bun run check:schemas` checks that they match the checkout.

## Recommendations and ownership

Call `dot_local_capabilities` with `detail:"recommended"` to browse supported
intent/owner pairs, optionally filtered by `subsystem`. With an `intent`, the
same detail is inferred if omitted. For example:

| Arguments | Route |
| --- | --- |
| `{"intent":"complete a task","subsystem":"tasks","detail":"recommended"}` | `tasks_get`, optional `tasks_checklist`, `tasks_ready`, then `tasks_transition` if evidence and authority support it. |
| `{"intent":"update progress","subsystem":"progress"}` | `progress_resume` then `progress_update` for standalone work. Use `progress_files` for a file log; queued status changes belong to `tasks`. |
| `{"intent":"remember a lesson"}` | Check native memory with `memory_recall`, then use `memory_remember` if appropriate. Read before `memory_revise`; `memory_create`/`memory_update` are lower-level full-object operations, not fallbacks. Use `memory_files` only for a separate file entry. |
| `{"intent":"read object attribute"}` | Use `objects_definitions` for the native type and `objects_get` for `object.<field>`. With `subsystem:"structree"`, use `structree_schema` and `structree_get` for `source.object.<field>` and `x-structree` slots when that owner is mounted. These paths refer to legacy envelopes. |
| `{"intent":"read multiple objects"}` | When exposed, `objects_get_many` reads 1–25 known addresses in order. With `format:"normalized"`, results are under `data`. `fields` selects a slice, not replacement data. See [Object reads](object-reads.md). |
| `{"intent":"edit a diagram"}` | Read the current model and operation schema, prepare the exact change, then apply it only if authorized. Use `recover diagram receipt` after an uncertain apply. |

`recommendedTools` is ordered; `steps` marks reads, inspection, preparation,
writes and recovery. `alternatives` are conditional options, not substitute
writers. Consult the returned skill reference for effects and constraints before
acting. A route does not inspect your task, verify evidence, initialize a model,
or authorize a write. Refresh checksums, evidence and claim state at the owner.

Archive, unarchive and undelete receipts are opt-in via `requestId`. See
[Object lifecycle retries](object-lifecycle-retries.md) before retrying an
uncertain result.

Matching is limited to listed phrases and exact aliases (case and whitespace
are normalized). Unknown, ambiguous or mismatched inputs select no tools;
use a supported phrase and owner rather than including paths, IDs or secrets.
`status:"blocked"` separates catalog exclusions from missing schema/backend
registrations, disabled tools, profile restrictions and runtime readiness. For a
catalog-only exclusion it names allowlists that contain the tool, without
changing permissions or making a backend ready. A blocked write flow can still
show applicable inspection tools. Do not replace an unavailable owner with a
generic writer. Mounted file stores are independent of native writer readiness
and can have separate read-only restrictions.

`optionalRuntime` reports the native writer/index, not every backend. Mounted
model storage can prepare and commit presentation changes, set or refresh view
source rules, and write authored domain objects (such as ArchiMate) while the
native runtime is starting or unavailable. Mixed `structree_*`,
`diagram_*_source`, and planning operations can expose an authored path without
making their native path ready. Check the writer and guards for the actual
record or operation. Native-only planning decisions, legacy conversions that
write native records, and native index rebuilds still require their runtime.

Host validation, diagnostics, materialization and approved repair use their own
paths or sessions. Catalog and profile restrictions still apply to each tool.
`objects_materialize` with `check:true` reports drift without publishing; source
repair is not a substitute for a blocked native write.

The byte budget covers the complete result, including MCP compatibility text.
A browse result can omit whole rows and reports that in `budget`; filter by
owner or raise `maxBytes` to see more. If an exact route and its guards cannot
fit, the tool returns `RESPONSE_BUDGET_TOO_SMALL` rather than a partial write
path. The deprecated `structree_capabilities` alias supports the same arguments
when exposed and identifies its replacement in recommendation responses.

## Guarded edits and storage coordination

The HTTP changes API, GLSP actions, and native source forms use their observed
revision and checksum.
The server does not retain a command baseline history or reapply semantic diffs
against later source versions. A stale write fails its guard before publication;
refresh the model and review the edit against that current state.

Storage coordination is independent of those version guards. Editor requests,
background indexing, and MCP operations in the same process queue by storage
identity. Background tasks run outside the foreground transaction's async scope,
so they cannot inherit its lease and attempt to acquire their own lock again.
Other processes use the same exclusive lease with bounded exponential backoff.

This does not make all writable hosts interchangeable. The public project
editor and writable stdio startup refuse a vault already bound to a recorded
owner. Explicitly routed commands such as `status`, `sync`, and approved source
repair have different admission rules. See [storage admission and public
routing](storage-doctor.md#storage-admission-and-public-routing).

| Situation | Result |
| --- | --- |
| Overlapping requests in one editor process | The storage queue serializes access. |
| A companion process briefly holds the storage lease | Acquisition retries with backoff and jitter, without a warning on success. |
| A write uses an outdated revision or checksum | HTTP 409 `CONFLICT`; sources remain unchanged by that attempt. |
| The lease remains unavailable for the 10-second acquisition budget | HTTP 503 `SOURCE_BUSY`, with recorded owner diagnostics when available. |
| A task attempts to reacquire storage it already holds | HTTP 500 `SOURCE_LOCK_REENTRY`, with a server diagnostic for the invalid call flow. |

Only acquiring the lease is retried. The write callback runs once. Prepared
recovery and uncertain committed writes are not replayed by the backoff loop.
Model loading can fetch the snapshot and composed profile together through
`GET /api/models/:id/profile?includeSnapshot=1`, avoiding two independent source
scans. Normal profile requests keep their existing response shape.

The browser console records failed requests with their endpoint, status, error
code, and details. Server warnings and errors go to stderr, including background
reconciliation failures and GLSP errors. See the [editor guide](visual-editor.md)
for diagnostic and storage recovery behavior.

## Prepare once and commit by reference

Prepared MCP changes retain their strict original revision/checksum. A preview
is a record of the batch that was checked; it is not a source reservation or a
grant of write authority.

First read the model's current guards and fetch only the schemas needed for the
intended operations:

```json
{
  "name": "diagram_get_operation_schema",
  "arguments": {"kinds": ["createView"], "maxBytes": 8192}
}
```

Then preview the exact ordered batch:

```json
{
  "name": "diagram_preview_changes",
  "arguments": {
    "modelId": "routing",
    "expectedRevision": 12,
    "expectedChecksum": "<checksum returned by the model read>",
    "operations": [
      {"kind": "createView", "viewId": "overview", "name": "Overview"}
    ],
    "prepare": true,
    "maxBytes": 32768
  }
}
```

A valid result includes `preview.changeSet.id`, original and proposed guards,
operation/validation digests, expiry, and a compact semantic summary. The
persisted preparation binds the workspace, model, profile, and exact ordered
operations. `diagram_get_prepared_change` reads the retained metadata and, with
`includeOperations:true`, pages the exact operations. Operation pages explicitly
report oversized operations. Individual operations exceeding the 128 KiB
prepared-details payload ceiling cannot be returned through this paging
interface, even with a larger MCP response budget; the result retains their
index and byte count rather than returning a fragment.

Commit using the returned ID and a stable request ID for this intent:

```json
{
  "name": "diagram_apply_changes",
  "arguments": {
    "modelId": "routing",
    "changeSetId": "<preview.changeSet.id>",
    "requestId": "routing-overview-1"
  }
}
```

Successful publication returns an immutable source receipt and a separate
projection status. The receipt records the original guards, resulting
revision/checksum, payload and validation digests, and committed source outcome.
A pending or unavailable projection does not erase a source commit.

After a lost response, call `diagram_get_change_receipt` with the same `modelId`
and `requestId`, or replay the exact commit reference. The receipt lookup happens
before preview expiry, current profile checks, or source staleness. While the
receipt is retained, repeating a committed request returns the original receipt
even after a restart, and reusing its request ID for another intent is rejected.
After [journal retention](../documentation/storage-and-maintenance.md#local-journals-and-git) removes a receipt,
inspect the current source before retrying. An interrupted source journal retains
the existing explicit recovery protocol.

Uncommitted preparation expires after one hour by default. The persistent cache
holds at most 128 live entries / 16 MiB; an exact prepared intent is limited to
1 MiB. Committed receipts are stored independently of that cache and survive
preview eviction or expiry. They can include up to 32 written view identities,
with any additional count reported explicitly.

The original direct preview/apply forms remain supported. A legacy direct apply
still requires exact guards and does not gain idempotent prepared receipts.
A prepared MCP batch always retains its original guards.

## Focused discovery and byte budgets

Use `diagram_get_model_profile` with `detail:"summary"` for a composed profile's
type identities and digest. Add `typeIds` to fetch complete selected declarations.
`diagram_get_profile` provides the corresponding registered-profile lookup;
summary drilldowns include the correct selector and version. Full profile
metadata remains available with `detail:"full"`.

`diagram_get_relationship_options` accepts either existing endpoint IDs or
proposed `sourceTypeId` / `targetTypeId` values. An optional `edgeType` restricts
the result. Proposed-type checks use the same direct endpoint rule as validation
and explain both directions. They identify the remaining instance, port,
property, topology, and view checks; type compatibility alone does not validate
an entire change set.

`diagram_get_operation_schema` accepts `kinds` and `sections` (`operations`,
`layout`, `schemaView`). It returns a schema digest for caching. An empty request
retains the legacy full response. A bounded request never receives a schema
silently cut in the middle.

Opt-in bounded projections measure the complete serialized MCP `CallToolResult`
in UTF-8, including compatibility text, resource content, and input metadata;
the JSON-RPC envelope is outside the budget. Rows are omitted whole and the
response records counts in `budget.omitted`, plus `complete`, `maxBytes`, and
`usedBytes`. Required metadata that cannot fit produces a small budget error.
Safe error details identify applicable field paths, operation indexes, rule IDs,
and a next action without returning arbitrary source values.

Core capability/profile summaries and filtered schema/type queries normally
default to 16 KiB. Prepared previews/pages default to 32 KiB. A prepared commit
uses a fixed 64 KiB response budget so a caller cannot request a tiny envelope
that hides the source outcome. Legacy full-result contracts remain available.

## Project resume, discovery, and view handoff

`context_bundle({projectId,...})` returns bounded project context using explicit
ownership and intent relationships. It includes current typed discovery,
accepted assertions/decision references, and saved view identities. The legacy
work-item selector remains supported. `discovery_capture` accepts either one
entry or an ordered batch of up to 50 entries, published atomically to one owner
with the existing claim, checksum, provenance, and idempotency rules.

Projects can store typed `viewLinks` with `modelId`, `viewId`, and an optional
label. They do not depend on a relative YAML path. Writes that explicitly address
a view return a stable reference; resolve it when a summary or preview is useful:

```json
{
  "name": "diagram_resolve_view",
  "arguments": {
    "modelId": "routing",
    "viewId": "overview",
    "format": "svg",
    "maxBytes": 262144
  }
}
```

The default text form and SVG form report the same model/view identity and
observed revision/checksum. SVG is an MCP `image/svg+xml` resource, uses stored
geometry and shared editor shapes/routes, and reports any omitted nodes/edges.
It does not perform layout or source writes. Its bounded presentation is not a
pixel-for-pixel export of every interactive editor decoration. Rendering,
model validation, and architecture review are separate outcomes. The client host
decides whether to display the resource.

See [Project resume and discovery](project-context.md) for exact scope,
observation fingerprints, source scan limits, and batch examples. A harness can
retain workspace/project/work pointers and request fresh context after a resume;
this is an integration contract, not an automatically installed harness hook.
Existing Markdown decisions and path-based links are not automatically migrated
to typed records. No benchmark improvement is implied without rerunning the same
workflow and measuring it.
