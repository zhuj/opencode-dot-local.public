# Framework and notation boundaries

Use this reference to decide which artifact or method owns a question. The mapping below is an original integration guide; it is not an official equivalence mapping between metamodels.

## Keep method, language, model, and evidence distinct

| Item | Role in the work | What it does not establish by itself |
|---|---|---|
| TOGAF | Organize and govern architecture work and its development | A particular notation, a complete model, or successful delivery |
| ArchiMate | Express architecture concepts and relationships in a common language | A development lifecycle, an exhaustive operational design, or compliance |
| Model | Maintain identified architecture facts, proposals, and relationships | Truth without provenance or correctness merely because a tool accepts it |
| View | Answer selected concerns using part of the architecture description | Completeness of the underlying enterprise |
| Evidence | Support or challenge a claim about architecture or outcomes | Authority to make the decision |
| Decision record | Preserve choice, rationale, consequences, and status | Proof that the decision was implemented |

The official Open Group comparison supports the first two roles [T02](sources.md#t02). For all other rows, these are working distinctions used by this skill.

## Combine with adjacent practices

| Practice or notation | Good handoff from architecture work | Integration convention |
|---|---|---|
| BPMN | Detailed business-process execution, branching, messages, exceptions | Keep a link from architecture-level behavior to the detailed process; do not assume a one-to-one mapping |
| UML | Software structure, interaction, state, or deployment details | Link the relevant application responsibility to its design artifacts and preserve abstraction level |
| C4 | Software system context, containers, and components for engineering communication | Cross-reference shared identities and explain where C4 containers differ from chosen ArchiMate types |
| ADRs | A consequential design choice and its alternatives | Reference affected requirements and architecture IDs; preserve decision status |
| Agile/product delivery | A bounded outcome and architectural constraints | Connect architecture decisions to backlog work and evidence; revisit models as the product evolves |
| Threat modeling / risk analysis | Identified information, responsibilities, trust boundaries, and business effects | Preserve specialist assumptions, analysis, controls, and evidence outside simplistic graph reachability |
| IT service/operations practice | Support ownership, service dependencies, operating expectations | Reconcile architecture with observed configuration, incidents, and operational change |
| Data modeling and contracts | Business meaning, ownership, lifecycle, and consumers | Maintain links to schemas and contracts; do not confuse a business concept with one table |
| Quantitative optimization | Explicit options, objectives, constraints, and evidence | Use a suitable analysis method; report feasibility and sensitivity, not only the chosen option |

ArchiMate 101 discusses the transition from architecture coherence to specialized detail, including UML and BPMN [T09](sources.md#t09). The remaining mappings are practical recommendations. They do not claim standards-defined transformations.

## Use Agile without losing architectural coherence

The official guide set includes enterprise agility and digital transformation [T05](sources.md#t05), and the broader catalog lists Applying the TOGAF ADM using Agile Sprints [T01](sources.md#t01). The following workflow is an original integration pattern:

1. Agree the outcome, boundary, known constraints, and decision owners before the increment.
2. Investigate high-consequence or hard-to-reverse uncertainty early, with spikes or evidence gathering.
3. Keep target architecture provisional where later learning is valuable.
4. Deliver a coherent increment that can operate with the remaining baseline.
5. Review evidence continuously and record material deviations explicitly.
6. Update accepted architecture and transition assumptions after learning; retire stale views.

Avoid equating an ADM phase with a sprint. An iteration may revisit several architecture questions; one architecture question may need several delivery increments. Also avoid using “Agile” to leave shared dependencies, service contracts, or ownership decisions permanently unresolved.

## Reference models and industry frameworks

Treat a reference model as a reusable vocabulary and candidate structure. Record its name, version, purpose, licensing/access context, adopted subset, and local changes. Compare it with the organization's actual operating needs before adopting it. A recognized label does not make a reference model appropriate for every enterprise.

If a user names an industry framework, obtain its actual current documentation before asserting mappings. Model a crosswalk with `source concept`, `target concept`, `relationship of meanings`, `scope`, `evidence`, and `unresolved differences`. Use “exact”, “narrower”, “broader”, or “overlap” only when supported; do not force every concept into equivalence.

## Extensions and informal diagrams

Document extensions and presentation conventions. A custom property can capture organization-specific information without pretending to introduce a new standard concept. If an informal diagram is more useful to a stakeholder, label its notation and state which underlying model claims it represents.

When converting between notations, preserve semantics and traceability ahead of appearance. Record lost concepts, collapsed relationships, unsupported metadata, and manual decisions. A visually similar exported diagram may represent a materially different model.
