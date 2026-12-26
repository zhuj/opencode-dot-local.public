---
name: archimate
description: Read, explain, classify, and review ArchiMate enterprise architecture models and diagrams; choose language versions, interpret elements and relationships, trace impacts, and plan migration between ArchiMate 3.2 and 4. Use for ArchiMate questions, diagram interpretation, semantic reviews, model inventories, viewpoint analysis, and version or conformance investigations. Use archimate-design for substantial new designs, archimate-tooling for model-file automation, and togaf-architecture for architecture engagement or ADM governance.
metadata:
  cross-skill-refs/requires: "archimate-diagram-layout"
  cross-skill-refs/optional: "archimate-design archimate-tooling togaf-architecture"
---

# ArchiMate

Make the model answer a named stakeholder's question. Establish its language,
scope, architecture state, and evidence before interpreting its arrows.

## Start with a version and a question

Read [language versions](references/language-versions.md) before applying language
rules. The research baseline is **2026-11-27**. It verifies v4 release facts and
publicly documented changes; it does not contain the complete v4 normative
relationship matrix. Keep an existing model's declared edition unless migration
is part of the task. Never silently label a 3.2 file, palette, or validator as v4.

Determine these facts from supplied material before asking the user:

| Input | Record |
|---|---|
| Purpose | Decision or question; stakeholder; desired output |
| Scope | Enterprise/system boundary; included organizations; granularity |
| Time | Baseline, target, transition, or explicitly dated operational state |
| Language | Edition; source of declaration; extensions and notation |
| Evidence | Native model, exchange file, image, prose, code, or interviews |
| Destination | Human explanation, editable model, review, analysis, or migration |

If something is unknown, state it and continue independent work. Ask only when
the missing fact would materially change the result. An image can support a
careful reading; it usually cannot establish repository identity, hidden
relationships, or full conformance.

## Route the work

| Task | Read or invoke |
|---|---|
| Select a concept; distinguish service, interface, process, component, data | [Element selection](references/element-selection.md) |
| Read arrow direction; choose a relation; assess an inference | [Relationship semantics](references/relationship-semantics.md) |
| Explain a diagram, audit a model, answer impact/coverage questions | [Read and review](references/read-review.md) |
| Organize identities, evidence, states, views, and ownership | [Model repository](references/model-repository.md) |
| Relate ArchiMate to other methods and notations | [Architecture ecosystem](references/ecosystem.md) |
| Check v4 status, legacy vocabulary, migration, or access limits | [Language versions](references/language-versions.md) and [version sources](references/version-sources.md) |
| Check vocabulary and practice sources | [Source register](references/sources.md) |
| Create, review or tidy a diagram, including “make this readable” | Load skill `archimate-diagram-layout` for placement and rendered acceptance criteria |
| Design architecture or choose a view set | Invoke `archimate-design` when available |
| Import, export, automate, or validate files | Invoke `archimate-tooling` when available |
| Tailor ADM work, roadmaps, requirements, or governance | Invoke `togaf-architecture` when available |

Companion skills are task routes, not prerequisites for reading. If one is absent,
continue the work supported here and identify the specialized operation that
remains unavailable.

## Read in four passes

1. **Orient.** Identify the question, boundary, edition, time horizon, legend,
   visible types, and uncertain labels. Distinguish an element from its
   appearance in a particular view.
2. **Translate.** Turn important relationships into short sentences with source,
   verb, target, and attributes. Keep a transcription ledger for images. Do not
   infer a type from color alone.
3. **Trace.** Follow relations meaningful to the question. Explain purpose,
   supplied behavior, responsible structure, information, technical support,
   and change where present. Mark absent evidence rather than inventing a chain.
4. **Assess.** Separate model assertions from interpretation, hypotheses,
   semantic defects, missing evidence, and design recommendations.

Use [the review template](assets/model-review.md) for substantial reviews. For a
small diagram, return a concise explanation and material uncertainties.

## Review the model and the architecture separately

Check identity/reference integrity, language rules, real-world truth, and
stakeholder usefulness as different questions. A well-formed model can describe
a poor design; a good idea can be represented incorrectly. Name the rule source
and edition behind formal findings. Otherwise call the issue a modeling
convention, plausible concern, or unverified question.

Do not infer runtime data flow from Serving, causality from Association, ownership
from screen position, or a valid derived relationship from arbitrary reachability.
Preserve meaning when fixing a model. Do not weaken every invalid relation to
Association just to make a validator pass.

For diagram layout, distinguish semantic elements/relations, their occurrences
in a view, and their geometry. A band, nearby box, shared edge route, or nested
shape is not evidence of a relationship by itself. Read-access arrowheads may
face the accessor even though stored source/target remain accessor/object.
Keep a layout-only change separate from a semantic repair.

For complex layout or repair, when the optional design skill is available:
Load skill `archimate-design`, then read `references/layout-workflow.md` from its returned base.
If that skill is missing, explain the geometry issues using these invariants
and identify the missing pattern guidance. Continue the supported semantic review.

## Produce a reviewable result

For substantive work include:

- The question answered and declared version/scope.
- A plain-language account of important model assertions.
- A small element/relationship table or selected view when useful.
- Findings with affected IDs, evidence, consequence, and proposed repair.
- Assumptions and unresolved questions, plus exactly what validation ran.

Use stable IDs in editable outputs and references. Reuse elements across views.
Keep authoring recommendations distinct from standard requirements. Use a native
ArchiMate renderer for exact notation; label Mermaid or generic boxes as an
explanatory rendering rather than a conformant ArchiMate diagram.

## Maintain the knowledge

Recheck primary sources for new releases, tool capabilities, formal conformance,
or exact migration semantics. Follow the version reference's update procedure.
Record source date, edition, and access level. Never turn a catalogue description
or an inaccessible document into a claim of full review.
