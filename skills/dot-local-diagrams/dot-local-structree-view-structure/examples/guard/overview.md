# Root, project overview and requirements

[Guard snapshot and scope](index.md) · [Structure skill](../../SKILL.md) · [Feature branches](features.md)

Counts below are **node / edge occurrences** in a saved view. `prr` is a project requirement. The project is `opencode-guard`; its `project_goal` is `natural-language-restrictions`. Native IDs identify the underlying records, not their positions. The nine feature IDs are listed in [Features](features.md).

## L0: Structree

| View ID | Parent | View type | Nodes / edges | Membership and directed links |
| --- | --- | --- | ---: | --- |
| `structree` | None | `structree:structree` | 11 / 19 | One project, one goal, nine features. Goal → project; each feature → goal and → project. |

The seven numbered sections are **child views**, not seven extra nodes on the root canvas.

## 01 Project overview

| View ID | Parent | View type | Nodes / edges | Membership and directed links |
| --- | --- | --- | ---: | --- |
| `project-overview` | `structree` | `structree:project-overview` | 14 / 13 | All 12 requirements → goal → project. No feature nodes. |
| `goals` | `project-overview` | `structree:project-overview` | 22 / 21 | All 12 requirements → goal ← all nine features. No project node. |

Use the first view to locate obligations in the project. Use the child to compare feature and requirement commitments to the same goal. It does not assert a direct link from every feature to every requirement.

## 02 Requirements

All five views use `structree:requirements-coverage`. Each topic shows a selected feature for each requirement. Use the feature branch for the broader set of feature commitments.

| View ID | Parent | Nodes / edges | Elements and directed links |
| --- | --- | ---: | --- |
| `requirements` | `structree` | 12 / 0 | Index of `req-01` through `req-12`, no edges. |
| `requirements-rule-management` | `requirements` | 5 / 3 | `natural-language-rule-extraction` → `req-01`, `req-03`; `dynamic-markdown-rule-loading` → `req-02`. |
| `requirements-policy-decisions` | `requirements` | 5 / 4 | `tool-call-decisions` → `req-04`, `req-05`, `req-06`, `req-07`. |
| `requirements-access-control` | `requirements` | 3 / 2 | `runtime-policy-decisions` → `req-08`, `req-09`. |
| `requirements-integration-models` | `requirements` | 5 / 3 | `typescript-model-framework` → `req-10`, `req-11`; `opencode-event-plugin` → `req-12`. |

### Requirement key

| ID | Subject |
| --- | --- |
| `req-01` | Natural-language restrictions |
| `req-02` | Dynamic Markdown policy loading |
| `req-03` | LLM rule extraction |
| `req-04` | Pre-execution action evaluation |
| `req-05` | One runtime decision per action |
| `req-06` | Specificity within Guard |
| `req-07` | Ask for unresolved decisions under a valid policy |
| `req-08` | Warn and ask when required policy input is unusable |
| `req-09` | Enforce Guard decisions and preserve host denial |
| `req-10` | Independent ONNX and OpenAI API capabilities |
| `req-11` | TypeScript model framework |
| `req-12` | OpenCode event plugin compatibility |
