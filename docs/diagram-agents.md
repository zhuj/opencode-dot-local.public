# Diagram and ArchiMate workflow skills

The dot-local MCP server shares these two skills. Load the one that matches the
task in the current session; no local agent profile is required.

| Workflow | Use it for |
| --- | --- |
| [ArchiMate designer](../skills/agent-workflows/archimate-designer/SKILL.md) | Model meaning, alternatives, viewpoint sets, process/data/component layouts, baseline/target design, and architecture review |
| [Dot-local diagram editor](../skills/agent-workflows/dot-local-diagram-editor/SKILL.md) | Saved views, canonical object reuse, placement, routing, groups, guarded edits, receipt recovery, and export |

## Start a task

For architecture design or review: Load skill `dot-local:archimate-designer`.
For connected diagram editing or verification: Load skill `dot-local:dot-local-diagram-editor`.
Then describe the stakeholder question, intended deliverable, and allowed effects.
Use the host’s native skill loader with its advertised argument schema. The IDs
above use the default MCP server name. If the server has a different configured
name, use the exact advertised ID from that same provider. Do not derive the ID,
substitute a local copy, or bypass a denied load. Load any routed companion and
read the requested references relative to the base returned by the host.

These workflows are skills, not OpenCode agent profiles. Loading a skill does
not select a model or menu entry, grant permissions, change model profiles, or
enable missing tools.

Persisted editing requires a connected server exposing the appropriate project
and operations. Discover its current catalog and schemas. If the destination
is unavailable, provide a concrete specification or artifact review within
existing authority and name the steps that remain unrun.

## Ask for a useful result

| Scenario | Example request | Expected result |
| --- | --- | --- |
| Process spine with category bands | “Place order processes left-to-right; put shared data below and their application components in a separate band.” | Explicit x-axis progression, y-axis categories, preserved Access/Assignment directions, feedback routes, and host-supported placement plan |
| Three category columns | “Compare which processes use which data and which components perform them; use process / data / component columns.” | Category-driven columns, clear edge direction, local ordering, and a distinction from a temporal flow |
| Dense shared data | “Review access by 25 processes to 18 records, then show two critical journeys in detail.” | Coverage table or supported matrix lens plus focused views with shared IDs; missing access evidence stays unknown |
| Incremental editing | “Add one exception handler to this saved view; preserve these pinned occurrences and manual routes.” | Fresh snapshot, bounded semantic/membership/geometry changes, drift check, and honest no-fit diagnostics |
| Baseline and target | “Compare the current and target order service and show the coexistence period.” | Aligned small multiples, explicit identity continuity, a transition view, and visible introduction/retirement |
| Cross-boundary deployment | “Show which application behavior depends on each failure domain without hiding cross-boundary dependencies.” | Bounded deployment and dependency views; semantic containment and visual framing checked separately |
| Review only | “Review the supplied SVG and inventory; do not persist edits.” | Evidence-backed semantic and visual findings, proposed corrections, and a clear statement of what cannot be checked from an image |

Supply existing model/view IDs, the language edition, stakeholder question,
architecture state, and fixed geometry when known. Missing routine layout
preferences can be resolved from the question. Ask only when an unknown
materially changes the architecture or authorized scope.

## Coordinate design and execution

A single eligible session can design and execute within existing authority. Use
one mutation owner per model at a time, even if different views share its
semantic objects or revision. Only when separately authorized and useful, hand
off a bounded phase to an eligible host worker that can act within the same
authority. Instruct the worker to load the exact advertised skill for the phase.

1. Establish user authority, current evidence, and the intended deliverable.
   Keep review-only work and persisted editing distinct.
2. Produce the element/relationship inventory, view-set coverage, layout
   contract, alternatives, and acceptance criteria.
3. For `execute-approved-design`, pass the specification and actual authorized
   scope. Name the editor as sole mutation owner for the assigned stages. The
   editor refreshes state before preparing edits and does not delegate back.
4. For a bounded `design-only` consultation, the caller keeps mutation
   ownership. The consultant returns design advice without preparing changes,
   mutating, or delegating execution back.
5. The mutation owner discovers the actual schemas, prepares and inspects the
   exact proposal, applies authorized work, recovers receipts if needed, and
   verifies the saved state and rendered output.
6. Report the evidence actually returned. Child completion and a readable
   diagram do not substitute for receipts, semantic checks, or acceptance.

Use the [diagram handoff template](../skills/dot-local-diagrams/dot-local-diagrams/assets/diagram-handoff.md).
Its fields and phase labels are task-message content, **not an MCP request schema**
or write authorization. Snapshot tokens document what was read; refresh them
when stale. Share a bounded inventory instead of a full project dump. Independent
research or alternatives may run in parallel; mutations and receipt recovery
must not race. If optional specialization or delegation is unavailable, use the
supported workflow yourself only with existing authority and required evidence.
A denied load or tool action blocks the dependent operation; never route around it.

An explicit instruction to save or repair a diagram authorizes the necessary
in-scope changes, subject to existing policy. These workflows do not introduce an
extra blanket approval step. A denied host action, changed source authority, or
material scope expansion remains a real boundary to resolve.

## Expanded skill resources

| Resource | What it contributes |
| --- | --- |
| [Advanced layout scenarios](../skills/enterprise-architecture/archimate-design/references/advanced-layout-scenarios.md) | Coordinated views, shared coverage, feedback semantics and state comparison |
| [View-set plan](../skills/enterprise-architecture/archimate-design/assets/view-set-plan.md) | Questions, inclusion rules, shared identity, anchors, coverage, and acceptance across a set of diagrams |
| [Diagram view workflows](../skills/dot-local-diagrams/dot-local-diagrams/references/view-workflows.md) | Read/review, saved-view creation, scoped changes, staged layout, multi-view consistency, and recovery |
| [Layout patterns](../skills/enterprise-architecture/archimate-design/references/layout-patterns.md) | Twelve compositions chosen by stakeholder question |
| [Layout corner cases](../skills/enterprise-architecture/archimate-design/references/layout-corner-cases.md) | Composition decisions for shared data, loops, mixed granularity and boundaries |
| [Geometry workflow](../skills/enterprise-architecture/archimate-diagram-layout/references/geometry-workflow.md) | Placement, routes, pins, incremental change and inspection |
| [Layout repairs](../skills/enterprise-architecture/archimate-diagram-layout/references/layout-repairs.md) | Crossings, nesting, repeated occurrences, port and label conflicts |
| [Dot-local ArchiMate layout recipes](../skills/dot-local-diagrams/dot-local-archimate/references/layout-recipes.md) | Actual typed-layout support, exact option discovery, and limits of generic flow |
| [Layered worked example](../skills/enterprise-architecture/archimate-design/references/layered-layout-example.md) | The same semantic model drawn as process-led bands and category columns |

These are advisory design practices. Language semantics belong to the selected
ArchiMate edition; host schemas govern tool input. Layout conventions and local
profile validation do not establish full ArchiMate conformance.

## Maintain and validate the workflows

Keep phase boundaries, routing, and completion criteria in the workflow skills.
Maintain semantic and layout guidance in its owning skill rather than duplicating
the workflow in a host-specific agent profile.

Validate with `bun run check:skills`. Check the published skill IDs and resource
paths. Runtime discovery and representative operations in a fixture project are
separate checks, if authorized. Static validation does not prove live discovery,
permission to write, receipt recovery, or successful rendering.

## OpenCode V2 sources

Primary documentation:

- [Agents](https://opencode.ai/docs/agents/): project locations, Markdown prompt body, modes, and model inheritance.
- [Skills and path-derived IDs](https://opencode.ai/docs/skills#ids): discovery, IDs, loading, and explicit reference reads.
- [CLI commands](https://opencode.ai/docs/cli/commands/): local compatibility options.
- [TUI](https://opencode.ai/docs/cli/tui/): local agent selection.
