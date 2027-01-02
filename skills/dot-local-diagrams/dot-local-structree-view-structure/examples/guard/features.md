# 03 Features

[Guard snapshot and scope](index.md) · [Structure skill](../../SKILL.md) · [Requirement key](overview.md#requirement-key) · [Scenario branches](scenarios.md)

## L1: `features`

Parent: `structree`. View type: `structree:feature-traceability`. **10 nodes / 9 edges**: the nine feature IDs below each point to the goal `natural-language-restrictions`. The goal is not a tenth feature.

## L2 and L3: one branch per feature

Each heading identifies the shared feature. The two rows below it name the saved views, not new entities. Counts are node / edge occurrences.

- **L2** is a `structree:scenario-verification` child of `features`: the listed scenarios each point to this feature. A scenario can occur in several feature branches. Its behavior view is under `scenarios`, not here.
- **L3** is a `structree:feature-traceability` child of the L2 view immediately above it: this feature points to each listed requirement; each requirement points to the shared goal. No scenario nodes or direct feature-to-goal shortcut appear in these child views.

The nine L2 views contain 46 scenario-to-feature links. The nine L3 views contain 26 feature-to-requirement and 26 requirement-to-goal occurrences. Do not add the totals as though every occurrence were a distinct object.

### Data access decisions: `data-access-decisions`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-data-access-decisions` | 4 / 3 | Scenarios: `decide-reads-and-writes`, `ask-when-no-rule-matches`, `block-protected-guide-change` |
| L3 `feature-requirements-data-access-decisions` | 6 / 8 | Requirements: `req-04`, `req-05`, `req-07`, `req-09`; goal: `natural-language-restrictions` |

### Dynamic Markdown rule loading: `dynamic-markdown-rule-loading`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-dynamic-markdown-rule-loading` | 9 / 8 | Scenarios: `load-rules-for-current-project`, `reload-edited-markdown-rule`, `warn-on-unreadable-policy`, `block-protected-guide-change`, `approve-pending-script`, `refuse-pending-script`, `run-approved-build-exception`, `respect-host-denial` |
| L3 `feature-requirements-dynamic-markdown-rule-loading` | 4 / 4 | Requirements: `req-02`, `req-08`; goal: `natural-language-restrictions` |

### Natural-language rule extraction: `natural-language-rule-extraction`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-natural-language-rule-extraction` | 8 / 7 | Scenarios: `extract-scoped-write-restriction`, `warn-on-unusable-extraction`, `block-protected-guide-change`, `approve-pending-script`, `refuse-pending-script`, `run-approved-build-exception`, `respect-host-denial` |
| L3 `feature-requirements-natural-language-rule-extraction` | 5 / 6 | Requirements: `req-01`, `req-03`, `req-08`; goal: `natural-language-restrictions` |

### ONNX support: `onnx-support`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-onnx-support` | 2 / 1 | Scenarios: `check-and-query-onnx` |
| L3 `feature-requirements-onnx-support` | 3 / 2 | Requirements: `req-10`; goal: `natural-language-restrictions` |

### OpenAI API provider: `openai-api-provider`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-openai-api-provider` | 2 / 1 | Scenarios: `check-and-query-openai` |
| L3 `feature-requirements-openai-api-provider` | 3 / 2 | Requirements: `req-10`; goal: `natural-language-restrictions` |

### OpenCode event plugin: `opencode-event-plugin`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-opencode-event-plugin` | 7 / 6 | Scenarios: `evaluate-request-before-execution`, `block-protected-guide-change`, `approve-pending-script`, `refuse-pending-script`, `run-approved-build-exception`, `respect-host-denial` |
| L3 `feature-requirements-opencode-event-plugin` | 5 / 6 | Requirements: `req-04`, `req-09`, `req-12`; goal: `natural-language-restrictions` |

### Runtime policy decisions: `runtime-policy-decisions`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-runtime-policy-decisions` | 11 / 10 | Scenarios: `warn-on-unreadable-policy`, `warn-on-unusable-extraction`, `ask-when-no-rule-matches`, `prefer-specific-rule`, `ask-on-unresolved-conflict`, `block-protected-guide-change`, `approve-pending-script`, `refuse-pending-script`, `run-approved-build-exception`, `respect-host-denial` |
| L3 `feature-requirements-runtime-policy-decisions` | 7 / 10 | Requirements: `req-05`, `req-06`, `req-07`, `req-08`, `req-09`; goal: `natural-language-restrictions` |

### Tool-call decisions: `tool-call-decisions`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-tool-call-decisions` | 8 / 7 | Scenarios: `decide-script-and-tool-calls`, `prefer-specific-rule`, `ask-on-unresolved-conflict`, `approve-pending-script`, `refuse-pending-script`, `run-approved-build-exception`, `respect-host-denial` |
| L3 `feature-requirements-tool-call-decisions` | 7 / 10 | Requirements: `req-04`, `req-05`, `req-06`, `req-07`, `req-09`; goal: `natural-language-restrictions` |

### TypeScript model framework: `typescript-model-framework`

| Level and view ID | Nodes / edges | Other members besides the feature |
| --- | ---: | --- |
| L2 `scenarios-typescript-model-framework` | 4 / 3 | Scenarios: `check-and-query-model`, `check-and-query-onnx`, `check-and-query-openai` |
| L3 `feature-requirements-typescript-model-framework` | 4 / 4 | Requirements: `req-10`, `req-11`; goal: `natural-language-restrictions` |
