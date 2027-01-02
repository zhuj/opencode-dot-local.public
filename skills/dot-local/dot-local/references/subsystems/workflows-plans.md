# Plan preview, publication, resume and audit

[Historical inventory](workflows.md) · [Current signatures](../tool-schemas.md). Check the live schema.

### `plan_preview`

Read-only validation of a canonical accepted decomposition: stable correlations, one owner per task/outcome, task acceptance and verification contracts, source-backed references, dependency ordering and cycles. At most 100 tasks. Does not decompose the design, create records or start implementation.

```text
plan_preview({
  ownerId: string
  plan: { id: string, title: string, baseline: string, tasks: Array<{ correlationId: string, id: string, title: string, outcome: string, outcomeKey?: string, acceptance: Array<string>, acceptanceItems?: Array<{ id: string, text: string }>, verification: Array<string>, body: string, owner?: string, dependencies: Array<string>, externalDependencies: Array<string>, intentRefs?: Array<{ id: string, role: "implements" | "investigates" | "verifies" | "constrains", target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }, expectedChecksum?: string }>, expectedChecksum?: string, revisionNote?: string }>, requiredCriteria: Array<{ type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }> }
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `plan.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.title`: minLength: 1; maxLength: 200
- `plan.baseline`: minLength: 1; maxLength: 4000
- `plan.tasks`: minItems: 1; maxItems: 100
- `plan.tasks[].correlationId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].title`: minLength: 1; maxLength: 200
- `plan.tasks[].outcome`: minLength: 1; maxLength: 4000
- `plan.tasks[].outcomeKey`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptance`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptance[]`: minLength: 1; maxLength: 2000
- `plan.tasks[].acceptanceItems`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptanceItems[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptanceItems[].text`: minLength: 1; maxLength: 2000
- `plan.tasks[].verification`: minItems: 1; maxItems: 50
- `plan.tasks[].verification[]`: minLength: 1; maxLength: 4000
- `plan.tasks[].body`: maxLength: 100000
- `plan.tasks[].owner`: minLength: 1; maxLength: 200
- `plan.tasks[].dependencies`: maxItems: 100
- `plan.tasks[].dependencies[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].externalDependencies`: maxItems: 100
- `plan.tasks[].externalDependencies[]`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs`: maxItems: 100
- `plan.tasks[].intentRefs[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].intentRefs[].target.id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].revisionNote`: minLength: 1; maxLength: 2000
- `plan.requiredCriteria`: maxItems: 200
- `plan.requiredCriteria[].id`: Stable, portable workflow object identifier.; minLength: 1

### `plan_publish`

Publish a validated plan in dependency order with an authoritative work-owned recovery manifest and durable per-task receipts. New tasks remain planned and unverified; revisions preserve lifecycle and history. Parent body holds report links and an independent gate, not duplicate child status. Partial success is explicit; no multi-file transaction or rollback is claimed.

```text
plan_publish({
  ownerId: string
  plan: { id: string, title: string, baseline: string, tasks: Array<{ correlationId: string, id: string, title: string, outcome: string, outcomeKey?: string, acceptance: Array<string>, acceptanceItems?: Array<{ id: string, text: string }>, verification: Array<string>, body: string, owner?: string, dependencies: Array<string>, externalDependencies: Array<string>, intentRefs?: Array<{ id: string, role: "implements" | "investigates" | "verifies" | "constrains", target: { type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }, expectedChecksum?: string }>, expectedChecksum?: string, revisionNote?: string }>, requiredCriteria: Array<{ type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }> }
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  targetClaims?: Array<{ type: string, id: string, claimToken: string }>
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `plan.id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.title`: minLength: 1; maxLength: 200
- `plan.baseline`: minLength: 1; maxLength: 4000
- `plan.tasks`: minItems: 1; maxItems: 100
- `plan.tasks[].correlationId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].title`: minLength: 1; maxLength: 200
- `plan.tasks[].outcome`: minLength: 1; maxLength: 4000
- `plan.tasks[].outcomeKey`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptance`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptance[]`: minLength: 1; maxLength: 2000
- `plan.tasks[].acceptanceItems`: minItems: 1; maxItems: 50
- `plan.tasks[].acceptanceItems[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].acceptanceItems[].text`: minLength: 1; maxLength: 2000
- `plan.tasks[].verification`: minItems: 1; maxItems: 50
- `plan.tasks[].verification[]`: minLength: 1; maxLength: 4000
- `plan.tasks[].body`: maxLength: 100000
- `plan.tasks[].owner`: minLength: 1; maxLength: 200
- `plan.tasks[].dependencies`: maxItems: 100
- `plan.tasks[].dependencies[]`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].externalDependencies`: maxItems: 100
- `plan.tasks[].externalDependencies[]`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs`: maxItems: 100
- `plan.tasks[].intentRefs[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `plan.tasks[].intentRefs[].target.id`: Stable, portable workflow object identifier.; minLength: 1
- `plan.tasks[].intentRefs[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `plan.tasks[].revisionNote`: minLength: 1; maxLength: 2000
- `plan.requiredCriteria`: maxItems: 200
- `plan.requiredCriteria[].id`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `targetClaims`: maxItems: 100
- `targetClaims[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `targetClaims[].id`: Stable, portable workflow object identifier.; minLength: 1
- `targetClaims[].claimToken`: minLength: 1; maxLength: 200

### `plan_resume`

Resume a captured publication by reconciling stable per-step receipts and actual source revisions. Do not blindly recreate successful children or overwrite sources changed after publication. The manifest owns publication recovery only; child records own execution status.

```text
plan_resume({
  ownerId: string
  requestId: string
  expectedChecksum?: string
  claimToken?: string
  id: string
  targetClaims?: Array<{ type: string, id: string, claimToken: string }>
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `requestId`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `expectedChecksum`: pattern: "^[a-f0-9]{64}$"
- `claimToken`: minLength: 1; maxLength: 200
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `targetClaims`: maxItems: 100
- `targetClaims[].type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `targetClaims[].id`: Stable, portable workflow object identifier.; minLength: 1
- `targetClaims[].claimToken`: minLength: 1; maxLength: 200

### `plan_inspect`

Inspect a publication's saved ids, pending steps, durable receipts, subsequently changed or unresolved sources and recovery instructions without writes.

```text
plan_inspect({
  ownerId: string
  id: string
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"

### `plan_audit`

Audit a bounded source inventory for uncovered required criteria, orphan outcomes, undeclared/missing dependencies, cycles, duplicate explicit live outcome ownership and unresolved intent references. Structural findings and caller-authored candidate semantic contradictions remain separately labeled, with canonical repair owners. No inferred body relations or acceptance.

```text
plan_audit({
  ownerId: string
  id?: string
  requiredCriteria?: Array<{ type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test", id: string }>
  maxScan?: integer
  candidateContradictions?: Array<{ description: string, repairOwner: { type: string, id: string }, field?: string }>
})
```

- `ownerId`: Stable, portable workflow object identifier.; minLength: 1
- `id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; maxLength: 200; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `requiredCriteria`: maxItems: 200
- `requiredCriteria[].id`: Stable, portable workflow object identifier.; minLength: 1
- `maxScan`: minimum: 1; maximum: 1000
- `candidateContradictions`: maxItems: 100
- `candidateContradictions[].description`: minLength: 1; maxLength: 4000
- `candidateContradictions[].repairOwner.type`: pattern: "^[a-z][a-z0-9_]{0,47}$"
- `candidateContradictions[].repairOwner.id`: Stable, portable workflow object identifier.; minLength: 1
- `candidateContradictions[].field`: minLength: 1; maxLength: 200
