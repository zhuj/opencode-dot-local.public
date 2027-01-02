# dot-local — agent workflow notes

Repository-level notes for how agents coordinate work in this repository.
`src/lib/AGENTS.md` governs the library boundary; this file governs agent
orchestration and is deliberately short.

## After dispatching subagents

Children notify on completion; they are the trigger, not silence.

- Do non-overlapping work, or end the turn and wait for the notification.
- Notifications may be delayed and out of order; do not infer completion from
  silence, and do not poll to detect it.
- Never spawn a child whose only role is to check another child.
- Never pass a shell process id, PID, or runtime handle to a child-status tool;
  give the child session id or the admission handle.
- `diagnostic: true` is for failed, cancelled or stopped children. It is not a
  progress probe; completed and running children must not receive it.
- Do not repeatedly retry a call that the harness blocks (e.g. `[REPEATED
  TOOL CALLS - STOP]`). Respect the block: change the action or end the turn.
- If a completion notification appears lost, do exactly one reconciliation per
  child (for example `task_status { result: true }` on a completed child), then
  stop and report with what you know; do not loop diagnostics.
- After one reconciliation per child, do not re-ask; hand back with the
  evidence you hold.
