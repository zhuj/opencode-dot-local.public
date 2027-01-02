# Checklist integration

**Scope: selected structured-object backend.** These recipes use registered
`work_item`, `memory` or project-intent objects. For PG/PM file owners, use
[file adapters](file-adapters.md) and the corresponding companion skill; do not
copy these schemas or state values into the separate file stores.

Use `checklist-conventions` as the authority for Markdown notation. This guide
maps meaning to dot-local without expanding its stored lifecycle enum. If the
companion cannot be loaded, apply the supplied conventions summarized below and
state any relevant limitation; never invent alternative status semantics.

## Representation rules

Use exactly one symbol per item, with `- [STATUS] Description`. Name an owner
for `[d]`, give a future date/cycle/checkpoint for `[>]`, and include a dedicated
Blockers section for `[!]`. `[w]` needs a Waiting-on note with the external
dependency and known expected resolution; use “unknown” when no ETA is known.
Include a legend for the extended symbols actually used. Use two-space
indentation for subtasks and do not mix ordinary bullets into the same checklist.

The owning work record may contain its own step/criterion checklist. Each item
describes its own scope; it does not create a new top-level state or acceptance
field. Whole-task dashboards and parent summaries are derived or dated views,
not another independently edited status ledger. When advertised,
`progress_projection` produces this derived view and `progress_display_set` stores
explicit display notes. There is no round-trip parser that turns checkbox edits
into lifecycle, evidence or acceptance changes. See [backend workflows](backend-workflows.md).

For a queued `work_item.task`, maintain stage entries and identified DoD criteria
through `tasks_checklist`. For queue-specific gates: Load skill `dot-local:dot-local-tasks`, then read `references/task-workflows.md` from its returned base.
Stages have explicit status and revision-bound completion evidence. DoD reuses
`acceptanceItems` and `verificationObservations`, with no separate checkoff
state. Render these canonical fields as a view; do not create another editable
checklist ledger. A stage marked done does not itself prove the task's DoD.

## Mapping by meaning

| Marker | Meaning | dot-local treatment |
| --- | --- | --- |
| `[ ]` | Pending | Usually `planned`; execution has not satisfied the item |
| `[•]` / `[~]` | In progress | Usually `active`; add priority/owner as notes |
| `[!]` | Internal blocker | `blocked` where it blocks the outcome; explicit blockers and meaningful next action, plus Blockers section |
| `[w]` | External wait | Usually `blocked` or `paused`; identify the dependency and known resolution checkpoint |
| `[?]` | Needs clarification | Preserve the question; `planned` or `blocked` according to whether it prevents work |
| `[>]` | Deferred | Usually `planned` or `paused`; specify the future cycle/date/checkpoint |
| `[d]` | Delegated | Name the owner; underlying state remains factual; active execution may be better shown as `[•]` with owner |
| `[r]` | Needs verification/review | Work awaits its applicable gate; backend status may be `active` or implementation-scoped `completed` |
| `[x]` / `[✓]` / `[v]` | Done and verified | The represented item's outcome and applicable acceptance checks are actually satisfied |
| `[-]` | Not applicable | Explain inapplicability; do not create a fake cancelled task |
| `[c]` | Cancelled | Previously planned work removed from scope; usually `cancelled` |
| `[#]` | Priority | Display annotation, not a new lifecycle state |
| `[+]` | Added mid-cycle | Display annotation; preserve actual scope provenance, not automatic scope acceptance |

Choose the most actionable marker. A task actively being implemented by another
agent can use `[•]` with its owner, rather than two status symbols. Preserve a
meaningful existing marker unless the actual state changed.

## Completion and verification

Do not render `completed` directly as `[x]`. Check what the item represents and
whether its actual criteria are supported. A recorded `passed` also does not
automatically prove every acceptance criterion or required owner review.

Use meaningful verification for the deliverable: an inspected document/link
check can be sufficient for a document; applicable tests may be needed for
behavior. Do not manufacture universal test suites or approval gates. Preserve
an explicit inconclusive/failed/not-run result. Failed implementation checks
normally leave remediation active or actually blocked, not merely awaiting review.

Examples:

```markdown
- [r] Verify parser change against the agreed malformed-input cases — implementation finished; checks not run
- [•] Fix duplicate-resume behavior — current check failed; next action: inspect checkpoint boundary
- [w] Run integration check — Waiting on: service owner to restore staging; ETA unknown
- [d] Review scenario coverage — owner: reviewer agent
- [>] Add export format — target: next format review
- [!] Complete offline validation — local schema validator unavailable

## Blockers

- **Complete offline validation** — obtain the project's schema validator; next action: inspect the available validation entrypoint.

<!-- Status legend: [r] Review [•] In progress [w] Waiting [d] Delegated [>] Deferred [!] Blocked -->
```

These are illustrative separate items. An unresolved test does not become a
permission to run it if execution is outside the actual task scope.

## Summaries

Use the convention's format, for example:
`Progress: 4/10 done · 2 in progress · 1 blocked · 1 waiting · 2 pending`.
Identify the counted scope. Count each represented task once; do not double-count
phase summaries and their children. State excluded N/A/cancelled items when a
denominator excludes them. Partial scans yield partial counts, not whole-project
percentages. A rendered view should identify its owner and observation time or
source revision when available.
