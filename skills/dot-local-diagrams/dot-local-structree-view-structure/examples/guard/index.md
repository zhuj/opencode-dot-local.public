# Guard: a worked Structree hierarchy

This is an example, not a default tree. [Return to generic guidance](../../SKILL.md).

## Snapshot boundary

The references describe `storage-cff99b8c545c8f56`, `universal@1.0.0`, revision `41`, checksum `1254abcc2e2494f7f8acf3318f6394c723315787dd668e19841eeb2fbbf9bd7c`. Recheck both revision and checksum before relying on this inventory. Prefer a later live observation and identify differences explicitly.

The Structree subtree has **75 views**, 725 node occurrences and 599 edge occurrences, representing 243 distinct entities and 417 distinct relationships. The separate empty `test` view (`view-898a8fee-be3`) accounts for the 76th saved view. Virtual `@all` is not part of the tree. The model contains 252 entities and 834 relationships, so this tree is deliberately not a complete graph dump.

## Choose the level

| Level | Purpose | Guard example | Saved views |
| --- | --- | --- | ---: |
| L0 | Orient the reader: project, goal and features | `structree` | 1 |
| L1 | Answer one of seven project questions | `features` | 7 |
| L2 | Focus on one goal, topic, feature, scenario or evidence chain | `scenarios-runtime-policy-decisions` | 39 |
| L3 | Trace one feature to requirements or one scenario to acceptance | `feature-requirements-runtime-policy-decisions` | 28 |

## Reuse this tree

Read only the relevant reference below for the **exact saved IDs, parents, members and links**. In this outline, `F` means a feature ID and `S` a scenario ID. These are naming patterns, not literal IDs or a mandate to create missing views.

```text
structree                                      project, goal, features
├─ 01 project-overview                         project, goal, requirements
│  └─ goals                                    requirements and features supporting the goal
├─ 02 requirements                             requirement index
│  └─ requirements-{topic}                ×4   selected feature-to-requirement links
├─ 03 features                                 features and their goal
│  └─ scenarios-{F}                       ×9   one feature and its scenarios
│     └─ feature-requirements-{F}          ×9   same feature, requirements and goal
├─ 04 scenarios                                scenario index
│  └─ scenario-detail-{S}                ×19   scenario and the behavior that realizes it
│     └─ scenario-acceptance-{S}         ×19   requirements, scenario, criteria and test definition
├─ 05 architecture                             domain entities, interfaces and contracts
│  ├─ architecture-domain-entities             entities and interfaces
│  ├─ architecture-contracts-interfaces        interfaces and contracts
│  └─ architecture-decisions                   selected ADRs and requirements
├─ 06 verification                             one worked trace from test to requirement
│  ├─ verification-requirements-coverage       requirement, criterion and scenario triples
│  ├─ verification-scenario-acceptance         all scenarios and their criteria
│  └─ verification-test-coverage               unit, scenario and acceptance tests; selected criteria
└─ 07 experiments                              selected experiments and goal; no saved children
```

| If the reader asks… | Open |
| --- | --- |
| What is the project for? Which feature illustrates this requirement? | [Root, 01 Project overview and 02 Requirements](overview.md) |
| Which scenarios use this feature? What requirements does it address? | [03 Features: nine pairs of subviews](features.md) |
| What starts and ends this scenario? What would verify it? | [04 Scenarios: nineteen behavior and acceptance pairs](scenarios.md) |
| What interfaces, decisions, test traces or experiments are shown? | [05 Architecture, 06 Verification and 07 Experiments](evidence.md) |

## Follow a trace, not just the folder names

For “Why is this particular build allowed?”, start in `features` and open `scenarios-runtime-policy-decisions`. The build scenario is a **node** there. Its behavior view lives under `scenarios`, not under that feature. Follow the same scenario ID to `scenario-detail-run-approved-build-exception`, then its child `scenario-acceptance-run-approved-build-exception`. That child shows four requirements, three criteria and one acceptance-test definition alongside the scenario. It does not show a test result.

For “Which requirements does runtime policy address?”, stay in the feature branch and open `feature-requirements-runtime-policy-decisions`. The feature and scenario traces answer different questions; do not make one a copy of the other.
