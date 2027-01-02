# File progress maintenance

## Limitations

General edit or patch tools are suitable for record body updates when the controller has source-write scope and exclusive ownership. Never bypass a read-only profile, a denied write or a claim.

Use `progress_files_list({mode: "source"})` for bounded discovery without opening a cache. Normal indexed readers may create/update the derived cache. Strict-read-only hosts force source listing and omit indexed search, refresh, doctor and all source mutators; check the server's actual advertised profile. See [operations](operations.md) for diagnostics.

## Troubleshooting

Read the exact record before resuming. For unknown IDs, page source-mode list and inspect completeness and ambiguity. If the tools are unavailable and source reads are allowed, inspect timestamped records in the configured root and authorized topic folders. Confirm identity and state in frontmatter; a readable path or a search hit alone is not a unique valid ID. Preserve the original path and ID.

Confirm the last completed item, evidence, blockers and next step. Add a
checkpoint only for material new context and with authorized writer ownership.
For new work, record the goal, constraints, testable acceptance criteria and
next action. Add phases and owners only for real dependencies; do not advance
past an unresolved approval or review.

## Write rules for records

- For lifecycle changes, use the [allowed pairs and exact MCP arguments](operations.md#lifecycle-and-recovery). Read the current YAML `status` from `content` first. A read checksum does not guard the transition.
- For a body update, verify the PG ID and exact path inside the configured root, and stop on aliases or an unresolved writer. Read fresh source, then use the host's normal anchored edit or patch tool for the smallest change. Preserve the frontmatter, history, and managed interview block. Reopen the exact file and verify the intended result. The edit does not participate in the MCP mutation lock; do not race a tool or another writer. A separate hash read is not an atomic guard.
- Use the lifecycle tool with `routing: "source"` for state changes, and the interview tool for the managed block. Do not hand-edit metadata to simulate their effects. For a move, see the [move contract](operations.md#move-a-record).
- Treat `state: "partial"`, uncertain publication and lock-release errors as potentially saved effects. Preserve the source, inspect the receipt, and follow the [scoped recovery](operations.md#lifecycle-and-recovery). Never blindly retry.
- Never mark acceptance done without current evidence or delete progress files to prune.

Before closing, verify acceptance criteria, fill in the Report and any reusable
Lessons Learned, then transition using the actual current `from` value.

Legacy routing diagnosis and repair are separate maintenance; see [legacy routing](operations.md#legacy-markdown-routing). They are not needed for a source-only checkpoint.

The optional `scripts/checklist-check.mjs` checks notation and recorded citation patterns without writing; it is not a lifecycle helper or proof of a gate's execution.

## Progress tracker handoff

**Controller.** Keep ownership of the outcome and decisions. Delegate only when
useful and authorized to a worker restricted to the assigned reads and MCP
operations, without shell, direct edits or further delegation. Supply:

- Assignment key, trusted project, configured root, scope and exclusions.
- One PG ID or relative path and last known state and revision, or a bounded
  discovery scope for a proposed new record. Include the goal and acceptance criteria.
- What changed, evidence and its limits, outstanding gates, blockers and next action.
- `preview` (default) or `routine-write` with the exact authorized operation,
  target, intended change and permitted index effects. These are handoff fields,
  not MCP arguments. Omit secrets, raw transcripts and unrelated private data.

**Worker.** Follow [operations](operations.md) within that packet. Preview uses
only no-write reads. For routine writes, confirm exclusive responsibility for the
record and affected routing index. Recheck the source and permissions immediately
before acting. If anything is unclear, return a proposal. Only these operations
are eligible:

| Assignment | Limit |
| --- | --- |
| Create a PG record | Use `progress_files_create` with `routing: "source"` only after a complete duplicate check in an existing store and with explicit approval for the target. Preserve the returned ID and timestamped path. A generated record is not a finished plan. |
| Append an interview entry | Use `progress_files_interview` only for an assigned interview note or confirmed decision. Check the existing block to avoid duplicates. Never infer agreement. |
| Block or resume | Use `progress_files_transition({ id, from, to, note, routing: "source" })` only between `active` and `blocked` with the observed `from`, explicit destination and reason. A read checksum is not a transition guard. |

Return body changes, completion, abandonment, migrations, moves, initialization,
repair and refresh to the controller. Never modify memory, intent, queues or other
owners. Report reusable findings separately as candidates, not saved guidance.

**Reconcile.** Keep one writer until the controller has checked the receipt and current source. On interruption or uncertainty, inspect saved effects before reassignment. Workers report changed paths, evidence and limits, review or approval still due, blockers and the next action. The controller records the handoff and reconciles checklists before advancing dependent work. Do not recreate an already-saved record.
