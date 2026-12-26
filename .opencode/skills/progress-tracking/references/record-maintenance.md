# File progress maintenance

## Limitations

A strict-read-only profile or intentionally disabled mutator restricts equivalent filesystem writes. Direct editing requires explicit source scope and coordinated writer ownership; an unavailable capability is not authorization.

Use `progress_files_list({mode: "source"})` for bounded discovery without opening a cache. Normal indexed readers may create/update the derived cache. Strict-read-only hosts force source listing and omit indexed search, refresh, doctor and all source mutators; check the server's actual advertised profile. See [operations](operations.md) for diagnostics.

## Troubleshooting

Read the exact record before resuming. For unknown IDs, page source-mode list and inspect completeness and ambiguity. If the tools are unavailable and source reads are allowed, inspect timestamped records in the configured root and authorized topic folders. Confirm identity and state in frontmatter; a readable path or a search hit alone is not a unique valid ID. Preserve the original path and ID.

Confirm the last completed item, evidence, blockers and next step. Add a
checkpoint only for material new context and with authorized writer ownership.
For new work, record the goal, constraints, testable acceptance criteria and
next action. Add phases and owners only for real dependencies; do not advance
past an unresolved approval or review.

## Write rules for records

- Use `progress_files_transition` only with an exact observed `from` and a safe single-line note. Re-read on `STALE_STATE`; never guess a missing phase. A read checksum guards the read, not the next MCP transition.
- For authorized direct content edits or moves, coordinate exclusive ownership, retain original bytes, recheck the source revision before publishing and use safe atomic replacement; a separate read and checksum comparison is not an atomic write guard. Do not simulate a lifecycle transition by editing checklist markers or frontmatter.
- Treat `state: "partial"`, uncertain publication and lock-release errors as potentially saved effects. Preserve the source, inspect the receipt, and follow the [scoped recovery](operations.md#lifecycle-and-recovery). Never blindly retry.
- Never mark acceptance done without current evidence or delete progress files to prune.

Before closing, verify acceptance criteria, fill in the Report and any reusable
Lessons Learned, then transition using the actual current `from` value.

Use `progress_files_doctor` without `fix` for diagnosis only, if advertised. Advisory severity does not prevent writes when `fix: true` is supplied. Prefer `progress_files_repair_preview` and `progress_files_repair_apply` with explicitly approved candidate IDs; do not apply all by default. Verify each receipt and re-read affected sources.

The optional `scripts/checklist-check.mjs` checks notation and recorded citation patterns without writing; it is not a lifecycle helper or proof of a gate's execution.
