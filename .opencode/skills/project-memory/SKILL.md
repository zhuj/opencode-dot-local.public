---
name: project-memory
description: >
  Recall and check project knowledge. Capture verified lessons, discoveries and fixes in the existing PM file or structured memory owner. Use for /pm commands and memory curation, not task logs or project commitments.
metadata:
  author: Project Memory Skill contributors
  tags: "knowledge-management"
  cross-skill-refs/requires: "dot-local"
  cross-skill-refs/optional: "progress-tracking dot-local-ontology"
---

# Project Memory

## Purpose

Store reusable, evidenced project facts and constraints, not activity logs, raw sources or tentative TODOs. Use the current owner. For structured memory rather than file-backed PM entries: Load skill `dot-local`, then read `references/project-memory.md` from its returned base.

## Prerequisites

Confirm the trusted project, selected owner, capabilities and authorization. File records use the configured `memoryFiles` root (default `.local/.memory` when enabled). Calls have no project selector. Do not initialize a tree, switch backends or mirror records because an adapter or index is unavailable. For storage boundaries: Load skill `dot-local`, then read `references/storage-layout.md` from its returned base.

At task start consult relevant routing summaries and progress context. Retrieve by scope, not recency. Re-read the source before relying on guidance; valid active lifecycle alone does not establish relevance, truth or permission. Preserve uncertainty in investigations. Indexes assist navigation, not identity. No automatic context injection is assumed. Normal indexed reads may write cache state; use source reads for no-write work.

## Session checkpoints

Automatic capture defaults to **on** within authority in trusted projects. `/pm/on` resumes prospectively; only explicit `inline` keeps capture work in the parent, while default and `background` route eligible changes to a curator. `/pm/off` pauses automatic extraction, dispatch and writes, not necessary authorized recall. These are host/session conventions, not dot-local MCP tools. They affect this session and its handoffs, not `/st/`, progress, configuration or permissions. No listener or durable queue is started.

1. At start or resume, and before relying on a finding, [compare guidance with current evidence](references/session-curation.md). Resolve material conflicts before dependent work.
2. After a verified reusable outcome, [compare new findings with existing records](references/session-curation.md). Use the [memory curator handoff](references/delegation.md) for eligible changes, even small ones. Without an eligible route, report the delta as pending, not saved. No change means no dispatch or write.
3. At handoff, before compaction when feasible and before closing, verify write receipts against saved records, report conflicts and list unfinished work. Preserve mode, scope and exclusions. Never count a draft as active or a job as saved.

Read-only, stateless, no-capture and restricted scopes override automation, including in children. Do not retain or forward excluded material. Historical import is [preview first](references/session-curation.md#history-and-explicit-application). Never automatically save preview inputs or outputs.

## Retrieve by scope

For structured memory use `memory_recall` and `memory_get` as documented by the structured owner above. For file memory only:

Prefer a known ID or path. On `FILE_INDEX_NOT_READY`, normal-host list, search and context without an ID cannot establish absence. Use an exact read or permitted source discovery; refresh requires authorization because it also writes source indexes.

1. Resume: `memory_files_context({ id?, statuses?, maxRecords?, maxBytes? })`. Without an ID it defaults to active documents and returns bounded excerpts; `statuses` applies to that listing, not exact ID lookup. Check `documentKind`, `valid`, `ambiguous`, coverage and omissions.
2. Targeted retrieval: `memory_files_search({ query, mode?, categories?, status?, tags?, recordsOnly?, limit?, allowLexicalFallback? })`.
3. Individual entry: `memory_files_read({ id })` or `memory_files_read({ path })`. Check `truncated`; use the latest checksum before a guarded change. A path read alone does not establish ID uniqueness.
4. Filtering: `memory_files_list({ categories?, status?, tags?, recordsOnly?, limit?, offset? })`. In list and search, `status` is an array. For current guidance combine `status: ["active"]` and `recordsOnly: true`, then verify scope and source. For duplicate checks include other statuses and inspect notes or invalid candidates separately.
5. Notes can have valid metadata and active status but are never guidance. In list/search, `recordsOnly: true` excludes notes, invalid and ambiguous entries before paging/ranking, not drafts or retired lifecycle states. Context does not accept `recordsOnly`.

## Write discipline

Capture each verified finding that would spare future work or prevent a repeated mistake, even if no files changed. A routine edit, retry or successful check alone is not a trigger.

1. Choose one [primary category](references/taxonomy.md) by the question the finding answers. Use `lessons` for a non-obvious failure and fix, `approaches` for a repeatable method, or the relevant subject category for a newly established fact. Promote settled investigation results to their destination category, not an experiment log.
2. Search for the same claim and scope, including drafts. Read the full matching record. Skip unchanged knowledge; decide whether to update the existing owner or create a new record.
3. For file writes or recovery read [record lifecycle](references/record-lifecycle.md) and [operations](references/operations.md). For structured records follow the selected dot-local workflow instead. Preserve IDs, provenance, scope and history. Respect checksums and writer ownership. Verify receipts and saved content, refresh indexes after authorized manual file edits and assess activation separately.

## Troubleshooting

- After a partial result, compare receipts with current sources to identify successful writes before retrying.
- Use advertised `memory_files` operations for the connected root. If unavailable, access only the same authorized sources. Never bypass a denial, disabled mutator, strict read-only profile or active writer. Preserve logical paths and valid links. Reject escaping, cyclic or dangling links.

## Promote reusable conclusions

A progress lesson is a candidate, not active guidance. Keep hypotheses in progress. Follow the [promotion and evidence procedure](references/evidence.md#promote-a-reusable-conclusion) only for supported reusable findings within write scope.

## Resolve and review claims without moving owners

Load skill `dot-local`, then read `references/canonical-references.md` from its returned base.
Use returned typed references to inspect one canonical object, relation or other
PM/PG record. A link does not copy the record, add reciprocity or verify its claim.
PM files retain their existing narrative, confidence and lifecycle schema; do
not insert structured assertion fields merely because another backend has them.
For conflicting evidence, preserve the old basis and scope, explain the proposed
correction, and revise or supersede through the existing file procedure.
For predicate interpretation, load skill `dot-local-ontology` when available, then
read `SKILL.md` from its returned base. Use only advertised semantic tools.
If unavailable, continue the file workflow without assuming semantic projection.
This guidance does not authorize inference, activation or retraction of the file record.

## Resources for authoring and recovery

- [File tool contract](references/scenario.md): expected retrieval, refresh and diagnostic behavior.

- [Knowledge content](references/knowledge-content.md): classify the question and distinguish current state from rationale.
- [Examples](references/examples.md) and [scenarios](references/scenarios.md): check retrieval, delegation, lifecycle and recovery.
- [Grooming](references/grooming.md): audit and reorganize existing memory without losing provenance.
- [Concurrency](references/concurrency.md): coordinate direct edits with MCP
  writes and avoid holding a manual lock when calling a mutation tool.
- [Taxonomy](references/taxonomy.md): category choices and naming rules.
- [Relationships](references/relationships.md): eight stored link types.
- [Templates](references/templates.md): frontmatter, root and category indexes,
  and bodies for each entry category. Choose the matching template and copy only
  fields and sections applicable to the record.
- [Root index and category seeds](assets/memory-template/index.md): copy-ready routing skeletons for a new authorized store.
- [Evidence](references/evidence.md): provenance levels and freshness.

Use `memory_files_index_status({})` for cache and embedding coverage; normal hosts may open or create a cache on inspection. `memory_files_doctor({ policy: "advisory" })` diagnoses without repair. File lifecycle changes require `memory_files_set_status({ id, to, expectedChecksum })`. Unlike a PG cache refresh, `memory_files_refresh({ embeddings? })` updates marked source index blocks before attempting cache reconciliation. Check `indexRefreshed`/`routing` and `cache`/`cacheError` separately. Release any manual lock before these mutators.

## Examples

A build failure first belongs in the task's progress record. If a check later confirms a reusable constraint, find or update its memory owner, cite the exact evidence and record where the constraint applies. Leave an unconfirmed cause in progress, not active guidance.
