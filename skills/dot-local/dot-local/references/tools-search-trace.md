# Search, tracing and relations

Structured objects only. [Tool selection and errors](tool-reference.md). Check live schemas.

### `objects_search`

Search distinct objects in the derived SQLite index using full-text, semantic or
hybrid ranking. Readable partial documents can participate after reconciliation;
their hits expose recovered fields, identity origin and issues. Search is not
exhaustive: `topN` is a maximum, recent objects may be absent, and stale or
unreadable candidates are omitted without refill. Use the type's get tool for a
known id and its source-backed list for enumeration. Startup reconciliation runs
in the background, so search can initially be empty; inspect `objects_status`.
The body is omitted unless `includeBody` is true. `fulltextExcerpt` can disclose
name/title text or raw YAML frontmatter and Markdown body content, including a
complete short document, even when `includeBody` is false; its size limit is not
redaction.

| Parameter | Type | Default | Notes |
| --- | --- | --- | --- |
| `query` | string | required | See the exact advertised query description below. |
| `mode` | `fulltext`, `semantic`, `hybrid` | `hybrid` with a provider instance, otherwise `fulltext` | See the exact advertised mode description below. |
| `types` | string[] | every type | See the exact advertised type-filter description below. |
| `topN` | integer | the advertised default, 10 by default | From 1 to the advertised maximum, 100 by default. Read both numbers off the tool schema, because the server states them there. |
| `includeBody` | boolean | false | The body is returned only when this is explicitly true. |

`query`:

> Nonblank search text. Fulltext and hybrid's lexical component require all extracted Unicode letter/number/mark tokens (AND), with SQLite case/diacritic folding and no stemming. Punctuation separates tokens; quotes and * do not enable phrase or prefix search. AND, OR and NOT are literal required words, not operators. Lexical evaluation accepts at most 128 distinct extracted tokens before folding; more fails with an INTERNAL error, while punctuation-only text yields no lexical matches. Lexical search covers name, title and raw Markdown, including YAML frontmatter and body.

`types`:

> Restrict both lexical and semantic candidates to these registered types before ranking limits. Omit for all types; [] searches none. Type and directory names are not added to searchable text. Use the type's list tool to enumerate objects without a content query.

`mode`:

> Defaults to hybrid when the framework has a provider instance, otherwise fulltext. Semantic/hybrid evaluation requires a working provider; the local ONNX provider fetches its pinned model snapshot at startup when the snapshot is missing and downloads are permitted. Use explicit mode: "fulltext" for embedding-free queries or after EMBEDDINGS_DISABLED/EMBEDDINGS_UNAVAILABLE. In hybrid mode a query with no lexical tokens still runs the semantic ranking, and those hits carry no lexical evidence. Valid requests with types: [] return no hits without invoking a provider.

CLI `serve` and `sync` prepare the local ONNX provider; the read-only `status`
command does not. `embeddings.localFilesOnly` defaults to false and permits
fetching missing pinned model files. True keeps offline-only behavior and
reports `MODEL_NOT_CACHED` for a missing snapshot without fetching. Preparation
needs no network request for a complete snapshot and does not load the model;
inference still loads it lazily. A reported preparation failure does not stop
the server or full-text search. Library hosts choose whether to call
`prepareEmbeddings()`; creation does not prepare automatically. No successful
preparation or status metadata guarantees inference readiness. Use explicit
fulltext after provider errors rather than changing configuration yourself.

Returns `{ mode, hits, indexGeneration }`. A hit is `{ type, id, name, title,
path, checksum, score, fulltextRank, fulltextExcerpt?, semanticDistance, matchedChunk }`, where
`fulltextRank` and `semanticDistance` are null when that ranking did not apply,
`matchedChunk` is semantic `{ index, start, end, text }` or null (null for
fulltext-only hits), and `body` is present
only when `includeBody` was true.

Partial hits additionally expose `partial: true`, recovered `object` fields,
`identity`, and `issues`. Their display-label fallbacks are not validated source
facts. Search never returns a dedicated `raw` field; use get for full inspection.

Hybrid hits for a query with no lexical tokens have `fulltextRank: null` and a
set `semanticDistance`, with no lexical evidence.

`fulltextExcerpt` is optional string-or-null on the public surface. The concrete
server always supplies a string for a lexical match, including hybrid with zero
lexical fusion weight, and null otherwise, including semantic-only hybrid hits.
Older/custom producers may omit it, meaning no excerpt was supplied, not that
no lexical match exists. Selection can return name/title or raw YAML Markdown;
there is no promise of a particular column or highest-scoring contribution.
A 32-FTS-token extraction budget precedes the cap of the first
`search.maxMatchCharacters` Unicode code points (1200 by default), including
native `...` markers. Surrogate pairs are not split. This is discovery evidence,
not a complete match explanation: every AND term need not appear, and a small cap
or long token can clip the visible match. The excerpt has no coordinates or
chunk index, no column provenance and no HTML highlighting. Source markup is
text, not sanitized HTML. Semantic `matchedChunk` retains raw-source code-point
coordinates and its existing cap. `includeBody` controls only the `body` property,
not evidence disclosure. Stale/unreadable candidates lose their whole hit and
excerpt without refill; use get for current complete content.

Only a complete successful source enumeration, with its recovery and identity
diagnostics considered, can support a qualified absence claim about that
observation. Revalidation is not a guarantee against subsequent edits.
Identical tokens are deduplicated before SQLite case and diacritic folding;
case variants count separately. The 128-token cap is a self-imposed bound on the
generated FTS5 MATCH expression, not a SQLite limit, and fails rather than
truncates. Two words match anywhere rather than as a phrase; `reconcil*`
searches `reconcil`, and `cafe` can match `café`. Hybrid's provider can fail
before lexical evaluation, even when punctuation produces no lexical tokens.
No semantic/hybrid failure silently falls back to fulltext.

### `objects_trace`

Use this application tool for semantic purpose and test-definition paths from a
supported structured object. It reads fresh source relationships and reports
bounded paths, source provenance, evidence references, and explicit source or
traversal uncertainty. It does not execute tests or establish a passing result.
See [semantic traceability](owner-index.md#reference-directory) for exact arguments, supported
relationships, limits, and answer interpretation. Discover the connected schema;
older/custom hosts may expose only the generic relation tools below.

### `objects_relations`

> Read the relation graph around one object: what a change reaches, and what justifies a change. Use it for 'what breaks if I changed this decision' and 'which decisions should I review if that scenario is changed'. The graph is read from the Markdown sources, so the answer reflects the vault on disk. The mode 'neighbors' returns relation edges up to the requested depth; 'outgoing' follows each stored edge from source to target, 'incoming' follows it from target to source, and 'both' follows either. An edge is reported with the direction of the walk that first reached it, so the label remains stable at every depth. The mode 'impact' returns the objects a change to the root reaches, following the relation kind: a change to the target of a depends, justifies, contains or owns relation propagates to the holder, and a change to the holder of a uses relation propagates to the target. The impact mode derives its direction from the kind and rejects the direction argument. The edgeKinds filter defaults to depends, uses and justifies in the impact mode, because contains and owns are organizational and relates carries no impact. The findings array reports the link defects the model does not prevent: DANGLING_TARGET, TARGET_TYPE_MISMATCH, AMBIGUOUS_TARGET and CYCLE. A finding is reported only when the defect lies within the queried depth.

| Parameter | Type | Default | Notes |
| --- | --- | --- | --- |
| `type` | string | required | The registered type of the object to start from. Ids are unique within a type, not across types, so the type is always required. |
| `id` | string | required | The object identifier to start from. |
| `mode` | `neighbors`, `impact` | `neighbors` | `neighbors` returns the edges adjacent to the object; `impact` returns the objects a change to it reaches. |
| `direction` | `incoming`, `outgoing`, `both` | `both` | Which way the walk follows the stored edges: `outgoing` from the source to the target, `incoming` the reverse. The neighbors mode only; the impact mode rejects it. |
| `edgeKinds` | string[] | `depends`, `uses`, `justifies` in the impact mode; every kind in the neighbors mode | The kinds to follow. |
| `depth` | integer | 1 | From 1 to 10. The number of hops to walk. |
| `types` | string[] | every type | Restricts which related types are reported. The traversal still passes through the excluded types. |
| `includeRetired` | boolean | true | A retired object still links, so excluding it hides real impact. |

The response carries the root, the discovered `edges` with their kind, field,
direction, distance and affected endpoint, the `affected` set with the path
that reached each object, the `findings`, `totalEdges`, `truncated`,
`findingsTotal` and `findingsTruncated`.

The `direction` of an edge is the direction of the walk that first reached it,
which is the one nearest the root, so one edge keeps one label at every depth.
A target that names no object is not in the `affected` set, because it is not
an object; its edge and its finding still report the broken link. Readable partial
sources contribute only safely recovered, descriptor-shaped relation fields;
their warnings appear in `issues` with `complete: false`. Unreadable or duplicated
sources still refuse a reliable query with `SCAN`, `DUPLICATE_ID` or
`SOURCE_CONFLICT`. Inspect completeness as well as traversal limits.

The relation kinds and the way a change propagates along each of them:

| Kind | Fields | A change to the target reaches the holder | A change to the holder reaches the target |
| --- | --- | --- | --- |
| `depends` | `dependsOn` | yes | no |
| `justifies` | `commitsTo`, `commitment.scenarios`, `commitment.features`, `commitment.goals` | yes | no |
| `uses` | `usedBy`, `usedIn` | no | yes |
| `contains` | `partOf` | yes | no |
| `owns` | `project`, `scenario` | yes | no |
| `relates` | `relatesTo` | no | no |

A `uses` relation is stored on the provider, so it is the only kind whose
impact runs along the stored edge rather than against it.

`findings` reports the link defects the model does not prevent, because the
framework stores relation targets as written and never checks them:

| Code | Meaning |
| --- | --- |
| `DANGLING_TARGET` | The target id names no object of any type. |
| `TARGET_TYPE_MISMATCH` | The target exists, but in a different type than the field declares. The link is still followed. |
| `AMBIGUOUS_TARGET` | The target id is held by more than one type and the declared type does not hold it. |
| `CYCLE` | A genuine back-edge. It is reported and not expanded. |

A finding is reported only when the defect lies within the queried depth. The
findings list is bounded to the first 100 entries and carries `findingsTotal`
and `findingsTruncated`. A cycle is reported when its closing edge lies within
the hop budget, so a self-reference is reported at a depth of one.
