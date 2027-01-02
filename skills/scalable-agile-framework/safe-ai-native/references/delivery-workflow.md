# Plan and operate an AI-Native delivery slice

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

Use [operating-model.md](operating-model.md) to read the outcome relationships and 23-topic map.
Identify the active model before interpreting event names and timing.
Resolve whether an artifact is a customer outcome, an output, a milestone, evidence, or a constraint.
Do not interpret a hierarchy of outcome traceability as a command hierarchy for every decision.

### 2. Establish measurable intent

Use [outcome-planning.md](outcome-planning.md).
Define who benefits, what changes, the baseline, target, deadline and measurement owner.
Add quality, cost and risk bounds so that increasing one metric cannot silently damage another.
Separate customer/business targets from internal delivery and AI evaluation metrics.
Mark hypothetical numbers and unknown baselines explicitly.

### 3. Design the work and accountability

Assign human owners for product decisions, technical fitness, data, risks and operations.
Use [roles-and-culture.md](roles-and-culture.md) for capability coverage and the AI Value Architect.
Map the human/agent workflow, tools, inputs, outputs, review points and stop conditions.
Use [ai-solution-engineering.md](ai-solution-engineering.md) for technical realization.
Make tool permissions and high-impact action limits enforceable outside the language model.

### 4. Plan an executable slice

For AI-Native ART work, define PI and team outcomes, learning milestones and capacity constraints.
Plan PI Outcome Planning and the ongoing Sense and Respond cadence from the selected model.
Keep prototypes and experiments distinct from releasable features and enabling work.
Allow early experiments to invalidate a proposed feature before full investment.
For Core planning, use `dot-local:safe-planning` if installed; otherwise state that this skill covers only the local crosswalk.

### 5. Embed economics and governance

Use [governance-and-economics.md](governance-and-economics.md).
Bound total workflow cost, including retries, evaluators, tools, human correction and production operations.
Set evidence-based acceptance and release decisions with named accountable people.
Treat NIST, OWASP, MLOps and tool references as supplemental practices, not implied SAFe requirements.
Verify current legal obligations and provider terms separately when they affect the actual decision.

### 6. Run, learn and adapt

Compare observed evidence with the outcome and assumptions.
Record whether to continue, change, stop, release, or roll back each material investment.
Share useful workflow improvements across the ART after checking whether they generalize.
Investigate quality loss or growing review queues even when generation speed improves.
Use [adoption-and-scenarios.md](adoption-and-scenarios.md) for migration and worked applications.
