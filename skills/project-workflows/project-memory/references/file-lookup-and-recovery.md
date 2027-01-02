# File lookup, authoring and recovery

For structured memory use the [owner route](../SKILL.md) instead.

## Retrieve by scope

For structured memory use `memory_recall` and `memory_get` with the structured owner. For file memory only:

Prefer a known ID or path. On `FILE_INDEX_NOT_READY`, normal-host list, search and context without an ID cannot establish absence. Use an exact read or permitted source discovery; refresh requires authorization because it also writes source indexes.

1. Resume: `memory_files_context({ id?, statuses?, maxRecords?, maxBytes? })`. Without an ID it defaults to active documents and returns bounded excerpts; `statuses` applies to that listing, not exact ID lookup. Check `documentKind`, `valid`, `ambiguous`, coverage and omissions.
2. Targeted retrieval: `memory_files_search({ query, mode?, categories?, status?, tags?, recordsOnly?, limit?, allowLexicalFallback? })`.
3. Individual entry: `memory_files_read({ id })` or `memory_files_read({ path })`. Check `truncated`; use the latest checksum before a guarded change. A path read alone does not establish ID uniqueness.
4. Filtering: `memory_files_list({ categories?, status?, tags?, recordsOnly?, limit?, offset? })`. In list and search, `status` is an array. For current guidance combine `status: ["active"]` and `recordsOnly: true`, then verify scope and source. For duplicate checks include other statuses and inspect notes or invalid candidates separately.
5. Notes can have valid metadata and active status but are never guidance. In list/search, `recordsOnly: true` excludes notes, invalid and ambiguous entries before paging/ranking, not drafts or retired lifecycle states. Context does not accept `recordsOnly`.

## Resolve and review claims without moving owners

Load skill `dot-local:dot-local`, then read `references/canonical-references.md` from its returned base.
Use returned typed references to inspect one canonical object, relation or other
PM/PG record. A link does not copy the record, add reciprocity or verify its claim.
PM files retain their existing narrative, confidence and lifecycle schema; do
not insert structured assertion fields merely because another backend has them.
For conflicting evidence, preserve the old basis and scope, explain the proposed
correction, and revise or supersede through the existing file procedure.
For predicate interpretation, load skill `dot-local:dot-local-ontology` when available, then
read `SKILL.md` from its returned base. Use only advertised semantic tools.
If unavailable, continue the file workflow without assuming semantic projection.
This guidance does not authorize inference, activation or retraction of the file record.

## Resources for authoring and recovery

- [File tool contract](file-tool-contract.md): expected retrieval, refresh and diagnostic behavior.

- [Knowledge content](knowledge-content.md): classify the question and distinguish current state from rationale.
- [Examples](examples.md) and [behavioral scenarios](behavioral-scenarios.md): check retrieval, delegation, lifecycle and recovery.
- [Grooming](grooming.md): audit and reorganize existing memory without losing provenance.
- [Concurrency](concurrency.md): coordinate direct edits with MCP
  writes and avoid holding a manual lock when calling a mutation tool.
- [Taxonomy](taxonomy.md): category choices and naming rules.
- [Relationships](relationships.md): eight stored link types.
- [Templates](templates.md): frontmatter, root and category indexes,
  and bodies for each entry category. Choose the matching template and copy only
  fields and sections applicable to the record.
- [Root index and category seeds](../assets/memory-template/index.md): copy-ready routing skeletons for a new authorized store.
- [Evidence](evidence.md): provenance levels and freshness.

Use `memory_files_index_status({})` for cache and embedding coverage; normal hosts may open or create a cache on inspection. `memory_files_doctor({ policy: "advisory" })` diagnoses without repair. File lifecycle changes require `memory_files_set_status({ id, to, expectedChecksum })`. Unlike a PG cache refresh, `memory_files_refresh({ embeddings? })` updates marked source index blocks before attempting cache reconciliation. Check `indexRefreshed`/`routing` and `cache`/`cacheError` separately. Release any manual lock before these mutators.

## Examples

A build failure first belongs in the task's progress record. If a check later confirms a reusable constraint, find or update its memory owner, cite the exact evidence and record where the constraint applies. Leave an unconfirmed cause in progress, not active guidance.
