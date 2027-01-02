# Experiments and runs

Use the [shared fields and input rules](fields.md) for every type. Confirm the advertised schema before writing.

## experiment

**Ask:** What uncertain assumption could a repeatable procedure resolve? Choose the investigation design, not an agreement, standing conformance test or an execution. State the hypothesis, what decision evidence could inform and any known limitations.

Required **`procedure`**: nonblank `setup` (initial conditions, at most 8,000 characters), ordered `protocol` (1–50 nonblank steps, at most 2,000 characters each), and `acceptanceCriteria` (1–50 `{ id, text }` pairs). Criterion IDs are lowercase portable IDs, unique within the procedure. Criterion `text` is nonblank, at most 2,000 characters; say what to observe or assess. These are local criterion IDs, not `scenario_acceptance_criteria` IDs.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `project` | `project` | 1 | Owner of the investigation. |
| `goals` | `project_goal` | optional 0..* | Outcomes motivating the investigation. |
| `features` | `feature` | optional 0..* | Capabilities under investigation. |
| `scenarios` | `scenario` | optional 0..* | Behaviors providing context. |
| `scenarioAcceptanceCriteria` | `scenario_acceptance_criteria` | optional 0..* | Related criteria, not verification of them. |

Each optional relation list allows at most 50 IDs, unique ignoring case.

## experiment_run

**Ask:** What happened during this execution? Choose a run for an actual occurrence, including inconclusive or aborted work, not for the changing experiment definition. Its verdict does not change project acceptance.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `experiment` | `experiment` | 1 | Experiment this execution belongs to. |

- **`procedure`**: Required snapshot of the setup, protocol and local criteria actually used, with the same shape and limits as `experiment.procedure`. Do not overwrite it when the experiment definition changes.
- **`runAt`, `report`**: Required execution timestamp and nonblank Markdown report (at most 32,000 characters). Put observations, measurements, deviations and limitations here. Shared `body` is not a substitute.
- **`criterionResults`**: Required 1–50 entries `{ criterionId, status, note? }`. Use `passed`, `failed`, or `not-assessed`. Optional note is nonblank, at most 2,000 characters. Supply exactly one result per snapshot criterion, without duplicate or unknown IDs.
- **`verdict`**: Required `passed`, `failed`, `inconclusive`, or `aborted`. `passed` requires all criteria to pass; `failed` requires at least one failure. Inconclusive and aborted allow unassessed criteria, but still need all result entries. Validation checks consistency, not the accuracy of observations.
