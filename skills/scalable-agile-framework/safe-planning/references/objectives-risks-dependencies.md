# Objectives, risks, and dependencies

## Contents

- Official anchor
- Write an objective that supports a decision
- Distinguish commitment from certainty
- Make risk treatment actionable
- Make dependencies testable
- Review without gaming the evidence

## Official anchor

PI objectives communicate intended value between teams and Business Owners. They should support discussion of what the work achieves rather than merely repeat feature titles. Uncommitted objectives remain planned work and consume capacity; they expose uncertainty rather than create free overflow. Sources: [P26](sources.md#p26), [P21](sources.md#p21).

The records and review method below are original practical synthesis.

## Write an objective that supports a decision

Describe the beneficiary, intended change, useful boundary, evidence, and time horizon. Include technical outcomes when they explain a business or operational benefit. A technical objective can be valid without pretending it directly generates revenue.

**Fictional example:** “By the end of PI Delta, enable the pilot customer group to obtain a trustworthy delivery estimate for Carrier A, with feed failures visible to operations and a measured baseline for avoidable support contacts.”

Its delivery evidence is an integrated pilot and operational readiness. Its business outcome requires a later observation window. Record that distinction; do not claim contact reduction has occurred merely because the feature shipped.

Link supporting work and dependencies, but do not turn the objective into a ticket summary. Where several teams contribute, agree a shared objective and identify distinct contributions so that the same value is not counted several times.

## Distinguish commitment from certainty

A committed objective reflects a credible plan under declared assumptions. It does not imply that uncertainty vanished. An uncommitted objective identifies planned work with material uncertainty that should not be hidden inside the commitment.

Explain why an objective is uncertain: unknown data coverage, supplier timing, feasibility, or an unresolved decision. Add a discovery action and the earliest useful review. The work still belongs in the capacity calculation. Do not label every difficult objective uncommitted to improve a score, or call uncommitted work optional after reserving no capacity for it. Source: [P21](sources.md#p21).

Business value scores are relative judgments made with Business Owners. They are not currency, ROI, story points, or employee performance scores. If the organization needs a predictability calculation, first establish its edition and declared reporting convention. The accessible 2023 objectives article abbreviates the uncommitted rule, while the current detailed page was not readable. Do not derive a canonical formula from that shorthand. See [capacity and measurement](capacity-and-measurement.md).

## Make risk treatment actionable

ROAM is used in SAFe practice: resolved, owned, accepted, mitigated. Source: [P19](sources.md#p19). Use the following original operational record:

| State | Evidence needed for a useful record |
| --- | --- |
| Resolved | What changed and why the exposure no longer applies |
| Owned | Named person, next action, decision date, and escalation route |
| Accepted | Authorized acceptor, reason, residual exposure, and monitoring trigger |
| Mitigated | Specific mitigation, owner, test of effectiveness, residual exposure |

Keep “owned” from becoming a parking lot. A risk with an owner and no action is still unmanaged. A mitigation is not a resolution until its effectiveness is demonstrated. If an issue has already happened, treat it as a current impediment while retaining any future risk.

For each risk, identify affected objectives, likelihood/impact assumptions where useful, and the earliest warning signal. Avoid false numerical precision. A clear trigger often supports action better than multiplying unsupported scores.

## Make dependencies testable

Record the provider, consumer, deliverable or interface, needed-by date, acceptance signal, confidence, and fallback. For a shared platform, distinguish availability of a capability from access, operational support, and production readiness.

Draw or tabulate only dependencies that change a decision. If a board becomes unreadable, group by integration milestone or customer journey, then drill into details. Preserve the critical path and scarce constraints rather than displaying every task relationship.

Ask whether each dependency can be removed through an interface agreement, mock, smaller contract, independent release, or boundary change. Coordination should not institutionalize avoidable coupling. Sources: [P20](sources.md#p20), [P27](sources.md#p27).

## Review without gaming the evidence

At each review, compare the objective's evidence with the original intent. State delivered value, residual work, changed assumptions, and the decision now needed. Keep baseline and revisions visible.

Do not retroactively rewrite an objective solely to make it appear achieved. A valuable pivot can be successful learning while differing from the original commitment. Explain both facts. Sources: [P06](sources.md#p06), [P26](sources.md#p26).
