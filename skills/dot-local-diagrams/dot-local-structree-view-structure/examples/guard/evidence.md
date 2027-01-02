# Architecture, verification and experiments

[Guard snapshot and scope](index.md) · [Structure skill](../../SKILL.md) · [Requirement key](overview.md#requirement-key) · [Scenario branches](scenarios.md)

These sections are siblings under `structree`. Counts are node / edge occurrences. The rows describe **saved membership**, not every possible relation in the model. Do not infer missing implementation or failed tests from an omitted node.

## 05 Architecture

| View ID | Parent | View type | Nodes / edges | Read the tables below as… |
| --- | --- | --- | ---: | --- |
| `architecture` | `structree` | `structree:contracts-interfaces` | 21 / 14 | All seven entity → interface → contract chains. |
| `architecture-domain-entities` | `architecture` | `structree:contracts-interfaces` | 14 / 7 | The first two columns only. |
| `architecture-contracts-interfaces` | `architecture` | `structree:contracts-interfaces` | 14 / 7 | The last two columns only. |
| `architecture-decisions` | `architecture` | `structree:decisions-evidence` | 16 / 8 | The eight ADR → requirement pairs in the decision table. |

### Domain and contract chains

Read each row left to right. The source slots are `entity.usedIn` and `interface.usedBy`. The view does not draw a direct entity-to-contract edge.

| Domain entity | Interface | Contract |
| --- | --- | --- |
| `action` | `action-interceptor` | `action-interception` |
| `approval-request` | `approval-gateway` | `user-approval` |
| `decision` | `decision-enforcer` | `decision-enforcement` |
| `formal-rule` | `rule-extractor` | `rule-extraction` |
| `model` | `model-provider` | `model-execution` |
| `policy` | `policy-evaluator` | `policy-evaluation` |
| `rule-source` | `rule-loader` | `rule-loading` |

### Decisions shown

| ADR | Decision subject | Requirement shown |
| --- | --- | --- |
| `adr-01` | Formal rule representation | `req-01` |
| `adr-02` | JEV-like policy evaluation engine | `req-04` |
| `adr-03` | Rule specificity algorithm | `req-05` |
| `adr-04` | Rule caching and invalidation | `req-02` |
| `adr-05` | Model provider abstraction | `req-10` |
| `adr-06` | Local versus remote inference | `req-11` |
| `adr-07` | OpenCode event interception and enforcement | `req-09` |
| `adr-08` | Policy failure handling | `req-07` |

The model also contains `adr-09`, `adr-10`, `adr-11` and `adr-12`, absent from these saved views. The eight drawn commitments are not an exhaustive decision trace.

## 06 Verification

| View ID | Parent | View type | Nodes / edges | What it shows |
| --- | --- | --- | ---: | --- |
| `verification` | `structree` | `structree:scenario-verification` | 5 / 4 | One worked extraction trace, not a test dashboard. |
| `verification-requirements-coverage` | `verification` | `structree:requirements-coverage` | 36 / 24 | One criterion and scenario per requirement, listed below. |
| `verification-scenario-acceptance` | `verification` | `structree:scenario-verification` | 71 / 52 | All 52 criteria → their 19 scenarios. Use the [scenario pairs](scenarios.md) for the exact grouping. No tests or requirements in this view. |
| `verification-test-coverage` | `verification` | `structree:scenario-verification` | 52 / 45 | Seven unit tests, seven scenario tests, 19 acceptance tests and 19 selected criteria. |

**Worked trace:** `st-rule-extractor` → `at-extract-scoped-write-restriction` → `ac-extracted-ask-exact-write`. The criterion points separately to `extract-scoped-write-restriction` and `req-01`. The parent contains no unit-test node.

### Requirements coverage

The center criterion points to **both** outer columns. These are 12 selected criterion-to-requirement links out of 78 in the observed model. Do not replace them with the scenario-to-requirement links used in the acceptance children.

| Requirement | Criterion | Scenario |
| --- | --- | --- |
| `req-01` | `ac-extracted-ask-exact-write` | `extract-scoped-write-restriction` |
| `req-02` | `ac-build-exception-policy-composition` | `run-approved-build-exception` |
| `req-03` | `ac-guide-prohibition-extracts-scoped-deny` | `block-protected-guide-change` |
| `req-04` | `ac-build-tool-allow` | `decide-script-and-tool-calls` |
| `req-05` | `ac-approval-ask` | `approve-pending-script` |
| `req-06` | `ac-specific-config-allow` | `prefer-specific-rule` |
| `req-07` | `ac-equal-specificity-ask` | `ask-on-unresolved-conflict` |
| `req-08` | `ac-unreadable-policy-warning` | `warn-on-unreadable-policy` |
| `req-09` | `ac-host-denial-after-guard-approval` | `respect-host-denial` |
| `req-10` | `ac-onnx-model-check` | `check-and-query-onnx` |
| `req-11` | `ac-openai-model-check` | `check-and-query-openai` |
| `req-12` | `ac-plugin-decision-request-binding` | `evaluate-request-before-execution` |

### Test coverage

Follow `unit_test` → `scenario_test` → `acceptance_test` → `scenario_acceptance_criteria`. The first two links use `relatesTo`; the last uses `commitsTo`. Repeated table entries refer to one occurrence in this view. For all criteria of a particular test, open its scenario's acceptance child.

| Unit test | Scenario test | Acceptance test | Selected criterion |
| --- | --- | --- | --- |
| `ut-action` | `st-action-interceptor` | `at-block-protected-guide-change` | `ac-denied-guide-stays-unchanged` |
| `ut-action` | `st-action-interceptor` | `at-evaluate-request-before-execution` | `ac-plugin-decision-request-binding` |
| `ut-approval-request` | `st-approval-gateway` | `at-approve-pending-script` | `ac-approval-ask` |
| `ut-approval-request` | `st-approval-gateway` | `at-respect-host-denial` | `ac-host-denial-after-guard-approval` |
| `ut-approval-request` | `st-approval-gateway` | `at-warn-on-unreadable-policy` | `ac-unreadable-policy-warning` |
| `ut-decision` | `st-decision-enforcer` | `at-refuse-pending-script` | `ac-refusal-ask` |
| `ut-decision` | `st-decision-enforcer` | `at-run-approved-build-exception` | `ac-build-exception-host-permitted-run` |
| `ut-model` | `st-model-provider` | `at-check-and-query-model` | `ac-typescript-model-check` |
| `ut-model` | `st-model-provider` | `at-check-and-query-onnx` | `ac-onnx-model-check` |
| `ut-model` | `st-model-provider` | `at-check-and-query-openai` | `ac-openai-model-check` |
| `ut-policy` | `st-policy-evaluator` | `at-ask-on-unresolved-conflict` | `ac-equal-specificity-ask` |
| `ut-policy` | `st-policy-evaluator` | `at-ask-when-no-rule-matches` | `ac-no-match-ask` |
| `ut-policy` | `st-policy-evaluator` | `at-decide-reads-and-writes` | `ac-guide-read-allow` |
| `ut-policy` | `st-policy-evaluator` | `at-decide-script-and-tool-calls` | `ac-build-tool-allow` |
| `ut-policy` | `st-policy-evaluator` | `at-prefer-specific-rule` | `ac-specific-config-allow` |
| `ut-formal-rule` | `st-rule-extractor` | `at-extract-scoped-write-restriction` | `ac-extracted-ask-exact-write` |
| `ut-formal-rule` | `st-rule-extractor` | `at-warn-on-unusable-extraction` | `ac-unusable-extraction-action-pending` |
| `ut-rule-source` | `st-rule-loader` | `at-load-rules-for-current-project` | `ac-project-a-policy-sources` |
| `ut-rule-source` | `st-rule-loader` | `at-reload-edited-markdown-rule` | `ac-reload-activates-edit` |

## 07 Experiments

`experiments` is a direct child of `structree`, type `structree:experiment-evidence`. **6 nodes / 5 edges**. Each experiment below points to `natural-language-restrictions`. This section has no saved children.

| Experiment | Question area |
| --- | --- |
| `exp-01` | Formal extraction fidelity |
| `exp-02` | JEV-like specificity and decision behavior |
| `exp-03` | Reload and cache isolation |
| `exp-04` | Independent ONNX and OpenAI check/query tradeoffs |
| `exp-05` | Pre-start interception and failure behavior |

`exp-06`, `exp-07` and the runs `exp-01-decoder-v1`, `exp-06-blind-v1` and `exp-07-paired-v1` exist in the model but not in the saved tree. For an outcome, read the experiment run and its criterion results. Do not present a planned experiment as executed evidence or add a run view without authorization.
