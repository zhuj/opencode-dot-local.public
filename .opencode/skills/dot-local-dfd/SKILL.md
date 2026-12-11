---
name: dot-local-dfd
description: Read, review, or author Data Flow Diagrams through dot-local MCP. Use for system boundaries, logical or physical data movements, external entities, processes, data stores and context/detail views. Not a control-flow, BPMN, or compliance-validation skill.
metadata:
  cross-skill-refs/requires: "dot-local-diagrams"
---

# Data Flow Diagrams with dot-local

Load `dot-local-diagrams` for capability checks, model/view discovery, and guarded edits. Use [IBM's DFD guide](https://www.ibm.com/think/topics/data-flow-diagram) for logical/physical diagrams and common structured-analysis notation. [UKHSA's DFD guidance](https://www.gov.uk/government/publications/accessing-ukhsa-protected-data/approval-standards-and-guidelines-data-flow-diagram) illustrates context-first decomposition and compares notation styles; its approval requirements are specific to UKHSA protected-data applications. The observed `dfd@1.0.0` is a local profile, not claimed conformance to either notation or an approval standard.

1. Name the system boundary, external producers/consumers and the question. Decide whether the model is logical (what data changes) or physical (how actual systems/store instances handle it). Begin with a context view; decompose only where the question requires detail. Reconcile external inputs/outputs between levels manually; the view presets do not enforce a single context process, cross-view balancing, or decomposition.
2. Use `diagram_get_model_profile` for the live IDs behind `external-entity`, `process`, `data-store`, and `data-flow`. Name processes with a transformation verb and stores/flows with data nouns. `data-flow` points from sender to receiver; at least one endpoint is a DFD process. Check allowed endpoints via `diagram_get_relationship_options`. Never replace a denied store-to-store or external-to-store link with a control-flow arrow to get past validation.
3. For a flow, set `relationship.properties.data` to the information carried: one nonblank line, at most 256 characters. Optional `description` and `format` add context; use `format` only where known or explicitly proposed. No temporal order follows from arrow direction. Example: `Submitter → Validate request` carries `Request details`; `Validate request → Request store` carries `Validated request`.
4. Preview the batch with the snapshot's original token, apply only when authorized, and run `diagram_validate_model` on the committed model. Use separate views and stable semantic IDs where objects represent the same things; manually check whether each view answers its intended question.

Report system boundaries, logical/physical scope, important flows, balance gaps, and the profile/validator actually used. A labeled data path is not proof that it runs, is secure, or meets regulatory requirements.

For a model operation example: Load skill `dot-local-diagrams`, then read `references/recipes.md` from its returned base.
