# Graph queries and dynamic view sources

The editor and server evaluate the same jq program against the same versioned graph projection. Querying is read-only. A dynamic view is an ordinary saved view with source rules whose selected members are added to its manual membership.

## Discover the contract first

Call `diagram_get_query_schema` with a `modelId`, or read `GET /api/models/:modelId/query`.

The descriptor includes:

- The pinned jq version, package version, Wasm hash, and execution limits.
- JSON Schemas for the request, graph input, selection result, and saved source rules.
- The composed node, edge, and view-type IDs for the current model.
- Query examples and the current model's flex-card registry.
- The model revision and checksum used for this description.

Card definitions are returned whole. `cardOffset` and `cardLimit` page the registry, with a default limit of eight; `cardTypeNames` lists its identities. MCP accepts `maxBytes` as an overall response budget and reports when a complete schema cannot fit. Increase the budget or request fewer card definitions instead of treating a missing schema as an empty definition.

```json
{
  "name": "diagram_get_query_schema",
  "arguments": {
    "modelId": "architecture",
    "cardOffset": 0,
    "cardLimit": 1,
    "maxBytes": 131072
  }
}
```

## Query tools and HTTP routes

| MCP tool | HTTP route | Result |
| --- | --- | --- |
| `diagram_get_query_schema` | `GET /api/models/:id/query` | Engine, limits, schemas, examples, profile IDs, card registry page |
| `diagram_query` | `POST /api/models/:id/query` | Validated selection or JSON values, diagnostics, model version guards |
| `diagram_get_view_sources` | `GET /api/models/:id/views/:viewId/sources` | Saved rules and generated membership information |
| `diagram_set_view_sources` | `PUT /api/models/:id/views/:viewId/sources` | Atomically saved rules and recalculated membership |
| `diagram_refresh_view_sources` | `POST /api/models/:id/views/:viewId/refresh` | Only the named view's membership recalculated from its saved rules |

HTTP POST and PUT requests use `Content-Type: application/json` and `X-Diagram-Client: 1`, and obey the editor's host, origin, and body controls. HTTP source save and refresh return a complete `ModelSnapshot`. Their MCP forms return a compact revision/checksum receipt and counts. MCP source reads page complete source definitions, defaulting to one per response.

`diagram_query` accepts an optional `viewId`; omitting it uses the whole model. `@all` also selects the full model. An ordinary view scopes the input to its visible members, without occurrence geometry or transient canvas filters.

```json
{
  "name": "diagram_query",
  "arguments": {
    "modelId": "architecture",
    "viewId": "services",
    "expression": "{nodeIds:[.nodes[]|select(.metadata.team == $params.team)|.id],edgeIds:[]}",
    "parameters": {"team": "platform"},
    "resultKind": "selection"
  }
}
```

The graph's `nodes` and `edges` contain semantic IDs and composed type IDs, resolved `title`, authored `label`, `properties`, `metadata`, string-map `tags`, typed `flex` cards, and subsystem/source information. Edge objects also contain semantic endpoint IDs and optional named-port IDs. Metadata and card payloads preserve arbitrary nested JSON and exact keys; `.metadata["risk.score"]` addresses a dotted key literally.

Missing attributes become `{}` for metadata/tags and `[]` for flex in the query projection. The stored object is not rewritten. `text` is the stable quick-search corpus, including attribute keys and values. The MCP `diagram_find_model_objects` and `diagram_find_in_view` tools use this same jq search path.

### Selection and arbitrary output

The default `resultKind` is `selection`. Return exactly one object containing `nodeIds` and `edgeIds` string arrays. They are semantic identities even when the request names a view. The server rejects IDs outside the input graph and removes duplicates.

An edge-only selection does not implicitly match its endpoint nodes. The response reports those required display endpoints separately as `contextNodeIds`. A dynamic view includes this context so its saved edges always have endpoints; a Select matches action can keep explicit matches separate from context.

```jq
{nodeIds:[], edgeIds:[.edges[] | select(.tags.owner == "platform") | .id]}
```

`{nodeIds:[],edgeIds:[]}` is a valid empty selection. jq `empty`, multiple selection objects, or a partial result followed by an error reject the selection; they never clear saved membership.

Use `resultKind: "json"` for arbitrary JSON streams, including `false` and `null`. `outputFormat: "yaml"` adds a formatted YAML representation; canonical results and tool parameters remain JSON values. Output, result count, execution time, memory, diagnostics, and queue size are bounded.

`$params` contains the request's parameters. `$context.now` and jq's clock use the same fixed epoch-seconds value for one run. An explicit `context: {"now": ...}` makes repeated requests use the same time input. Environment variables are empty, time formatting is UTC, and queries have no filesystem or network access. Execution occurs in a worker that can be terminated for timeout or cancellation.

Diagnostics identify the engine/hash, input checksum, query hash, fixed context, duration, output size, and result counts. Query failures use `QUERY_*` codes and retain bounded jq error details. HTTP and MCP failures are also reported on server stderr; stdio MCP stdout remains protocol-only.

## Persisted source rules

Each source has a stable `id`, optional readable `name`, optional `enabled`, an optional `viewTypeId` prefilter, and either builder conditions or a custom graph `expression`.

```json
{
  "id": "platform",
  "name": "Platform services",
  "nodeFilters": [
    {"field":"metadata","path":["team"],"operator":"equals","value":"platform"},
    {"field":"tags","path":["lifecycle"],"operator":"notEquals","value":"retired"}
  ],
  "edgeFilters": [
    {"field":"metadata","path":["public"],"operator":"equals","value":true}
  ]
}
```

Within one builder source, node conditions intersect. Its candidate edges must connect two nodes selected by that same source and satisfy every edge condition. Sources then union their results. Selecting A in one source and B in another does not synthesize an A–B relationship that neither source selected.

Conditions support the fields and operators advertised by the source-rule schema, including metadata, tags, flex payloads, and jq predicates over complete objects. Exact path components preserve dotted keys; numeric string components address array positions when the current value is an array. Missing values differ from explicit `null`. Pattern matching uses jq's regex engine.

A custom `expression` replaces that source's builder node/edge conditions. Its optional view-type restriction still narrows the graph before evaluation. It must return the same selection shape and cannot escape that scoped graph. Disabled sources contribute nothing. Source order does not confer precedence.

Save rules using the guards from the original model observation:

```json
{
  "name": "diagram_set_view_sources",
  "arguments": {
    "modelId": "architecture",
    "viewId": "services",
    "expectedRevision": 12,
    "expectedChecksum": "<checksum from revision 12>",
    "sources": [
      {"id":"platform","nodeFilters":[{"field":"metadata","path":["team"],"operator":"equals","value":"platform"}]}
    ]
  }
}
```

The same change can use the existing `setViewSources` operation through `/changes` or `diagram_preview_changes`. Prepared source reviews retain their fixed query context. Applying a prepared change reevaluates outside the source lease and verifies the guarded result; replaying a completed request returns its durable receipt without running another query. An unchanged source-only preview reports that no write is needed and has no prepared change to apply.

## Membership and refresh lifecycle

Manual occurrences remain the base of the view. Only source-generated occurrence IDs are tracked in `sourceMembership`. Refresh removes its own obsolete visible members, retains surviving positions, routes, and layout hints, and never deletes semantic objects. Explicit inclusion of an already generated member promotes it to manual membership without duplicating or moving it. A manual edge keeps its endpoints manual.

Clearing all sources or disabling all of them removes generated visible membership while retaining manual members. Placements from unavailable or hidden native sources remain in their raw view files, including geometry and provenance, until the source can be observed again. A generated ID never replaces a retained hidden placement. Identical membership and unchanged rules cause no source write and no revision increment.

Dynamic membership is evaluated when the editor opens that view, on an explicit refresh request, or while saving that view's source rules. Server startup, model/source notifications, ordinary reads, and idle timers do not evaluate saved view-source expressions. Closed views retain their last complete membership until explicitly opened or refreshed. Time-based source rules likewise advance on the next open or refresh. Canonical object observations and indexes continue updating independently.

Every refresh request requires a `viewId`. Requests coalesce only for the same model and view; opening or refreshing one view never evaluates another view's rules. An unknown target fails before query execution or writes, and `@all` is a no-op because it has no saved source membership. Query evaluation runs after a guarded source observation has released its lease. Publication then checks the exact revision, checksum, and profile. If derived-only work races a newer edit, it reads and evaluates a fresh snapshot, with at most three attempts and one fixed clock context. It does not replay a stale user edit.

An explicit refresh that reaches this bound reports `VIEW_REFRESH_BUSY` with HTTP 503 and does not claim that membership was published. Leaving a pending view opening cancels its refresh request; evaluation is aborted when no caller still needs that same view. Source-rule saves remain strict user writes: stale guards return `CONFLICT` and preserve current data. Query errors, unknown commit outcomes, and invalid source results are not converted into empty membership or silently retried as writes.

Undo and redo restore the exact saved rules, generated provenance, membership, and geometry through a bounded guarded history operation. A large generated graph does not expand into hundreds of individual edit commands. Ordinary ownership, document validation, hidden-source protection, and strict version guards still apply.
