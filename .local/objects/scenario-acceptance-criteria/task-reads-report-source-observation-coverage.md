---
id: task-reads-report-source-observation-coverage
name: Task Reads Report Source Observation Coverage
title: Task Reads Report Source Observation Coverage
description: Query, tree and readiness results report scan coverage and never infer absence from incomplete observation.
createdAt: 2026-11-17T06:31:00.000Z
updatedAt: 2026-11-17T06:31:00.000Z
retiredAt: null
tags: {}
metadata: {}
relations:
  scenario: inspect-task-hierarchy-and-readiness
  dependsOn: []
---
## Statement
`tasks_query`, `tasks_tree` and `tasks_ready` acquire project, queue and work-item sources in one bounded observation (default ceiling 20000, lowerable with `maxScan`). Results carry `complete`/`total`/`issues`-style coverage; `total` is `null` when the scan is incomplete, and an empty page never proves absence then. Query filters are applied before deterministic, page-snapshot pagination; closed tasks are excluded from overdue; hierarchy inspection is iterative; limits and truncation are reported. Partial, ambiguous or unreadable sources remain explicit findings and do not become evidence. Read cancellation and bounds are enforced before source inspection.
## How it is observed
`src/subsystems/tasks/__tests__/tasks-reads.test.ts` ("inventory and query cover more than 10k tasks in one source observation", "partial queues and unresolved membership cannot produce a complete inventory", "duplicate identities remain ambiguous even when the duplicate falls outside maxScan", "query filters before deterministic pagination and excludes closed tasks from overdue", "read cancellation and bounds are enforced before source inspection") asserts the reporting; `src/subsystems/tasks/inventory.ts` and `src/subsystems/tasks/reads.ts` implement it. These were read, not executed.
