# Project knowledge graph

The project knowledge graph exposes the nine tools from the MCP reference
memory server over dot-local's registered structured Markdown records. It works
through the existing project MCP server and uses its storage configuration. It
needs no separate memory server, JSONL graph file, or external service. Optional
file-memory and progress adapters are outside this projection.

Use `search_nodes` to discover exact entity handles, `open_nodes` for known
handles, and `read_graph` for a paged overview. Use domain tools when you need
structured fields, Markdown, or workflow-specific operations.

## Records and ownership

| Project source | Graph projection | Editing route |
| --- | --- | --- |
| Registered records such as `project`, `feature`, `work_item`, `safe_objective`, and `adr` | Canonical entity identified by its type and ID | Use the graph to add or remove authored observations and links. Use domain tools for fields, lifecycle, or deletion. |
| Dated `safe_observation` records | Canonical measurement and its native objective/follow-up links | Read and reference the record. Append corrections through the SAFe writer; graph tools cannot rewrite an immutable observation. |
| Relationships declared by the source schema | Directed `native:<field>` links, such as `native:project` when the source declares a `project` relationship | Follow the owning subsystem's typed edit workflow. |
| Authored observations and relationships | Optional top-level `knowledgeGraph` field on their existing source | Use graph tools. Each source keeps its authored outgoing links. |
| New generic entity | Existing structured memory-category source with draft status, low confidence, and graph identity | Use graph tools for observations, links, and retirement. |

Canonical wire names use `dot-local:<encoded-type>/<encoded-id>`. Each component
is percent-encoded independently. For example, `dot-local:safe_objective/pi1`
and `dot-local:project/pi1` are different entities. A graph-owned entity keeps
the exact external name and entity type supplied at creation. New external
names reserve the `dot-local:` prefix. Tools resolve exact published names
first. A bare ID or name resolves only when its exact alias is unique. Titles
are display text. An ambiguous alias fails with the names to use for retry.

To connect a new learning to a SAFe objective, create a generic entity such as
`Customer interview learning`, then call `create_relations` with its published
name as `from`, the objective's handle as `to`, and `informs` as `relationType`.
Use `add_observations` on a task, feature, or objective handle to annotate the
existing record directly. Graph updates preserve the record's domain fields
and use its normal checksum and workflow mutation guards.

An observation's append-only policy also applies to authored graph facts and
outgoing links. Add context on a mutable objective, work item or generic memory
entity and link to the immutable observation as the target. This preserves the
measurement source while allowing project-wide knowledge navigation.

Every built-in application schema includes the optional `knowledgeGraph` field.
Custom registered types are readable without it. To permit authored graph
changes, opt into `Schema.optionalKey(KnowledgeGraphSchema)` from the application
schema exports. An unrelated custom field with the same name remains opaque.
The reusable library's base schema and tools do not acquire this application
extension.

`delete_entities` retires graph-owned entities and clears their authored
observations and outgoing links. Incoming links to the retired incarnation
cease to appear. Creating the same exact name again creates a new incarnation,
so its former incoming links stay out of the graph. Use `delete_relations` for
authored links and `delete_observations` for exact authored facts. Requests to
delete a canonical domain entity or change a `native:` edge use the owner's
workflow through its existing tools.

Canonical retired records remain visible, matching normal object retrieval;
consult the owning subsystem for lifecycle and validity. Graph observations
are authored statements. They do not establish a passing verification, measured
outcome, or accepted decision. Use typed SAFe metrics, evidence, and decision
fields for those meanings.

## Tool compatibility

Entity objects use `{name, entityType, observations}`. Relation objects use
`{from, to, relationType}` and are directed. The table gives the input keys and
structured result. The text content carries the corresponding results or
messages for clients that read text responses.

| Tool | Input | Result and behavior |
| --- | --- | --- |
| `create_entities` | `entities` | `{entities, skipped?}`. An existing or repeated exact name is skipped with its initial observations. |
| `create_relations` | `relations` | `{relations}` with new exact triples. An existing triple is a no-op. Both endpoints must resolve. Reserve `native:` for projected source relationships. |
| `add_observations` | `observations: [{entityName, contents}]` | `{results: [{entityName, addedObservations}]}`. Keeps one result row per input. Exact repeats are skipped. An unresolved target fails preflight. |
| `delete_entities` | `entityNames` | `{success, message}`. Retires graph-owned entities. Missing names are reported as no-ops. Canonical targets fail preflight. |
| `delete_observations` | `deletions: [{entityName, observations}]` | `{success, message}`. Removes exact strings and reports missing facts or entities as applicable. |
| `delete_relations` | `relations` | `{success, message}`. Removes exact authored triples. Missing triples are no-ops. |
| `read_graph` | `entityTypes?`, `observationLimit?`, `limit?`, `offset?`, `maxScan?` | `{entities, relations}` for the selected page, optionally filtered by exact entity type. |
| `search_nodes` | `query`, `limit?`, `observationLimit?`, `offset?`, `maxScan?` | `{entities, relations}` for the matching page. Searches names, types, and observations by case-insensitive substring. |
| `open_nodes` | `names`, `observationLimit?`, `maxScan?` | `{entities, relations}` for resolved names. Skips unknown names. |

Each read includes edges touching a selected entity, subject to the reported
coverage bounds. Other endpoints can fall outside the entity page. For
`open_nodes`, this follows upstream code and protocol tests. The upstream README
describes the narrower case of edges between selected entities.
[Upstream implementation](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/index.ts) ·
[Protocol tests](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/__tests__/tools.test.ts)

## Bounds and source coverage

Read and search results use bounded pages. `limit` controls entity page size
(default 50, maximum 250) and `offset` skips matches in the current query.
`maxScan` caps the number of discovered records the graph inspects (default
2,000, maximum 10,000). `observationLimit` caps returned observations per entity
(default 10, maximum 200). Zero gives an overview with counts. Search still
considers the observations available to the graph. Name and mutation batches
hold at most 50 items, including nested observation batches. External names
and relation types accept up to 200 characters. Qualified handles can take up
to 700 characters to accommodate percent-encoded IDs. Entity types accept up
to 100 characters, observations up to 4,000 characters, and search queries up
to 2,048 characters.

`maxScan` applies after the source graph discovers the current files; it does
not cap the underlying filesystem scan. Entity pages use deterministic name
ordering. Graph data is capped at 512 KiB, with at most 2,000 returned edges and
100,000 inspected relationships. A write whose result would exceed the data
budget fails before applying changes, so its result can report all changes.
Read results report omitted observations and truncated output; the complete
serialized MCP result, including both JSON copies and diagnostics, is bounded
by 2 MiB.

Read coverage is reported in `_meta["object-mcp/knowledge-graph"]`. Inspect
`sourceComplete`, `scan`, `issues`, and `omittedIssues` for discovery coverage,
and `output` for truncation. A missing record in an incomplete read is
inconclusive. A qualified handle can identify an observed source directly, but
a partial source or ambiguous identity still fails resolution. Pagination
covers one query at a time and uses current source observations. When present,
`page` reports the offset, limit, observed match count, and whether more matches
were observed. Keep the query and bounds consistent when advancing the offset.
Concurrent edits can change later pages. Use exact handles to reopen records
before making edits.

The `memory://knowledge-graph` MCP resource returns JSON from the bounded
default `read_graph` request. Use the tools to set explicit limits or continue
through multiple pages.

The shipped stdio transport notifies resource subscribers after successful
graph mutations, including no-ops. Resource list/read works with custom hosts;
notification delivery through another transport requires that host's
subscription integration.

Strict read-only operation exposes the three read tools. Mutation tools
preflight the whole request and require sufficient authoritative source
coverage. Writes use the existing per-source journal with the observed
checksum. A validation failure in preflight leaves source files untouched.
A conflict or failure during application can occur after earlier source changes
commit. The error reports applied receipts. Review those receipts before
retrying. A graph observation can be bounded and incomplete, and a batch
crossing source files has per-source atomicity.

## Scope and upstream reference

The compatibility target is `@modelcontextprotocol/server-memory` **2.2.1**,
observed on **2026-11-25** at `src/memory` in `modelcontextprotocol/servers`.
The observed `index.ts` blob is `c98d2173ca47bc27fc37e77df864b88e7dd25473`,
the `README.md` blob is `b4226ff278ae52a0160f6d187c22808818c9e14b`, and the
`CHANGELOG.md` blob is `e72798e421a031c89ccb266dcbc41c6c48849d93`.
[Upstream README](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/README.md) ·
[Changelog](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/CHANGELOG.md)

The reference server also provides its own JSONL persistence, transport flags,
and a full-graph resource. Dot-local's local source model and bounded tool
reads support this project's data and workflow controls. Future expansion to
optional file-memory or progress records needs stable identities and explicit
ownership and mutation policies for each source.

[Architecture decision](decisions/0001-project-knowledge-graph-sources.md)
