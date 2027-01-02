# Outcomes, planning and adaptation

## Contents

- Outcome structure
- Translate intent into choices
- Prepare and run PI Outcome Planning
- Operate Sense and Respond
- Work items, customer evidence and forecasting

## Outcome structure

**Official baseline.** AI-Native SAFe connects outcomes, investment/capacity choices, outputs, measurement and customer/business value. Outputs still matter, but their value remains a hypothesis until observation supports it. OKRs express the outcome tree across organizational levels. [A03](sources.md#a03)

The official ART Outcomes article assigns portfolio outcomes to Portfolio Leadership with enterprise executive approval; ART outcomes to ART leadership and Business Owners with portfolio approval; PI outcomes to ART leadership, especially Product Management, with Business Owner approval; and team outcomes to teams with Business Owner approval. Portfolio/ART horizons follow the strategic investment cycle; PI/team outcomes use the PI horizon. These are framework relationships; map them to actual authorized people. [A04](sources.md#a04)

**Original artifact design.** Create one record for each outcome:

| Field | Required interpretation |
| --- | --- |
| Beneficiary and change | A person, customer segment or business process becomes measurably better |
| Baseline and date | Observed starting state; mark unknown values as unknown |
| Target and horizon | Magnitude, unit and time; distinguish ambition from forecast |
| Leading indicators | Evidence useful before the lagging business result arrives |
| Guardrail measures | Quality, safety, fairness, cost and service bounds relevant to this use case |
| Measurement method | Population, data source, sampling, limitations and measurement owner |
| Contribution | Link to higher outcome and explain the expected causal mechanism |
| Decision | What evidence would justify continuation, adjustment or stopping |

Example: “Reduce median time to obtain a correct internal policy answer from an observed 12 minutes to 5 minutes by the end of the PI, without increasing materially incorrect answers.” Add the actual measurement definition and acceptable error bound before planning. These figures are illustrative, not benchmarks.

Keep activity targets such as “train 100 people” distinct from outcome targets such as “users resolve eligible cases accurately without rework.” Training can be enabling work; it does not prove the business outcome.

## Translate intent into choices

An outcome roadmap relates intended results, learning milestones and releases to a durable product vision. Technical feasibility, commercial viability, customer desire and lifecycle sustainability constrain that vision. [A16](sources.md#a16)

**Original facilitation method.** For each outcome, compare at least a process change, a modest technical intervention and the proposed AI approach when those are plausible. Record why AI adds value. Split the most uncertain assumption from the most expensive implementation. Put that assumption into a small experiment with a deadline, budget and evidence threshold. Do not fund an entire feature solely because a polished prototype looks convincing.

Allocate capacity for product work, exploration, enabling platforms, operation and evaluation. Show specialist constraints explicitly: reviewers, security, data stewards and customer access can constrain throughput even when code generation is fast. Represent dependencies as named deliverables and decision dates, not a vague request for collaboration.

## Prepare and run PI Outcome Planning

**Official event facts.** PI Outcome Planning is a one-day event for the whole AI-Native ART at the PI boundary. Leadership, teams, Business Owners, System Architects, RTE and AI Value Architects participate. Outcomes and milestones are developed through cross-team outcome breakouts and team breakouts; a confidence vote closes the event. [A05](sources.md#a05)

The official release explanation describes business context, alternating breakouts, draft review, management problem-solving, adjustments, a second breakout cycle and final planning. The planning board relates PI outcomes to team outcomes and milestones. [A23](sources.md#a23)

**Original operational runbook.** Prepare these inputs before the meeting:

1. Product intent, current ART outcomes, measured progress and customer evidence.
2. Proposed PI outcomes with known baselines and unresolved measurement gaps.
3. Capacity ranges, holidays, operational load, specialist availability and learning needs.
4. Material dependencies, fixed obligations, release constraints and economic limits.
5. Evidence from prior experiments, including failed bets that should not be repeated.

During outcome breakouts, build the smallest credible path to each result. Name which teams contribute, the decision points and what must be integrated. During team breakouts, reconcile competing requests against real capability and capacity. Present uncertainty and missing evidence alongside the plan; a vote should reveal concerns, not suppress them.

Leave with outcome records, milestone board, ownership, unresolved risks with response owners, measurement responsibilities and the next evidence review. The plan should be useful the following morning without requiring everyone to reconstruct the discussion.

Do not use one-day planning as a universal time limit for Core ARTs or poorly prepared migrations. Declare an adaptation and its reason when the local design needs another format.

## Operate Sense and Respond

**Official event facts.** Sense and Respond is a two-hour ART event at least each iteration, facilitated by the RTE. The first half examines evidence and demonstrations; the second turns observations into decisions. It replaces the PI-scale Inspect and Adapt event in AI-Native SAFe and includes System Demo activities. Additional sessions may respond to major new evidence; periodic focused problem-solving can still be retained. [A06](sources.md#a06)

**Original decision agenda.** Prepare an evidence pack small enough to read before the event:

- Outcome movement and confidence in the measurement.
- Representative customer feedback and integrated product behavior.
- Evaluation failures, operational incidents and policy exceptions.
- Cost per successful task, total spend and review/rework queues.
- Results from workflow changes and experiments.

For each material signal, identify the observation, its likely explanation, an alternative explanation and the next decision. Choose among continue, narrow, expand, stop, replace, investigate or roll back. Attach an owner and a verification date. A statement such as “model quality improved” is incomplete until its dataset, version and effect on the user's task are known.

Retain a concise decision log. If no decision changes, state why existing direction remains justified. Avoid turning the event into individual status reporting or a demonstration of AI output volume.

## Work items, customer evidence and forecasting

The AIIP distinguishes learning-oriented experiments/prototypes from features/enablers directed at value delivery. Not every learning output should ship. [A12](sources.md#a12)

For local work-item records, include an outcome link, hypothesis or acceptance criteria, expected evidence, owner, data/model dependencies, budget and next decision. Give an experiment a stop rule; give a release candidate operational acceptance evidence. Keep work-in-progress visible so discarded experiments do not remain falsely active.

Choose customer demonstrations based on learning purpose and audience. Distinguish exploratory feedback from a persuasive sales demonstration; neither alone estimates population-wide performance. The official release blog makes this purpose/reach distinction. [A23](sources.md#a23)

Forecast with observed end-to-end cycle times and bottleneck capacity. Treat an AI productivity assumption as an experiment until measured. Report a range when evidence is weak and show which conditions would change it. Do not compare team performance using prompt counts, code volume or incomparable story-point totals.
