# Design workflow

Treat this as an original advisory workflow. Language semantics come from the required `dot-local:archimate` skill; this process does not add requirements to the standard. Source keys used for external examples resolve in [sources.md](sources.md).

## 1. Turn the request into a decision

Write the decision in one sentence: “Choose which customer-record applications to retain while preserving the capabilities needed by the merged organization.” Identify who decides, the deadline, and what evidence would change the recommendation. Replace “model the enterprise” with a bounded set of questions.

Capture purpose, stakeholders, concerns, organizational boundary, systems in scope, time horizon, known constraints, source material, and expected deliverables. Preserve the user's requirement strength. Mark assumptions and unknowns separately. Use the model-brief template when these facts are spread across documents.

Choose the model's granularity deliberately. A portfolio application, deployable service, source module, and runtime instance are different units of analysis. Define identity rules before importing inventories so two records can be recognized as the same architectural entity.

## 2. Select evidence and baseline

Collect only evidence necessary for the decision. Useful inputs include owners' interviews, business scenarios, service catalogs, repository manifests, deployment definitions, API contracts, operational observations, and existing architecture records. Record the source, revision or date, owner, and whether it describes an implemented, planned, or hypothetical state.

An implementation artifact establishes a fact about that artifact. It does not automatically establish production deployment, business ownership, use frequency, reliability, or intent. Keep those claims open until corroborated.

Draft a baseline inventory with stable identifiers and short definitions. Record contradictions rather than averaging them away: “inventory calls this retired; recent runtime evidence shows requests.” Keep alternative explanations until an owner or observation resolves them.

## 3. Write semantic statements before drawing

Describe each important assertion in ordinary language: “The workspace supplies evidence retrieval to the assessment activity.” Identify its two endpoints, intended meaning, direction, evidence, and architecture state. Then select the appropriate language concepts and relationship.

Use a relationship only when its meaning is intended and its endpoint combination is supported by the selected edition. When formal validation is unavailable, retain the statement as a candidate. A rectangle and an arrow cannot compensate for missing semantic evidence.

Reuse model elements across views. Add a new entity when its identity, lifecycle, ownership, or meaning differs, not because it appears in another diagram. Add a property when the difference is descriptive. Add a separate state record when the difference is temporal.

## 4. Use a deliberate v4 allocation path

Start with the behavior the enterprise needs, then allocate performance to people, software, and physical resources. Describe the shared behavior without prematurely embedding “business,” “application,” or “technology” in its type. Consult the core version reference for the actual v4 vocabulary and evidence boundary.

For each behavior, record trigger, intended result, participating resources, responsibility, allowed automation, approval boundary, information used, and externally visible commitment. Several performers can participate without sharing accountability or permissions.

Distinguish a meaningful decomposition from a historical modeling duplicate. A human approval step and a software suggestion step remain different behaviors when they have different outcomes or authority. Consolidation is useful when two old elements represented the same behavior solely to fit older partitions.

Keep the allocation table useful even while exact relationship pairs await checking. Do not downgrade all uncertain edges to Association or silently switch the model to 3.2. Resolve the required rule, use a documented tool profile, or deliver the explicitly labeled conceptual proposal.

## 5. Develop alternatives against the same questions

Describe at least the current approach and a credible target when a consequential design choice is open. Add alternatives only when they differ in a decision-relevant way. Compare scope, capability coverage, operational dependencies, data movement, ownership, transition effort, failure behavior, and reversibility.

Set disqualifying constraints before scoring. Keep unknown cost or performance as unknown. A weighted score can organize judgment but cannot manufacture measurement; show raw evidence, assumptions, and sensitivity to weights. Avoid scoring the baseline against different criteria from the proposed solution.

Create distinct target states with shared identifiers for unchanged entities. Do not draw alternatives together as though they coexist. Record the selected decision and rationale, including why rejected alternatives remain inferior under the current assumptions.

## 6. Construct a small view set

Give every view an explicit question, audience, scope, state, and completion condition. Start with a view that explains the decision, then provide focused views for dependency, information, operational, or transition concerns. A catalog or matrix can answer some questions more accurately than a diagram.

Use stable names across views and show cross-view anchors. Keep a small overview that leads to detail; do not treat one comprehensive wall diagram as the deliverable. Read the viewpoint reference for layout and disclosure rules.

## 7. Exercise the design

Walk through normal operation, one important failure, a change, and a permission boundary. Ask what becomes unavailable, who must act, what information remains trustworthy, and what evidence confirms recovery. Trace from stakeholder concern to affected behavior and supporting systems, and back from a changed dependency to affected consumers.

Separate claims the model supports from claims requiring additional analysis. An architecture dependency does not establish an outage probability, attack feasibility, legal compliance, throughput, or cost. Connect such claims to the relevant measurements, specialist models, or review records.

## 8. Plan change and ownership

Define a baseline, target, and any necessary intermediate states. Describe capabilities or services available in each state, migration dependencies, exit criteria, rollback conditions, and owners. Represent gaps using the chosen language edition; the analytical activity of finding differences remains useful regardless of the available element names.

Finish with the decision, model and views, assumptions, unresolved issues, evidence register, acceptance scenarios, and maintenance owner. Record what event should trigger an update: a deployment change, contract revision, incident, acquisition milestone, or planned review date.
