---
name: progress-tracking
description: >
  Resume or update file-backed PG progress records through dot-local: plans,
  status, blockers, checkpoints, completion and next steps in .local/.progress.
  Existing structured work and queued tasks use dot-local's owning workflow.
  Not for storing durable knowledge or creating a second task owner.
metadata:
  author: Projector
  tags: "progress-records"
  cross-skill-refs/requires: "dot-local"
  cross-skill-refs/optional: "project-memory"
---

# Progress Tracking

## Purpose

Progress records own task state, activity and checkpoints. Unverified hypotheses
stay explicitly uncertain here, separate from confirmed findings. Reuse the existing
owner; do not initialize storage or write a checkpoint for a read-only answer.

This guide owns the file-backed `progress_files_*` workflow. For an existing
structured `work_item` owner, use the dot-local structured workflow:
Load skill `dot-local`, then read `references/progress-tracking.md` from its returned base.

For a work item with the queued task extension, use the “Manage structured task queues”
section of `dot-local` and reuse its existing workflow evidence and claims.

One server can advertise both workflows, but file and structured owners have different
stores, IDs and lifecycles; never mirror live status between them.

Keep one timestamped record per task and a routing index.md file in each folder.
The default progress root is `.local/.progress/`; the root field in progressFiles may
override it relative to the server project directory. Records may sit at the root or under
any number of kebab-case topic folders. Unlike project memory, progress paths
have no category anchor: `<topics...>/<YYYY-MM-DD-HHmm>-<stub>.md`. Existing links
at `.local`, the progress root, topic directories or record files may resolve
inside the project or current user's home. Keep logical source paths, preserve
file links on updates, and reject dangling, escaping or cyclic routes. Do not
create aliases or relocate storage automatically. For the storage layout contract:
Load skill `dot-local`, then read `references/storage-layout.md` from its returned base.

## Prerequisites

Identify the trusted project, existing progress owner, and authorized scope.
The **dot-local** server must be running for that project with `progressFiles`
enabled. If the tools are absent, use the same configured sources directly
within applicable authorization; the filesystem remains authoritative.

## Instructions

Use the connected dot-local MCP tools. The serving dot-local instance is bound
to one trusted project directory (the one it was started in). Calls have no
project-root selector; `path` arguments select records inside its configured
progress root. Direct reads and edits of the same sources are supported within
the same authorization and writer ownership. A missing tool is not a denial;
a denied operation must not be retried through filesystem access.

| Need | Do this | Source writes? |
| --- | --- | --- |
| Resume or inspect | `progress_files_context` (active + blocked with excerpts; `id` for one record) | No |
| Status of one record | `progress_files_read({ id })` — exact PG ID; ambiguous IDs return `AMBIGUOUS_ID` | No |
| List or filter records | `progress_files_list({ statuses?, priorities?, tags? })` | No |
| Search records | `progress_files_search({ query, mode })` | No |
| Check cache health and pending embeddings | `progress_files_index_status` | No |
| Sync the derived search cache after manual edits | `progress_files_refresh` (FTS only; `embeddings: true` only if configured) | Derived cache only |
| Start authorized new work | `progress_files_start`, then `progress_files_create({ path, title, … })` | Yes |
| Change lifecycle state | `progress_files_transition({ id, from, to, note })` | Yes |
| Diagnose links or routing | `progress_files_doctor` (strict or `policy: "advisory"`) | No unless `fix: true` |
| Preview and apply an inspected repair | `progress_files_repair_preview` then `progress_files_repair_apply({ select: [id] })` | Yes, on approval |
| Record an interview or decision | `progress_files_interview({ id, text, decision?, interviewer? })` | Yes |
| Duplicate identity repair | Exactly one record per ID; `AMBIGUOUS_ID` fails closed | n/a |

## Limitations

A strict-read-only profile or intentionally disabled mutator also restricts the
equivalent filesystem operation. Use direct writes only within the same authority.

Search modes are `fulltext` (default), `semantic` and `hybrid`; the latter two
need a configured provider and embedding coverage. Normal indexed reads may
create or update the derived cache. Strict-read-only hosts use source reads
and prohibit cache/source writes; indexed search is absent. Inspect files
directly when no writes are allowed.

## Troubleshooting

Prefer `progress_files_*` tools for agent operations; their descriptions carry
the bounds and cursor semantics. Reading directly with ordinary tools is always
available within the read scope. Index rows are managed by the transition/create tools; if you move
or rename files by hand, run `progress_files_refresh` so the derived cache and
FTS follow, or fix the routing rows by hand and re-check with `progress_files_doctor`.

If the tools are unavailable, read the root index in the configured progress
store, then the owning progress files. Preserve their exact paths and IDs.
Write a checkpoint through the filesystem only with authorized writer ownership.

On restart, inspect the root index, relevant child indexes and active records,
then confirm the last completed item, evidence, blockers and next step. Discovery
is files-first: a missing folder index creates a routing diagnostic, not an
invisible record. Add a brief resume checkpoint only when it preserves context
the record doesn't already contain. For a new task, record the goal, constraints,
testable acceptance criteria and next action. Add phases and owners only if work
has real dependent gates; don't advance past an unresolved approval or review.

## Write rules for records and indexes

- Use the tools for lifecycle changes: `progress_files_transition` rewrites the
  record frontmatter and moves the owning index row under the project mutation
  lock. Each file replacement is atomic; the combined operation can partially
  succeed. Direct filesystem edits of those same files must not race it.
- Records are `active` → `blocked` or `completed` or `abandoned`. Terminal states
  are final. `from` is mandatory and checked; a stale `from` fails with
  `STALE_STATE`. Blocked rows remember their last phase as
  `<!-- progress-tracking:phase=... -->`; resume re-deriving it is automatic.
- `PARTIAL_TRANSITION` recovery: keep saved files, follow the reported remaining
  steps and run `progress_files_doctor`. Never blindly retry.
- Each folder's index.md owns routing and the visible Active/Blocked/Completed rows. Row
  format is the same as before (`Created` as compact `YYYYMMDD`, ISO timestamps
  in Blocked/Completed, optional phase marker). Keep at most ten Completed rows.
- Never mark an acceptance item done without evidence, never delete progress
  files to prune.

Before closing, verify acceptance criteria, fill in the Report and any reusable
Lessons Learned, then transition using the actual current `from` value.

## Promote reusable conclusions

A Progress Log or Report's Lessons Learned remain task-scoped; they are
candidates for memory, not themselves a promotion.

Task completion never promotes or activates memory automatically. When a
supported reusable conclusion and memory-write scope exist, use the optional
memory companion's canonical promotion/evidence procedure. If unavailable, keep
the proposed lesson and exact evidence with this work owner; do not improvise a
second memory store or silently activate guidance.
Load skill `project-memory`, then read `references/evidence.md` from its returned base.

For links from a PG record to canonical objects or other isolated records:
Load skill `dot-local`, then read `references/canonical-references.md` from its returned base.
Resolve only the needed target. A reference does not mirror task state, change
PG lifecycle or establish that a linked test passed.

## Safety and deeper procedures

- [Operations](references/operations.md): new work, restart, moves, routing,
  index upkeep, lifecycle transitions, repair and partial recovery.
- [Progress template](references/template.md): compact default record; add
  context or phased detail only when the work needs it.
- [Index template](references/index-template.md): index format and routing.

`progress_files_repair_preview` is read-only. Inspect candidate ids and preimages
before applying anything. `progress_files_repair_apply` re-derives candidates
from the current source under the mutation lock; apply only the explicit ids
you inspected and approved. No apply-all. `progress_files_doctor`
(`policy: "advisory"`) downgrades repairable findings to warnings; it cannot be
paired with `fix: true`. If a repair or transition reports `PARTIAL_TRANSITION`,
preserve saved files, follow the reported steps and inspect the index before
resuming.

The legacy standalone Node helper was removed. Use the file-progress tools or
authorized direct filesystem access instead.

## Examples

If a PG record resumes after an interrupted fix, read it by exact ID and check the last recorded result against the current source. A previously failing check remains unresolved until there is new evidence; add a checkpoint only if it captures a material change.
