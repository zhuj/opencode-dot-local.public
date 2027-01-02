# Governance, agent boundaries and economics

## Contents

- Official governance baseline
- Translate risks into operational controls
- Supplemental risk frameworks
- Model cost and return
- Review evidence and exceptions

## Official governance baseline

AI-Native SAFe makes AI spend, responsible AI, agent behavior and AI risk explicit governance concerns, grounded in ethics and human accountability. Portfolio Leadership and supporting governance functions establish boundaries that work across ARTs rather than leaving each team to invent unrelated controls. The release guidance emphasizes reusable policies and evidence in shared platforms. [A13](sources.md#a13), [A24](sources.md#a24)

The following implementation method is original synthesis. Apply controls to concrete failure modes and impact; avoid a generic gate for every harmless use of AI.

## Translate risks into operational controls

| Situation | Design response | Evidence to retain |
| --- | --- | --- |
| Model sees documents that contain instructions | Treat document contents as data; enforce tool permissions independently | Inputs' provenance and rejected unauthorized actions |
| Agent can change customer or financial records | Narrow actions and scope; require the relevant authorized decision before consequential execution | Action parameters, authority, result and reconciliation |
| Recursive delegation or retries increase costs | Bound depth, attempts, elapsed time and spending; provide cancellation | Budget usage, limit events and termination reason |
| Generated answer appears authoritative | Link evidence where needed; support abstention and escalation | Evaluation against trusted references and material error categories |
| Retrieval crosses data boundaries | Enforce access before retrieval and before output; test representative entitlements | Access-control tests, data owner and incident process |
| Provider/model behavior changes | Version configuration, rerun relevant evaluations and stage rollout | Compared artifacts, evaluation results and release decision |
| Reviewer becomes a rubber stamp | Limit workload; show concise evidence and meaningful alternatives | Review quality sample, overrides and missed-error analysis |

The action system should validate identity, scope and preconditions. A prompt saying “never do X” is useful context, but does not replace a permission boundary. OWASP's prompt-injection and excessive-agency guidance provides supplemental risk framing. [X07](sources.md#x07), [X09](sources.md#x09)

For each use case, record the affected people, intended and excluded uses, likely failures, unacceptable consequences and the appropriate recovery mechanism. Choose observation intensity from impact. An internal draft summary and a customer-facing autonomous transaction require different evidence.

## Supplemental risk frameworks

NIST AI RMF provides the Govern, Map, Measure and Manage functions. Its GenAI profile adds a generative-AI context. These are optional complements, not SAFe requirements, legal certification, or proof of compliance. The researched NIST site says AI RMF 1.0 is under revision; verify the publication state before claiming a new final version. [X01](sources.md#x01), [X02](sources.md#x02), [X03](sources.md#x03)

An original lightweight mapping:

- Govern: define owners, authority, risk appetite and review cadence.
- Map: identify the specific use context, affected groups and dependencies.
- Measure: choose and evaluate representative performance and risk evidence.
- Manage: prioritize controls, decide on release, monitor and respond.

When regulation matters, identify jurisdiction, regulated activity, actual system behavior and the relevant current source. Do not infer legal compliance from framework adoption or an evaluator's pass score.

## Model cost and return

**Official economic direction.** AI changes variable operating expense, especially inference usage; portfolio outcomes and investment choices must remain balanced with available resources. ROI estimates should be compared with actual returns and should include the operating cost of adopted AI features. [A15](sources.md#a15), [A17](sources.md#a17)

**Original calculation method.** Use one defined population and period. Estimate:

`net benefit = realized attributable benefit − incremental build, adoption and operating costs`

`ROI = net benefit / incremental investment cost`

State whether operating costs are included in the denominator; keep definitions consistent across options. Do not calculate ROI with a zero denominator or mix currencies, time horizons, gross revenue and net contribution. For longer horizons, finance may need discounted cash-flow analysis; avoid treating a simple ratio as a complete investment decision.

Calculate workflow cost from all relevant components:

`cost per successful task = total attributable workflow cost / accepted successful tasks`

Include generation, retrieval, retries, tool calls, evaluator models, infrastructure, monitoring and human correction. A task that produced an answer but failed acceptance does not count as successful. Separate fixed investment from usage-related expense. Check both unit economics and total affordability: a cheaper task can still increase total spend if usage expands.

Build conservative/base/upside cases around adoption, successful completion, error correction, model price and request size. Use real provider prices at the decision date; this skill embeds no prices. Assign the benefit to a measurable mechanism such as reduced rework or higher conversion. Time saved is capacity until the organization realizes a measurable benefit from using it; do not count it simultaneously as cost reduction and extra revenue without a defensible allocation.

Example with purely illustrative figures: 1,000 eligible monthly tasks, 700 accepted completions and 1,400 currency units of total workflow cost yields 2 units per successful completion. If a model change lowers raw inference spend but reduces accepted completions to 400, compare the full revised ratio and customer impact before declaring an improvement.

## Review evidence and exceptions

Record policy identity/version, scope, owner, evidence, exception rationale and review/expiry. Monitor decisions that override a control so exceptions do not become undocumented defaults. Keep evidence proportionate and avoid storing private data simply to make the audit record look complete.

An investment review should resolve a decision: expand, maintain, narrow, change, stop or investigate. Present the outcome observed, remaining uncertainty, actual spend, residual risk, operational burden and next learning opportunity. Automated dashboards can prepare evidence; accountable people remain responsible for the decision.
