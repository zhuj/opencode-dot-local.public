---
name: progress-tracking
description: "Use to resume or update file-backed PG progress records in .local/.progress: plans, status, blockers, checkpoints, completion. Structured work uses dot-local."
metadata:
  author: Projector
  tags: "progress-records"
  cross-skill-refs/requires: "dot-local"
  cross-skill-refs/optional: "project-memory checklist-conventions"
---

# Progress Tracking

## Purpose

Use one file-backed PG record per resumable outcome. Keep checkpoints, uncertainty, activity, evidence, blockers and next action there. Do not create state for a read-only answer or mirror a structured work item or queue into a file.

## Prerequisites

For a structured work owner: Load skill `dot-local`, then read `references/progress-tracking.md` from its returned base. Follow the queue workflow for queued work.
For file paths and storage: Load skill `dot-local`, then read `references/storage-layout.md` from its returned base.

Confirm the trusted project and configured `progressFiles.root` (default `.local/.progress/`). Preserve existing timestamped topic paths, IDs and valid links. Reject escaping, dangling or cyclic paths. Before creating, transitioning, repairing or editing, read [operations](references/operations.md) and [maintenance](references/record-maintenance.md). Look for an existing record before creating; read its full source before resuming or editing. Preserve unrelated fields, history, claims and creation time. Check receipts.

## Instructions

1. Use the connected project’s advertised `progress_files_*` operations. Paths select records inside that project’s progress root, not projects. If capabilities are absent, distinguish source read access from write authority; never bypass a denial through direct edits, a broader profile or another tool.
2. Call `progress_files_read` with one ID or path, not both. If neither is known, use bounded context or list pages. Check scan diagnostics and stop on ambiguous identity. An empty search does not prove absence.
3. For authorized new work, call `progress_files_create`; it initializes missing storage. Call `progress_files_start` only for an expressly authorized scaffold without a record. Record interview decisions with `progress_files_interview`.
4. Change state with `progress_files_transition({ id, from, to, note })` using the observed `from` state.

## Troubleshooting

On error or `state: "partial"`, check the receipt and reread the exact source before retrying. Preserve saved bytes and follow only authorized recovery steps; do not replay the transition.

## Examples

- On `FILE_INDEX_NOT_READY`, use `progress_files_list` with `mode: "source"` for fresh bounded discovery without a cache, or `progress_files_read` for a known ID or path. No-ID context has no source-mode argument. Where authorized, `progress_files_refresh` updates only the derived cache.
- If another writer changed the state, a stale `from` can cause `STALE_STATE`. Check whether the intended transition still applies instead of replaying it.

## Checklist notation and gate evidence

§4 Acceptance Criteria and §7 Detailed Checklist use `checklist-conventions`
notation — `[x]` means done **and verified**, `[!]` needs a Blockers entry,
summaries count leaf tasks only. When that companion is needed:

Load skill `checklist-conventions`, then read `SKILL.md` from its returned base.

For lifecycle markers, required context and gate citations (`gate: GATES.md:G1`), read [the checklist guide](references/checklist.md). Classify cited gates without executing them.

| Script | Optional use (Node 16+) | Effect |
| --- | --- | --- |
| `node <skill-base>/scripts/checklist-check.mjs RECORD` | Check notation and leaf counts. Optional `--gate LEDGER` classifies recorded citations; it does not verify actual execution. | Read-only. Never runs `CHECK:` lines, writes records or changes lifecycle. |

## Limitations

Use the [record template](references/template.md) for body guidance; create generates the actual frontmatter. Current file tools maintain owning `index.md` routing files; preserve them and do not recreate them from the [legacy index example](references/index-template.md). Exact from-state transitions establish lifecycle, not activity entries. Apply only reviewed, authorized repair IDs. Report outcomes, checks, limits and next step.

For canonical links: Load skill `dot-local`, then read `references/canonical-references.md` from its returned base.
For a supported reusable lesson within write scope: Load skill `project-memory`, then read `references/evidence.md` from its returned base. Otherwise retain it as a candidate with the existing work owner; completion never activates memory.

## Superself backend

Read [Superself](superself-superself/REFERENCE.md) only when trusted project instructions select that separately authorized external backend. This is not a dot-local capability or permission to run `self`, install software or register a project. Keep one state owner and do not mirror records.
