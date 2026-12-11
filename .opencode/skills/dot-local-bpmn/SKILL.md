---
name: dot-local-bpmn
description: Read, review, or author BPMN process and collaboration models in dot-local MCP. Use for participants, events, activities, gateways, message and sequence flows, and data associations in the dot-local BPMN profile; not for process deployment, simulation, or BPMN XML interchange.
metadata:
  cross-skill-refs/requires: "dot-local-diagrams"
---

# BPMN with dot-local

Load `dot-local-diagrams` for capability checks, model/view discovery, exact type IDs, and guarded edits. Use the [OMG BPMN 2.0.2 specification](https://www.omg.org/spec/BPMN/2.0.2) for semantics: §7.6 for connection rules, §§9.3–9.4 for pools and messages, and Chapter 10 for process elements. The observed `bpmn@1.0.0` is a dot-local modeling subset, not an OMG conformance class. It does not run a process, validate BPMN XML, or prove token behavior or liveness.

1. Define the process start/end, participants, collaboration boundary, and exceptions. Use a process for internal behavior, a participant for an independent party, and a lane for responsibility within the process or participant. Read the actual model before deciding what is missing. For new models, use `diagram_create_model` with the explicit profile pin only when persistence is requested.
2. Retrieve `diagram_get_model_profile` and `diagram_get_operation_schema`. Resolve exact composed types and fields. Local catalog examples include `participant.processId`, `task.processId` / `participantId` / `laneId`, `boundary-event.activityId`, and `call-activity.calledProcessId` (inside the entity's `properties`). These are model-local semantic IDs, not names, occurrence IDs, or native work IDs. Validate referenced elements and containment rather than inferring from drawing positions.
3. Keep `sequence-flow` within one process or subprocess scope. Use `message-flow` across participants, not between lanes of one participant. Data input association points from data to the consumer and output association from the producer to data; neither controls execution. Check intended endpoints in the live relationship tool. Review event and gateway choices, conditions/defaults, boundary attachments, and branches manually as well as with `diagram_validate_model` after authorized edits.
4. Build a minimal semantic batch, then place existing objects in the appropriate process or collaboration view. Run `diagram_preview_changes` and apply only the reviewed batch with its original guard. If a construct is unavailable, report the modeling gap, not a substituted universal arrow presented as BPMN.

Report the modeled scope, profile pin, assumptions, any omitted constructs, and whether validation was local or external. Cite [OMG's conformance description](https://www.omg.org/spec/BPMN/2.0.2/PDF) for conformance questions, not the dot-local profile version.

For a model operation example: Load skill `dot-local-diagrams`, then read `references/recipes.md` from its returned base.
