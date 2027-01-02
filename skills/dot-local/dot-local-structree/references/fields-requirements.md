# Projects, goals, requirements, features, scenarios and criteria

Use the [shared fields and input rules](fields.md) for every type. Confirm the advertised schema before writing.

## project

**Ask:** Which durable initiative owns the intent and sets its scope? Choose the boundary grouping other records, not a desired outcome (goal) or a work package. Describe its purpose, boundaries and who can confirm changes.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `project` | 0..1 | Parent initiative, not a peer or collaborator. |

Optional **`viewLinks`** nominates saved views, not ownership or validation. Use up to 100 entries `{ id, modelId, viewId, label? }`. The stable portable `id` must be unique within the list. `modelId` and ordinary `viewId` start with an ASCII letter, followed by letters, digits, underscore, dot, colon or hyphen (at most 96 characters total). `viewId` can instead be `@all`. Optional `label` is nonblank, at most 200 characters. Use registered identities, not paths or labels.

## project_goal

**Ask:** What outcome should improve even if the implementation changes? Choose the desired outcome, not the capability delivering it (feature). State beneficiaries and how to measure success.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `project` | `project` | 1 | Owner of the outcome. |
| `partOf` | `project_goal` | 0..1 | Parent outcome this goal decomposes. |

## prr

**Ask:** What bounded requirement set needs explicit agreement and downstream traceability? Choose obligations, constraints and exclusions, not a goal, feature description, or architecture choice. In the body, give problem, stakeholders, success measures, stable requirement IDs, exclusions, assumptions, questions and rationale. Preserve requirement strength and exceptions.

Required **`requirements`**: nonblank `scope` (bounded outcome, capability or release, at most 2,000 characters) and `status` (`proposed`, `accepted`, `rejected`, `superseded`, `withdrawn`). Optional `acceptedAt` and `source` are **both required when accepted**. Cite actual agreement, not delivery, verification or release. Preserve its provenance when superseding or withdrawing an accepted record (guidance, not a shape rule). Multiple PRRs can share a project or scope.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `project` | `project` | 1 | Owner of the requirement set. |
| `partOf` | `prr` | 0..1 | Broader requirement set. |
| `dependsOn` | `prr` | 0..* | Prerequisite requirement sets. |
| `supersedes` | `prr` | optional 0..* | Prior requirements records replaced by this one, not dependencies; does not change their status. |
| `commitment.goals` | `project_goal` | 0..* if block present | Outcomes supported. The `commitment` block may be omitted but must contain `goals` if supplied. |

## feature

**Ask:** What usable capability must be delivered to support the outcome? Choose the capability, not one situation (scenario) or an agreed requirement set (PRR). State who benefits, what they can do and the capability boundary.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `project` | `project` | 1 | Owner of the capability. |
| `commitment.goals` | `project_goal` | 0..* | Outcomes advanced. The `commitment` block is required. |
| `commitment.requirements` | `prr` | optional 0..* | Requirements this helps satisfy. |

## scenario

**Ask:** Given this actor, situation and trigger, what behavior should occur? Choose the contextual behavior, not the broader capability, a pass condition or a test procedure. Describe preconditions, trigger and observable outcomes, including material alternate paths.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `project` | `project` | 1 | Owner of the behavior. |
| `partOf` | `scenario` | 0..1 | Broader scenario this one refines. |
| `dependsOn` | `scenario` | 0..* | Prerequisite scenarios, not alternatives. |
| `commitment.features` | `feature` | 0..* | Features expressed by the behavior. The `commitment` block is required. |
| `commitment.requirements` | `prr` | optional 0..* | Requirements the behavior makes concrete. |

## scenario_acceptance_criteria

**Ask:** What observable condition decides whether this scenario is acceptable? Choose the expected result or threshold, not the procedure that checks it or a test result. Give inputs, measurable outcomes, thresholds and allowed exceptions where relevant.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `scenario` | `scenario` | 1 | Scenario whose acceptability is defined. |
| `dependsOn` | `scenario_acceptance_criteria` | 0..* | Prerequisite criteria. |
| `requirements` | `prr` | optional 0..* | Requirements assessed, not proof they pass. |
