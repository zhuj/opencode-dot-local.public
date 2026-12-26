# Quality and assurance

## Contents

- Official anchors
- Turn a quality adjective into a scenario
- Original scenario examples
- Build evidence with the work
- Connect operational objectives
- Assess readiness honestly

## Official anchors

SAFe requirements guidance treats NFRs as qualities that constrain relevant work across backlogs. Built-in quality and large-system engineering connect development to continuous evidence rather than leaving assurance to the end. Sources: [A11](sources.md#a11), [A01](sources.md#a01), [A09](sources.md#a09).

The scenario and evidence methods below are complementary engineering practice. They are not a claim that SAFe mandates a particular template or certification scheme.

## Turn a quality adjective into a scenario

Identify who or what creates a stimulus, the stimulus itself, the operating conditions, the affected artifact, the expected response, and how that response is assessed. This six-part scenario technique is documented by Carnegie Mellon SEI. Source: [A14](sources.md#a14).

Add rationale, threshold source, owner, and evidence plan. “Fast,” “secure,” “reliable,” and “scalable” do not specify a reproducible assessment on their own. A target without operating conditions can lead to a test that passes while real users fail.

Distinguish a hard constraint from a preference and a current measurement from a target. Where no threshold is known, propose a bounded measurement exercise rather than fabricate an approved number.

## Original scenario examples

**All values and examples in this table are fictional and need local validation.**

| Quality concern | Scenario | Evidence |
| --- | --- | --- |
| Latency | During a pilot of 200 concurrent users, 95% of eligible status requests complete within 800 ms at the user-facing boundary | Representative load test with network assumptions and percentile definition |
| Recovery | After loss of one processing instance, pending status updates resume within 90 seconds without duplicate customer notifications | Controlled failure experiment and event reconciliation |
| Authorization | A user requesting an order outside their organization receives no order content or sensitive metadata | Negative authorization tests and review of logging behavior |
| Maintainability | A new carrier adapter can be added without modifying existing carrier adapters | A trial implementation plus dependency/contract review |
| Offline operation | During a 30-minute connection loss, a device retains required records and clearly marks unsynchronized state | Hardware/software test with bounded storage and reconnection cases |

These illustrate how conditions and evidence change a vague quality into a decision. They are not universal thresholds or a complete security or safety analysis.

## Build evidence with the work

Choose evidence according to the claim. Unit tests support local behavior; contract tests support interface expectations; integration tests support component interaction; system tests support end-to-end behavior; operational observation supports behavior under real conditions. Review and analysis can address questions that tests alone cannot settle.

Record the claim, method, configuration, result, limitations, and accountable reviewer where required. Distinguish verification against a specification from validation that the solution is useful in context. Do not infer one from the other.

Plan required evidence as part of the delivery slice, with environments, data, tools, and specialist capacity visible. Automate reproducible checks when useful. Avoid running expensive broad tests without a risk or decision they resolve.

If an organization has explicit regulatory, contractual, or safety obligations, obtain their authoritative requirements and map evidence to them. SAFe adoption itself does not establish compliance. Source anchor for incremental assurance: [A09](sources.md#a09). Exact obligations remain outside this skill.

## Connect operational objectives

For an operated service, define indicators that reflect user-relevant behavior and targets over an explicit window. Google SRE distinguishes a measured indicator, a target objective, and an agreement with consequences. These are complementary operational concepts, not alternative names for PI objectives. Source: [A15](sources.md#a15).

Make denominator, exclusions, collection point, and missing-data treatment visible. A server-only measurement can miss client experience. Keep outcome measures such as adoption distinct from service quality measures.

When operation falls outside expectations, feed the evidence back into architecture and backlog decisions. Avoid using a dashboard as proof that all significant risks are covered.

## Assess readiness honestly

Present evidence that exists and list unresolved claims with their consequences. An environment unlike production, an untested failure mode, or a stale supplier report limits confidence.

Follow the organization's existing acceptance authority. Do not invent approvals or certify readiness merely because a template is filled. A useful review may conclude that one focused experiment is needed before a costly commitment; it may also conclude that existing evidence is sufficient and further testing would not change the decision.

Keep evidence provenance durable enough for later incident analysis and design changes. Link it to the released configuration and retain superseded intent where its history matters. Source: [A02](sources.md#a02).
