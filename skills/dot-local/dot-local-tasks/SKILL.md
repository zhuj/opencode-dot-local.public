---
name: dot-local-tasks
description: Manage dot-local task queues, subtasks, dependencies, stages, readiness, definitions of done and guarded lifecycle transitions. Not file-backed progress or calendar layout.
metadata:
  cross-skill-refs/requires: "dot-local:dot-local"
---

# Project queues and tasks

Use only for a project-owned `task_queue` and the `work_item.task` extension. Keep the original work ID, history, claims and evidence. Do not mirror file progress, ordinary work items or external issues. A calendar appearance is not a second task or a lifecycle change.

Confirm the project, owner and authorized effects. Inspect advertised schemas and bounds. For access, storage readiness or cache effects:
Load skill `dot-local:dot-local`, then read `references/access-and-effects.md` from its returned base.
If the required owner or capability is missing, return the plan and gap. Never bypass a denial through generic CRUD, another profile or direct edits.

## Choose the operation

- **Inspect:** read `tasks_get({ id })` for a known identity or use scoped `tasks_query`. Verify the queue and project. Inspect `tasks_tree` for hierarchy and typed links. Check pagination, omissions and truncation before claiming absence. Inspection does not reserve work.
- **Create or defer:** check for an existing owner first. Define [scope and completion criteria](references/task-workflows.md#create-a-useful-task). Distinguish [scheduling, blockers and prerequisites](references/task-workflows.md#postpone-work-without-losing-it).
- **Organize:** review [parent and dependency direction](references/task-workflows.md#use-hierarchy-and-dependencies). Keep [stages distinct from the definition of done](references/task-workflows.md#maintain-stages-and-dod). Do not manually mark verification as passed.
- **Activate or finish:** inspect `tasks_ready` first. Completion requires current passing support for a nonempty definition of done, all required stages finished, children completed or cancelled and gating prerequisites satisfied. [Check evidence and transition](references/task-workflows.md#verify-and-finish) separately. Readiness executes no checks and grants no authority.

For a write, [coordinate with the current claimant](references/task-workflows.md#coordinate-writes-and-handoffs). Use one request ID per logical mutation. On updates send the current checksum, a factual note and the claim token when claimed. Keep receipts, reread the source and reconcile uncertain results before retrying. Consult [tool arguments and recovery](references/task-mcp-tools.md) only for the selected operation.

Return the queue and task IDs, actual state, checked evidence, open gates, limits and next action. Distinguish proposals from saved transitions.
