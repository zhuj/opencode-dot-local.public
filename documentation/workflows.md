# Workflows and feature guides

## Keep notes and track work

Use a Markdown progress record for a work log: record the next action, work
through it, and keep evidence in the same file. Use Markdown memory for
findings worth looking up on future work. New file memory records default to
draft; add scope and evidence before activating them. For an existing record,
read the current checksum before changing its status.

When you need a queue, tasks with subtasks, or dependency and completion gates,
use the structured task tools. A task lives in one queue and can depend on work
in other queues in the same project. `tasks_ready` evaluates the recorded
prerequisites; `tasks_transition` updates the lifecycle. Required checklist
stages, subtasks, dependency gates, and current definition-of-done evidence
can all affect completion. The server evaluates evidence recorded by callers;
it does not run your checks.

Start with the [task workflow and examples](../docs/tasks-subsystem.md), the
[task MCP reference](../skills/dot-local/dot-local-tasks/references/task-mcp-tools.md),
or the [file adapter reference](../skills/dot-local/dot-local/references/file-adapters.md).
The [storage guide](storage-and-maintenance.md#where-project-data-lives) explains
when to use each source.

## Connect decisions, requirements, and tests

Structree is the subsystem for project intent. Use it to record features,
requirements, scenarios, decisions, and evidence as linked objects. Open the
**Trace** tab on a supported object to see paths to its purpose or tests. An MCP
client can ask the same question by passing an existing feature ID to
`objects_trace({"type":"feature","id":"<feature-id>","mode":"both"})`.
Traces follow authored relationships. A linked test definition does not prove
that a test ran or passed.

| To… | Read |
| --- | --- |
| Resume a project or review its current intent before capturing updates | [Project context and discovery](../docs/project-context.md) |
| Build feature coverage, change impact, or decision and evidence views | [Structree view guide](../docs/structree-typed-views.md) and [trace tool reference](../skills/dot-local/dot-local-structree/references/traceability.md) |
| Look up observations or connect existing records across subsystems | [Project knowledge graph](../docs/project-knowledge-graph.md) |
| Query typed facts, evidence, and vocabulary | [Semantic workspace](../docs/semantic-workspace.md) |
| Inspect schemas, native relationships, and cross-domain references | [Subsystem objects](../docs/domain-objects.md) and [unified object tools](../docs/unified-objects.md) |

## Draw, review, and share diagrams

One object can appear in several saved views. Use those views to show a system
at different levels or put the same work on a board and a diagram. Positions,
routes, and pins belong to the view. Edit an object's fields through its
source form.

| To… | Read |
| --- | --- |
| Get around the editor or edit Markdown shown on objects | [Visual editor](../docs/visual-editor.md) and [Markdown object content](../docs/markdown-object-content.md) |
| Draw ArchiMate architecture, BPMN processes, or data flow diagrams, or combine types of work in one model | [Modeling workspace](../docs/modeling-workspace.md) and [diagram and ArchiMate workflows](../docs/diagram-agents.md) |
| Fill a view from existing objects or explore what connects a selection | [Fill a typed view](../docs/typed-view-prefill.md) and [generate a view from selection](../docs/selection-generated-views.md) |
| Show content from related objects or views | [Embedded content catalog](../docs/diagram-embedded-content.md) |
| Arrange objects or reroute lines | [Typed layouts](../docs/typed-view-layouts.md), [layered layout](../docs/layered-layout.md), and [live layout](../docs/live-layout.md) |
| Review proposed view updates, model changes, or duplicate objects | [Model evolution](../docs/model-evolution.md) and [object equivalence and merge](../docs/object-equivalence-and-merge.md) |
| Share a view or work scope | [SVG export](../docs/editor-preview-svg-export.md) and [Mermaid export](../docs/mermaid-export.md) |
| Edit a diagram through MCP | [Diagram tool reference](../docs/glsp-mcp.md) and [prepared changes and guarded writes](../docs/agent-interface.md) |

## Estimate and schedule work

- **Estimation trees** roll up optimistic, most likely, and pessimistic story
  points. Only explicit estimates contribute, and missing estimates remain
  unknown. See the [estimation guide](../docs/estimation-diagrams/README.md).
- **Planning Gantt** puts existing queued tasks on a timeline with phases,
  milestones, and dependencies. Planned dates are separate from task status,
  deadlines, and actual dates. See the [planning guide](../docs/planning/README.md).
- **SAFe planning** tracks portfolios, trains, teams, planning intervals,
  assignments, risks, and outcomes. For the authoritative PI board and dated
  observations, use `safe_pi_board`, `safe_outcome_history`, and
  `safe_record_observation`. The GLSP editor shows native records in **Sources &
  index**; placing an object from the SAFe palette does not create a native SAFe
  record. The [SAFe guide](../docs/safe-subsystem.md) includes an example plan and
  links to the [SAFe tool contracts](../src/subsystems/safe/docs/mcp-tools.md).

## Work with an agent in the editor

With the editor assets built, run
`bun run editor --project /path/to/project --agent auto`. Discovery tries
`opencode2` and `opencode` on `PATH` in that order. The external OpenCode
executable must be a stable release `>=2.7.0 <3.0.0`; it must also negotiate
ACP wire protocol version 1 and advertise HTTP MCP support. The probe does
not create a session or send a model prompt. If no runtime qualifies, the
editor still starts. Use `--agent-config <file>` for explicit trusted profiles.
The agent workspace is off by default and does not require the public `/mcp`
endpoint. Keep the editor on loopback.
The workspace journal is separate from project records. By default it is
stored under `$XDG_STATE_HOME/dot-local/editor-agent/`, or
`~/.local/state/dot-local/editor-agent/` when `XDG_STATE_HOME` is unset.

From an eligible parent conversation in its saved model and view, choose
**Start subagent…** and enter a prompt. The editor starts a separate linked
conversation with the parent's reviewed runtime and model selection. A linked
child cannot start another child. This is user-initiated editor behavior, not
provider-native delegation or automatic fan-out.

The [editor agent guide](../docs/editor-agent-workspace.md) covers the agent panel,
model selection, attachments, queued prompts, and change review. For agent-driven
diagram edits, the [agent interface](../docs/agent-interface.md) explains how to
prepare a batch, commit it with a request ID, and check the receipt after a lost
response.
