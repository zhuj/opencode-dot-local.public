---
name: togaf-architecture
description: Apply and tailor TOGAF architecture work with ArchiMate models. Use for architecture vision, stakeholders and concerns, capability and value-stream planning, baseline/target/gap analysis, transition roadmaps, requirements traceability, architecture governance, or combining TOGAF with Agile, BPMN, UML, C4, risk, and security practices. Produce decision-ready architecture evidence and explain how to read it; do not treat the ADM as a mandatory waterfall or claim that a diagram demonstrates compliance.
metadata:
  cross-skill-refs/optional: "archimate archimate-design"
---

# TOGAF architecture practice

## Purpose and boundaries

Turn an architecture question into an explicit decision, a defensible model, and an actionable change proposal. TOGAF supplies a method and governance context; ArchiMate supplies a modeling language. They can be used independently. Their official relationship is summarized in [sources](references/sources.md#t02).

This skill is an original practical playbook, not a reproduction of the TOGAF Standard. The research baseline is TOGAF Standard, 10th Edition, including publisher-listed 2025 updates, checked on 2026-11-27. Record the actual edition and document revisions used by the engagement. Read [sources and access limits](references/sources.md) before claiming that a particular rule is normative or current.

When ArchiMate modeling is needed and the companion is available:
Load skill `archimate`, then read `references/language-versions.md` from its returned base. Select an explicit modeling version before naming concepts, validating relationships, generating exchange files, or migrating a model.

For relationship questions:
Load skill `archimate`, then read `references/relationship-semantics.md` from its returned base.

If that skill is unavailable, continue the TOGAF method work using ordinary tables and clearly mark ArchiMate-specific validation as unresolved.

Do not make the language version determine the business method: gap analysis remains useful even if the selected metamodel has no dedicated Gap element. Use a change register or matrix and select only concepts supported by the chosen language version.

## Choose the work product

| User needs | Produce first | Read |
|---|---|---|
| Understand a business problem or decide whether architecture work is worthwhile | Scope and decision brief, stakeholders, success measures | [ADM playbook](references/adm-playbook.md) |
| Design a target or compare alternatives | Baseline evidence, options, targeted views, evaluation matrix | [Scenarios](references/scenarios.md) |
| Plan a transformation | Gap register, transition states, dependencies, sequenced work packages | [Governance and analysis](references/governance-and-analysis.md) |
| Review an architecture or an implementation | Requirements-to-evidence matrix, findings, decision record | [Governance and analysis](references/governance-and-analysis.md) |
| Integrate Agile, software design, processes, security, or other frameworks | Explicit responsibility and artifact boundaries | [Framework boundaries](references/framework-boundaries.md) |
| Establish or improve an architecture practice | Decision rights, service expectations, repository conventions, minimal review cadence | [ADM playbook](references/adm-playbook.md#tailor-the-practice) |

For detailed ArchiMate construction, load skill `archimate-design` when available. Otherwise use the core language skill and the procedures here. For interpreting an existing model, load skill `archimate`, then read `references/read-review.md` from its returned base. These are focused handoffs; do not load the whole suite by default.

## Working loop

1. **Identify the decision.** State who will decide, the choice they face, when they need it, and what happens if no change is made. Distinguish a request for explanation from authorization to change an operational system.
2. **Set the boundary.** Record enterprise scope, included products/services, jurisdictions when relevant, baseline date, target horizon, architecture level, exclusions, assumptions, and constraints. Use reasonable provisional assumptions when missing facts do not block useful progress.
3. **Choose concerns and evidence.** List the stakeholders, their questions, acceptable evidence, and the decision each view must support. Start with the smallest connected set of views that answers those questions.
4. **Establish the relevant baseline.** Reuse evidence and stable model identifiers. Separate observed facts, reported facts, assumptions, proposals, and approved decisions. Record source, owner, observation date, and confidence for material claims.
5. **Explore target options.** Include the existing arrangement or a minimal-change option when plausible. Explain benefits, constraints, consequences, uncertainty, and reversal cost. Do not choose a solution merely because it looks cleaner in a diagram.
6. **Compare and decide.** Apply explicit evaluation criteria. Preserve dissent and unresolved evidence. An architecture recommendation is a proposal until the authorized decision maker accepts it.
7. **Plan the change.** Identify gaps, dependencies, feasible transition states, work packages, affected consumers, migration/rollback needs, and evidence required at each transition.
8. **Connect to delivery and operation.** Link requirements and model elements to implementation work, tests, operational measures, and owners. Track deviations and whether the intended outcomes occurred. Refresh the architecture when evidence changes.

Use the ADM as a tailored, iterative method. Select phases and techniques appropriate to the question; record omissions and their reasons. Parallelize independent investigations while keeping architectural decisions coherent. Current official competency guidance explicitly includes tailoring, iteration, and partitioning [T03](references/sources.md#t03).

## Minimum useful output

Return a compact answer with the decision and recommendation first, then the evidence needed to assess it. For substantive work include:

- A scope and decision brief, with explicit assumptions and version pins.
- A stakeholder/concern/view mapping, using diagrams, catalogs, or matrices according to the question.
- Relevant baseline and target information with stable identifiers and temporal scope.
- Alternatives and trade-offs; explain why the preferred option meets the stated objectives.
- A gap and dependency register when change is proposed.
- Requirements, owners, acceptance evidence, open questions, and decision status.

Use [architecture brief](assets/architecture-brief.md) and [transition decision](assets/transition-decision.md) as optional starting structures. Remove irrelevant sections. A small decision may need a page and one matrix; a multi-domain transformation may need linked models and several increments.

## Reading and presenting architecture

Read the view title, scope, time/state, audience, legend, and version before interpreting arrows. Translate each material relationship into an ordinary sentence. Separate what a view explicitly shows from what its reader assumes. A view is a selected representation; missing content is not proof that the enterprise lacks it.

For a decision maker, present the business effect, options, consequences, and evidence gaps. For implementers, add contracts, dependencies, constraints, and verification expectations. Reuse the same underlying identities across these views. Do not give every stakeholder the entire repository.

## Review gate

Before handing over, check that the output answers the stated decision; every significant claim has evidence or an assumption label; baseline, target, and transition states are distinguishable; relationship meaning and direction match the pinned language; owners and evidence exist for consequential requirements; and migration dependencies are feasible. State what was checked, what was not checked, and what remains uncertain.

Do not equate syntactic validity with business correctness, an accepted architecture with an implemented architecture, or implementation with achieved benefits. Do not imply TOGAF, ArchiMate, security, or regulatory certification from this review.

## References

- [ADM playbook and tailoring](references/adm-playbook.md)
- [Practical scenarios and decision outputs](references/scenarios.md)
- [Governance, gap analysis, roadmaps, and traceability](references/governance-and-analysis.md)
- [Boundaries with adjacent frameworks and notations](references/framework-boundaries.md)
- [Source register, dates, and access limits](references/sources.md)
- [Architecture brief template](assets/architecture-brief.md)
- [Transition decision template](assets/transition-decision.md)
