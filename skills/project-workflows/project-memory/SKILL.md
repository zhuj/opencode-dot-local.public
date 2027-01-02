---
name: project-memory
description: Recall, check or audit project knowledge, trace impact and manage memory capture. Use for /pm requests, including preview, history import and approved application. Not task logs or commitments.
metadata:
  author: Project Memory Skill contributors
  tags: "knowledge-management"
  cross-skill-refs/requires: "dot-local:dot-local"
  cross-skill-refs/optional: "dot-local:progress-tracking dot-local:dot-local-ontology dot-local:memory-curator"
---

# Project Memory

## Purpose

Store reusable, evidenced project facts and constraints, not activity logs, raw sources or tentative TODOs. Use the current owner. For structured memory rather than file-backed PM entries: Load skill `dot-local:dot-local`, then read `references/project-memory.md` from its returned base.

## Prerequisites

Confirm the trusted project, selected owner, capabilities and authorization. File records use the configured `memoryFiles` root (default `.local/.memory` when enabled). Calls have no project selector. Do not initialize a tree, switch backends or mirror records because an adapter or index is unavailable. For storage boundaries: Load skill `dot-local:dot-local`, then read `references/storage-layout.md` from its returned base.

At task start consult relevant routing summaries and progress context. Retrieve by scope, not recency. Re-read the source before relying on guidance; valid active lifecycle alone does not establish relevance, truth or permission. Preserve uncertainty in investigations. Indexes assist navigation, not identity. No automatic context injection is assumed. Normal indexed reads may write cache state; use source reads for no-write work.

## Session checkpoints

For explicit requests, follow the matching [memory request](references/session-requests.md): on, off, status, context, check, audit, impact, diff, import, capture or apply. Accept ordinary language or `/pm/…` shorthand in a prompt. These are skill instructions, not installed commands or MCP operations.

Automatic capture defaults to **on** in trusted projects within authority. `/pm/on` resumes prospectively in background mode unless explicitly inline. `/pm/off` pauses automatic extraction, dispatch and writes, not authorized recall. Preserve the mode in handoffs, independently of intent and progress. No listener or durable queue is started.

1. At start or resume, and before relying on a finding, [compare guidance with current evidence](references/session-curation.md). Resolve material conflicts before dependent work.
2. After a verified reusable outcome, [compare new findings with existing records](references/session-curation.md). Use the [memory curator handoff](references/delegation.md) for eligible changes, even small ones. Without an eligible route, report the delta as pending, not saved. No change means no dispatch or write.
3. At handoff, before compaction when feasible and before closing, verify write receipts against saved records, report conflicts and list unfinished work. Preserve mode, scope and exclusions. Never count a draft as active or a job as saved.

Read-only, stateless, no-capture and restricted scopes override automation, including in children. Do not retain or forward excluded material. Historical import is [preview first](references/session-curation.md#history-and-explicit-application). Never automatically save preview inputs or outputs.

## Retrieve by scope

Use `memory_recall` and `memory_get` for structured memory only. For PM files prefer `memory_files_read({ id })` or a known path. Check identity, ambiguity, omissions and truncation. For unknown IDs use narrow `memory_files_search` with `recordsOnly: true` and `status: ["active"]` for guidance. Notes are never guidance. On `FILE_INDEX_NOT_READY` use exact reads or permitted source discovery; do not infer absence. Consult [filtering and paging](references/file-lookup-and-recovery.md#retrieve-by-scope) for context, lists or duplicate searches.

## Write discipline

Capture supported reusable outcomes, not routine checks. Keep hypotheses in progress. For [promotion](references/evidence.md#promote-a-reusable-conclusion), select one [category](references/taxonomy.md), check the same claim and scope including drafts and read the matching record. Skip duplicates. Preserve prior evidence when correcting a claim.

For authorized file changes or recovery follow [lifecycle](references/record-lifecycle.md), [operations](references/operations.md) and [concurrency](references/concurrency.md). Preserve IDs, history, provenance and current checksums. Never bypass denials, disabled mutators, read-only profiles or active writers. Reject dangling, escaping or cyclic links. Reconcile partial receipts against sources before retrying. Refresh indexes after authorized manual file edits; refresh writes source blocks and needs permission. Verify source and cache separately. Activation is a separate decision.

For [typed references and conflicting claims](references/file-lookup-and-recovery.md#resolve-and-review-claims-without-moving-owners), links neither copy nor verify records. For [templates, evidence, examples and diagnostics](references/file-lookup-and-recovery.md#resources-for-authoring-and-recovery) select only the needed resource.
