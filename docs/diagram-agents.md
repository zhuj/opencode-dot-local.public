# Diagram and ArchiMate agents

This repository supplies two reusable OpenCode agents. They load the repository
skills on demand, select the relevant references, and carry a diagram task from
its stakeholder question through the requested deliverable.

| Agent ID | Use it for | Main skill path |
| --- | --- | --- |
| `archimate-designer` | Model meaning, alternatives, viewpoint sets, process/data/component layouts, baseline/target design, architecture review | `archimate` → `archimate-design`; `dot-local-archimate` or `archimate-tooling` for the destination |
| `dot-local-diagram-editor` | Existing or new saved views, canonical object reuse, placement, routing, groups, guarded edits, receipt recovery, export | `dot-local` → `dot-local-diagrams`; the matching notation companion |

The profiles are [archimate-designer](../.opencode/agents/archimate-designer.md)
and [dot-local-diagram-editor](../.opencode/agents/dot-local-diagram-editor.md).
They use `mode: all`, so each can be selected for a main session or delegated a
bounded task. The files contain no model or permission overrides; model
selection and permission enforcement remain with the configured environment.
These runtime agent profiles are separate from skill-local `agents/openai.yaml`
metadata.

## Start a task

From this repository's checkout, run:

```bash
opencode run --agent archimate-designer "Design a left-to-right order-processing view with shared data objects and application components. Define the view and layout contract."
```

```bash
opencode run --agent dot-local-diagram-editor "Inspect the current application cooperation view and repair overlapping routes. Preserve node positions and manual routes; save the authorized repair and report unresolved edges."
```

In the current OpenCode TUI, use `/agents` to select a profile. From another
agent, request a specialist in natural language, for example:

> Use the archimate-designer subagent to propose a view set for the supplied
> baseline and target models. Return a design only; keep the current model intact.

The exact native skill-tool argument schema varies by OpenCode generation. The
agents discover it instead of embedding a universal call. Supporting reference
contents are read after skill loading; they are not automatically included.

For persisted edits, the connected dot-local server must expose the appropriate
diagram operations and project. Discover its current catalog and schemas. An
installed agent or skill does not enable missing tools, change a model profile,
or grant writes. If the live destination is unavailable, the agents return a
concrete specification or artifact review and name the steps that remain unrun.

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
preferences can be resolved from the question. The agent asks only when an
unknown changes the architecture or authorized scope materially.

## Coordinate the two agents

The designer owns the semantic and visual specification. The editor owns the
write sequence when a live model is involved. Use one mutation owner per model
at a time, even if different views share its semantic objects or revision.

1. The initiator establishes user authority, current evidence, and the desired
   output. Review-only and persisted-edit tasks remain distinguishable.
2. The designer prepares the element/relationship inventory, view-set coverage,
   layout contract, alternatives, and acceptance criteria.
3. A bounded `execute-approved-design` message gives the editor the actual scope
   of user authorization and specification. The phase name does not itself
   authorize writes. The editor refreshes state before preparing changes.
4. If an editor instead needs semantic advice, it sends a `design-only` task and
   retains mutation ownership. That child returns its design without delegating
   execution back. A received execution handoff is not sent back to its author.
5. The editor discovers actual operation schemas, prepares and inspects the
   proposal, applies authorized work, recovers receipts if needed, and verifies
   saved state and rendered output.
6. The initiating agent reports the requested outcome with the returned evidence.
   Child completion and a readable diagram do not substitute for tool receipts,
   semantic validation, or stakeholder acceptance.

Use the [diagram handoff template](../.opencode/skills/dot-local/dot-local-diagrams/assets/diagram-handoff.md).
Its fields and phase labels are task-message content, **not an MCP request
schema**. Snapshot tokens document the state read; they must be refreshed when
stale. Do not send full project dumps when a bounded inventory and relevant view
are sufficient. Parallel work is suitable for independent research or design
alternatives, with no concurrent mutation of the shared model.

An explicit instruction to save or repair a diagram authorizes the necessary
in-scope changes, subject to existing policy. These profiles do not introduce an
extra blanket approval step. A denied host action, changed source authority, or
material scope expansion remains a real boundary to resolve.

## Expanded skill resources

| Resource | What it contributes |
| --- | --- |
| [Advanced layout scenarios](../.opencode/skills/archimate/archimate-design/references/advanced-layout-scenarios.md) | Coordinated views, dense shared objects, feedback and parallel behavior, nested boundaries, comparison and incremental layout |
| [View-set plan](../.opencode/skills/archimate/archimate-design/assets/view-set-plan.md) | Questions, inclusion rules, shared identity, anchors, coverage, and acceptance across a set of diagrams |
| [Diagram view workflows](../.opencode/skills/dot-local/dot-local-diagrams/references/view-workflows.md) | Read/review, saved-view creation, scoped changes, staged layout, multi-view consistency, and recovery |
| [Layout patterns](../.opencode/skills/archimate/archimate-design/references/layout-patterns.md) | Twelve compositions chosen by stakeholder question |
| [Layout corner cases](../.opencode/skills/archimate/archimate-design/references/layout-corner-cases.md) | Shared data, cycles, grouping, edge ambiguity, pins, and labels |
| [Dot-local ArchiMate layout recipes](../.opencode/skills/dot-local/dot-local-archimate/references/layout-recipes.md) | Actual typed-layout support, exact option discovery, and limits of generic flow |
| [Layered worked example](../.opencode/skills/archimate/archimate-design/references/layered-layout-example.md) | The same semantic model drawn as process-led bands and category columns |

These are advisory design practices. Language semantics belong to the selected
ArchiMate edition; host schemas govern tool input. Layout conventions and local
profile validation do not establish full ArchiMate conformance.

## Maintain and validate the profiles

Keep the prompts focused on role, routing, completion criteria, and handoff.
Put reusable semantic or layout guidance in the owning skill and link it from
that skill's task router. Prefer another bounded scenario and acceptance example
over duplicating the full skill in an agent prompt.

Validate skill changes with `bun run check:skills`. Parse each agent's YAML
frontmatter, check its referenced skill IDs/resources, and run representative
tasks with fresh context. To check runtime discovery, launch the installed
OpenCode version and confirm both profiles in `/agents`; then exercise the
connected server in an appropriate fixture project. Format checks and scripted
walkthroughs cannot demonstrate native discovery, live writes, receipt recovery,
or successful rendering.

The portable frontmatter here uses only `description` and explicit `mode: all`.
Current V2 supports it, and V1 documents the same fields. If adding policy or
model fields later, follow one generation's complete schema: V2 `permissions`
and `system` differ from V1 `permission` and `prompt`. Do not mix dialects or
hardcode provider/model variants into these portable profiles. Review source
documentation when upgrading OpenCode.

## OpenCode sources

Checked 2026-12-05 against primary documentation:

- [Agents](https://opencode.ai/docs/agents/): project locations, Markdown prompt body, modes, and model inheritance.
- [Skills](https://opencode.ai/docs/skills/): discovery, IDs, loading, and explicit reference reads.
- [CLI commands](https://opencode.ai/docs/cli/commands/): `opencode run --agent`.
- [TUI](https://opencode.ai/docs/cli/tui/): `/agents` selection.
- [Migration from V1](https://opencode.ai/docs/migrate-v1/): configuration dialect changes.
- [V1 agents](https://opencode.ai/v1/docs/agents/): common Markdown frontmatter subset.
