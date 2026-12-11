---
name: safe-ai-native
description: Apply, explain, design, plan, operate, review, or migrate to AI-Native SAFe; distinguish it from Core SAFe and AI-Empowered Agility. Use for AI-Native ARTs and teams, outcome trees, PI Outcome Planning, Sense and Respond, AI Value Architects, AI Innovation Pipelines, curated data, agent governance, AI economics, or AI-enabled product delivery in SAFe. Also use when a request says AI-driven SAFe, SAFe for AI, or AI transformation and needs the actual operating model clarified.
metadata:
  cross-skill-refs/optional: "safe-framework safe-planning safe-portfolio safe-architecture"
---

# AI-Native SAFe

## Purpose and evidence boundary

Produce decisions, operating agreements and executable plans for the user's actual AI/SAFe problem.
Treat the framework as a dated body of guidance, not a universal mandate.
The source baseline is **27 November 2026**.
The official site supports Core SAFe and AI-Native SAFe side by side.
AI-Native SAFe is a distinct 2026 operating model; do not invent a SAFe 7 version number.
See [version and operating model](references/operating-model.md) and [source coverage](references/sources.md).

Label substantive guidance as official framework fact, supplemental practice, or local design recommendation.
Public article summaries, introductions and release blogs were reviewed.
Many detailed article bodies require sign-in; linked webinar recordings were indexed, not watched.
Never claim exhaustive access to proprietary courses, unavailable slides, or gated material.

## Choose the task before the method

| User's intent | Apply |
| --- | --- |
| Improve an existing workflow with AI | Bound the workflow, baseline its performance, add accountable review and evaluate the result |
| Deliver an AI capability to customers or employees | Define product value, data readiness, evaluation, operating controls and adoption |
| Change organization-wide planning and ways of working | Design an explicit AI-Native operating-model migration |
| Explain a poster, role, event or old terminology | Identify its date and model, then use the crosswalk |
| Review an existing implementation | Compare intended outcomes with evidence, decision rights, economic limits and actual behavior |

These intents can coexist. Using an AI coding assistant alone does not establish AI-Native adoption.
Building an AI product does not require automatically replacing Core planning events.
If the organization has selected Core SAFe, preserve that baseline unless the task asks for a transition.

## Start with a small context record

Extract what is already known before asking questions:

- Product/customer and the decision or problem to resolve.
- Current operating model, source version and any deliberate adaptations.
- Portfolio, ART, team and supplier boundaries.
- Desired outcome, baseline, time horizon and evidence source.
- Data ownership, affected people, impact of an incorrect result, and approved tooling.
- Available skills, evaluation capacity, budget, rollout authority and operational owner.

State assumptions. Ask only for missing information that changes the recommendation materially.
Do useful analysis with the available context; do not block routine work on a complete assessment.

## Run the workflow

### 1. Understand and read

Use [operating-model.md](references/operating-model.md) to read the outcome relationships and 23-topic map.
Identify the active model before interpreting event names and timing.
Resolve whether an artifact is a customer outcome, an output, a milestone, evidence, or a constraint.
Do not interpret a hierarchy of outcome traceability as a command hierarchy for every decision.

### 2. Establish measurable intent

Use [outcome-planning.md](references/outcome-planning.md).
Define who benefits, what changes, the baseline, target, deadline and measurement owner.
Add quality, cost and risk bounds so that increasing one metric cannot silently damage another.
Separate customer/business targets from internal delivery and AI evaluation metrics.
Mark hypothetical numbers and unknown baselines explicitly.

### 3. Design the work and accountability

Assign human owners for product decisions, technical fitness, data, risks and operations.
Use [roles-and-culture.md](references/roles-and-culture.md) for capability coverage and the AI Value Architect.
Map the human/agent workflow, tools, inputs, outputs, review points and stop conditions.
Use [ai-solution-engineering.md](references/ai-solution-engineering.md) for technical realization.
Make tool permissions and high-impact action limits enforceable outside the language model.

### 4. Plan an executable slice

For AI-Native ART work, define PI and team outcomes, learning milestones and capacity constraints.
Plan PI Outcome Planning and the ongoing Sense and Respond cadence from the selected model.
Keep prototypes and experiments distinct from releasable features and enabling work.
Allow early experiments to invalidate a proposed feature before full investment.
For Core planning, use `safe-planning` if installed; otherwise state that this skill covers only the local crosswalk.

### 5. Embed economics and governance

Use [governance-and-economics.md](references/governance-and-economics.md).
Bound total workflow cost, including retries, evaluators, tools, human correction and production operations.
Set evidence-based acceptance and release decisions with named accountable people.
Treat NIST, OWASP, MLOps and tool references as supplemental practices, not implied SAFe requirements.
Verify current legal obligations and provider terms separately when they affect the actual decision.

### 6. Run, learn and adapt

Compare observed evidence with the outcome and assumptions.
Record whether to continue, change, stop, release, or roll back each material investment.
Share useful workflow improvements across the ART after checking whether they generalize.
Investigate quality loss or growing review queues even when generation speed improves.
Use [adoption-and-scenarios.md](references/adoption-and-scenarios.md) for migration and worked applications.

## Produce the smallest complete deliverable

For an explanation, provide the model/date, relevant concept map and concrete example.
For a design, provide boundaries, people, outcome links, workflow, controls and unresolved decisions.
For a plan, provide measurable outcomes, work slices, capacity, milestones, owners and evidence points.
For an operating review, provide observations, their consequences, options and the next measured intervention.
For a migration, provide a pilot boundary, readiness evidence, staged expansion and recovery plan.

Use these original templates selectively:

- [AI use-case brief](assets/ai-use-case-brief.md): an investment or workflow experiment.
- [AI workflow contract](assets/ai-workflow-contract.yaml): human/agent boundaries and runtime policy inputs.
- [AI-Native PI plan](assets/ai-native-pi-plan.md): outcome links and decisions for the selected interval.

Do not fill every template field when it does not affect the task.
Do not configure tools, spend money, transmit private data or alter systems merely because a template names them.
Follow the user's actual authorization and environment capabilities.

## Review before delivery

Check that the model and terminology are internally consistent.
Check that human accountability remains explicit after any role changes.
Check that faster generation has not been mistaken for validated customer value or guaranteed capacity.
Check that model-generated scores and estimates are identified as estimates.
Check that every release has sufficient evidence, an owner, observable behavior and a recovery path.
Check that copied source claims are cited and original examples are labeled as illustrative.
If current sources conflict, report the conflict and prefer dated framework guidance over older release previews.

## Reference loading map

| File | Read when |
| --- | --- |
| [operating-model.md](references/operating-model.md) | Choosing a model, reading the Big Picture, translating legacy/Core terminology |
| [outcome-planning.md](references/outcome-planning.md) | Writing outcomes, facilitating events, planning PI work or responding to evidence |
| [roles-and-culture.md](references/roles-and-culture.md) | Designing teams, accountable decisions, AI Value Architect responsibilities or skills development |
| [governance-and-economics.md](references/governance-and-economics.md) | Designing agent boundaries, risk evidence, portfolio guardrails, cost and ROI models |
| [ai-solution-engineering.md](references/ai-solution-engineering.md) | Building AI products/workflows, data readiness, evaluation, AIIP, MLOps or observability |
| [adoption-and-scenarios.md](references/adoption-and-scenarios.md) | Selecting pilots, migrating, diagnosing failure or applying an end-to-end example |
| [sources.md](references/sources.md) | Verifying facts, checking dates, locating official presentations or understanding access gaps |

Optional related skills: `safe-framework` for wider framework selection; `safe-portfolio` for general investment governance; `safe-architecture` for architecture and large-solution coordination.
This skill is usable without them. Load related skills by their registered names; do not guess their filesystem paths.
