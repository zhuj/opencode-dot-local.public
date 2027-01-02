---
name: progress-tracking
description: "Use proactively before complex, multi-stage or delegated work, when resuming interrupted work, and for status, blockers or completion. Keep the plan, decisions, evidence and agent handoffs in one file-backed PG record."
metadata:
  author: Projector
  tags: "progress-records"
  cross-skill-refs/requires: "dot-local:dot-local"
  cross-skill-refs/optional: "dot-local:dot-local-tasks dot-local:project-memory dot-local:progress-tracker checklist-conventions"
---

# Progress Tracking

Start tracking before execution when the work must survive a pause, handoff, or several dependent stages. Use one timestamped Markdown record per resumable outcome in the trusted project's configured progress root (default `.local/.progress/`). A quick answer needs no record. A status-only request reads the existing record without adding a checkpoint.

## Choose the work owner

Reuse an existing PG record. If a queue, structured work item, or external tracker already owns this outcome, use that tracker without opening a PG mirror. For queued work, load skill `dot-local:dot-local-tasks`; if unavailable, hold the queue change. For other structured work:
Load skill `dot-local:dot-local`, then read `references/progress-tracking.md` from its returned base.

For configured paths and direct source access:
Load skill `dot-local:dot-local`, then read `references/storage-layout.md` from its returned base.

## Start, resume, checkpoint, close

For a quick status or handoff preview with a known ID, use `progress_files_context({ id })`. For a short in-flight overview, use context without an ID only when the connected host is known to have a ready index or uses strict-read-only source listing. Use [source discovery and full reads](references/operations.md#discover-and-resume) when excerpts or cache coverage are insufficient.

1. **Find:** Call `progress_files_list({ mode: "source", limit: 10 })` when the record is unknown. Page as needed; do not filter out completed or abandoned records when checking for duplicates. For a known record, use `progress_files_read` with its actual returned `id` or progress-root-relative `path`, exactly one. Stop on incomplete discovery, invalid identity, or unresolved ambiguity. No Markdown index is needed.
2. **Start:** Once discovery confirms that authorized new work needs its own record, call `progress_files_create` with a short, single-line `title` without `|` and `routing: "source"`. Omit the optional `path` and `stub` unless you need a specific topic or name. Read by the returned ID and fill the [template](references/template.md). For dependent phases or handoffs, share phase order, owners, and gates before execution.
3. **Resume:** Use `progress_files_read` for the full record before continuing work. Confirm the last verified result, current decisions, open assignments, blockers and next action. Add a dated “Session resumed” entry when work actually resumes.
4. **Checkpoint:** Before moving past a meaningful change, update the checklist and append what changed, the evidence, and the next action. Log decisions with rationale; put settled findings with source links in **Confirmed Findings**. Record a phase or gate result, changed scope, blocker, assignment or handoff while it is fresh. Routine inspection need not produce log entries. Keep the record current enough for the next session to act.
5. **Close or pause:** Verify acceptance and fill Report and Lessons Learned before completion. For a block or abandonment, record the reason, owner and next action or handoff. Read the record again and use the YAML `status` in its returned `content` as `from`. Check the [allowed transitions](references/operations.md#lifecycle-and-recovery) before calling `progress_files_transition({ id, from, to, note, routing: "source" })`. If the record is already in the intended state, skip the call.

Use [operations](references/operations.md) for call prerequisites and [maintenance](references/record-maintenance.md) for edits and handoffs. Use a normal host edit or patch tool for authorized **body** updates; keep one writer and reread the saved source. Check the connected schema before any write. If a capability is unavailable or an argument cannot be grounded in the actual record, stop that operation. For status and health checks, use read tools; do not send sample, dummy, or deliberately invalid mutations. If a write is uncertain, inspect the receipt and reread the source before acting again.

## Coordinate from the same record

The controller owns the PG file. In **Agent Coordination**, record each authorized assignment's owner, scope, dependencies, gate, expected evidence and status. Reconcile handoffs against source before updating the checklist or advancing a dependent phase. Record review findings together, apply one bounded remediation pass when appropriate, and recheck the affected gate. This skill does not authorize delegation. For a separately delegated progress writer, use the [bounded tracker handoff](references/record-maintenance.md#progress-tracker-handoff) and skill `dot-local:progress-tracker`.

## Checklist and evidence

Load skill `checklist-conventions`, then read `SKILL.md` from its returned base.
Follow its current notation: `[x]` means done and verified, `[•]` means in progress, and `[!]` requires a matching Blockers entry. If the companion is unavailable, use the [PG checklist guide](references/checklist.md) and avoid inventing symbols. Summarize leaf tasks only. The optional `scripts/checklist-check.mjs` checks notation and recorded gate citations; it never runs gates or proves they passed.

For canonical links:
Load skill `dot-local:dot-local`, then read `references/canonical-references.md` from its returned base.
For a supported, reusable lesson within write scope:
Load skill `dot-local:project-memory`, then read `references/evidence.md` from its returned base.
Otherwise keep it as a candidate in the record. Completion does not initiate memory capture.
