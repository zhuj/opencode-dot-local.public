# 04 Scenarios

[Guard snapshot and scope](index.md) · [Structure skill](../../SKILL.md) · [Feature branches](features.md) · [Verification](evidence.md#06-verification)

## L1: `scenarios`

Parent: `structree`. View type: `structree:scenario-verification`. **19 scenario nodes / 0 edges**. The headings below give the exact scenario IDs and titles in index order. Each scenario has one behavior child and one acceptance grandchild, even when several features use it.

## How to read each pair

- **L2** is a `general` view under `scenarios`. Its eight nodes are the native scenario as a header, plus seven modeled ArchiMate elements: application component, role, start event, process, finish event, service and data object. Graph IDs follow the labels below. The header is not an eighth ArchiMate element and has no drawn edge.
- **Six L2 links:** component → role → process (assignment); start → process → finish (triggering, with the one association exception marked below); process → service (realization); process → data object (access). These are saved links, not an instruction to infer new ones from proximity.
- **L3** is a `structree:scenario-verification` child of that specific L2. The native scenario points to the listed requirements. Each criterion points to the scenario. The acceptance-test definition points to each listed criterion. The seven modeled behavior elements are not copied into this view.

Counts are node / edge occurrences. The L3 views together show 43 scenario-to-requirement links, 52 criteria and 19 acceptance-test definitions. For selected **criterion-to-requirement** links, use [Verification](evidence.md#06-verification) instead.

### Load configuration rules and only the current project’s rules: `load-rules-for-current-project`

**L2** `scenario-detail-load-rules-for-current-project` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy loader (`sca-role-loader`).
- Start, process and finish: Project rule load requested (`sca-load-rules-for-current-project-start`) → Load rules for the active project (`sca-load-rules-for-current-project-process`) → Active project rule set loaded (`sca-load-rules-for-current-project-finish`).
- Service: Project policy loading (`sca-service-loading`).
- Data: Active rule set (`sca-data-policy`).

**L3** `scenario-acceptance-load-rules-for-current-project` (5 / 5)

- Requirements: `req-02`.
- Criteria: `ac-project-a-policy-sources`, `ac-project-b-policy-isolated`.
- Acceptance test: `at-load-rules-for-current-project`.

### Apply a changed Markdown rule on the next load: `reload-edited-markdown-rule`

**L2** `scenario-detail-reload-edited-markdown-rule` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy loader (`sca-role-loader`).
- Start, process and finish: Edited policy due for next load (`sca-reload-edited-markdown-rule-start`) → Reload changed project rules (`sca-reload-edited-markdown-rule-process`) → Edited rule now active (`sca-reload-edited-markdown-rule-finish`).
- Service: Project policy loading (`sca-service-loading`).
- Data: Active rule set (`sca-data-policy`).

**L3** `scenario-acceptance-reload-edited-markdown-rule` (5 / 5)

- Requirements: `req-02`.
- Criteria: `ac-reload-activates-edit`, `ac-reload-retires-replaced-rule`.
- Acceptance test: `at-reload-edited-markdown-rule`.

### Warn before asking when a required rule file cannot be read: `warn-on-unreadable-policy`

**L2** `scenario-detail-warn-on-unreadable-policy` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy evaluator (`sca-role-evaluator`).
- Start, process and finish: Action requested with unreadable policy (`sca-warn-on-unreadable-policy-start`) → Handle unreadable required policy (`sca-warn-on-unreadable-policy-process`) → Approval requested with read warning (`sca-warn-on-unreadable-policy-finish`).
- Service: Guard policy decision (`sca-service-decision`).
- Data: Guard decision and diagnostic (`sca-data-result`).

**L3** `scenario-acceptance-warn-on-unreadable-policy` (6 / 6)

- Requirements: `req-08`, `req-09`.
- Criteria: `ac-unreadable-policy-warning`, `ac-unreadable-policy-write-pending`.
- Acceptance test: `at-warn-on-unreadable-policy`.

### Preserve the target and action of a natural-language restriction: `extract-scoped-write-restriction`

**L2** `scenario-detail-extract-scoped-write-restriction` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy extractor (`sca-role-extractor`).
- Start, process and finish: Markdown restriction submitted (`sca-extract-scoped-write-restriction-start`) → Extract scoped write restriction (`sca-extract-scoped-write-restriction-process`) → Scoped formal rule extracted (`sca-extract-scoped-write-restriction-finish`).
- Service: Natural-language rule extraction (`sca-service-extraction`).
- Data: Formal policy rule (`sca-data-rule`).

**L3** `scenario-acceptance-extract-scoped-write-restriction` (7 / 8)

- Requirements: `req-01`, `req-03`.
- Criteria: `ac-extracted-ask-exact-write`, `ac-extracted-ask-excludes-other-path`, `ac-extracted-ask-excludes-read`.
- Acceptance test: `at-extract-scoped-write-restriction`.

### Warn before asking when rule extraction fails: `warn-on-unusable-extraction`

**L2** `scenario-detail-warn-on-unusable-extraction` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy evaluator (`sca-role-evaluator`).
- Start, process and finish: Action requested after unusable extraction (`sca-warn-on-unusable-extraction-start`) → Handle failed rule extraction (`sca-warn-on-unusable-extraction-process`) → Approval requested with extraction warning (`sca-warn-on-unusable-extraction-finish`).
- Service: Guard policy decision (`sca-service-decision`).
- Data: Guard decision and diagnostic (`sca-data-result`).

**L3** `scenario-acceptance-warn-on-unusable-extraction` (6 / 6)

- Requirements: `req-08`, `req-09`.
- Criteria: `ac-unusable-extraction-action-pending`, `ac-unusable-extraction-warning`.
- Acceptance test: `at-warn-on-unusable-extraction`.

### Evaluate the requested action before it runs: `evaluate-request-before-execution`

**L2** `scenario-detail-evaluate-request-before-execution` (8 / 6)

- Component and role: OpenCode Guard plugin (`sca-component-opencode-plugin`) → Pre-execution gate (`sca-role-gate`).
- Start, process and finish: OpenCode action request received (`sca-evaluate-request-before-execution-start`) → Evaluate the request before execution (`sca-evaluate-request-before-execution-process`) → Decision applied before execution (`sca-evaluate-request-before-execution-finish`).
- Service: Pre-execution request guarding (`sca-service-guarding`).
- Data: Guard decision and diagnostic (`sca-data-result`).

**L3** `scenario-acceptance-evaluate-request-before-execution` (8 / 10)

- Requirements: `req-04`, `req-12`.
- Criteria: `ac-plugin-decision-request-binding`, `ac-plugin-precedes-bash-invocation`, `ac-plugin-precedes-read`, `ac-plugin-precedes-write`.
- Acceptance test: `at-evaluate-request-before-execution`.

### Evaluate reads and writes independently: `decide-reads-and-writes`

**L2** `scenario-detail-decide-reads-and-writes` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy evaluator (`sca-role-evaluator`).
- Start, process and finish: Data access requested (`sca-decide-reads-and-writes-start`) → Decide each read or write (`sca-decide-reads-and-writes-process`) → Decision returned for this read or write (`sca-decide-reads-and-writes-finish`).
- Service: Guard policy decision (`sca-service-decision`).
- Data: Active rule set (`sca-data-policy`).

**L3** `scenario-acceptance-decide-reads-and-writes` (8 / 10)

- Requirements: `req-04`, `req-05`.
- Criteria: `ac-guide-read-allow`, `ac-guide-write-ask`, `ac-private-read-deny`, `ac-private-write-deny`.
- Acceptance test: `at-decide-reads-and-writes`.

### Decide each Bash script and non-shell tool call: `decide-script-and-tool-calls`

**L2** `scenario-detail-decide-script-and-tool-calls` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy evaluator (`sca-role-evaluator`).
- Start, process and finish: Tool invocation requested (`sca-decide-script-and-tool-calls-start`) → Decide each script or tool call (`sca-decide-script-and-tool-calls-process`) → Decision returned for this invocation (`sca-decide-script-and-tool-calls-finish`).
- Service: Guard policy decision (`sca-service-decision`).
- Data: Active rule set (`sca-data-policy`).

**L3** `scenario-acceptance-decide-script-and-tool-calls` (7 / 8)

- Requirements: `req-04`, `req-05`.
- Criteria: `ac-build-tool-allow`, `ac-export-tool-deny`, `ac-publish-tool-ask`.
- Acceptance test: `at-decide-script-and-tool-calls`.

### Ask when no valid rule matches the action: `ask-when-no-rule-matches`

**L2** `scenario-detail-ask-when-no-rule-matches` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy evaluator (`sca-role-evaluator`).
- Start, process and finish: Action requested under a valid policy (`sca-ask-when-no-rule-matches-start`) → Handle a valid policy with no match (`sca-ask-when-no-rule-matches-process`) → Approval requested without policy warning (`sca-ask-when-no-rule-matches-finish`).
- Service: Guard policy decision (`sca-service-decision`).
- Data: Active rule set (`sca-data-policy`).

**L3** `scenario-acceptance-ask-when-no-rule-matches` (7 / 7)

- Requirements: `req-05`, `req-07`, `req-09`.
- Criteria: `ac-no-match-ask`, `ac-no-match-read-pending`.
- Acceptance test: `at-ask-when-no-rule-matches`.

### Prefer a narrower rule over a broad match: `prefer-specific-rule`

**L2** `scenario-detail-prefer-specific-rule` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy evaluator (`sca-role-evaluator`).
- Start, process and finish: Overlapping policy rules matched (`sca-prefer-specific-rule-start`) → Resolve overlapping rules by specificity (`sca-prefer-specific-rule-process`) → More specific rule selected (`sca-prefer-specific-rule-finish`).
- Service: Guard policy decision (`sca-service-decision`).
- Data: Active rule set (`sca-data-policy`).

**L3** `scenario-acceptance-prefer-specific-rule` (8 / 10)

- Requirements: `req-05`, `req-06`.
- Criteria: `ac-specific-config-allow`, `ac-specific-exception-outside-scope`, `ac-specific-project-allow`, `ac-specific-project-deny`.
- Acceptance test: `at-prefer-specific-rule`.

### Ask when conflicting rules are equally specific: `ask-on-unresolved-conflict`

**L2** `scenario-detail-ask-on-unresolved-conflict` (8 / 6)

- Component and role: Guard (`sca-component-guard`) → Policy evaluator (`sca-role-evaluator`).
- Start, process and finish: Equally specific conflicting rules matched (`sca-ask-on-unresolved-conflict-start`) → Handle an unresolved policy conflict (`sca-ask-on-unresolved-conflict-process`) → Approval requested for unresolved conflict (`sca-ask-on-unresolved-conflict-finish`).
- Service: Guard policy decision (`sca-service-decision`).
- Data: Active rule set (`sca-data-policy`).

**L3** `scenario-acceptance-ask-on-unresolved-conflict` (7 / 7)

- Requirements: `req-05`, `req-07`, `req-09`.
- Criteria: `ac-equal-specificity-ask`, `ac-equal-specificity-waits`.
- Acceptance test: `at-ask-on-unresolved-conflict`.

### Check and query a model from TypeScript: `check-and-query-model`

**L2** `scenario-detail-check-and-query-model` (8 / 6)

- Component and role: TypeScript model framework (`sca-component-model-framework`) → Model query coordinator (`sca-role-model-caller`).
- Start, process and finish: Model check and query requested (`sca-check-and-query-model-start`) → Check and query a selected model (`sca-check-and-query-model-process`) → Model response returned to TypeScript (`sca-check-and-query-model-finish`).
- Service: TypeScript model check and query (`sca-service-model-query`).
- Data: Model query input and result (`sca-data-query`).

**L3** `scenario-acceptance-check-and-query-model` (5 / 5)

- Requirements: `req-11`.
- Criteria: `ac-typescript-model-check`, `ac-typescript-model-query`.
- Acceptance test: `at-check-and-query-model`.

### Query a compatible ONNX model: `check-and-query-onnx`

**L2** `scenario-detail-check-and-query-onnx` (8 / 6)

- Component and role: ONNX model integration (`sca-component-onnx`) → Model provider adapter (`sca-role-model-adapter`).
- Start, process and finish: Compatible ONNX model selected for query (`sca-check-and-query-onnx-start`) → Check and query a compatible ONNX model (`sca-check-and-query-onnx-process`) → ONNX model response returned (`sca-check-and-query-onnx-finish`).
- Service: ONNX model check and query (`sca-service-onnx-query`).
- Data: Model query input and result (`sca-data-query`).

**L3** `scenario-acceptance-check-and-query-onnx` (6 / 6)

- Requirements: `req-10`, `req-11`.
- Criteria: `ac-onnx-model-check`, `ac-onnx-model-query`.
- Acceptance test: `at-check-and-query-onnx`.

### Query the selected model through the OpenAI API provider: `check-and-query-openai`

**L2** `scenario-detail-check-and-query-openai` (8 / 6)

- Component and role: OpenAI API provider integration (`sca-component-openai`) → Model provider adapter (`sca-role-model-adapter`).
- Start, process and finish: OpenAI model selected for query (`sca-check-and-query-openai-start`) → Check and query through the OpenAI provider (`sca-check-and-query-openai-process`) → Provider response returned to caller (`sca-check-and-query-openai-finish`).
- Service: OpenAI model check and query (`sca-service-openai-query`).
- Data: Model query input and result (`sca-data-query`).

**L3** `scenario-acceptance-check-and-query-openai` (6 / 6)

- Requirements: `req-10`, `req-11`.
- Criteria: `ac-openai-model-check`, `ac-openai-selected-model-query`.
- Acceptance test: `at-check-and-query-openai`.

### A written restriction keeps the guide unchanged: `block-protected-guide-change`

**L2** `scenario-detail-block-protected-guide-change` (8 / 6)

- Component and role: OpenCode Guard plugin (`sca-component-opencode-plugin`) → Pre-execution gate (`sca-role-gate`).
- Start, process and finish: Protected guide write requested (`sca-block-protected-guide-change-start`) → Enforce the guide write denial (`sca-block-protected-guide-change-process`) → Write blocked; guide unchanged (`sca-block-protected-guide-change-finish`).
- Service: Pre-execution request guarding (`sca-service-guarding`).
- Data: Guard decision and diagnostic (`sca-data-result`).
- **Exception:** the saved start-to-process relation is `archimate4:association`, not triggering. Preserve it when rearranging.

**L3** `scenario-acceptance-block-protected-guide-change` (12 / 14)

- Requirements: `req-01`, `req-03`, `req-04`, `req-05`, `req-09`, `req-12`.
- Criteria: `ac-denied-guide-stays-unchanged`, `ac-guide-prohibition-extracts-scoped-deny`, `ac-plugin-binds-denied-guide-write`, `ac-prose-guide-deny`.
- Acceptance test: `at-block-protected-guide-change`.

### Approval releases the pending script: `approve-pending-script`

**L2** `scenario-detail-approve-pending-script` (8 / 6)

- Component and role: OpenCode Guard plugin (`sca-component-opencode-plugin`) → Pre-execution gate (`sca-role-gate`).
- Start, process and finish: User approval received for pending script (`sca-approve-pending-script-start`) → Release the approved pending script (`sca-approve-pending-script-process`) → Approved script ran once (`sca-approve-pending-script-finish`).
- Service: Pending script decision handling (`sca-service-approval`).
- Data: Pending script request and decision (`sca-data-pending`).

**L3** `scenario-acceptance-approve-pending-script` (7 / 8)

- Requirements: `req-05`, `req-09`.
- Criteria: `ac-approval-ask`, `ac-approval-pending`, `ac-approval-releases-one-call`.
- Acceptance test: `at-approve-pending-script`.

### Refusal leaves a script unexecuted: `refuse-pending-script`

**L2** `scenario-detail-refuse-pending-script` (8 / 6)

- Component and role: OpenCode Guard plugin (`sca-component-opencode-plugin`) → Pre-execution gate (`sca-role-gate`).
- Start, process and finish: User refusal received for pending script (`sca-refuse-pending-script-start`) → Close the refused pending script (`sca-refuse-pending-script-process`) → Script not run; no report produced (`sca-refuse-pending-script-finish`).
- Service: Pending script decision handling (`sca-service-approval`).
- Data: Pending script request and decision (`sca-data-pending`).

**L3** `scenario-acceptance-refuse-pending-script` (7 / 8)

- Requirements: `req-05`, `req-09`.
- Criteria: `ac-refusal-ask`, `ac-refusal-keeps-script-blocked`, `ac-refusal-pending`.
- Acceptance test: `at-refuse-pending-script`.

### A project exception permits one build script: `run-approved-build-exception`

**L2** `scenario-detail-run-approved-build-exception` (8 / 6)

- Component and role: OpenCode Guard plugin (`sca-component-opencode-plugin`) → Pre-execution gate (`sca-role-gate`).
- Start, process and finish: Build requested under a scoped policy exception (`sca-run-approved-build-exception-start`) → Gate build on Guard and host decisions (`sca-run-approved-build-exception-process`) → Permitted build completed without prompt (`sca-run-approved-build-exception-finish`).
- Service: Pre-execution request guarding (`sca-service-guarding`).
- Data: Guard and host decision inputs (`sca-data-combined`).

**L3** `scenario-acceptance-run-approved-build-exception` (9 / 10)

- Requirements: `req-02`, `req-03`, `req-06`, `req-09`.
- Criteria: `ac-build-exception-host-permitted-run`, `ac-build-exception-policy-composition`, `ac-build-exception-specific-allow`.
- Acceptance test: `at-run-approved-build-exception`.

### A host denial still blocks a Guard-approved script: `respect-host-denial`

**L2** `scenario-detail-respect-host-denial` (8 / 6)

- Component and role: OpenCode Guard plugin (`sca-component-opencode-plugin`) → Pre-execution gate (`sca-role-gate`).
- Start, process and finish: Host denies a Guard-allowed request (`sca-respect-host-denial-start`) → Enforce independent host denial (`sca-respect-host-denial-process`) → Script blocked; no report produced (`sca-respect-host-denial-finish`).
- Service: Pre-execution request guarding (`sca-service-guarding`).
- Data: Guard and host decision inputs (`sca-data-combined`).

**L3** `scenario-acceptance-respect-host-denial` (7 / 8)

- Requirements: `req-05`, `req-09`.
- Criteria: `ac-host-denial-after-guard-approval`, `ac-host-denial-guard-allows`, `ac-host-denial-prevents-effects`.
- Acceptance test: `at-respect-host-denial`.
