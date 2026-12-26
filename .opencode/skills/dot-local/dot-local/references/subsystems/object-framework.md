# Shared object framework and host operations

[Subsystem index](../subsystem-reference.md) · **11 MCP tools**, plus shared contracts for per-type CRUD.

## Shared structured object fields

These fields have the same shape and requiredness across all 16 types. Per-type pages list the remaining fields. The Markdown body is separate from YAML frontmatter.

- `name` (required): `string`. Object name.
- `description` (required): `string`. Object description, separate from its Markdown body.
- `createdAt` (required): `string`. Creation timestamp.
- `updatedAt` (required): `string`. Last source update timestamp.
- `retiredAt` (required): `string | null`. Retirement timestamp, or null for an active object. A retired object is still listed and searchable; check this field to exclude it.
- `tags` (required): `Record<string, string>`. String-valued object tags.
- `metadata` (required): `object`. Additional object metadata. Persisted values must be JSON-compatible.
- `fileBindings` (optional): `Array<{ root: "project", path: string, role: "implementation" | "test" | "documentation", symbol?: string }>`. Declared links to implementation, test, and documentation files.
- `evidences` (optional): `Array<{ id: string, kind: "source" | "test-result" | "owner-decision" | "documentation", source: { root: "project", path: string, locator?: string }, description: string, recordedAt?: string }>`. Authored evidence references, not proof that tests ran.
- `reviews` (optional): `Array<{ id: string, reviewedAt: string, scope: Array<string>, limitations: Array<string>, workingTree: "clean" | "dirty" | "unknown", commit?: string }>`. Review findings and provenance.

- `name`: Object name.
- `description`: Object description, separate from its Markdown body.
- `retiredAt`: Retirement timestamp, or null for an active object. A retired object is still listed and searchable; check this field to exclude it.
- `tags`: String-valued object tags.
- `metadata`: Additional object metadata. Persisted values must be JSON-compatible.
- `fileBindings[].path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `evidences[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `evidences[].source.path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `evidences[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `reviews[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `reviews[].reviewedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"

## Shared CRUD arguments

The per-type pages enumerate every tool name using these signatures. `T` is the named object schema.

```text
<type>_create({ object: T, body?: string })
<type>_get({ id: string })
<type>_update({ id: string, object: T, body: string, expectedChecksum: string })
<type>_delete({ id: string, expectedChecksum: string })
<type>_list({ limit?: integer, offset?: integer, cursor?: string, includeBody?: boolean })
```

`limit`: 1–1000 (default 50); `offset`: nonnegative (default 0); `cursor`: 1–160 characters. Omit it for a fresh scan; continuation inherits initial `includeBody` unless explicitly overridden for the page. Update replaces the supplied source; ordinary update/delete checksum enforcement depends on the host policy. See [Object operations](../object-operations.md).

## Tools

### `objects_search`

Search distinct objects in the derived SQLite index using full-text, semantic or hybrid ranking, including readable partial documents. Missing or malformed frontmatter does not by itself exclude a document; partial hits expose recovered fields, identity origin and issues. Display label fallbacks are derived, not validated source facts. Search is not exhaustive: topN is a maximum, recent objects may be absent, and stale or unreadable candidates are omitted without refill. Use the type's get tool for a known id and fully paginate its source-backed list to enumerate readable objects. The server's startup reconciliation runs in the background, so a search issued right after it starts may find nothing; objects_status reports whether a synchronization is still running. The body field is omitted unless includeBody is true; search never returns a dedicated raw field. `fulltextExcerpt` can disclose name/title text or raw YAML frontmatter and Markdown body content, including a complete short document, even when `includeBody` is omitted or false; its size limit is not redaction.

```text
objects_search({ query: string, mode?: "fulltext" | "semantic" | "hybrid", types?: Array<"project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test" | "memory" | "work_item" | "task_queue">, topN?: integer, includeBody?: boolean })
```

- `query`: Nonblank search text. Fulltext and hybrid's lexical component require all extracted Unicode letter/number/mark tokens (AND), with SQLite case/diacritic folding and no stemming. Punctuation separates tokens; quotes and * do not enable phrase or prefix search. AND, OR and NOT are literal required words, not operators. Lexical evaluation accepts at most 128 distinct extracted tokens before folding; more fails with an INTERNAL error, while punctuation-only text yields no lexical matches. Lexical search covers name, title and raw Markdown, including YAML frontmatter and body.; minLength: 1
- `mode`: Defaults to hybrid when the framework has a provider instance, otherwise fulltext. Semantic/hybrid evaluation requires a working provider; the local ONNX provider fetches its pinned model snapshot at startup when the snapshot is missing and downloads are permitted. Use explicit mode: "fulltext" for embedding-free queries or after EMBEDDINGS_DISABLED/EMBEDDINGS_UNAVAILABLE. In hybrid mode a query with no lexical tokens still runs the semantic ranking, and those hits carry no lexical evidence. Valid requests with types: [] return no hits without invoking a provider.
- `types`: Restrict both lexical and semantic candidates to these registered types before ranking limits. Omit for all types; [] searches none. Type and directory names are not added to searchable text. Use the type's list tool to enumerate objects without a content query.
- `topN`: Maximum number of distinct matching objects, 1 to 100. Defaults to 10.; minimum: 1; maximum: 100
- `includeBody`: Include each matched object's complete Markdown body.

### `objects_relations`

Read the relation graph around one object: what a change reaches, and what justifies a change. Use it for 'what breaks if I changed this decision' and 'which decisions should I review if that scenario is changed'. The graph is read from the Markdown sources, so the answer reflects the vault on disk. The mode 'neighbors' returns relation edges up to the requested depth; 'outgoing' follows each stored edge from source to target, 'incoming' follows it from target to source, and 'both' follows either. An edge is reported with the direction of the walk that first reached it, so the label remains stable at every depth. The mode 'impact' returns the objects a change to the root reaches, following the relation kind: a change to the target of a depends, justifies, contains or owns relation propagates to the holder, and a change to the holder of a uses relation propagates to the target. The impact mode derives its direction from the kind and rejects the direction argument. The edgeKinds filter defaults to depends, uses and justifies in the impact mode, because contains and owns are organizational and relates carries no impact. The findings array reports the link defects the model does not prevent: DANGLING_TARGET, TARGET_TYPE_MISMATCH, AMBIGUOUS_TARGET and CYCLE. A finding is reported only when the defect lies within the queried depth. A target that names no object is not an object, so it is not in the affected set, while its edge and its finding still report the broken link. Readable partial sources contribute only safely recovered, descriptor-shaped relation fields; their warnings are returned in issues with complete:false rather than claiming a complete graph. Unreadable or duplicated source objects still refuse the query with SCAN, DUPLICATE_ID or SOURCE_CONFLICT.

```text
objects_relations({
  type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test" | "memory" | "work_item" | "task_queue", id: string, mode?: "neighbors" | "impact", direction?: "incoming" | "outgoing" | "both", edgeKinds?: Array<"depends" | "uses" | "justifies" | "contains" | "owns" | "relates">, depth?: integer, types?: Array<"project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test" | "memory" | "work_item" | "task_queue">, includeRetired?: boolean })
```

- `type`: The registered type of the object to start from. Ids are unique within a type, not across types, so the type is always required.
- `id`: The object identifier to start from.; minLength: 1
- `mode`: Defaults to "neighbors", which returns the relation edges adjacent to the object. "impact" returns the objects a change to the object reaches, and the edges that carry the change.
- `direction`: Which way the walk follows the stored edges, for the neighbors mode only: "outgoing" runs from the source to the target, "incoming" runs from the target to the source, and "both" follows either. An edge is reported with the direction of the walk that first reached it, so one edge keeps one label at every depth. Defaults to "both". The impact mode derives its direction from the relation kind and rejects this argument.
- `edgeKinds`: The relation kinds to follow: "depends" (a holder requires its target), "uses" (a provider is used by its target), "justifies" (a holder is justified by its target), "contains" (a child is part of its target), "owns" (a child is owned by its target) and "relates" (a peer association). Defaults to depends, uses and justifies in the impact mode, and to every kind in the neighbors mode.
- `depth`: The number of hops to walk, 1 to 10. Defaults to 1.; minimum: 1; maximum: 10
- `types`: Restrict which related types are reported. The traversal still passes through the excluded types, so a filter narrows the answer without hiding the path that reaches it.
- `includeRetired`: Include retired objects in the reported edges and affected set. Defaults to true; a retired object still links, so excluding it hides real impact.

### `objects_resync`

Reconcile the SQLite metadata, full-text index, and embeddings against all registered Markdown directories. Source files remain authoritative; parse or embedding failures are reported.

```text
objects_resync({})
```

### `objects_status`

Show index and synchronization state, embedding configuration/identity, last reports, and bounded known issues with totals, truncation and per-code counts. This call neither checks model files nor runs inference. Provider metadata, zero pending embeddings and dirty: false do not prove future inference success or complete discovery. objects_resync writes derived state and returns the full issue list.

```text
objects_status({})
```

### `objects_definitions`

List the registered object types and canonical JSON schemas generated from their Effect definitions, optionally filtered to one type, together with the shared object-model and workflow contract. Dates are ISO strings on the wire and in YAML.

```text
objects_definitions({ type?: string })
```

- `type`: Return only this registered type. Omit it for every registered type.

### `objects_validate`

Validate source objects without modifying sources, caches or generated outputs. Compact summary by default; inventory:true includes a bounded complete/partial object page, without Markdown bodies unless includeBody:true. Diagnostics and inventory default to 20 items each (maximum 100). maxBytes bounds the entire serialized CallToolResult, including text and structured copies, excluding the outer JSON-RPC envelope (default 32768, range 4096..262144). Oversized details are explicitly omitted. Nonzero offsets require the prior observation.revision as expectedRevision; each call freshly validates the complete collection, and changed observations reject continuation. Output pagination does not narrow global validation or bound source scan work. observation.sourceComplete describes source discovery/read coverage, separately from decoded-object counts and validity; observations are non-transactional.

```text
objects_validate({ inventory?: boolean, includeBody?: boolean, offset?: integer, limit?: integer, diagnosticOffset?: integer, diagnosticLimit?: integer, maxBytes?: integer, expectedRevision?: string })
```

- `offset`: minimum: 0; maximum: 9007199254740991
- `limit`: minimum: 1; maximum: 100
- `diagnosticOffset`: minimum: 0; maximum: 9007199254740991
- `diagnosticLimit`: minimum: 0; maximum: 100
- `maxBytes`: minimum: 4096; maximum: 262144

### `objects_materialize`

Generate data-only artifacts in the host-configured directory. check reports drift without writes; clean:false is an error result. Never executes generated code or modifies sources. Returns a manifest summary and bounded drift (20 default, maximum 100). Report pagination and expectedRevision require check:true so continuing never republishes outputs. Publishing receipts cannot continue: start a new check:true observation at offset 0, then use its revision to continue. Compact summary by default; inventory:true includes a bounded complete/partial object page, without Markdown bodies unless includeBody:true. Diagnostics and inventory default to 20 items each (maximum 100). maxBytes bounds the entire serialized CallToolResult, including text and structured copies, excluding the outer JSON-RPC envelope (default 32768, range 4096..262144). Oversized details are explicitly omitted. Nonzero offsets require the prior observation.revision as expectedRevision; each call freshly validates the complete collection, and changed observations reject continuation. Output pagination does not narrow global validation or bound source scan work. observation.sourceComplete describes source discovery/read coverage, separately from decoded-object counts and validity; observations are non-transactional.

```text
objects_materialize({ inventory?: boolean, includeBody?: boolean, offset?: integer, limit?: integer, diagnosticOffset?: integer, diagnosticLimit?: integer, maxBytes?: integer, expectedRevision?: string, check?: boolean, driftOffset?: integer, driftLimit?: integer })
```

- `offset`: minimum: 0; maximum: 9007199254740991
- `limit`: minimum: 1; maximum: 100
- `diagnosticOffset`: minimum: 0; maximum: 9007199254740991
- `diagnosticLimit`: minimum: 0; maximum: 100
- `maxBytes`: minimum: 4096; maximum: 262144
- `driftOffset`: minimum: 0; maximum: 9007199254740991
- `driftLimit`: minimum: 0; maximum: 100

### `objects_doctor`

Run bounded read-only diagnostics using host-owned paths.

```text
objects_doctor({ checks?: Array<"root" | "inventory" | "config" | "source-validation" | "cache" | "materialization">, budgetMs?: integer, maxEntries?: integer, maxDirectories?: integer })
```

- `budgetMs`: minimum: 1; maximum: 30000
- `maxEntries`: minimum: 1; maximum: 1000
- `maxDirectories`: minimum: 1; maximum: 100

### `objects_repair_plan`

Create a bounded repair plan from host-confined source paths; does not modify files.

```text
objects_repair_plan({ operation: "replace", sourcePath: string, payloadBase64: string, expectedChecksum?: string }
  | { operation: "draft", sourcePath: string, payloadBase64: string }
  | { operation: "patch", sourcePath: string, edits: Array<{ offset: integer, deleteBytes: integer, insertBase64: string }>, expectedChecksum?: string }
  | { operation: "salvage", sourcePath: string, destinationPath: string })
```

- `sourcePath`: minLength: 1; maxLength: 4096
- `payloadBase64`: maxLength: 6666668
- `edits`: minItems: 1; maxItems: 100
- `edits[].offset`: minimum: 0; maximum: 9007199254740991
- `edits[].deleteBytes`: minimum: 0; maximum: 9007199254740991
- `edits[].insertBase64`: maxLength: 6666668
- `destinationPath`: minLength: 1; maxLength: 4096

### `objects_repair_apply`

Apply one explicitly approved bounded repair plan.

```text
objects_repair_apply({
  plan: { version: 1, actionId: string, sourcePath: string, beforeChecksum: string | null, afterChecksum: string, afterSize: integer, payload: string, backupPath: string, operation: "replace" | "patch" } | { version: 1, actionId: string, sourcePath: string, beforeChecksum: string | null, afterChecksum: string, afterSize: integer, payload: string, backupPath: string, operation: "draft", identityAssurance: "unverified" } | { version: 1, actionId: string, sourcePath: string, beforeChecksum: string | null, afterChecksum: string, afterSize: integer, payload: string, backupPath: string, operation: "salvage", identityAssurance: "unverified", destinationPath: string }, approved: true })
```

- `plan.sourcePath`: minLength: 1; maxLength: 4096
- `plan.afterSize`: minimum: 0; maximum: 5000000
- `plan.payload`: maxLength: 6666668
- `plan.backupPath`: minLength: 1; maxLength: 4096
- `plan.destinationPath`: minLength: 1; maxLength: 4096

### `objects_repair_rollback`

Roll back one explicitly approved replacement plan.

```text
objects_repair_rollback({
  plan: { version: 1, actionId: string, sourcePath: string, beforeChecksum: string | null, afterChecksum: string, afterSize: integer, payload: string, backupPath: string, operation: "replace" | "patch" } | { version: 1, actionId: string, sourcePath: string, beforeChecksum: string | null, afterChecksum: string, afterSize: integer, payload: string, backupPath: string, operation: "draft", identityAssurance: "unverified" } | { version: 1, actionId: string, sourcePath: string, beforeChecksum: string | null, afterChecksum: string, afterSize: integer, payload: string, backupPath: string, operation: "salvage", identityAssurance: "unverified", destinationPath: string }, approved: true })
```

- `plan.sourcePath`: minLength: 1; maxLength: 4096
- `plan.afterSize`: minimum: 0; maximum: 5000000
- `plan.payload`: maxLength: 6666668
- `plan.backupPath`: minLength: 1; maxLength: 4096
- `plan.destinationPath`: minLength: 1; maxLength: 4096
