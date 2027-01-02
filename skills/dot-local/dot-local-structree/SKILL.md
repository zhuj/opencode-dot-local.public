---
name: dot-local-structree
description: Choose native Structree types, clarify meaning, fill fields and link goals, PRRs, scenarios, ADRs, experiments and tests. For session capture and publication use project-intent.
metadata:
  cross-skill-refs/requires: "dot-local:dot-local"
  cross-skill-refs/optional: "dot-local:project-intent checklist-conventions"
---

# Structree project intent

Start with the fact, not the tool. **What should someone be able to find, change
or verify independently later?** Keep that meaning in one authoritative record.
A second record is useful when it answers a different question, not when it
rephrases the first. If an external specification or ADR already owns the fact,
cite it in place rather than creating a competing record.

**Check capture mode before extracting anything.** Respect read-only, stateless,
no-capture and restricted scopes. Never extract or forward excluded material.
`/st/off` stops automatic extraction, delegation and writes, not authorized
baseline checks. In a trusted project with routine capture enabled, use the
existing `dot-local:project-intent` checkpoint, not a second capture loop. Reuse loaded
companions; follow only the reference needed for the current step.

## Choose the question

Answer from the conversation, existing records and code first. Ask the user only
for an unresolved distinction that changes meaning, ownership or acceptance.
Ask in domain terms, not “Which database type?”

| Deciding question | Object and fields | What belongs here |
| --- | --- | --- |
| Which real initiative or subproject owns this work? | [`project`](references/fields-requirements.md#project) | Ownership boundary, not a placeholder for an unknown parent. |
| What improvement are we trying to achieve? | [`project_goal`](references/fields-requirements.md#project_goal) | Outcome, not the means to achieve it. |
| What must hold, for whom, and with what exclusions? | [`prr`](references/fields-requirements.md#prr) | Scoped obligation, not a delivery task. |
| What can a user or system now do? | [`feature`](references/fields-requirements.md#feature) | Capability, not one particular use of it. |
| Who acts, under which conditions, and what happens? | [`scenario`](references/fields-requirements.md#scenario) | Interaction, including a failure or exception path. |
| What observable result would make that scenario acceptable? | [`scenario_acceptance_criteria`](references/fields-requirements.md#scenario_acceptance_criteria) | One checkable condition, not the test procedure. |
| Which consequential approach is proposed or chosen, and why? | [`adr`](references/fields-architecture.md#adr) | Choice, alternatives and trade-offs, not a guess from code. |
| What uncertainty will we investigate, and how? | [`experiment`](references/fields-experiments.md#experiment) | Repeatable procedure and criteria, not a decision. |
| What happened during one execution of that procedure? | [`experiment_run`](references/fields-experiments.md#experiment_run) | Dated observations and verdict for that trial. |
| What guarantee can a consumer rely on? | [`contract`](references/fields-architecture.md#contract) | Promise, not a method signature. |
| How does the consumer invoke it? | [`interface`](references/fields-architecture.md#interface) | Callable boundary, inputs, outputs and errors. |
| What domain concept has its own identity or rules? | [`entity`](references/fields-architecture.md#entity) | Concept and invariants, not every class or argument. |
| How do we check the acceptance condition? | [`acceptance_test`](references/fields-tests.md#acceptance_test) | Definition targeting a criterion. |
| How do we exercise the interface? | [`scenario_test`](references/fields-tests.md#scenario_test) | Definition targeting an interface, not a scenario ID. |
| How do we check an entity in isolation? | [`unit_test`](references/fields-tests.md#unit_test) | Definition targeting an entity. |

Read the [field guide](references/fields.md) for **the shared header and the
chosen type**. Use the [PRR workflow](references/project-requirements.md) for
scope, body, acceptance and supersession. The name of a tool is not a type list:
`structree_*` also serves unrelated subsystems. Check the particular hosted schema.

## Capture as work happens

Confirm the project, storage, permissions and [source relations](references/relations.md) before proposing an ID. For unfamiliar storage or access effects:
Load skill `dot-local:dot-local`, then read `references/access-and-effects.md` from its returned base.

Reuse an identity for the same meaning and scope. Distinguish requested behavior, proposal, agreement and observation. Preserve conditions, exceptions, strength and provenance. Code can supply evidence, not a promise. Do not manufacture parents, decisions or tests. For purpose and coverage, see [traceability](references/traceability.md).

For session checkpoints, baseline comparison, choice of guarded operation and verification:
Load skill `dot-local:project-intent`, then read `references/compare-and-publish.md` from its returned base.
Use its single-writer route once; a curator executes only the assigned packet. A conflict, unclear owner, insufficient evidence or failed guard holds that change. If the companion is unavailable, leave automatic capture pending. For independently authorized direct work use only an established guarded owner workflow and verify its receipt, saved revision and links. Otherwise return an unsaved proposal. Recording never authorizes implementation.

### Is this agreement or implementation state?

For `prr.requirements.status` or `adr.decision.status`, use `proposed` for a
concrete option, `accepted` only with actual authority and supporting evidence,
`rejected` for an explicit refusal, `withdrawn` for retraction and `superseded`
for an identified replacement. Preserve prior rationale and sources. Unknown
agreement is not approval. A status change alone creates no replacement link.
Neither a merged change nor a passing test establishes agreement.

See [worked examples](references/examples.md) for a user clarification, a code
finding, relation selection and the difference between a criterion and a test.
