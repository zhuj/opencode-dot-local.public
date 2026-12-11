---
name: project-memory
description: >
  Use to retrieve or update durable project knowledge in .local/.memory with dot-local. Do not use for task logs.
metadata:
  author: Project Memory Skill contributors
  tags: "knowledge-management"
  cross-skill-refs/requires: "dot-local"
  cross-skill-refs/optional: "progress-tracking dot-local-ontology"
---

# Project Memory

## Purpose

Memory holds reusable project facts, constraints and reasoning, not task logs,
source copies or temporary TODOs. Reuse existing owners and make no write when
no reusable finding changed.

This guide owns file-backed `memory_files_*` records. For an existing structured
`memory` object, use the dot-local structured workflow instead:
Load skill `dot-local`, then read `references/project-memory.md` from its returned base.

These stores have different IDs, schemas and retrieval semantics;
neither is a fallback copy of the other. Entries are the discovery source. Indexes
route immediate entries and child folders; missing indexes are repairable and
never hide a record. Invalid or draft entries remain readable, but only valid
active entries are current guidance. An active investigation still describes
uncertainty, not a proven conclusion.

## Prerequisites

Confirm the trusted project, the existing memory owner, and read or write authorization.
The **dot-local** MCP server uses the root configured in memoryFiles,
defaulting to `.local/.memory` relative to
the trusted project directory where the server starts. Calls have no project-root
selector. When tools are absent, inspect those same sources directly within the
existing authorization; the filesystem remains authoritative. Do not bypass a
denied operation or another writer through direct edits.

Existing `.local`, memory-root, category/topic and record links may resolve inside
the project or current user's home. Classification and tool paths use the logical
layout. Preserve file links on update and reject dangling, escaping or cyclic
routes; see the storage layout contract.
Load skill `dot-local`, then read `references/storage-layout.md` from its returned base.

## Retrieval policy

At task start, consult memory routing summaries and relevant task/progress
context. Retrieve durable entry bodies on demand when their scope is needed
for the task, including at task start; read them before relying on their
claims. Durable storage doesn't mean always-loaded content. Select by
relevance, not recency-based pinning; only valid active entries are current
guidance.

These loading instructions are procedural guidance. Neither this skill nor
MCP integration guarantees automatic injection into context. Explicitly
retrieve needed context rather than assuming it's already loaded.

A strict-read-only profile or intentionally disabled mutator applies to the
equivalent filesystem operation too. Use direct writes only when the same
operation is authorized and the host has not restricted it.

## Instructions

Use the connected dot-local MCP tools, not the retired Node helper. The server is bound to one project
directory; `path` arguments identify entries within the configured memory
root. Direct reads and coordinated edits use the same source format and preserve
identity, provenance and lifecycle constraints.

| Need | Do this | Source writes? |
| --- | --- | --- |
| Load context | `memory_files_context` (bounded active entries); `memory_files_search` / `memory_files_read` for facts | No |
| Initialise a missing tree | `memory_files_start` | Yes |
| Create one durable entry | `memory_files_create({ path, title, summary, … })` | Yes |
| Update lifecycle | `memory_files_set_status({ id, to, expectedChecksum })` | Yes |
| Refresh generated indexes after edits | `memory_files_refresh` | Refreshed indexes |
| Diagnose routing and stale entries | `memory_files_doctor` | No |
| Inspect search cache and embedding coverage | `memory_files_index_status` | No; normal hosts may create cache |
| After hand edits | fix the entry, then `memory_files_refresh` | Yes |
| Diagnose with warnings | `memory_files_doctor({ policy: "advisory" })` | No |

Normal indexed reads can create or update a derived cache. Strict-read-only
hosts provide source reads without cache writes and omit indexed search. For a no-write
audit, use that profile or ordinary file reads; do not equate a read-only tool
annotation with zero filesystem effects on a normal host.

When `memory_files_*` tools are not available (wrong server profile, missing
registration), fall back to ordinary filesystem operations on `.local/.memory`.
Only `memory_files_start` / `memory_files_create` create a tree; everything
else assumes it already exists or fails cleanly.

## Look at the right thing, in this order

1. Resume: `memory_files_context` — a bounded page of active records, plus scan health.
2. Targeted retrieval: `memory_files_search({ query, mode?, categories?, status?, tags?, limit? })`.
3. Individual entry: `memory_files_read({ id })` or `memory_files_read({ path })`.
4. Filtering: `memory_files_list({ categories?, status?, tags?, limit?, offset? })`.
5. Drafts of unknown validity surface as `valid: false`; ambiguous PM-IDs show
   `ambiguous: true`; untriaged notes under `queue/` are
   `note: true, valid: false` — they are discoverable but not current guidance.

## Write discipline

- Before writing, search for the owner of the same question and scope at
  `memory_files_search`; prefer updating the owner over creating a duplicate.
- `memory_files_create` initializes a record from metadata and `summary`; it
  has no arbitrary `body` argument. Add richer evidence/body sections through
  the coordinated same-source write procedure.
- Choose one category — `lessons`, `approaches`, `rules`, `architecture`,
  `decisions`, `interfaces`, `domain`, `environment`, `operations`,
  `testing`, `security`, `investigations`. Paths take exactly one category
  segment: `<topics...>/<category>/<topics...>/<stub>.md`.
- Entries need a non-empty `summary` and list `scope` + `tags` as block YAML
  sequences; date-only `review_after` when freshness expires.
- `confidence` is `low`/`medium`/`high`/`verified`. Drafts default to
  `medium`; verified means independently confirmed against the artifact.
- `memory_files_refresh` rewrites only marked generated blocks; authored
  prose outside `<!-- project-memory:entries:start/end -->` and
  `<!-- project-memory:recent:start/end -->` is never rewritten.

Author relations using the eight stored fields (`builds_on`, `supersedes`,
`contradicts`, `related_to`, `implements`, `constrains`, `motivated_by`,
`validated_by`) in the `relations` argument of `memory_files_create`. CamelCase aliases are also
accepted and merged; unknown relation keys are rejected. Source files store
snake_case names and reads normalize names to camelCase. Discover target IDs before linking; the file adapter has no relation
traversal or dedicated mutation tool. Authorized later relation edits use the
same-source manual-write protocol, followed by refresh and diagnostics.

`memory_files_set_status` requires the current checksum. Allowed changes are
`draft` to `active`, `superseded` or `obsolete`; `active` to `superseded` or
`obsolete`; and `superseded` to `obsolete`. Same-state retries and transitions
from `obsolete` are not ordinary lifecycle changes.

## Schema & identifiers

- `id` is `PM-<CATEGORY>-<UUID>` (uppercased category, hyphenated UUIDv4);
  generated once by `memory_files_create` and never reassigned.
- `created`/`updated` are full ISO-8601 (`2026-10-19T12:29:04.416308+00:00`).
- YAML lists must be block sequences with one item per line; empty lists may
  stay compact (`tags: []`).

## Limitations

- Drafts are not guidance; treat them as open questions.
- Neither `status` nor `confidence` proves verification; retain actual evidence.
- Stale review dates trigger a warning at refresh, not deletion.
- Indexes are derived navigation, not a discovery requirement. Never hand-edit the content between maintenance markers.

## Troubleshooting

- Reader tools do not mutate source records; normal indexed readers can write
  cache state. `memory_files_refresh` rewrites only marked
  generated blocks in `.local/.memory/**/index.md` and belongs to the same
  source tree being indexed, not the derived cache.
- File-memory writes are atomic per file and use the store's cooperative refresh lock; wait for the owner rather than taking over the lock.
- Multi-file writes are not transactions. After an error, inspect the intended
  path/ID before retrying; a record may already be saved even if its index update
  failed. Preserve that identity and reconcile the index.
- A missing folder index is a routing diagnostic, not an invisible entry.
  Files-first; indexes are derived.
- If `memory_files_doctor` reports incomplete routing, inspect the named paths and repair missing indexes or marker pairs under the authorized write protocol. Then run refresh and diagnose again. Refresh preserves authored text and updates only supported marked sections in existing indexes.

## Promote reusable conclusions

A Progress Log or Report's Lessons Learned remain task-scoped; they are
candidates for memory, not themselves a promotion.

Task completion never activates memory automatically. Follow the canonical
[promotion and evidence procedure](references/evidence.md#promote-a-reusable-conclusion)
only for supported reusable findings within the task's write scope. Keep
unverified task hypotheses with their current work owner.

## Resolve and review claims without moving owners

Load skill `dot-local`, then read `references/canonical-references.md` from its returned base.
Use returned typed references to inspect one canonical object, relation or other
PM/PG record. A link does not copy the record, add reciprocity or verify its claim.
PM files retain their existing narrative, confidence and lifecycle schema; do
not insert structured assertion fields merely because another backend has them.
For conflicting evidence, preserve the old basis and scope, explain the proposed
correction, and revise or supersede through the existing file procedure.
`dot-local-ontology` can help interpret predicates when available, but does not
authorize inference, activation or retraction of the file record.

## Resources for authoring and recovery

- [Operations](references/operations.md): approved writes, partial outcomes
  and read-only audits.
- [Concurrency](references/concurrency.md): coordinate direct edits with MCP
  writes and avoid holding a manual lock when calling a mutation tool.
- [Taxonomy](references/taxonomy.md): category choices and naming rules.
- [Relationships](references/relationships.md): eight stored link types.
- [Templates](references/templates.md): frontmatter, root and category indexes,
  and bodies for each entry category. Choose the matching template and copy only
  fields and sections applicable to the record.
- [Root index and category seeds](assets/memory-template/index.md): copy-ready routing skeletons for a new authorized store.
- [Evidence](references/evidence.md): provenance levels and freshness.

Advisory `doctor` is read-only. Create, status, refresh, and initialization calls take the store's cooperative refresh lock. Release a manual lock before calling any of them; see the concurrency guide for the exact path and manual protocol.

## Examples

A build failure first belongs in the task's progress record. If a check later confirms a reusable constraint, find or update its memory owner, cite the exact evidence and record where the constraint applies. Leave an unconfirmed cause in progress, not active guidance.
