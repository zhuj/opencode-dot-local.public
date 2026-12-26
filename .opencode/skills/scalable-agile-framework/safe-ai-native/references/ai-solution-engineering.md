# Engineer AI products and AI-assisted workflows

## Contents

- Intent and context contract
- Data readiness
- AI Innovation Pipeline
- Evaluation and production operation
- Supplemental implementation projects

## Intent and context contract

**Official grounding.** Intent explains the reason for the desired change; specifications describe the solution behavior and boundaries; context supplies the customer, organizational and environmental setting. Keep these connected and accessible to people and agents. Clearer specifications improve alignment, but do not interpret a source's aspirational language as a guarantee that hallucinations disappear. [A10](sources.md#a10)

**Original engineering method.** Translate intent into a contract before choosing an agent architecture. Define authorized inputs and actions, observable outputs, accepted failure behavior, quality criteria and cost/time limits. Separate domain content from instructions. Give each action a narrow tool interface; specify cancellation, idempotency and recovery where actions can be retried. Choose a deterministic implementation where rules are sufficient, and use AI for the parts that benefit from it.

Distinguish three deployment shapes:

| Shape | Main engineering question |
| --- | --- |
| Human-assistance tool | Does the entire human-plus-tool workflow improve the task after review and corrections? |
| AI component in a product | Does it perform acceptably for the actual users and operational conditions? |
| Agent acting across tools | Are the permitted action space, state transitions and failure handling bounded? |

Do not add multi-agent coordination unless task decomposition and evidence justify its extra latency, cost and failure modes.

## Data readiness

Official curated-data guidance covers structured and unstructured information used both to build products and to differentiate their functionality. It emphasizes complete, accurate, current, properly owned and appropriately accessible information. [A11](sources.md#a11)

For the actual system, record source, owner, permission, version/freshness, known gaps and permitted use. Test retrieval coverage and access with representative questions before assuming that a larger model will compensate for missing information. Resolve conflicting documents and stale policies through ownership, not by asking the model to guess which is authoritative.

For predictive ML, separate training, validation and holdout data and investigate leakage and drift. For RAG, separately inspect retrieval, grounding and answer behavior. For agents, evaluate tool choice, arguments, authorization and end-state success. This decomposition is a supplemental engineering approach, not an additional SAFe layer.

## AI Innovation Pipeline

**Official structure.** AIIP spans Discover, Specify, Build, Validate and Release. Experiments and prototypes normally finish at learning validation; some experiments legitimately reach users, for example controlled A/B tests. Shared workflows, policies, insights/evidence and platforms support the pipeline. [A12](sources.md#a12), [A24](sources.md#a24)

The following practical mapping is original:

| Stage | Primary question | Useful artifact | Exit decision |
| --- | --- | --- | --- |
| Discover | Which uncertainty or customer problem is worth addressing? | Problem evidence, value hypothesis and smallest test | Fund a bounded learning or delivery slice |
| Specify | What behavior and constraints would make it useful? | Contract, data scope, acceptance tests and failure policy | Proceed when critical ambiguity is resolved or intentionally tested |
| Build | What is the smallest integrated candidate? | Versioned code/config/data references and reproducible environment | Candidate can be evaluated end to end |
| Validate | Does evidence justify the intended use? | Representative evaluation, human assessment and economic results | Stop, revise, expand the experiment or authorize release |
| Release | Can people use it safely and obtain the value? | Deployment, adoption, monitoring and recovery plan | Enable the agreed population and observe outcomes |

Use the stages as feedback-oriented work states, not a waterfall sign-off chain. Return to discovery when evidence invalidates the problem or to specification when a failure exposes ambiguity. Shared platforms should remove repeated work while allowing justified local variation.

## Evaluation and production operation

**Original minimum evaluation design.** Define the task, intended population and severity-weighted failure categories. Compare with the current workflow and an inexpensive baseline. Include representative normal cases, edge cases, refusal/abstention cases, stale or missing data, contradictory evidence and relevant adversarial inputs. Keep an evaluation set separate from prompt tuning and record changes to it.

Use deterministic checks for exact constraints, expert review for domain correctness, and model-based judges only where they have been calibrated against human judgments. Report sample size, uncertainty and known blind spots. An average quality score can hide a rare severe failure or poor performance for a subgroup. Do not claim zero risk because a finite test found no failures.

Release evidence should identify the model/provider/configuration, prompt and tool versions, data/index revision, code revision and evaluation revision. Define which changes trigger reassessment. Set operational thresholds for latency, errors, task success, spend, drift and policy violations. Provide an actual non-AI or previous-version fallback where feasible, including who can activate it.

Supplemental MLOps guidance distinguishes deploying model artifacts from deploying automated training and delivery pipelines. Production data/model validation, metadata and monitoring matter beyond an offline accuracy result. Apply retraining only when justified; blindly retraining after every alarm can amplify a data problem. [X04](sources.md#x04)

## Supplemental implementation projects

These projects support engineering evidence. They are not SAFe-mandated products, and this skill does not install or configure them.

| Project | Useful capability | Selection considerations |
| --- | --- | --- |
| MLflow | Experiments, offline evaluations, traces and online evaluation workflows | Confirm server deployment, evaluator/provider configuration, access and sensitive-data handling; judge execution adds costs [X05](sources.md#x05) |
| Promptfoo | Repeatable evaluation and adversarial test workflows integrated with delivery | Verify the selected version, components, licensing, provider calls and optional hosted features [X06](sources.md#x06) |
| OpenTelemetry | Consistent tracing and metrics across model/tool operations | Pin convention versions; minimize or redact prompt/output content and restrict access [X08](sources.md#x08) |

Choose tools from the evidence questions. A simple local evaluation harness may be sufficient for a small bounded use case. Avoid adding an observability stack that collects unneeded conversation content or exporting organization data to a service without authorization.
