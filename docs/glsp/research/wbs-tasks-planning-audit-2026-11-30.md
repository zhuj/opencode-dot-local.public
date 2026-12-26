# Work breakdown, Tasks and Planning review — 2026-11-30

## Result and scope

The current vocabularies and native task operations provide the concepts needed for their documented purpose. This review found no concrete endpoint error or missing concept that justifies adding another node or relationship type. The changes in this work are presentation defaults and a read-only task-kind projection. Source schemas, IDs, relationships, workflow rules and date conventions remain unchanged.

| Subsystem | Existing semantic boundary | Result |
| --- | --- | --- |
| WBS | Six model-local types: project, phase, deliverable, control account, work package and planning package; one `decomposes` relation with a single-parent forest constraint. | Retain all six types, endpoint pairs and constraints. WBS nodes are scope records, not native tasks. |
| Tasks | A `task_queue` native type and an optional versioned task contract on the canonical Progress `work_item`. Nine task kinds refine the contract. | Do not create a second Task node type or duplicate source identity. Parentage, start dependencies, finish dependencies and informational links keep their existing meanings. |
| Planning | Four model-local types: scope, phase, milestone and syncpoint. Tasks reuse `progress:work_item` through an explicit node reference. | Retain grouping, scheduling, precedence, readiness requirements and informational relations. Calendar dates do not establish workflow completion or business acceptance. |

## Evidence and ontology checks

Local authorities reviewed include `src/subsystems/wbs/README.md` and `vocabulary.ts`; `src/subsystems/planning/vocabulary.ts` and `contracts.ts`; `src/subsystems/tasks/contracts.ts`, `registry.ts`, `relations.ts`, `inventory.ts`, `membership.ts`, and `planning-display.ts`; the Progress work-item schema and registry; and the task workflow/MCP references in `.opencode/skills/dot-local/references/`. Existing notation, planning composition/domain, task guards and task mutation tests describe the supported scenarios.

The public [PMI article on applying WBS to the project lifecycle](https://www.pmi.org/learning/library/applying-work-breakdown-structure-project-lifecycle-6979) distinguishes deliverable-oriented scope decomposition from activities, dependencies and schedules. Its 100% rule concerns completeness of the described work; a graph's lack of cycles does not prove that completeness. This is a historical PMI article, not a claim of conformance to the latest paid standard.

[NASA's PP&C glossary](https://www.nasa.gov/ocfo/ppc-corner/ppc-glossary/) and [GAO's Cost Estimating and Assessment Guide, chapter 18](https://www.gao.gov/assets/gao-20-195g.pdf) distinguish control accounts, detailed work packages and future planning packages. They support the existing control-account-to-package endpoints. Future scope can be detailed into work packages over time; that does not require retaining a planning-package parent or introducing a new decomposition rule in this editor.

The [2025 NASA WBS Handbook catalog record](https://ntrs.nasa.gov/citations/20250006071) was verified. Its full DOCX was not reviewed in this audit. The linked DoD EVM definitions page did not return content, so it was not used as evidence. This audit does not claim certification against those publications.

Task and Planning rules are the application's documented semantics. Parent and child tasks share a queue; typed dependencies may cross queues within one project. `is-blocked-by` gates starting and finishing, `requires-to-finish` gates finishing, and `relates` is informational. Planning `precedes` separately expresses FS/SS/FF/SF calendar constraints. A syncpoint uses current, explicit evidence and its all/any/quorum policy; its symbol is not an approval or a completed-state indicator.

## Graph projection boundary

The generic source graph follows registered source relations: queue-to-project, work-item parent references and start dependencies. The existing `tasks_tree` projection additionally reports project-to-queue, queue-to-task, parent-to-child, finish dependencies and informational task links. This distinction is already documented under “Use the existing GUI and graph” in the task workflow reference. A missing generic-graph edge is therefore not evidence that the task has no such relationship.

This review retains that intentional boundary. Adding a full task-graph projection would be a separate feature, with explicit edge direction, native write ownership and task guards; it must not be approximated by relaxing Progress's standalone relation registry.

## Visual mapping

These are original application conventions, not standard-mandated WBS or scheduling symbols. The existing shells remain unchanged. The same restrained palette and shared glyph finish are used across the diagram, miniature preview, palette and SVG export.

| Types | Family | Form and glyph |
| --- | --- | --- |
| WBS Project; Planning Scope | Scope / slate | Existing rounded shell; folder |
| WBS Phase; Planning Phase | Scope / slate | Existing rectangular shell; layers |
| WBS Deliverable | Work / blue | Document; document mark |
| WBS Work Package | Work / blue | Rounded shell; package |
| WBS Control Account | Coordination / violet | Component; chart/ledger |
| WBS Planning Package | Coordination / violet | Rectangle; calendar. Future planned scope is not an experiment. |
| Planning Milestone | Direction / amber | Existing diamond; milestone/flag |
| Planning Syncpoint | Coordination / violet | Existing hexagon; converging inputs |
| Native Task Queue | Scope / slate | Existing hexagon; queue |
| Native Work Item | Work / blue | Existing rounded shell; task list |
| Queued Task, Epic, Feature, Story, Bug, Issue, Improvement, Chore | Work / blue | Same rounded source-record shell; distinct task-kind mark and explicit type caption |
| Queued Spike | Discovery / peach | Same rounded source-record shell; discovery mark and explicit type caption |

Task-kind decoration requires canonical native Progress ownership, a complete source observation, matching source type, nonblank source and queue IDs, and one of the nine known task kinds. Unqueued work, partial observations and foreign lookalike types retain their ordinary appearance. Status does not recolor a type; completed work is not automatically green, and Bug is not automatically red. A type caption such as `Task · Bug` distinguishes a task kind from the similarly named Structree or SAFe object.

Explicit shape, color, fill and icon overrides survive task-kind decoration. The task keeps its source ID, type ID, schema and ports. The source/slot presentation continues to use its existing generic source card.

## Verification

`src/diagrams/__tests__/planning-notation.test.ts` covers exact native scoping, all nine task kinds, malformed and partial observations, unchanged WBS/Planning semantic contracts and shells, static/live source-default parity, explicit override preservation, and source/slot mode behavior. Existing notation, Planning composition/domain and Tasks guard/mutation tests provide the regression checks for domain behavior.

The focused checks passed all 46 tests across those six files after integration.
