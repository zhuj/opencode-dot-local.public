# Shared graph queries, dynamic views, and cards

The editor and diagram tools execute the same jq 1.8.2 WebAssembly engine on a
versioned JSON projection of the model. Visual conditions compile to jq; they do
not have a second JavaScript matching implementation. Browser queries execute in
a Web Worker. Server queries execute in a Bun Worker outside storage leases.

See [editor workflows](visual-editor.md) for the dialogs and
[query tools and HTTP API](graph-query-tools.md) for callable operations.

## Language and YAML support

The query language is actual jq. `yaml@2.9.1` provides YAML input/output syntax for
JSON-compatible data, including metadata and card editors. Query results can also
be formatted as YAML. This does not claim compatibility with all `yq` operators,
YAML comments, custom tags, or non-JSON YAML keys.

The implementation choice follows inspection of these ready-made alternatives:

| Solution | Result of the evaluation |
| --- | --- |
| [`jq-wasm`](https://github.com/owenthereal/jq-wasm) | Actual jq with an existing browser and Bun API; selected and pinned. |
| [`mikefarah/yq`](https://github.com/mikefarah/yq) | A Go implementation with a jq-like language and native multi-format support. Its language is not identical to jq. |
| [`@ai-ecoverse/wasi-yq`](https://github.com/ai-ecoverse/homescoop/tree/main/packages/wasi-yq) | Packages actual yq as WASI; needs a WASI filesystem/stdio/runtime adapter rather than providing the same ready browser/Bun query API. |
| [`yq.rs`](https://github.com/taras/yq.rs) | A browser-ready alternative implementation with documented compatibility differences. |
| [`@wasm-zoo/jq`](https://github.com/ttomohisa/wasm-zoo) | An existing browser wrapper; adaptation and output collection limits are still required for this application. |
| [JSONata](https://github.com/jsonata-js/jsonata) / [JMESPath](https://jmespath.org/libraries.html) | Ready JavaScript query implementations, with languages different from jq. YAML would still need parsing. |

YAML parsing accepts one document, uses YAML 1.2 core types, rejects duplicate
keys and unresolved/custom tags, bounds alias expansion, and rejects cycles and
non-finite numbers. Large YAML integers that cannot be represented exactly must
be quoted as strings. JSON and YAML editors validate the same resulting value.

## Query input

`createGraphQuerySnapshot` provides:

```ts
{
  contractVersion: 1,
  model: { id, name, revision },
  scope: { kind: "model" | "view", viewId? },
  context: { now }, // epoch seconds, captured once
  nodes: [...],
  edges: [...],
  flexCardTypes: { ... }
}
```

Each node and edge exposes `id`, `kind`, `type`, `title`, `label`, `subsystem`,
`properties`, `metadata`, `tags`, `flex`, `source`, and `text`. The `text` array
contains searchable scalar values and keys. Edges additionally expose `sourceId`,
`targetId`, and optional port IDs. Native attributes retain their JSON structure.

IDs are semantic object IDs. Multiple placements of one object do not duplicate
it in the query input. The editor maps selected semantic IDs back to view
occurrences. View scope queries the complete base view, including offscreen
objects; it never queries a previous visibility-filter result. Node/edge ordering
and the serialized input used for diagnostics are deterministic.

Use strings for IDs and numbers requiring precision beyond JavaScript's number
representation. JSON object keys are preserved, including keys containing dots
and ordinary own keys such as `__proto__`.

## Requests and results

```json
{
  "expression": ".nodes | map(select(.metadata.team == $params.team)) | map({id,title})",
  "language": "jq",
  "resultKind": "json",
  "parameters": { "team": "payments" },
  "outputFormat": "yaml"
}
```

The engine binds `$params` to the supplied JSON object and `$context` to the
evaluation context. `now` uses that same captured timestamp. An explicit
`context: {now: ...}` makes time-dependent queries replayable. The environment is
empty, local date functions use UTC, and host filesystem/module discovery is
unavailable. There is one virtual stdin document.

`resultKind: "json"` retains jq stream semantics: `false`, `null`, and an empty
stream are successful outputs. `values` is an array of emitted values; a query
that emits one array has that array as one entry. YAML output is also provided in
`formatted`; it does not alter `values`.

`resultKind: "selection"` (the default) requires exactly one object:

```json
{"nodeIds":["service-orders"],"edgeIds":[]}
```

Unknown IDs, extra keys, multiple selections, a scalar, or an empty output stream
are rejected. Use `{"nodeIds":[],"edgeIds":[]}` for an intentionally empty
selection. IDs are deduplicated. Edge endpoints omitted from `nodeIds` are
reported separately in `contextNodeIds`. Selecting nodes does not implicitly
create connecting edges.

Every successful result includes diagnostics with query ID, engine version and
hash, input checksum, query hash, fixed context, duration, output size and counts.
Failures have stable `QUERY_*` codes and retain jq's error message. UI failures
are logged to the browser console; server failures are logged with request
context. No partial result is applied to saved membership.

## Visual conditions

Conditions in a stage intersect. Paths consist of exact keys; a box containing
`risk.score` refers to that single key. A numeric path component addresses that
array element when the current value is an array and the literal key when it is
an object. Missing fields differ from `null`, `false`, zero and an empty string.

Text and title matching defaults to case-insensitive Unicode matching through
jq's regex engine. Other fields default to case-sensitive comparison. Contains
treats the value as literal text; Matches regex explicitly uses a regex.

An expression condition receives one object and must emit exactly one boolean:

```jq
any(.flex[]?;
  .type == "risk-review"
  and (.card.score | type) == "number"
  and .card.score >= 3
  and .card.status == "open"
)
```

Conditions inside this `any` refer to the same card. The card convenience picker
generates this form from a card type and a typed field comparison.

The custom graph-expression editor is authoritative once customized. The visual
builder draft is retained, but arbitrary jq is not reverse-converted into
approximate condition rows. The source's View type remains a separate scope
restriction in both modes.

## Dynamic sources

A saved source has an ID, optional name, optional View type, optional node and
edge conditions, optional custom graph expression, and an enabled flag.

Each enabled source first restricts its input to the chosen View type. Builder
mode intersects node conditions, retains edges with both endpoints in that
source's node result, and intersects edge conditions. A custom graph expression
replaces the node/edge conditions. Its output is validated against the source's
restricted input before the sources are unioned.

Sources are unioned after each source computes its edges. Two independent
sources selecting opposite endpoints therefore do not synthesize an edge between
them. An empty or entirely disabled source list has an empty generated union.

Source-generated placements are tracked separately from manual membership.
Refresh removes only generated membership that no longer matches. Explicit manual
inclusion adopts generated placements. Surviving positions, routes, layout hints,
manual edge endpoints, and retained unavailable-source placements are preserved.

Source-rule edits refresh their target through a guarded write. Opening a view
and explicit UI/tool refresh evaluate only that named view. Requests coalesce by
model and view; a view ID is required. Startup, model/source events, ordinary
reads, and idle time never recalculate saved source membership. Closed views keep
their last complete result until opened or explicitly refreshed. Time-dependent
rules advance on the same explicit triggers.

Query work takes place after reading a snapshot and before entering a writer
lease. A changed input is reevaluated before publishing. An unchanged result
causes no write and no revision increase. Errors retain the last complete
membership. Superseded navigation cancels its pending refresh request.

## Object attributes and flex cards

The object inspector's **Attributes & cards** dialog edits `metadata` as an
arbitrary JSON object and `tags` as a string-to-string map. Nested arrays, objects,
nulls, literal dotted keys, spaces and Unicode keys retain their values. JSON and
YAML are two editor representations of the same data. Saving a field replaces
that whole field; it does not shallow-merge nested metadata.

Native subsystem records own their metadata, tags and optional `flex` array.
These fields follow the record into every model that projects it. The dialog
uses the existing source-record checksum guard and preserves the Markdown body
and unrelated header fields. Native metadata and tags remain required maps;
clear them to `{}` when empty. Authored nodes and relationships store their fields
in their canonical subsystem files. Generated native relationships have no
independently editable native record, so their attributes and cards are guarded,
shared attribute records under `.local/.relations/annotations`. Their endpoints
and semantic fields remain source-owned. Historical `diagram/annotations` records
remain readable and move to the shared owner on a semantic edit; conflicting
historical and canonical values require explicit resolution. See
[relationship attribute ownership](domain-objects/relationship-attributes.md).

**Card types…** manages this model's `flexCardTypes` registry. Each named
definition has a `schema` using JSON Schema draft-07, optional display `name`,
optional integer `version`, and optional `nodeTypes` and `edgeTypes` bindings.
With neither binding present it applies to all types; with either present, only
the listed kinds and type IDs are permitted. A card instance looks like:

```json
{
  "type": "risk-review",
  "schemaVersion": 1,
  "card": {"score": 3, "status": "open", "evidence": ["review-42"]},
  "updatedAt": "2026-11-27T12:00:00Z"
}
```

Omitted definition `version` and card `schemaVersion` both mean 1. Versions must
match before a payload is considered valid. The editor stamps new or changed
cards with the selected definition's version and an update timestamp; unchanged
cards keep their original envelope. Several cards may use the same type.

The browser and backend use the same pinned, non-code-generating draft-07
validator. Local, acyclic JSON Pointer references are supported. Other dialects,
remote references, recursive references, unsupported keywords and unsupported
formats produce explicit errors. Validation does not insert defaults or coerce
payload values. There may be at most 128 named definitions, 64 cards per object,
64 KiB per schema and 256 KiB per object's serialized card array.

Definitions are **model-scoped**, not a workspace-wide schema registry. Native
cards arriving from another model remain present when this model lacks a
compatible definition; diagnostics label them unvalidated. Such cards do not
block loading or unrelated source edits. Adding or changing a card through the
model-aware editor requires an applicable definition and valid payload; removing
an unavailable card is allowed. Generic native object CRUD validates the bounded
card envelope, while payload validation requires a model's registry. Explicit
registry edits must preserve the validity of affected cards in that model.
There is one active version per type name; automatic native-card schema
migrations across source and model owners are not provided.
Retained annotations for unavailable native relationships prevent changes to
definitions they use until their target can be restored and validated. A shared
cross-model registry is outside this implementation's scope.

Metadata, tags and cards are available in the canonical query snapshot and
structured diagram index. Native records also expose them to source search.
Use `.metadata`, `.tags`, or `.flex[]?.card` in jq; use `any(.flex[]?; ...)` when
several conditions must apply to the same card, as in the example above.

## Limits and lifecycle

The shared defaults are 32 MiB input, 8 MiB stdout, 32 KiB diagnostics, 100,000
emitted values, a 256 MiB Wasm heap ceiling, and a 15-second query timeout. Internal
callers can select a shorter timeout or a maximum of 60 seconds. Each runner has a
bounded queue of 16 jobs. Limits are enforced in both browser and Bun workers.

Each custom source expression may contain 65,536 characters. The complete jq
program, including generated conditions and source wrappers, is limited to
1,048,576 characters. This separate total budget leaves room for valid individual
sources to be combined. An oversized combination fails before evaluation with
`QUERY_EXPRESSION_LIMIT`; simplify its sources before saving.

Output limits intercept the Wasm output imports before the upstream wrapper's
buffers grow. Running cancellation or a deadline terminates the worker; a later
request creates a fresh one. Normal successful requests reuse the engine.

The spinner appears during evaluation, and longer work gets an indeterminate
progress bar. Apply does not wait for an older preview. The latest valid result
replaces the old one atomically; stale or cancelled work cannot replace a newer
query or view.

## Verification and engine updates

```sh
bun test src/diagrams/__tests__/graph-query.test.ts --timeout 60000
bun run build:editor
CHROMIUM_PATH=/path/to/chromium bun scripts/smoke-query-engine.ts
```

The browser smoke uses a real Chromium process under the production CSP. It runs
the same graph, parameters, queries and fixed clock against browser and Bun
workers, compares normalized results, error codes and input/query hashes, and
checks cancellation and recovery. It includes Unicode, nested cards, arbitrary
keys, source scope, source unions, JSON/YAML output, partial failures, and output
limits.

The engine binary is self-hosted and SHA-256 checked. See
[runtime provenance](query-engine/provenance.md) before updating `jq-wasm`.
