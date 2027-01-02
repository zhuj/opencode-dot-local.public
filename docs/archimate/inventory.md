# Object and process index

[View hierarchy](README.md) · [Overview](dl-architecture.svg) · [Work-item fields](#work-item-fields) · [Services and events](#services-and-events) · Snapshot `storage-bbeea7c920ff41b5` revision 58 · Code `19597d05` and `a484d413`

## Native object types

The registry has 33 native types. Columns show the processes represented here, not every possible caller. A blank cell means no access of that mode was modeled. Generic storage operations appear under the object framework, not on every type.

| Type | Registry schema | Reads | Writes | Reads and writes | Views |
| --- | --- | --- | --- | --- | --- |
| `project` | [ProjectSchema](../../src/subsystems/structree/registry.ts) | Trace requirements; Resolve portfolio scope |   |   | [01](dl-intent.svg), [02.5.6](dl-wi-trace.svg), [04](dl-safe.svg) |
| `project_goal` | [ProjectGoalSchema](../../src/subsystems/structree/registry.ts) | Trace requirements |   |   | [01](dl-intent.svg), [02.5.6](dl-wi-trace.svg) |
| `prr` | [PRRSchema](../../src/subsystems/structree/registry.ts) | Trace decision rationale; Trace requirements |   | Promote reviewed findings | [01](dl-intent.svg), [01.1](dl-design.svg), [02.5.6](dl-wi-trace.svg), [03.1](dl-discovery.svg) |
| `feature` | [FeatureSchema](../../src/subsystems/structree/registry.ts) | Validate work assignments; Trace requirements |   |   | [01](dl-intent.svg), [02.5.6](dl-wi-trace.svg), [04.1](dl-pi.svg) |
| `scenario` | [ScenarioSchema](../../src/subsystems/structree/registry.ts) | Trace scenario criteria; Trace decision rationale |   |   | [01](dl-intent.svg), [01.1](dl-design.svg), [02.5.6](dl-wi-trace.svg) |
| `scenario_acceptance_criteria` | [ScenarioAcceptanceCriteriaSchema](../../src/subsystems/structree/registry.ts) | Find acceptance tests; Trace scenario criteria |   | Promote reviewed findings | [01](dl-intent.svg), [01.2](dl-tests.svg), [02.5.6](dl-wi-trace.svg), [03.1](dl-discovery.svg) |
| `experiment` | [ExperimentSchema](../../src/subsystems/structree/registry.ts) | Trace an experiment run |   |   | [01](dl-intent.svg) |
| `experiment_run` | [ExperimentRunSchema](../../src/subsystems/structree/registry.ts) | Trace an experiment run |   |   | [01](dl-intent.svg) |
| `adr` | [ADRSchema](../../src/subsystems/structree/registry.ts) | Trace decision rationale |   | Promote reviewed findings | [01.1](dl-design.svg), [02.5.6](dl-wi-trace.svg), [03.1](dl-discovery.svg) |
| `contract` | [ContractSchema](../../src/subsystems/structree/registry.ts) | Find design commitments |   |   | [01.1](dl-design.svg), [02.5.6](dl-wi-trace.svg) |
| `interface` | [InterfaceSchema](../../src/subsystems/structree/registry.ts) | Find design commitments; Find scenario test links |   |   | [01.1](dl-design.svg), [01.2](dl-tests.svg), [02.5.6](dl-wi-trace.svg) |
| `entity` | [EntitySchema](../../src/subsystems/structree/registry.ts) | Find design commitments; Find unit test links |   |   | [01.1](dl-design.svg), [01.2](dl-tests.svg), [02.5.6](dl-wi-trace.svg) |
| `unit_test` | [UnitTestSchema](../../src/subsystems/structree/registry.ts) | Find unit test links |   |   | [01.2](dl-tests.svg), [02.5.6](dl-wi-trace.svg) |
| `scenario_test` | [ScenarioTestSchema](../../src/subsystems/structree/registry.ts) | Find scenario test links |   |   | [01.2](dl-tests.svg), [02.5.6](dl-wi-trace.svg) |
| `acceptance_test` | [AcceptanceTestSchema](../../src/subsystems/structree/registry.ts) | Find acceptance tests |   |   | [01.2](dl-tests.svg), [02.5.6](dl-wi-trace.svg) |
| `memory` | [MemorySchema](../../src/subsystems/memory/registry.ts) | Assemble session context; Recall active knowledge |   | Revise project memory; Promote reviewed findings | [03.1](dl-discovery.svg), [05](dl-memory.svg) |
| `work_item` | [WorkItemSchema](../../src/subsystems/progress/registry.ts) | Group estimates by target; Validate work assignments; Revise dependencies; Assess current evidence; Assemble session context; Check task readiness; Evaluate dispatchability; Rebuild work context; Filter a work page | Create a queued task; Initialize a work item | Capture findings; Propose a change; Claim work; Complete a queued task; Publish a work plan; Update progress records | [02](dl-work.svg), [02.1](dl-planning.svg), [02.3](dl-tasks.svg), [02.3.1](dl-wi-queue.svg), [02.4](dl-wi-items.svg), [02.4.1](dl-wi-leases.svg), [02.4.3](dl-wi-record.svg), [02.5](dl-wi-center.svg), [02.5.1](dl-wi-access.svg), [02.5.2](dl-wi-structure.svg), [02.5.3](dl-wi-history.svg), [02.5.4](dl-wi-links.svg), [02.5.5](dl-wi-inbound.svg), [02.5.6](dl-wi-trace.svg), [03](dl-flow.svg), [03.1](dl-discovery.svg), [04.1](dl-pi.svg), [05](dl-memory.svg), [08.4.3](dl-est-allocation.svg) |
| `planning_scope` | [PlanningScopeSchema](../../src/subsystems/progress/registry.ts) |   | Create a scope or phase |   | [02.1](dl-planning.svg) |
| `planning_phase` | [PlanningPhaseSchema](../../src/subsystems/progress/registry.ts) |   | Create a scope or phase |   | [02.1](dl-planning.svg) |
| `planning_milestone` | [PlanningMilestoneSchema](../../src/subsystems/progress/registry.ts) |   | Create planning points | Revise dependencies | [02.1](dl-planning.svg), [02.5.4](dl-wi-links.svg), [02.5.5](dl-wi-inbound.svg) |
| `planning_sync_point` | [PlanningSyncPointSchema](../../src/subsystems/progress/registry.ts) |   | Create planning points | Revise dependencies | [02.1](dl-planning.svg), [02.5.4](dl-wi-links.svg), [02.5.5](dl-wi-inbound.svg) |
| `task_queue` | [TaskQueueSchema](../../src/subsystems/progress/registry.ts) | Create a queued task; Check task readiness; Validate team alignment |   | Maintain task queues | [02](dl-work.svg), [02.3](dl-tasks.svg), [02.5.4](dl-wi-links.svg), [04](dl-safe.svg) |
| `safe_portfolio` | [SafePortfolioSchema](../../src/subsystems/safe/registry.ts) | Resolve portfolio scope |   |   | [04](dl-safe.svg) |
| `safe_value_stream` | [SafeValueStreamSchema](../../src/subsystems/safe/registry.ts) | Resolve portfolio scope |   |   | [04](dl-safe.svg) |
| `safe_art` | [SafeArtSchema](../../src/subsystems/safe/registry.ts) | Validate team alignment |   |   | [04](dl-safe.svg) |
| `safe_team` | [SafeTeamSchema](../../src/subsystems/safe/registry.ts) | Build the PI board; Validate team alignment |   |   | [04](dl-safe.svg) |
| `safe_pi` | [SafePiSchema](../../src/subsystems/safe/registry.ts) | Build the PI board |   |   | [04](dl-safe.svg), [04.1](dl-pi.svg) |
| `safe_iteration` | [SafeIterationSchema](../../src/subsystems/safe/registry.ts) | Build the PI board |   |   | [04.1](dl-pi.svg) |
| `safe_objective` | [SafeObjectiveSchema](../../src/subsystems/safe/registry.ts) | Record an outcome; Build the PI board |   |   | [02.5.5](dl-wi-inbound.svg), [04.1](dl-pi.svg) |
| `safe_observation` | [SafeObservationSchema](../../src/subsystems/safe/registry.ts) | Build the PI board | Record an outcome |   | [02.5.5](dl-wi-inbound.svg), [04.1](dl-pi.svg) |
| `safe_risk` | [SafeRiskSchema](../../src/subsystems/safe/registry.ts) | Build the PI board |   |   | [02.5.5](dl-wi-inbound.svg), [04.1](dl-pi.svg) |
| `safe_assignment` | [SafeAssignmentSchema](../../src/subsystems/safe/registry.ts) | Validate work assignments; Build the PI board |   |   | [02.5](dl-wi-center.svg), [02.5.5](dl-wi-inbound.svg), [04.1](dl-pi.svg) |
| `safe_capability` | [SafeCapabilitySchema](../../src/subsystems/safe/registry.ts) | Resolve portfolio scope |   |   | [04](dl-safe.svg) |

## Schema details

The shared envelope includes identity, title, timestamps, tags, metadata and optional bindings, evidence, reviews, graph annotations and flex cards. The table lists domain-specific top-level fields and first-level relation slots, not requiredness or nested constraints. `memory` has 12 category variants. `work_item.task` is an embedded contract, not another native type.

| Type | Purpose | Domain fields | Relation slots |
| --- | --- | --- | --- |
| `project` | Projects and their optional parent projects. | `viewLinks`, `relations` | `partOf` |
| `project_goal` | Goals owned by projects. | `relations` | `project`, `partOf` |
| `prr` | Project-owned requirements records with scope, agreement provenance, and downstream traceability. Acceptance is distinct from delivery or verification. | `requirements`, `relations` | `project`, `partOf`, `dependsOn`, `supersedes`, `commitment` |
| `feature` | Project features and their commitments to goals. | `relations` | `project`, `commitment` |
| `scenario` | Project scenarios and their feature commitments. | `relations` | `project`, `partOf`, `dependsOn`, `commitment` |
| `scenario_acceptance_criteria` | Acceptance criteria owned by scenarios. | `relations` | `scenario`, `dependsOn`, `requirements` |
| `experiment` | Project-owned investigations with a reproducible procedure and optional context links. | `relations`, `procedure` | `project`, `goals`, `features`, `scenarios`, `scenarioAcceptanceCriteria` |
| `experiment_run` | Experiment runs with an authored procedure snapshot, report, verdict, and criterion results. | `relations`, `procedure`, `runAt`, `report`, `verdict`, `criterionResults` | `experiment` |
| `adr` | Architecture decision records and their scenario commitments. | `decision`, `relations` | `commitment`, `partOf`, `dependsOn` |
| `contract` | Contracts and their architecture decision commitments. | `relations` | `partOf`, `dependsOn`, `commitsTo` |
| `interface` | Interfaces used by contracts. | `relations` | `partOf`, `dependsOn`, `usedBy`, `commitsTo` |
| `entity` | Entities used by contracts and interfaces. | `relations` | `partOf`, `dependsOn`, `usedBy`, `usedIn`, `commitsTo` |
| `unit_test` | Unit tests and their entity commitments. | `relations` | `partOf`, `dependsOn`, `relatesTo`, `commitsTo` |
| `scenario_test` | Scenario tests and their interface commitments. | `relations` | `partOf`, `dependsOn`, `relatesTo`, `commitsTo` |
| `acceptance_test` | Acceptance tests and their commitments to scenario acceptance criteria. | `relations` | `partOf`, `dependsOn`, `commitsTo` |
| `memory` | Reusable project knowledge in twelve categories. Narrative sections remain Markdown; optional structured assertions preserve typed values, qualifiers and evidence. Status and confidence are authored, not inferred truth. | `status`, `scope`, `labels`, `confidence`, `assertions`, `reviewAfter`, `relations`, `category` | `buildsOn`, `supersedes`, `contradicts`, `relatedTo`, `implements`, `constrains`, `motivatedBy`, `validatedBy` |
| `work_item` | Resumable work with explicit outcomes, checkpoints and separately authored verification. Completion never establishes acceptance. | `intentRefs`, `acceptanceItems`, `verificationObservations`, `outcomeKey`, `discoveryEntries`, `promotions`, `publications`, `changeProposals`, `outcome`, `acceptance`, `status`, `owner`, `nextAction`, `blockers`, `verification`, `checkpoints`, `relations`, `claim`, `claimFence`, `display`, `task` | `parent`, `dependencies` |
| `planning_scope` | A planning horizon with an optional status date. Completion never establishes acceptance. | `intentRefs`, `acceptanceItems`, `verificationObservations`, `outcomeKey`, `discoveryEntries`, `promotions`, `publications`, `changeProposals`, `outcome`, `acceptance`, `status`, `owner`, `nextAction`, `blockers`, `verification`, `checkpoints`, `horizonStart`, `horizonFinish`, `statusDate` |  |
| `planning_phase` | A phase grouping planned work within a planning scope; its date extent is derived from members. | `intentRefs`, `acceptanceItems`, `verificationObservations`, `outcomeKey`, `discoveryEntries`, `promotions`, `publications`, `changeProposals`, `outcome`, `acceptance`, `status`, `owner`, `nextAction`, `blockers`, `verification`, `checkpoints` |  |
| `planning_milestone` | A point milestone. Completed status requires evidence; completion never establishes acceptance. | `intentRefs`, `acceptanceItems`, `verificationObservations`, `outcomeKey`, `discoveryEntries`, `promotions`, `publications`, `changeProposals`, `outcome`, `acceptance`, `status`, `owner`, `nextAction`, `blockers`, `verification`, `checkpoints`, `date`, `evidence`, `relations` | `dependencies` |
| `planning_sync_point` | A synchronization point whose readiness policy (all, any or quorum) is evaluated over its native readiness inputs and diagram requires inputs. | `intentRefs`, `acceptanceItems`, `verificationObservations`, `outcomeKey`, `discoveryEntries`, `promotions`, `publications`, `changeProposals`, `outcome`, `acceptance`, `status`, `owner`, `nextAction`, `blockers`, `verification`, `checkpoints`, `date`, `policy`, `quorum`, `relations`, `readinessInputs` | `dependencies` |
| `task_queue` | A project-owned queue of workflow tasks. Archiving requires all tasks to be closed. | `status`, `relations` | `project` |
| `safe_portfolio` | SAFe portfolio grouping canonical projects. | `relations` | `projects` |
| `safe_value_stream` | Operational or development value stream within a portfolio. | `kind`, `relations` | `portfolio` |
| `safe_art` | Agile Release Train within a development value stream, scoped to an existing project. | `relations` | `valueStream`, `project` |
| `safe_team` | Agile team on an ART and its optional canonical task queues. | `relations` | `art`, `queues` |
| `safe_pi` | Dated planning interval for an ART, with Core SAFe, AI-Native SAFe or hybrid planning. | `startsOn`, `endsOn`, `mode`, `relations` | `art` |
| `safe_iteration` | Dated iteration within a planning interval. | `startsOn`, `endsOn`, `relations` | `pi` |
| `safe_objective` | PI objective, measurable outcome or key result referencing existing goals, work and evidence sources. | `kind`, `commitment`, `plannedBusinessValue`, `actualBusinessValue`, `metric`, `assessment`, `relations` | `pi`, `portfolio`, `art`, `team`, `parent`, `goals`, `features`, `workItems`, `decisions`, `unitTests`, `scenarioTests`, `acceptanceTests` |
| `safe_observation` | Dated outcome measurement with authored evidence and a snapshot of the planned target. | `measuredValue`, `observedAt`, `author`, `note`, `objectiveChecksum`, `target`, `relations` | `objective`, `followUpWorkItems` |
| `safe_risk` | Authored PI risk with ROAM disposition and references to decisions or mitigation work. | `roam`, `owner`, `decision`, `mitigation`, `relations` | `pi`, `team`, `decisions`, `mitigationWorkItems` |
| `safe_assignment` | Planning placement and optional WSJF estimates for one canonical feature or work item. | `estimate`, `wsjf`, `relations` | `pi`, `team`, `iteration`, `feature`, `workItem`, `objectives` |
| `safe_capability` | Value stream-level capability grouping existing features and project goals. | `relations` | `valueStream`, `features`, `goals` |

## Work-item fields

The [structure view](dl-wi-structure.svg) groups fields on a single [work item](../../src/subsystems/progress/schemas.ts#L234). The [writers view](dl-wi-history.svg) adds four optional workflow collections. The groups below are not extra nesting levels in the stored document. Required fields can still have nullable values or empty lists.

| Data on the work item | Required keys | Optional keys |
| --- | --- | --- |
| Identity and timestamps | `id`, `name`, `title`, `description`, `createdAt`, `updatedAt`, `retiredAt` | `archivedAt`, `deletedAt` |
| Metadata and attachments | `tags`, `metadata` | `fileBindings`, `evidences`, `reviews` |
| Intended outcome | `outcome` | `outcomeKey` |
| Execution state | `status`, `nextAction`, `blockers` | `owner`, `display` |
| Parent and dependencies | `relations` |  |
| Intent references |  | `intentRefs` |
| Identified criteria | `acceptance` | `acceptanceItems` |
| Current verification | `verification` |  |
| Checkpoint history | `checkpoints` |  |
| Verification history |  | `verificationObservations` |
| Claim and fence |  | `claim`, `claimFence` |
| work_item.task |  | `task` |
| Discovery entries |  | `discoveryEntries` |
| Promotion records |  | `promotions` |
| Plan publications |  | `publications` |
| Change proposals |  | `changeProposals` |
| Graph annotations |  | `knowledgeGraph` |
| Flex card values |  | `flex` |

- **Criteria and evidence:** `acceptanceItems[]` adds IDs and revisions to the text in `acceptance[]`, in the same order. `verification` is the current summary. Checkpoints record progress, while [observations](../../src/subsystems/workflows/contracts.ts#L272) retain the criterion references, provenance and artifacts used to assess it.
- **Execution and coordination:** `status` is independent of the claim. A claim contains `owner`, `token`, `fence` and `expiresAt`. Releasing it preserves the fence and does not complete the work.
- **[Parent and dependencies](dl-wi-links.svg):** `relations.parent` is a work-item ID or null. Each [dependency](../../src/subsystems/progress/schemas.ts#L76) names a prerequisite by `targetType` and `targetId`, with `type` (`FS`, `SS`, `FF` or `SF`) and signed `lagDays`.
- **[Task contract](../../src/subsystems/progress/queue/contracts.ts#L74):** `task.queueId` names the queue. `stages[]` belongs to the task. `requiresToFinish[]` names other tasks needed for completion, whereas `relatesTo[]` is not a completion gate.
- **[Intent references](dl-wi-trace.svg):** each entry chooses one [allowed role](../../src/subsystems/workflows/contracts.ts#L122) for its target. For example, a test definition can be investigated, but linking it does not record a passing result.

## Processes and data access

Processes are listed once with their direct access across views. R means read, W write and RW both. See [services and events](#services-and-events) for access shown at a service boundary. Roles describe software responsibilities, not authorization.

| View | Component / role | Process | Data access | Evidence |
| --- | --- | --- | --- | --- |
| [01](dl-intent.svg) | Structree / Intent analyst | Trace requirements | R: feature; R: project_goal; R: project; R: Requirement (PRR) | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [01](dl-intent.svg) | Structree / Intent analyst | Trace scenario criteria | R: scenario_acceptance_criteria; R: scenario | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [01](dl-intent.svg) | Structree / Intent analyst | Trace an experiment run | R: experiment_run; R: experiment | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [01.1](dl-design.svg) | Structree / Intent analyst | Trace decision rationale | R: adr; R: Requirement (PRR); R: scenario | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [01.1](dl-design.svg) | Structree / Intent analyst | Find design commitments | R: contract; R: entity; R: interface | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [01.2](dl-tests.svg) | Structree / Intent analyst | Find unit test links | R: entity; R: unit_test | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [01.2](dl-tests.svg) | Structree / Intent analyst | Find scenario test links | R: interface; R: scenario_test | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [01.2](dl-tests.svg) | Structree / Intent analyst | Find acceptance tests | R: acceptance_test; R: scenario_acceptance_criteria | [traceObjects](../../src/subsystems/structree/traceability.ts) |
| [02](dl-work.svg), [02.4](dl-wi-items.svg), [02.5](dl-wi-center.svg), [02.5.1](dl-wi-access.svg), [02.5.3](dl-wi-history.svg) | Progress / Work coordinator | Update progress records | RW: Checkpoint history; RW: Work item | [updateProgress](../../src/subsystems/progress/mutations.ts) |
| [02](dl-work.svg) | Progress / Work coordinator | Maintain task queues | RW: task_queue | [updateTaskQueue](../../src/subsystems/progress/queue/mutations.ts) |
| [02](dl-work.svg), [02.3](dl-tasks.svg), [02.3.1](dl-wi-queue.svg), [02.5.1](dl-wi-access.svg) | Progress / Work coordinator | Check task readiness | R: task_queue; R: work_item.task; R: Verification history; R: Work item | [inspectTaskReadiness](../../src/subsystems/progress/queue/reads.ts) |
| [02.1](dl-planning.svg) | Progress / Work coordinator | Create a scope or phase | W: planning_phase; W: planning_scope | [createPlanningNode](../../src/subsystems/progress/mutations.ts) |
| [02.1](dl-planning.svg) | Progress / Work coordinator | Create planning points | W: planning_milestone; W: planning_sync_point | [createPlanningNode](../../src/subsystems/progress/mutations.ts) |
| [02.1](dl-planning.svg), [02.5.1](dl-wi-access.svg) | Progress / Work coordinator | Revise dependencies | RW: planning_milestone; RW: planning_sync_point; R: Work item | [updatePlanningRelations](../../src/subsystems/progress/mutations.ts) |
| [02.2](dl-pg.svg) | Progress files / File progress tracker | Create a PG record | W: Progress record (PG); RW: Topic index (index.md) | [progressCreate](../../src/subsystems/progress/files/lifecycle.ts) |
| [02.2](dl-pg.svg) | Progress files / File progress tracker | Change file status | RW: Progress record (PG); RW: Topic index (index.md) | [progressTransition](../../src/subsystems/progress/files/lifecycle.ts) |
| [02.2](dl-pg.svg) | Progress files / File progress tracker | Read a progress file | R: Progress record (PG) | [ProgressFilesService.read](../../src/subsystems/progress/files/service.ts) |
| [02.3](dl-tasks.svg), [02.3.1](dl-wi-queue.svg), [02.5.1](dl-wi-access.svg), [02.5.3](dl-wi-history.svg) | Progress / Work coordinator | Create a queued task | R: task_queue; W: work_item.task; W: Work item | [createTask](../../src/subsystems/progress/queue/mutations.ts) |
| [02.3](dl-tasks.svg), [02.3.1](dl-wi-queue.svg), [02.5.1](dl-wi-access.svg) | Progress / Work coordinator | Complete a queued task | R: work_item.task; R: Verification history; RW: Work item | [guardTaskMutation](../../src/subsystems/progress/queue/guards.ts) |
| [02.4](dl-wi-items.svg), [02.5](dl-wi-center.svg), [02.5.1](dl-wi-access.svg) | Progress / Work coordinator | Initialize a work item | W: Work item | [planProgress](../../src/subsystems/progress/mutations.ts) |
| [02.4](dl-wi-items.svg), [02.5](dl-wi-center.svg), [02.5.1](dl-wi-access.svg) | Progress / Work coordinator | Rebuild work context | R: Work item | [resumeProgress](../../src/subsystems/progress/reads.ts) |
| [02.4](dl-wi-items.svg), [02.5.1](dl-wi-access.svg) | Progress / Work coordinator | Filter a work page | R: Work item | [reviewProgress](../../src/subsystems/progress/reads.ts) |
| [02.4.1](dl-wi-leases.svg), [02.5.1](dl-wi-access.svg) | Workflows / Claim coordinator | Evaluate dispatchability | R: Work item | [inspectReadyWork](../../src/subsystems/workflows/readiness.ts) |
| [02.4.1](dl-wi-leases.svg) | Workflows / Claim coordinator | Extend lease expiry | RW: Claim and fence | [renewClaim](../../src/subsystems/workflows/claims.ts) |
| [02.4.1](dl-wi-leases.svg) | Workflows / Claim coordinator | Remove the matching claim | RW: Claim and fence | [releaseClaim](../../src/subsystems/workflows/claims.ts) |
| [02.4.2](dl-wi-verification.svg), [02.5.3](dl-wi-history.svg) | Workflows / Verification reviewer | Identify or revise criteria | RW: Identified criteria | [withAcceptanceItems](../../src/subsystems/workflows/verification.ts) |
| [02.4.2](dl-wi-verification.svg), [02.5.3](dl-wi-history.svg) | Workflows / Verification reviewer | Append an observation | RW: Verification history | [appendVerificationObservation](../../src/subsystems/workflows/verification.ts) |
| [02.4.1](dl-wi-leases.svg), [02.5.1](dl-wi-access.svg), [02.5.3](dl-wi-history.svg), [03](dl-flow.svg) | Workflows / Verification reviewer; Workflows / Claim coordinator | Claim work | RW: Claim and fence; RW: Work item | [claimWork](../../src/subsystems/workflows/claims.ts) |
| [02.5.1](dl-wi-access.svg), [02.5.3](dl-wi-history.svg), [03](dl-flow.svg) | Workflows / Verification reviewer | Publish a work plan | RW: Plan publications; RW: Work item | [publishPlan](../../src/subsystems/workflows/plans.ts) |
| [02.4.2](dl-wi-verification.svg), [02.5](dl-wi-center.svg), [02.5.1](dl-wi-access.svg), [03](dl-flow.svg) | Workflows / Verification reviewer | Assess current evidence | R: Verification history; R: Work item | [assessVerification](../../src/subsystems/workflows/verification.ts) |
| [02.5.1](dl-wi-access.svg), [02.5.3](dl-wi-history.svg), [03.1](dl-discovery.svg) | Workflows / Verification reviewer | Capture findings | RW: Discovery entries; RW: Work item | [captureDiscovery](../../src/subsystems/workflows/discovery.ts) |
| [02.5.3](dl-wi-history.svg), [03.1](dl-discovery.svg) | Workflows / Verification reviewer | Promote reviewed findings | RW: adr; RW: Structured memory; RW: Promotion records; RW: Requirement (PRR); RW: scenario_acceptance_criteria | [applyPromotion](../../src/subsystems/workflows/discovery.ts) |
| [02.5.1](dl-wi-access.svg), [02.5.3](dl-wi-history.svg), [03.1](dl-discovery.svg) | Workflows / Verification reviewer | Propose a change | RW: Change proposals; RW: Work item | [proposeChange](../../src/subsystems/workflows/changes.ts) |
| [04](dl-safe.svg) | SAFe / PI coordinator | Resolve portfolio scope | R: project; R: safe_capability; R: safe_portfolio; R: safe_value_stream | [readSafeContext](../../src/subsystems/safe/reads.ts) |
| [04](dl-safe.svg) | SAFe / PI coordinator | Validate team alignment | R: safe_art; R: safe_team; R: task_queue | [inspectSafeRelations](../../src/subsystems/safe/validation.ts) |
| [04](dl-safe.svg), [04.1](dl-pi.svg) | SAFe / PI coordinator | Build the PI board | R: safe_assignment; R: safe_iteration; R: safe_objective; R: safe_observation; R: Planning interval; R: safe_risk; R: safe_team | [observeSafePiBoard](../../src/subsystems/safe/reads.ts) |
| [02.5.1](dl-wi-access.svg), [04.1](dl-pi.svg) | SAFe / PI coordinator | Validate work assignments | R: feature; R: safe_assignment; R: Work item | [inspectSafeRelations](../../src/subsystems/safe/validation.ts) |
| [04.1](dl-pi.svg) | SAFe / PI coordinator | Record an outcome | R: safe_objective; W: safe_observation | [recordSafeObservation](../../src/subsystems/safe/observations.ts) |
| [05](dl-memory.svg) | Memory / Knowledge curator | Revise project memory | RW: Structured memory | [reviseMemory](../../src/subsystems/memory/workflows-write.ts) |
| [05](dl-memory.svg) | Memory / Knowledge curator | Recall active knowledge | R: Structured memory | [memoryRecall](../../src/subsystems/memory/workflows-read.ts) |
| [02.5.1](dl-wi-access.svg), [05](dl-memory.svg) | Session context / Handoff coordinator | Assemble session context | R: Structured memory; R: Work item | [sessionContext](../../src/session-context.ts) |
| [05.1](dl-pm.svg) | Memory files / File memory curator | Create a PM record | W: Memory record (PM) | [memoryCreate](../../src/subsystems/memory/files/lifecycle.ts) |
| [05.1](dl-pm.svg) | Memory files / File memory curator | Transition file memory | RW: Memory record (PM) | [memoryTransition](../../src/subsystems/memory/files/lifecycle.ts) |
| [05.1](dl-pm.svg) | Memory files / File memory curator | Read a memory file | R: Memory record (PM) | [MemoryFilesService.read](../../src/subsystems/memory/files/service.ts) |
| [06](dl-kg.svg) | Knowledge Graph / Graph editor | Annotate source records | RW: Graph annotations; RW: Native Markdown records | [addObservations](../../src/subsystems/knowledge-graph/service.ts) |
| [06](dl-kg.svg) | Knowledge Graph / Graph editor | Browse entities and links | R: Graph annotations; R: Native Markdown records | [readGraph](../../src/subsystems/knowledge-graph/reads.ts) |
| [06](dl-kg.svg) | Semantic service / Statement compiler | Query typed statements | R: Graph annotations; R: Memory assertions; R: Model graph; R: Source graph snapshot | [SemanticService.query](../../src/app/semantic-service.ts) |
| [07](dl-store.svg) | Object framework / Source custodian | Decode typed records | R: Native Markdown records; R: Registry schemas | [ObjectRegistry.decode](../../src/lib/registry.ts) |
| [07](dl-store.svg) | Object framework / Source custodian | Commit object changes | RW: Native Markdown records; W: SQLite search index; RW: Object mutation receipts | [ObjectFramework.mutate](../../src/lib/framework.ts) |
| [07](dl-store.svg) | Object framework / Source custodian | Search indexed content | R: SQLite search index | [ObjectFramework.search](../../src/lib/framework.ts) |
| [07.1](dl-catalog.svg) | Source catalog adapter / Schema publisher | Publish native schemas | W: Native source catalog; R: Registry schemas | [createNativeSourceCatalog](../../src/app/source-catalog.ts) |
| [07.1](dl-catalog.svg) | Diagram service / Model editor | List model source types | R: Native source catalog; R: Composed model profile | [DotLocalRepository.sourceTypes](../../src/diagrams/dot-local/repository.ts) |
| [07.1](dl-catalog.svg) | Diagram service / Model editor | Validate flex cards | R: Flex card values; R: Flex card schema | [flexCardDiagnostics](../../src/diagrams/flex-cards.ts) |
| [08](dl-model.svg) | Diagram service / Model editor | Preview a model edit | R: Model graph; R: Composed model profile; W: Prepared model change | [ModelService.prepareChanges](../../src/diagrams/service.ts) |
| [08](dl-model.svg) | Diagram service / Model editor | Apply model changes | RW: Model graph; W: Model change receipt; R: Prepared model change; RW: Saved model views | [ModelService.applyPreparedChanges](../../src/diagrams/service.ts) |
| [08](dl-model.svg) | Diagram service / Model editor | Export a saved view | R: Model graph; W: SVG export; R: Saved model views | [registerSvgTools](../../src/diagrams/mcp-svg.ts) |
| [08.1](dl-notation.svg) | Diagram service / Model editor | Model system structure | R: ArchiMate 4 (44 nodes, 11 edges); R: Universal (2 nodes, 5 edges) | [domainSourceSchema](../../src/diagrams/dot-local/domain-sources.ts) |
| [08.1](dl-notation.svg) | Diagram service / Model editor | Map behavior and flows | R: BPMN (21 nodes, 5 edges); R: Data flow (3 nodes, 1 edge) | [domainSourceSchema](../../src/diagrams/dot-local/domain-sources.ts) |
| [08.1](dl-notation.svg) | Diagram service / Model editor | Organize related concepts | R: Integration (1 node, 20 edges); R: Mind map (1 node, 1 edge) | [domainSourceSchema](../../src/diagrams/dot-local/domain-sources.ts) |
| [08.2](dl-software.svg) | Diagram service / Model editor | Describe static structure | R: Class (4 nodes, 8 edges); R: Data type (9 nodes, 9 edges) | [domainSourceSchema](../../src/diagrams/dot-local/domain-sources.ts) |
| [08.2](dl-software.svg) | Diagram service / Model editor | Model relational data | R: ER (6 nodes, 12 edges) | [domainSourceSchema](../../src/diagrams/dot-local/domain-sources.ts) |
| [08.2](dl-software.svg) | Diagram service / Model editor | Describe interactions | R: Sequence (6 nodes, 12 edges); R: Use case (3 nodes, 5 edges) | [domainSourceSchema](../../src/diagrams/dot-local/domain-sources.ts) |
| [08.3](dl-delivery.svg) | Diagram service / Model editor | Model delivery scope | R: SAFe notation (129 nodes, 42 edges); R: WBS (6 nodes, 1 edge) | [domainSourceSchema](../../src/diagrams/dot-local/domain-sources.ts) |
| [08.3](dl-delivery.svg), [08.4](dl-est-authoring.svg) | Diagram service / Model editor | Build an estimate tree | RW: Estimation nodes; R: Estimation (7 nodes, 4 edges) | [estimationAddNodeOperations](../../src/diagrams/estimation-operations.ts) |
| [08.3](dl-delivery.svg) | Diagram service / Model editor | Arrange a schedule | R: Planning (4 nodes, 3 edges) | [planningAttachTaskOperations](../../src/diagrams/planning-operations.ts) |
| [08.4](dl-est-authoring.svg) | Diagram service / Model editor | Create root and tree view | W: Estimation nodes | [estimationCreateOperations](../../src/diagrams/estimation-operations.ts) |
| [08.4](dl-est-authoring.svg) | Diagram service / Model editor | Check and move a subtree | RW: Parent links and order | [estimationReparentOperations](../../src/diagrams/estimation-operations.ts) |
| [08.4](dl-est-authoring.svg) | Diagram service / Model editor | Validate a sibling list | RW: Parent links and order | [estimationReorderOperations](../../src/diagrams/estimation-operations.ts) |
| [08.4.1](dl-est-inputs.svg) | Diagram service / Model editor | Revise node details | RW: Estimation nodes | [estimationUpdateNodeOperations](../../src/diagrams/estimation-operations.ts) |
| [08.4.1](dl-est-inputs.svg) | Diagram service / Model editor | Validate the complete triple | RW: Three-point inputs (SP) | [estimationSetEstimateOperations](../../src/diagrams/estimation-operations.ts) |
| [08.4.1](dl-est-inputs.svg) | Diagram service / Model editor | Connect two sizing nodes | W: Estimation cross-links | [estimationLinkOperations](../../src/diagrams/estimation-operations.ts) |
| [08.4.2](dl-est-analysis.svg) | Estimation engine / Estimate analyst | Assemble a scoped tree | R: Model graph | [buildEstimationTree](../../src/subsystems/estimation/model.ts) |
| [08.4.2](dl-est-analysis.svg) | Estimation engine / Estimate analyst | Aggregate unique estimates | R: Scoped estimation tree | [calculateEstimationTree](../../src/subsystems/estimation/model.ts) |
| [08.4.2](dl-est-analysis.svg) | Estimation engine / Estimate analyst | Check input and coverage | R: Scoped estimation tree | [calculateEstimationTree](../../src/subsystems/estimation/model.ts) |
| [08.4.2](dl-est-analysis.svg) | Estimation engine / Estimate analyst | Serialize a scoped snapshot | R: Story-point rollups | [buildEstimationExport](../../src/subsystems/estimation/model.ts) |
| [02.5.1](dl-wi-access.svg), [08.4.3](dl-est-allocation.svg) | Integration lens / Allocation analyst | Group estimates by target | R: Parent links and order; R: Three-point inputs (SP); R: Sizing links; R: Allocation shares; R: Work item | [buildLensModel](../../src/diagrams/lens-model.ts) |

## Services and events

Work-item and estimation views distinguish a successful state change from an operation that only reads data. A blank event means no state change is modeled. An estimate response marked “Returns” is generated in memory. The task transition row covers completion, not every possible transition.

| View | Entry point | Service | Realizing process | Successful event | Data used or returned by the process and service |
| --- | --- | --- | --- | --- | --- |
| [02.3.1](dl-wi-queue.svg) | `tasks_create` | Enqueue work | Create a queued task | Task created | W: work_item.task; R: task_queue; W: Work item |
| [02.3.1](dl-wi-queue.svg) | `tasks_ready` | Inspect task readiness | Check task readiness |  | R: work_item.task; R: task_queue; R: Verification history; R: Work item |
| [02.3.1](dl-wi-queue.svg) | `tasks_transition` | Complete queued work | Complete a queued task | Task completed | R: work_item.task; R: Verification history; RW: Work item |
| [02.4](dl-wi-items.svg) | `progress_plan` | Plan work | Initialize a work item | Work item planned | W: Work item |
| [02.4](dl-wi-items.svg) | `progress_update` | Update progress | Update progress records | Checkpoint recorded | RW: Checkpoint history; RW: Work item |
| [02.4](dl-wi-items.svg) | `progress_resume` | Resume work | Rebuild work context |  | R: Work item; R: Checkpoint history |
| [02.4](dl-wi-items.svg) | `progress_review` | Review work | Filter a work page |  | R: Work item |
| [02.4.1](dl-wi-leases.svg) | `progress_ready` | Check available work | Evaluate dispatchability |  | R: Work item; R: Claim and fence |
| [02.4.1](dl-wi-leases.svg) | `progress_claim` | Acquire a work lease | Claim work | Work claimed | RW: Work item; RW: Claim and fence |
| [02.4.1](dl-wi-leases.svg) | `progress_claim_renew` | Renew a work lease | Extend lease expiry | Lease renewed | RW: Claim and fence |
| [02.4.1](dl-wi-leases.svg) | `progress_claim_release` | Release a work lease | Remove the matching claim | Claim released | RW: Claim and fence |
| [02.4.2](dl-wi-verification.svg) | `progress_acceptance_set` | Set work acceptance | Identify or revise criteria | Acceptance saved | RW: Identified criteria |
| [02.4.2](dl-wi-verification.svg) | `progress_record_verification` | Record verification | Append an observation | Evidence recorded | RW: Verification history; R: Identified criteria |
| [02.4.2](dl-wi-verification.svg) | `progress_verification` | Assess verification | Assess current evidence |  | R: Verification history; R: Work item; R: Identified criteria |
| [08.4](dl-est-authoring.svg) | `diagram_estimation_create` | Open an estimate scope | Create root and tree view | Estimate scope created | W: Estimation nodes; W: Saved model views |
| [08.4](dl-est-authoring.svg) | `diagram_estimation_add_node` | Add a sizing node | Build an estimate tree | Sizing node added | R: Estimation (7 nodes, 4 edges); RW: Estimation nodes; RW: Parent links and order |
| [08.4](dl-est-authoring.svg) | `diagram_estimation_reparent` | Reparent a branch | Check and move a subtree | Subtree moved | RW: Parent links and order; R: Estimation nodes |
| [08.4](dl-est-authoring.svg) | `diagram_estimation_reorder` | Reorder siblings | Validate a sibling list | Sibling order changed | RW: Parent links and order |
| [08.4.1](dl-est-inputs.svg) | `diagram_estimation_update_node` | Edit a sizing node | Revise node details | Sizing node revised | RW: Estimation nodes |
| [08.4.1](dl-est-inputs.svg) | `diagram_estimation_set_estimate` | Set or clear story points | Validate the complete triple | Story points changed | RW: Three-point inputs (SP); R: Estimation nodes |
| [08.4.1](dl-est-inputs.svg) | `diagram_estimation_link` | Link estimation nodes | Connect two sizing nodes | Cross-link added | W: Estimation cross-links; R: Estimation nodes |
| [08.4.2](dl-est-analysis.svg) | `diagram_estimation_get` | Inspect estimate scope | Assemble a scoped tree |  | R: Model graph; Returns: Scoped estimation tree |
| [08.4.2](dl-est-analysis.svg) | `diagram_estimation_calculate` | Calculate story points | Aggregate unique estimates |  | R: Scoped estimation tree; Returns: Story-point rollups |
| [08.4.2](dl-est-analysis.svg) | `diagram_estimation_validate` | Validate estimates | Check input and coverage |  | R: Scoped estimation tree; Returns: Coverage and diagnostics |
| [08.4.2](dl-est-analysis.svg) | `diagram_estimation_export` | Export an estimate | Serialize a scoped snapshot |  | R: Story-point rollups; Returns: Estimate export |
| [08.4.3](dl-est-allocation.svg) | `integration:estimate-pivot` | Inspect allocated points | Group estimates by target |  | R: Parent links and order; R: Three-point inputs (SP); R: Sizing links; R: Allocation shares; R: Work item; Returns: Work-item estimate rows |

## Qualified graph schemas

15 notation families expose 385 qualified node and edge types. Counts in the views are schema counts. These are distinct from native objects and the separate `view` source. A name is qualified as `node:<family>:<type>` or `edge:<family>:<type>`. Native `safe_*` records are not the `safe` graph vocabulary.

### ArchiMate 4 (44 nodes, 11 edges)

`archimate4@4.0.0` · [08.1](dl-notation.svg)

Nodes: `role`, `collaboration`, `path`, `service`, `process`, `function`, `event`, `grouping`, `location`, `businessActor`, `businessInterface`, `businessObject`, `product`, `applicationComponent`, `applicationInterface`, `dataObject`, `node`, `device`, `systemSoftware`, `technologyInterface`, `communicationNetwork`, `distributionNetwork`, `equipment`, `facility`, `artifact`, `material`, `resource`, `capability`, `valueStream`, `courseOfAction`, `stakeholder`, `driver`, `assessment`, `goal`, `outcome`, `principle`, `requirement`, `meaning`, `value`, `workPackage`, `deliverable`, `plateau`, `andJunction`, `orJunction`

Edges: `composition`, `aggregation`, `assignment`, `realization`, `serving`, `access`, `influence`, `association`, `triggering`, `flow`, `specialization`

### BPMN (21 nodes, 5 edges)

`bpmn@1.0.0` · [08.1](dl-notation.svg)

Nodes: `process`, `participant`, `lane`, `start-event`, `intermediate-catch-event`, `intermediate-throw-event`, `boundary-event`, `end-event`, `task`, `sub-process`, `call-activity`, `exclusive-gateway`, `inclusive-gateway`, `parallel-gateway`, `event-based-gateway`, `complex-gateway`, `data-object`, `data-store`, `message`, `text-annotation`, `group`

Edges: `sequence-flow`, `message-flow`, `association`, `data-input-association`, `data-output-association`

### Class (4 nodes, 8 edges)

`class@0.1.0` · [08.2](dl-software.svg)

Nodes: `classifier`, `property`, `operation`, `parameter`

Edges: `owns-property`, `owns-operation`, `has-parameter`, `property-type`, `parameter-type`, `generalizes`, `realizes`, `association`

### Data type (9 nodes, 9 edges)

`data-type@0.1.0` · [08.2](dl-software.svg)

Nodes: `scalar`, `record`, `field`, `enum`, `enum-value`, `alias`, `collection`, `union`, `variant`

Edges: `has-field`, `field-type`, `has-value`, `alias-of`, `item-type`, `key-type`, `value-type`, `has-variant`, `variant-type`

### Data flow (3 nodes, 1 edge)

`dfd@1.0.0` · [08.1](dl-notation.svg)

Nodes: `process`, `external-entity`, `data-store`

Edges: `data-flow`

### ER (6 nodes, 12 edges)

`er@0.1.0` · [08.2](dl-software.svg)

Nodes: `entity`, `attribute`, `key`, `key-member`, `foreign-key`, `foreign-key-member`

Edges: `owns-attribute`, `attribute-type`, `owns-key`, `has-key-member`, `key-member-attribute`, `owns-foreign-key`, `references-key`, `has-foreign-key-member`, `source-attribute`, `target-key-member`, `relationship`, `implements-relationship`

### Estimation (7 nodes, 4 edges)

`estimation@1.0.0` · [08.3](dl-delivery.svg)

Nodes: `root`, `section`, `task`, `category`, `role`, `estimate`, `note`

Edges: `parent-of`, `depends-on`, `requires`, `relates`

### Integration (1 node, 20 edges)

`integration@0.1.0` · [08.1](dl-notation.svg)

Nodes: `group`

Edges: `addresses-requirement`, `changes`, `produces`, `refines`, `corresponds-to`, `represents`, `contributes-to`, `enables`, `estimates`, `allocated-to`, `plans-delivery-of`, `marks-readiness-of`, `governed-by`, `supports`, `refutes`, `documented-by`, `uses-design-view`, `explains`, `compares`, `context-member-of`

### Mind map (1 node, 1 edge)

`mindmap@1.0.0` · [08.1](dl-notation.svg)

Nodes: `topic`

Edges: `parent`

### Planning (4 nodes, 3 edges)

`planning@1.0.0` · [08.3](dl-delivery.svg)

Nodes: `scope`, `phase`, `milestone`, `syncpoint`

Edges: `contains`, `schedules`, `relates`

### SAFe notation (129 nodes, 42 edges)

`safe@1.0.0` · [08.3](dl-delivery.svg)

Nodes: `enterprise`, `portfolio`, `portfolioStrategy`, `portfolioVision`, `strategicTheme`, `leanBudget`, `budgetGuardrail`, `developmentValueStream`, `operationalValueStream`, `customer`, `product`, `solution`, `roadmap`, `milestone`, `solutionTrain`, `art`, `agileTeam`, `portfolioBacklog`, `solutionTrainBacklog`, `artBacklog`, `teamBacklog`, `epic`, `capability`, `feature`, `story`, `enabler`, `nfr`, `pi`, `iteration`, `piObjective`, `risk`, `safeEvent`, `artPlanningBoard`, `safeRole`, `continuousDeliveryPipeline`, `deliveryPipelineStage`, `architecturalRunway`, `objective`, `keyResult`, `metric`, `portfolioOutcome`, `artOutcome`, `piOutcome`, `teamOutcome`, `investmentStrategy`, `productVision`, `realizedValue`, `roi`, `teamCapability`, `aiValueArchitect`, `piOutcomePlanning`, `piOutcomePlanningBoard`, `senseAndRespond`, `customerDemo`, `hypothesis`, `experiment`, `aiPrototype`, `evidence`, `insight`, `intent`, `specification`, `context`, `curatedData`, `aiInnovationPipeline`, `aiPipelineStage`, `aiWorkflow`, `sharedPlatform`, `aiAgent`, `aiModel`, `aiGovernance`, `embeddedPolicy`, `aiRisk`, `humanReview`, `aiEvaluation`, `leanGovernance`, `portfolioKanban`, `investmentHorizon`, `leanBusinessCase`, `minimumViableProduct`, `enterpriseArchitecture`, `referenceArchitecture`, `supplierAgreement`, `supplierDeliverable`, `iterationGoal`, `workAgreement`, `definitionOfDone`, `builtInQuality`, `testCase`, `defect`, `devOps`, `deploymentEnvironment`, `release`, `valueStreamMap`, `productStrategy`, `persona`, `customerJourney`, `customerResearch`, `customerFeedback`, `productDesign`, `designAlternative`, `productInnovation`, `marketingCampaign`, `goToMarket`, `adoptionPlan`, `solutionComponent`, `solutionIntent`, `systemModel`, `systemInterface`, `integrationPlan`, `complianceRequirement`, `integratedDelivery`, `operatingModel`, `leanAgileMindset`, `coreValue`, `leanAgilePrinciple`, `implementationRoadmap`, `implementationStep`, `changeInitiative`, `guidingCoalition`, `leanAgileCenterOfExcellence`, `communityOfPractice`, `assessment`, `improvementAction`, `learningPlan`, `coachingPlan`, `agileManagementTeam`, `aiEmpoweredAgility`, `teamActivity`, `aiDecision`

Edges: `organizes`, `supports`, `delivers`, `defines`, `funds`, `governs`, `managesBacklog`, `tracks`, `decomposesInto`, `enables`, `constrains`, `alignsTo`, `schedules`, `plans`, `contributesTo`, `dependsOn`, `coordinatesWith`, `threatens`, `takesRoleOn`, `owns`, `usesPipeline`, `containsStage`, `nextStage`, `measuredBy`, `setsOutcome`, `refinesOutcome`, `prioritizes`, `realizes`, `informs`, `reviews`, `organizedAround`, `frames`, `testsHypothesis`, `produces`, `runsWorkflow`, `uses`, `validates`, `mitigates`, `implements`, `includes`, `participatesIn`, `approves`

### Sequence (6 nodes, 12 edges)

`sequence@0.1.0` · [08.2](dl-software.svg)

Nodes: `interaction`, `lifeline`, `event`, `execution`, `fragment`, `operand`

Edges: `has-lifeline`, `contains`, `has-operand`, `on-lifeline`, `execution-on`, `starts-at`, `finishes-at`, `precedes`, `message`, `typed-by`, `represents`, `executes`

### Universal (2 nodes, 5 edges)

`universal@1.0.0` · [08.1](dl-notation.svg)

Nodes: `concept`, `annotation`

Edges: `is-the-same`, `relates`, `depends-on`, `custom`, `annotates`

### Use case (3 nodes, 5 edges)

`use-case@0.1.0` · [08.2](dl-software.svg)

Nodes: `actor`, `use-case`, `system-boundary`

Edges: `participates-in`, `in-scope`, `includes`, `extends`, `generalizes`

### WBS (6 nodes, 1 edge)

`wbs@1.0.0` · [08.3](dl-delivery.svg)

Nodes: `project`, `phase`, `deliverable`, `control-account`, `work-package`, `planning-package`

Edges: `decomposes`

Workspace model checksum at revision 58: `d70898e08bdb9d32d8a483b1db3d8b891412c8c8007bfb2122fb4e12feea1626`.
