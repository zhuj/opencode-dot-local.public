# Structree project intent

[Subsystem index](../subsystem-reference.md) · **68 MCP tools**. Project intent, design and test-definition records.

## Objects

### `project`

Projects and their optional parent projects. Directory: `projects/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ partOf: string | null }`. Project relationships, including an optional parent project.
  - `relations.partOf`: Optional parent project identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `project_goal`

Goals owned by projects. Directory: `project-goals/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ project: string, partOf: string | null }`. Project goal relationships, including its project and optional parent goal.
  - `relations.project`: Required owning project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.partOf`: Optional parent project goal identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Project goal identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `prr`

Project-owned requirements records with scope, agreement provenance, and downstream traceability. Acceptance is distinct from delivery or verification. Directory: `prrs/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `requirements` (required): `{ scope: string, status: "proposed" | "accepted" | "rejected" | "superseded" | "withdrawn", acceptedAt?: string, source?: { root: "project", path: string, locator?: string } }`. Scope, approval, and requirements lifecycle details.
- `relations` (required): `{ project: string, partOf: string | null, dependsOn: Array<string>, supersedes?: Array<string>, commitment?: { goals: Array<string> } }`. Project ownership, requirement hierarchy, dependencies, prior records, and goal commitments. Relation targets are not validated by the shape schema.
  - `requirements.scope`: The bounded project outcome, capability, or release covered by this record. Several records may belong to one project; scope does not imply uniqueness.; minLength: 1; maxLength: 2000; pattern: "\\S"
  - `requirements.status`: Agreement state of this requirements record. Acceptance does not establish implementation, verification, release, or achievement of its outcomes.
  - `requirements.acceptedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.
  - `requirements.source`: Project-relative source of requirements acceptance, required when accepted. A citation is not dereferenced or independently authenticated by schema validation.
  - `requirements.source.path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
  - `relations.project`: Project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.partOf`: Optional parent project requirements record identifier.
  - `relations.partOf`: Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Project requirements records this record depends on.
  - `relations.dependsOn[]`: Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.supersedes`: Prior project requirements records replaced by this record. These historical links do not imply dependency or automatic status changes.
  - `relations.supersedes[]`: Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitment`: Optional commitments to existing project goals.
  - `relations.commitment.goals`: Project goals these requirements support.
  - `relations.commitment.goals[]`: Project goal identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `feature`

Project features and their commitments to goals. Directory: `features/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ project: string, commitment: { goals: Array<string>, requirements?: Array<string> } }`. Feature relationships, including its project and goal commitments.
  - `relations.project`: Required owning project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitment`: Feature commitments to project goals.
  - `relations.commitment.goals`: Project goal identifiers this feature commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitment.goals[]`: Project goal identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitment.requirements`: Project requirements records this feature helps satisfy.
  - `relations.commitment.requirements[]`: Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `scenario`

Project scenarios and their feature commitments. Directory: `scenarios/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ project: string, partOf: string | null, dependsOn: Array<string>, commitment: { features: Array<string>, requirements?: Array<string> } }`. Scenario ownership, hierarchy, dependencies, and feature commitments.
  - `relations.project`: Required owning project identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.partOf`: Optional parent scenario identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Scenario identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Scenario identifiers this scenario depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Scenario identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitment`: Scenario commitments to features.
  - `relations.commitment.features`: Feature identifiers this scenario commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitment.features[]`: Feature identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitment.requirements`: Project requirements records this scenario refines into behavior.
  - `relations.commitment.requirements[]`: Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `scenario_acceptance_criteria`

Acceptance criteria owned by scenarios. Directory: `scenario-acceptance-criteria/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ scenario: string, dependsOn: Array<string>, requirements?: Array<string> }`. Acceptance criteria relationships, including their scenario and dependencies.
  - `relations.scenario`: Required owning scenario identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Scenario acceptance criteria identifiers these criteria depend on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Scenario acceptance criteria identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.requirements`: Project requirements records assessed by these criteria. A link declares traceability, not passing verification.
  - `relations.requirements[]`: Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `adr`

Architecture decision records and their scenario commitments. Directory: `adrs/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `decision` (optional): `{ status: "proposed" | "accepted" | "rejected" | "superseded" | "withdrawn", decidedAt?: string, source?: { root: "project", path: string, locator?: string } }`. Authored decision details and agreement state.
- `relations` (required): `{ commitment: { scenarios: Array<string>, requirements?: Array<string> }, partOf: string | null, dependsOn: Array<string> }`. Architecture decision hierarchy, dependencies, and scenario commitments.
  - `decision.decidedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
  - `decision.source.path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
  - `relations.commitment`: Architecture decision commitments to scenarios.
  - `relations.commitment.scenarios`: Scenario identifiers this architecture decision commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitment.scenarios[]`: Scenario identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitment.requirements`: Project requirements records this architecture decision supports.
  - `relations.commitment.requirements[]`: Project requirements record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.partOf`: Optional parent architecture decision record identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Architecture decision record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Architecture decision record identifiers this decision depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Architecture decision record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `contract`

Contracts and their architecture decision commitments. Directory: `contracts/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ partOf: string | null, dependsOn: Array<string>, commitsTo: Array<string> }`. Contract hierarchy, dependencies, and architecture decision commitments.
  - `relations.partOf`: Optional parent contract identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Contract identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Contract identifiers this contract depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Contract identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitsTo`: Architecture decision record identifiers this contract commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitsTo[]`: Architecture decision record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `interface`

Interfaces used by contracts. Directory: `interfaces/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ partOf: string | null, dependsOn: Array<string>, usedBy: Array<string>, commitsTo: Array<string> }`. Interface hierarchy, dependencies, contract usage, and architecture decision commitments.
  - `relations.partOf`: Optional parent interface identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Interface identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Interface identifiers this interface depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Interface identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.usedBy`: Contract identifiers that use this interface. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.usedBy[]`: Contract identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitsTo`: Architecture decision record identifiers this interface commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitsTo[]`: Architecture decision record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `entity`

Entities used by contracts and interfaces. Directory: `entities/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ partOf: string | null, dependsOn: Array<string>, usedBy: Array<string>, usedIn: Array<string>, commitsTo: Array<string> }`. Entity hierarchy, dependencies, contract and interface usage, and architecture decision commitments.
  - `relations.partOf`: Optional parent entity identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Entity identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Entity identifiers this entity depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Entity identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.usedBy`: Contract identifiers that use this entity. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.usedBy[]`: Contract identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.usedIn`: Interface identifiers in which this entity is used. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.usedIn[]`: Interface identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitsTo`: Architecture decision record identifiers this entity commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitsTo[]`: Architecture decision record identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `unit_test`

Unit tests and their entity commitments. Directory: `unit-tests/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ partOf: string | null, dependsOn: Array<string>, relatesTo: Array<string>, commitsTo: Array<string> }`. Unit test hierarchy, dependencies, related scenario tests, and entity commitments.
  - `relations.partOf`: Optional parent unit test identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Unit test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Unit test identifiers this test depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Unit test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.relatesTo`: Related scenario test identifiers. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.relatesTo[]`: Scenario test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitsTo`: Entity identifiers this unit test commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitsTo[]`: Entity identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `scenario_test`

Scenario tests and their interface commitments. Directory: `scenario-tests/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ partOf: string | null, dependsOn: Array<string>, relatesTo: Array<string>, commitsTo: Array<string> }`. Scenario test hierarchy, dependencies, related acceptance tests, and interface commitments.
  - `relations.partOf`: Optional parent scenario test identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Scenario test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Scenario test identifiers this test depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Scenario test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.relatesTo`: Related acceptance test identifiers. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.relatesTo[]`: Acceptance test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitsTo`: Interface identifiers this scenario test commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitsTo[]`: Interface identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

### `acceptance_test`

Acceptance tests and their commitments to scenario acceptance criteria. Directory: `acceptance-tests/`. Inherits all [shared fields](object-framework.md#shared-structured-object-fields) plus:

- `id` (required): `string`. The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.
- `title` (required): `string`. Human-readable object title.
- `relations` (required): `{ partOf: string | null, dependsOn: Array<string>, commitsTo: Array<string> }`. Acceptance test hierarchy, dependencies, and scenario acceptance criteria commitments.
  - `relations.partOf`: Optional parent acceptance test identifier. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.partOf`: Acceptance test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.dependsOn`: Acceptance test identifiers this test depends on. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.dependsOn[]`: Acceptance test identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1
  - `relations.commitsTo`: Scenario acceptance criteria identifiers this acceptance test commits to. Must be a portable file name of at most 200 UTF-8 bytes.
  - `relations.commitsTo[]`: Scenario acceptance criteria identifier. Must be a portable file name of at most 200 UTF-8 bytes.; minLength: 1

## Per-type CRUD tools

All five tools for each type use the [shared CRUD arguments](object-framework.md#shared-crud-arguments).

- `project_create`, `project_get`, `project_update`, `project_delete`, `project_list`
- `project_goal_create`, `project_goal_get`, `project_goal_update`, `project_goal_delete`, `project_goal_list`
- `prr_create`, `prr_get`, `prr_update`, `prr_delete`, `prr_list`
- `feature_create`, `feature_get`, `feature_update`, `feature_delete`, `feature_list`
- `scenario_create`, `scenario_get`, `scenario_update`, `scenario_delete`, `scenario_list`
- `scenario_acceptance_criteria_create`, `scenario_acceptance_criteria_get`, `scenario_acceptance_criteria_update`, `scenario_acceptance_criteria_delete`, `scenario_acceptance_criteria_list`
- `adr_create`, `adr_get`, `adr_update`, `adr_delete`, `adr_list`
- `contract_create`, `contract_get`, `contract_update`, `contract_delete`, `contract_list`
- `interface_create`, `interface_get`, `interface_update`, `interface_delete`, `interface_list`
- `entity_create`, `entity_get`, `entity_update`, `entity_delete`, `entity_list`
- `unit_test_create`, `unit_test_get`, `unit_test_update`, `unit_test_delete`, `unit_test_list`
- `scenario_test_create`, `scenario_test_get`, `scenario_test_update`, `scenario_test_delete`, `scenario_test_list`
- `acceptance_test_create`, `acceptance_test_get`, `acceptance_test_update`, `acceptance_test_delete`, `acceptance_test_list`

## Tools

### `objects_trace`

Explain what an object is for (purpose) and which test definitions, declared test files and test-result citations link downstream (tests). Traverse fresh source headers with exact canonical relation semantics and shortest paths. Both performs two separate directional traversals; shared projects never imply sibling test coverage. Supporting test associations are explicitly labeled. Default both, depth 8, 120 nodes, 400 edges; maxima 20/250/1000 with 20000 incident-edge inspections. Completeness, missing/ambiguous/partial/retired boundaries and source provenance are explicit. This is linkage only. Does not run tests or assess citation freshness, test outcomes or acceptance. Use progress_verification for work-item evidence freshness.

```text
objects_trace({
  type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test"
  id: string
  mode?: "purpose" | "tests" | "both"
  depth?: integer
  maxNodes?: integer
  maxEdges?: integer
  includeRetired?: boolean
})
```

- `id`: The id is lowercased and must be a nonblank portable file name: no path separator, leading dot, control character or unpaired surrogate, not a reserved device name, and at most 200 UTF-8 bytes.; minLength: 1
- `depth`: minimum: 1; maximum: 20
- `maxNodes`: minimum: 1; maximum: 250
- `maxEdges`: minimum: 1; maximum: 1000

### `objects_fields_get`

Read the current source revision's checksum and only its present typed top-level object fields. Does not inspect metadata, copy legacy values, or invent defaults, statuses, freshness or execution success. Decision is exposed only for ADR definitions. Partial source objects are refused, not repaired.

```text
objects_fields_get({
  type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test" | "memory" | "work_item" | "task_queue"
  id: string
})
```

- `id`: minLength: 1

### `objects_fields_update`

Replace only explicitly supplied typed top-level fields on a complete source object. Omitted fields, every metadata value, unrelated header fields and the latest body are preserved. [] clears a list; decision:null removes an ADR decision. Decision updates are ADR-only. Supply at least one field, a source checksum and your updatedAt timestamp. No legacy metadata is copied, no citation is dereferenced, and evidence never implies test success. The source checksum is verified when writes.checksumGuard is enabled.

```text
objects_fields_update({
  type: "project" | "project_goal" | "prr" | "feature" | "scenario" | "scenario_acceptance_criteria" | "adr" | "contract" | "interface" | "entity" | "unit_test" | "scenario_test" | "acceptance_test" | "memory" | "work_item" | "task_queue"
  id: string
  expectedChecksum: string
  updatedAt: string
  fileBindings?: Array<{ root: "project", path: string, role: "implementation" | "test" | "documentation", symbol?: string }>
  evidences?: Array<{ id: string, kind: "source" | "test-result" | "owner-decision" | "documentation", source: { root: "project", path: string, locator?: string }, description: string, recordedAt?: string }>
  reviews?: Array<{ id: string, reviewedAt: string, scope: Array<string>, limitations: Array<string>, workingTree: "clean" | "dirty" | "unknown", commit?: string }>
  decision?: { status: "proposed" | "accepted" | "rejected" | "superseded" | "withdrawn", decidedAt?: string, source?: { root: "project", path: string, locator?: string } } | null
})
```

- `id`: minLength: 1
- `expectedChecksum`: Checksum of the source revision being edited. A stale revision is refused without writing.; minLength: 1
- `updatedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.
- `fileBindings[].path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `evidences[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `evidences[].source.path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
- `evidences[].recordedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `reviews[].id`: Nonblank portable identifier. Case is preserved; identifiers are unique within their evidence or review list.; pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$"
- `reviews[].reviewedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `decision`: ADR-only decision replacement. null removes the decision block; omission retains it.
- `decision.decidedAt`: RFC3339 timestamp with an explicit timezone and a valid calendar date.; format: "date-time"; pattern: "^\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])[Tt](?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:[Zz]|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$"
- `decision.source.path`: Portable project-relative path, without empty, dot or parent segments. Historical citations need not exist; no path is dereferenced by CRUD.; pattern: "^(?![A-Za-z]:)(?!\\.{1,2}(?:\\/|$))(?!.*\\/\\.{1,2}(?:\\/|$))[^/\\\\\\p{Cc}]+(?:\\/[^/\\\\\\p{Cc}]+)*$"
