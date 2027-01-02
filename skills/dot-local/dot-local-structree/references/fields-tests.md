# Unit, scenario and acceptance test definitions

Use the [shared fields and input rules](fields.md) for every type. Confirm the advertised schema before writing.

## unit_test

**Ask:** What test definition checks an isolated unit, invariant or edge case? Choose isolated behavior over a scenario test's interaction. Document minimal setup, stimulus and assertions; bind code separately from results.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `unit_test` | 0..1 | Parent unit-test definition if composed. |
| `dependsOn` | `unit_test` | 0..* | Prerequisite unit-test definitions. |
| `relatesTo` | `scenario_test` | 0..* | Broader tests this one supports, not direct coverage. |
| `commitsTo` | `entity` | 0..* | Entities whose behavior or invariants are under test. |

## scenario_test

**Ask:** What test definition exercises a sequence or an interaction at an interface? Choose the interaction test, not the behavior record (scenario), an isolated unit, or a direct acceptance check. Give initial state, operations, observable outputs and failure paths under test.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `scenario_test` | 0..1 | Parent scenario-test definition. |
| `dependsOn` | `scenario_test` | 0..* | Prerequisite scenario-test definitions. |
| `relatesTo` | `acceptance_test` | 0..* | Acceptance tests this one supports, not direct coverage. |
| `commitsTo` | `interface` | 0..* | Interfaces exercised. There is no native scenario ID slot here. |

## acceptance_test

**Ask:** What test definition directly checks whether the scenario criteria are satisfied? Choose the method and assertions, not the criteria or a test result. Give setup, steps, assertions and success/failure interpretation.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `acceptance_test` | 0..1 | Parent acceptance-test definition. |
| `dependsOn` | `acceptance_test` | 0..* | Prerequisite acceptance-test definitions. |
| `commitsTo` | `scenario_acceptance_criteria` | 0..* | Criteria directly checked. The link does not prove success. |
