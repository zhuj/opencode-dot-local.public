# Structured progress

[Subsystem index](../subsystem-reference.md) · **9 MCP tools**. Resumable `work_item` records and progress operations.

## Objects

### `work_item`

Resumable work with explicit outcomes, checkpoints and separately authored verification. Completion never establishes acceptance. Directory: `work-items/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. Stable work-item identifier within work_item.
- `title` (required): `string`. Human-readable title.
- `intentRefs` (optional): `Array<{ id: string, role: "implements" | "investigates" | "verifies" | "constrains", target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }, expectedChecksum?: string }>`. Explicit links to intended project objects and revisions.
- `acceptanceItems` (optional): `Array<{ id: string, text: string, revision: string }>`. Identified, revisioned acceptance criteria; queued task DoD uses these.
- `verificationObservations` (optional): `Array<{ id: string, recordedAt: string, kind: "observed" | "asserted", state: "passed" | "failed" | "not-run", criteria: Array<{ type: "work_acceptance", id: string, revision: string } | { type: "scenario_acceptance_criteria", id: string, revision: string }>, provenance: { command?: string, probe?: string, workingTree: "clean" | "dirty" | "unknown", commit?: string, inputsComplete: boolean, inputs: Array<{ root: "project", path: string, checksum: string }> }, artifacts: Array<{ root: "project", path: string, checksum?: string, locator?: string }>, note?: string }>`. Recorded criterion-scoped verification observations.
- `outcomeKey` (optional): `string`. Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.
- `discoveryEntries` (optional): `Array<{ id: string, revisionId: string, kind: "question" | "answer" | "assumption" | "option" | "issue" | "conclusion", epistemic: "user-requirement" | "observation" | "hypothesis" | "agent-proposal" | "accepted-decision", text: string, sources: Array<{ kind: "user" | "document" | "tool" | "agent", reference: string, checksum?: string, locator?: string }>, questionId?: string, supersedes?: string, contradicts: Array<string>, resolution: "unresolved" | "answered" | "resolved", recordedAt: string }>`. Structured discovery observations and answers.
- `promotions` (optional): `Array<{ id: string, rationale: string, discoveryRevisionIds: Array<string>, discoveryRevisions: Array<{ revisionId: string, checksum: string }>, source: { type: string, id: string, checksum: string, path: string }, target: { type: string, id: string, mode: "create" | "revise", expectedChecksum?: string, object: object, body: string }, createdAt: string, status: "proposed" | "applying" | "partial" | "applied" | "rejected", receipt?: { requestId: string, payloadHash: string, type: string, id: string, checksum: string | null, recordedAt: string }, rejection?: string }>`. Knowledge-promotion history.
- `publications` (optional): `Array<{ id: string, fingerprint: string, createdAt: string, plan: { id: string, title: string, baseline: string, tasks: Array<{ correlationId: string, id: string, title: string, outcome: string, outcomeKey?: string, acceptance: Array<string>, acceptanceItems?: Array<{ id: string, text: string }>, verification: Array<string>, body: string, owner?: string, dependencies: Array<string>, externalDependencies: Array<string>, intentRefs?: Array<{ id: string, role: "implements" | "investigates" | "verifies" | "constrains", target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }, expectedChecksum?: string }>, expectedChecksum?: string, revisionNote?: string }>, requiredCriteria: Array<{ type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }> }, order: Array<string>, state: "publishing" | "partial" | "published", receipts: Array<{ stepId: string, receipt: { requestId: string, payloadHash: string, type: string, id: string, checksum: string | null, recordedAt: string } }> }>`. Plan/publication records and receipts.
- `changeProposals` (optional): `Array<{ id: string, rationale: string, createdAt: string, changes: Array<{ type: string, id: string, mode: "create" | "revise", expectedChecksum?: string, object: object, body: string }>, impact: { observedAt: string, roots: Array<{ type: string, id: string, checksum: string, path: string }>, affected: Array<{ type: string, id: string, checksum: string, path: string, reasons: Array<string> }>, findings: Array<{ code: string, message: string, repairOwner: { type: string, id: string }, field?: string, category: "structural" | "candidate-semantic", severity: "error" | "warning" | "info" }>, depth: integer, maxScan: integer, complete: boolean, truncated: boolean, exhaustive: false, snapshot: false }, status: "proposed" | "rejected" | "applying" | "partial" | "applied", receipts: Array<{ requestId: string, payloadHash: string, type: string, id: string, checksum: string | null, recordedAt: string }>, reviews: Array<{ id: string, candidateId: string, target: { type: string, id: string }, sourceChecksum?: string, outcome: "confirmed" | "revise" | "dismissed" | "deferred", note: string, recordedAt: string }>, rejection?: string }>`. Requirements change proposals and review state.
- `outcome` (required): `string`. Intended result of this work.
- `acceptance` (required): `Array<string>`. Legacy acceptance statements.
- `status` (required): `"planned" | "active" | "paused" | "blocked" | "completed" | "cancelled"`. Authored lifecycle state.
- `owner` (optional): `string`. Optional assigned owner.
- `nextAction` (required): `string`. Concrete next step.
- `blockers` (required): `Array<string>`. Explicit blockers.
- `verification` (required): `{ state: "pending" | "not-run" | "passed" | "failed", note?: string, evidence?: string, testResult?: string, recordedAt?: string }`. Legacy summary of verification state and supporting notes.
- `checkpoints` (required): `Array<{ id?: string, note: string, recordedAt: string, verificationState: "pending" | "not-run" | "passed" | "failed", verification?: { state: "pending" | "not-run" | "passed" | "failed", note?: string, evidence?: string, testResult?: string, recordedAt?: string }, evidence?: string, testResult?: string }>`. Ordered work history.
- `relations` (required): `{ parent: string | null, dependsOn: Array<string> }`. Typed references to related records.
- `claim` (optional): `{ token: string, owner: string, fence: integer, expiresAt: string }`. Current cooperative writer claim. Its token is a capability, not display data.
- `claimFence` (optional): `integer`. Monotonic fencing counter for claims.
- `display` (optional): `{ kind: "waiting" | "delegated" | "deferred" | "clarification" | "priority" | "added" | "na", note?: string, owner?: string, target?: string, dependency?: string, eta?: string }`. Presentation context; does not change lifecycle.
- `task` (optional): queued-task contract; [all extension fields](tasks.md#work_itemtask-extension).
  - `title`: minLength: 1; maxLength: 200
  - `intentRefs`: maxItems: 100
  - `intentRefs[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `intentRefs[].target.id`: Stable, portable workflow object identifier.; minLength: 1
  - `intentRefs[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
  - `acceptanceItems`: maxItems: 50
  - `acceptanceItems[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `acceptanceItems[].text`: minLength: 1; maxLength: 2000
  - `acceptanceItems[].revision`: pattern: "^[a-f0-9]{64}$"
  - `verificationObservations[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `verificationObservations[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `verificationObservations[].criteria`: minItems: 1; maxItems: 100
  - `verificationObservations[].criteria[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `verificationObservations[].criteria[].revision`: pattern: "^[a-f0-9]{64}$"
  - `verificationObservations[].criteria[].id`: Stable, portable workflow object identifier.; minLength: 1
  - `verificationObservations[].provenance.command`: minLength: 1; maxLength: 4000
  - `verificationObservations[].provenance.probe`: minLength: 1; maxLength: 4000
  - `verificationObservations[].provenance.commit`: minLength: 1; maxLength: 200
  - `verificationObservations[].provenance.inputs`: maxItems: 100
  - `verificationObservations[].provenance.inputs[].path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
  - `verificationObservations[].provenance.inputs[].checksum`: pattern: "^[a-f0-9]{64}$"
  - `verificationObservations[].artifacts`: maxItems: 100
  - `verificationObservations[].artifacts[].path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
  - `verificationObservations[].artifacts[].checksum`: pattern: "^[a-f0-9]{64}$"
  - `verificationObservations[].artifacts[].locator`: minLength: 1; maxLength: 1000
  - `verificationObservations[].note`: minLength: 1; maxLength: 4000
  - `discoveryEntries[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `discoveryEntries[].revisionId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `discoveryEntries[].text`: minLength: 1; maxLength: 12000
  - `discoveryEntries[].sources`: minItems: 1; maxItems: 30
  - `discoveryEntries[].sources[].reference`: minLength: 1; maxLength: 2000
  - `discoveryEntries[].sources[].checksum`: pattern: "^[a-f0-9]{64}$"
  - `discoveryEntries[].sources[].locator`: minLength: 1; maxLength: 1000
  - `discoveryEntries[].questionId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `discoveryEntries[].supersedes`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `discoveryEntries[].contradicts`: maxItems: 30
  - `discoveryEntries[].contradicts[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `discoveryEntries[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `promotions[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `promotions[].rationale`: minLength: 1; maxLength: 4000
  - `promotions[].discoveryRevisionIds`: minItems: 1; maxItems: 100
  - `promotions[].discoveryRevisionIds[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `promotions[].discoveryRevisions`: minItems: 1; maxItems: 100
  - `promotions[].discoveryRevisions[].revisionId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `promotions[].discoveryRevisions[].checksum`: pattern: "^[a-f0-9]{64}$"
  - `promotions[].source.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `promotions[].source.id`: Stable, portable workflow object identifier.; minLength: 1
  - `promotions[].source.checksum`: pattern: "^[a-f0-9]{64}$"
  - `promotions[].source.path`: minLength: 1; maxLength: 2000
  - `promotions[].target.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `promotions[].target.id`: Stable, portable workflow object identifier.; minLength: 1
  - `promotions[].target.expectedChecksum`: pattern: "^[a-f0-9]{64}$"
  - `promotions[].target.body`: maxLength: 200000
  - `promotions[].createdAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `promotions[].receipt.requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `promotions[].receipt.payloadHash`: pattern: "^[a-f0-9]{64}$"
  - `promotions[].receipt.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `promotions[].receipt.id`: Stable, portable workflow object identifier.; minLength: 1
  - `promotions[].receipt.checksum`: pattern: "^[a-f0-9]{64}$"
  - `promotions[].receipt.recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `promotions[].rejection`: minLength: 1; maxLength: 4000
  - `publications[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].fingerprint`: pattern: "^[a-f0-9]{64}$"
  - `publications[].createdAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `publications[].plan.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].plan.title`: minLength: 1; maxLength: 200
  - `publications[].plan.baseline`: minLength: 1; maxLength: 4000
  - `publications[].plan.tasks`: minItems: 1; maxItems: 100
  - `publications[].plan.tasks[].correlationId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].plan.tasks[].id`: Stable, portable workflow object identifier.; minLength: 1
  - `publications[].plan.tasks[].title`: minLength: 1; maxLength: 200
  - `publications[].plan.tasks[].outcome`: minLength: 1; maxLength: 4000
  - `publications[].plan.tasks[].outcomeKey`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].plan.tasks[].acceptance`: minItems: 1; maxItems: 50
  - `publications[].plan.tasks[].acceptance[]`: minLength: 1; maxLength: 2000
  - `publications[].plan.tasks[].acceptanceItems`: minItems: 1; maxItems: 50
  - `publications[].plan.tasks[].acceptanceItems[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].plan.tasks[].acceptanceItems[].text`: minLength: 1; maxLength: 2000
  - `publications[].plan.tasks[].verification`: minItems: 1; maxItems: 50
  - `publications[].plan.tasks[].verification[]`: minLength: 1; maxLength: 4000
  - `publications[].plan.tasks[].body`: maxLength: 100000
  - `publications[].plan.tasks[].owner`: minLength: 1; maxLength: 200
  - `publications[].plan.tasks[].dependencies`: maxItems: 100
  - `publications[].plan.tasks[].dependencies[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].plan.tasks[].externalDependencies`: maxItems: 100
  - `publications[].plan.tasks[].externalDependencies[]`: Stable, portable workflow object identifier.; minLength: 1
  - `publications[].plan.tasks[].intentRefs`: maxItems: 100
  - `publications[].plan.tasks[].intentRefs[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].plan.tasks[].intentRefs[].target.id`: Stable, portable workflow object identifier.; minLength: 1
  - `publications[].plan.tasks[].intentRefs[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
  - `publications[].plan.tasks[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
  - `publications[].plan.tasks[].revisionNote`: minLength: 1; maxLength: 2000
  - `publications[].plan.requiredCriteria`: maxItems: 200
  - `publications[].plan.requiredCriteria[].id`: Stable, portable workflow object identifier.; minLength: 1
  - `publications[].order`: maxItems: 100
  - `publications[].order[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].receipts`: maxItems: 100
  - `publications[].receipts[].stepId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].receipts[].receipt.requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `publications[].receipts[].receipt.payloadHash`: pattern: "^[a-f0-9]{64}$"
  - `publications[].receipts[].receipt.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `publications[].receipts[].receipt.id`: Stable, portable workflow object identifier.; minLength: 1
  - `publications[].receipts[].receipt.checksum`: pattern: "^[a-f0-9]{64}$"
  - `publications[].receipts[].receipt.recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `changeProposals[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `changeProposals[].rationale`: minLength: 1; maxLength: 4000
  - `changeProposals[].createdAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `changeProposals[].changes`: minItems: 1; maxItems: 100
  - `changeProposals[].changes[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `changeProposals[].changes[].id`: Stable, portable workflow object identifier.; minLength: 1
  - `changeProposals[].changes[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
  - `changeProposals[].changes[].body`: maxLength: 200000
  - `changeProposals[].impact.observedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `changeProposals[].impact.roots`: maxItems: 100
  - `changeProposals[].impact.roots[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `changeProposals[].impact.roots[].id`: Stable, portable workflow object identifier.; minLength: 1
  - `changeProposals[].impact.roots[].checksum`: pattern: "^[a-f0-9]{64}$"
  - `changeProposals[].impact.roots[].path`: minLength: 1; maxLength: 2000
  - `changeProposals[].impact.affected`: maxItems: 500
  - `changeProposals[].impact.affected[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `changeProposals[].impact.affected[].id`: Stable, portable workflow object identifier.; minLength: 1
  - `changeProposals[].impact.affected[].checksum`: pattern: "^[a-f0-9]{64}$"
  - `changeProposals[].impact.affected[].path`: minLength: 1; maxLength: 2000
  - `changeProposals[].impact.affected[].reasons`: minItems: 1; maxItems: 100
  - `changeProposals[].impact.affected[].reasons[]`: minLength: 1; maxLength: 4000
  - `changeProposals[].impact.findings`: maxItems: 500
  - `changeProposals[].impact.findings[].code`: minLength: 1; maxLength: 100
  - `changeProposals[].impact.findings[].message`: minLength: 1; maxLength: 4000
  - `changeProposals[].impact.findings[].repairOwner.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `changeProposals[].impact.findings[].repairOwner.id`: Stable, portable workflow object identifier.; minLength: 1
  - `changeProposals[].impact.findings[].field`: minLength: 1; maxLength: 200
  - `changeProposals[].impact.depth`: minimum: 1; maximum: 10
  - `changeProposals[].impact.maxScan`: minimum: 1; maximum: 1000
  - `changeProposals[].receipts`: maxItems: 100
  - `changeProposals[].receipts[].requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `changeProposals[].receipts[].payloadHash`: pattern: "^[a-f0-9]{64}$"
  - `changeProposals[].receipts[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `changeProposals[].receipts[].id`: Stable, portable workflow object identifier.; minLength: 1
  - `changeProposals[].receipts[].checksum`: pattern: "^[a-f0-9]{64}$"
  - `changeProposals[].receipts[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `changeProposals[].reviews[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `changeProposals[].reviews[].candidateId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `changeProposals[].reviews[].target.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
  - `changeProposals[].reviews[].target.id`: Stable, portable workflow object identifier.; minLength: 1
  - `changeProposals[].reviews[].sourceChecksum`: pattern: "^[a-f0-9]{64}$"
  - `changeProposals[].reviews[].note`: minLength: 1; maxLength: 4000
  - `changeProposals[].reviews[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `changeProposals[].rejection`: minLength: 1; maxLength: 4000
  - `outcome`: minLength: 1; maxLength: 4000
  - `acceptance`: maxItems: 50
  - `acceptance[]`: minLength: 1; maxLength: 2000
  - `owner`: minLength: 1; maxLength: 200
  - `nextAction`: minLength: 1; maxLength: 4000
  - `blockers`: maxItems: 50
  - `blockers[]`: minLength: 1; maxLength: 2000
  - `verification.note`: minLength: 1; maxLength: 2000
  - `verification.evidence`: minLength: 1; maxLength: 4000
  - `verification.testResult`: minLength: 1; maxLength: 2000
  - `verification.recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `checkpoints[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
  - `checkpoints[].note`: minLength: 1; maxLength: 2000
  - `checkpoints[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `checkpoints[].verification.note`: minLength: 1; maxLength: 2000
  - `checkpoints[].verification.evidence`: minLength: 1; maxLength: 4000
  - `checkpoints[].verification.testResult`: minLength: 1; maxLength: 2000
  - `checkpoints[].verification.recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `checkpoints[].evidence`: minLength: 1; maxLength: 4000
  - `checkpoints[].testResult`: minLength: 1; maxLength: 2000
  - `relations.parent`: Stable work-item identifier within work_item.; minLength: 1
  - `relations.dependsOn`: maxItems: 100
  - `relations.dependsOn[]`: Stable work-item identifier within work_item.; minLength: 1
  - `claim.token`: minLength: 1; maxLength: 200
  - `claim.owner`: minLength: 1; maxLength: 200
  - `claim.fence`: minimum: 1; maximum: 9007199254740991
  - `claim.expiresAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `claimFence`: minimum: 0; maximum: 9007199254740991
  - `display.note`: minLength: 1; maxLength: 2000
  - `display.owner`: minLength: 1; maxLength: 200
  - `display.target`: minLength: 1; maxLength: 200
  - `display.dependency`: minLength: 1; maxLength: 2000
  - `display.eta`: minLength: 1; maxLength: 200

## Per-type CRUD tools

All five tools for each type use the [shared CRUD arguments](object-framework.md#shared-crud-arguments).

- `work_item_create`, `work_item_get`, `work_item_update`, `work_item_delete`, `work_item_list`

## Tools

### `progress_plan`

Plan resumable work from a title and intended outcome. Prefer an optional descriptive slug name for the stable id and filename; otherwise an id is generated. Optional requestId makes creation retry-safe with a durable receipt; reusing it for different content fails. Acceptance, explicit owner and parent/dependencies are optional. Server owns time and planned status. No mandatory project hierarchy, inferred verification, test execution or durable-memory promotion. Returns a compact objective, checksum and optional receipt.

```text
progress_plan({
  requestId?: string
  name?: string
  title: string
  outcome: string
  acceptance?: Array<string>
  owner?: string
  nextAction?: string
  parentId?: string
  dependencies?: Array<string>
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `name`: Descriptive slug for the stable id and filename, for example source-evidence. Letters, digits and single hyphens only; lowercased on creation.
- `title`: minLength: 1; maxLength: 200
- `outcome`: minLength: 1; maxLength: 4000
- `acceptance`: maxItems: 50
- `acceptance[]`: minLength: 1; maxLength: 2000
- `owner`: minLength: 1; maxLength: 200
- `nextAction`: minLength: 1; maxLength: 4000
- `parentId`: Stable work-item identifier within work_item.; minLength: 1
- `dependencies`: maxItems: 100
- `dependencies[]`: Stable work-item identifier within work_item.; minLength: 1

### `progress_update`

Update one work item with its latest expectedChecksum. Optional requestId makes the change retry-safe with a durable receipt and always enforces the checksum; legacy calls retain the configured checksum policy. Supply claimToken for claimed work. Optional title/outcome/acceptance/body revisions require a checkpoint.note explaining the change. Title does not rename id/name; outcome does not change description. acceptance:[] and body:'' explicitly clear content; items already using stable acceptance IDs require progress_acceptance_set. Preserve omitted fields and verification. Append one bounded checkpoint without truncating history; optional checkpoint.id is stable. Blocked requires blockers and nextAction. Empty blockers/dependencies clear those fields; parentId:null unparents. Passed legacy verification requires supplied evidence and does not establish acceptance or current criterion-scoped support. Known dependency/parent cycles fail; missing/partial references remain unknown. No target updates or test execution. Body is omitted from the compact response; use work_item_get for full content.

```text
progress_update({
  requestId?: string
  claimToken?: string
  id: string
  expectedChecksum: string
  title?: string
  outcome?: string
  acceptance?: Array<string>
  body?: string
  status?: "planned" | "active" | "paused" | "blocked" | "completed" | "cancelled"
  nextAction?: string
  blockers?: Array<string>
  owner?: string
  parentId?: string | null
  dependencies?: Array<string>
  checkpoint?: { id?: string, note: string, evidence?: string, testResult?: string }
  verification?: { state: "pending" | "not-run" | "passed" | "failed", note?: string, evidence?: string, testResult?: string }
})
```

- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Stable work-item identifier within work_item.; minLength: 1
- `expectedChecksum`: minLength: 1
- `title`: minLength: 1; maxLength: 200
- `outcome`: minLength: 1; maxLength: 4000
- `acceptance`: maxItems: 50
- `acceptance[]`: minLength: 1; maxLength: 2000
- `nextAction`: minLength: 1; maxLength: 4000
- `blockers`: maxItems: 50
- `blockers[]`: minLength: 1; maxLength: 2000
- `owner`: minLength: 1; maxLength: 200
- `parentId`: Stable work-item identifier within work_item.; minLength: 1
- `dependencies`: maxItems: 100
- `dependencies[]`: Stable work-item identifier within work_item.; minLength: 1
- `checkpoint.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `checkpoint.note`: minLength: 1; maxLength: 2000
- `checkpoint.evidence`: minLength: 1; maxLength: 4000
- `checkpoint.testResult`: minLength: 1; maxLength: 2000
- `verification.note`: minLength: 1; maxLength: 2000
- `verification.evidence`: minLength: 1; maxLength: 4000
- `verification.testResult`: minLength: 1; maxLength: 2000

### `progress_resume`

Read one work item by id without activating it. Return the full objective/acceptance, latest five checkpoints and total count, blockers, nextAction, verification gaps and source-backed dependency readiness. Completed with pending verification remains explicitly unverified. Missing/partial targets and graph cycles are findings, never completion. Graph inspection is bounded to 200 sources. No writes, models, repairs, or memory promotion.

```text
progress_resume({
  id: string
})
```

- `id`: Stable work-item identifier within work_item.; minLength: 1

### `progress_review`

Discover work from one source page (20 default, 100 max). Defaults to planned/active/paused/blocked, excluding retired; optional exact status/owner filters. Filters apply after selecting candidates, with no refill. source.total/continuation count sources, matchedCount counts returned matches, and hasMore reports another candidate page. Native hosts return continuation.cursor to reuse a bounded source observation without rescanning; repeat the same status/owner filters and omit offset/limit or preserve them. Omit cursor for fresh sources. Observation time/expiry and nonExhaustiveReasons distinguish a later/final page from whole-collection coverage. Empty filtered pages do not prove absence. No writes, models, activation, or implicit verification.

```text
progress_review({
  status?: "planned" | "active" | "paused" | "blocked" | "completed" | "cancelled"
  owner?: string
  limit?: integer
  offset?: integer
  cursor?: string
})
```

- `owner`: minLength: 1; maxLength: 200
- `limit`: minimum: 1; maximum: 100
- `offset`: minimum: 0; maximum: 9007199254740991
- `cursor`: minLength: 1; maxLength: 160
