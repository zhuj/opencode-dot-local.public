# Epics, investment briefs, and experiments

## Contents

- Source anchor
- Decide whether portfolio treatment is warranted
- Write the investment brief
- Design the smallest informative test
- Decide from evidence
- Worked example

## Source anchor

The official Epic article distinguishes customer-facing business epics from enabler epics and calls for an MVP, a Lean business case, and estimated costs. [P21] The Validating Investment Opportunities competency treats an MVP as a functional way to test an investment hypothesis with customers and learn before extending investment. [P27] The following brief and experiment design are original templates.

## Decide whether portfolio treatment is warranted

Check materiality against local policy: strategic reach, investment exposure, cross-value-stream implications, uncertainty, architecture change, or risk. Do not promote every team feature to an epic merely because the delivery tool uses an Epic issue type. Conversely, splitting a large investment into small tickets does not remove the need for an accountable portfolio decision.

Distinguish three questions: “Can we build it?”, “Will users obtain value?”, and “Is continued investment attractive?” Technical proof, customer validation, and financial evidence answer different questions. Connect them without treating one as proof of all three.

## Write the investment brief

Describe the beneficiary and present problem in their terms. Record what evidence exists and what is assumed. State the expected causal mechanism: why this change would affect the intended outcome. Compare at least a smaller intervention and a reuse/no-change option when plausible.

Use these fields:

| Field | Required decision value |
| --- | --- |
| Problem and baseline | Establishes why action is needed |
| Hypothesis | Makes success or failure observable |
| Alternative options | Exposes opportunity cost |
| Scope and exclusions | Prevents an experiment expanding into the full solution |
| Affected value streams and dependencies | Identifies capacity and coordination needs |
| Architecture, quality and risk conditions | Makes admissible solutions explicit |
| Cost and duration range | Bounds the investment exposure |
| MVP and evidence plan | Specifies what will be learned |
| Continue/pivot/stop rule | Prevents automatic continuation |
| Owner and review date | Enables action when evidence arrives |

Record initial forecasts as versioned assumptions. Update forecasts prospectively while retaining the original for learning. Include exit, migration, or decommissioning costs when an option could be discontinued.

## Design the smallest informative test

Choose the smallest intervention that can answer the next investment question without exposing users to unacceptable risk. A prototype may answer usability or feasibility questions; a production pilot may be needed to measure adoption, operating cost or reliability. Label which uncertainty the selected test resolves and which it leaves open.

Specify population, inclusion criteria, comparison/baseline, exposure period, metric definition, sampling limitations, quality boundaries, and data owner. Set an investment/time ceiling and a review date. Avoid deciding after the fact which outcome “counts.” Where statistical inference matters, plan sample size and analysis with appropriate expertise; an arbitrary pilot size is not a confidence guarantee.

Plan the evidence-producing work alongside delivery: instrumentation, customer recruitment, feedback handling, support, assurance, and evaluation. A finished prototype without access to the target population may be an incomplete experiment.

For enabler epics, test the mechanism through an actual consumer use case. Evidence might concern integration time, reliability, maintainability, or ability to deliver an intended business change. Do not use technical elegance as the sole economic justification.

## Decide from evidence

At review, show the original hypothesis, actual observations, measurement quality, costs, remaining exposure, and major confounders. Separate absence of evidence from evidence of no effect. Decide one of:

- Continue within the defined allocation because the next investment has credible value.
- Run a bounded additional test because a decision-critical uncertainty remains.
- Pivot to a materially different hypothesis with explicit authorization and a new test.
- Stop, preserve learning, and release or redirect remaining capacity.

These are proposed local decision outcomes. Use the adopted framework's exact lifecycle when conformance matters. The public LPM guidance emphasizes testing before full implementation and removing initiatives that no longer advance strategy. [P19]

Do not turn a failed hypothesis into a perpetual “partially successful” epic. A decision to stop can be the right portfolio result. Inform affected ARTs, suppliers, support and customers according to existing commitments.

## Worked example

Illustrative initiative: improve support-case resolution for small-business customers. Baseline: median resolution time 36 hours, measured over the previous quarter. Hypothesis: a guided triage capability reduces resolution time without increasing incorrect routing or customer effort.

Option A changes the intake form and routing rules; Option B adds an AI triage assistant; Option C improves staff training. First test the lowest-cost uncertainty that differentiates them. For an AI pilot, restrict the initial workflow to suggested routing reviewed by staff; measure correction rate, total handling time, user effort and cost per correctly resolved case.

Set the actual target, quality bound, sample and budget from available data before starting; the skill does not invent them. Evidence that staff type less is insufficient if resolution time or quality does not improve. If the assistant saves time but human correction and inference exceed the value, redesign or stop rather than scale usage alone.
