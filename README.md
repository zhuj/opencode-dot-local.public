# dot-local for OpenCode

dot-local combines filesystem-backed project memory and progress with a structured
object registry, project task queues, search, graph operations, and workflow tools. Use it through MCP
or the local visual object editor. Markdown and subsystem YAML/JSON sources are authoritative; SQLite
indexes and materialized graphs are derived views.

The repository includes companion OpenCode skills. Start with the
[dot-local skill](.opencode/skills/dot-local/dot-local/SKILL.md) for storage and tool selection,
[task management](.opencode/skills/dot-local/dot-local/references/task-workflows.md) for structured project
queues and tasks,
[progress tracking](.opencode/skills/progress-tracking/SKILL.md) for file work
records, and [project memory](.opencode/skills/project-memory/SKILL.md) for durable
file knowledge. Use the [SAFe guide](docs/safe-subsystem.md) for portfolio,
ART, Planning Interval, outcome, and risk planning linked to the same work sources.
Detailed implementation review and further proposals are in
[the review report](docs/review-2026-11-10.md).

Use the [diagram and ArchiMate agents](docs/diagram-agents.md) for reusable
`dot-local-diagram-editor` and `archimate-designer` profiles, coordinated view
sets, advanced layout scenarios, and design-to-edit handoffs.

## Run locally

The package requires Bun **1.4.5 or newer**. Install the pinned dependencies and
build the entry points used by the included OpenCode configuration:

```bash
bun install --frozen-lockfile
bun run build
```

For a local setup without an embedding model:

```bash
bun src/cli.ts serve --config examples/fulltext.config.json --profile ordinary-capture
```

This is a stdio MCP server. The included
[OpenCode configuration](.opencode/opencode.json) launches `dist/cli.js` with the
fulltext example from this checkout. Rebuild after source changes when using
that configuration. For another project, set its working directory and source
paths deliberately; do not reuse this checkout's source paths unintentionally.

Add `--tool-catalog minimal` for discovery and read basics, or combine task
catalogs with `--tool-catalog development,knowledge`. `core` stays unchanged and
`full` remains the default. See [MCP tool catalogs](docs/tool-catalog.md) for
examples and how catalogs interact with workflow profiles.

`bun run start:stdio` starts the stdio MCP server with `object-mcp.config.json`,
which enables ONNX embeddings.
Both shipped configurations enable the file memory and progress adapters.
Unqualified `serve` uses built-in defaults plus an existing working-directory
`.local/.config.yaml`. File progress is on by default; file memory remains opt-in.

## Portable Bun project

Build a portable CLI/editor project with optimized shared application code:

```bash
bun run build:portable
```

The default full variant preserves local ONNX and the application's other feature
paths. For a lean variant that intentionally removes the entire
Transformers/ONNX/Sharp stack and local ONNX support:

```bash
bun run build:portable --without-onnx
```

Both variants retain SQLite and sqlite-vec, editor/agent integration and maintenance
tools. Copy the complete `dist/portable/` directory to the destination. It contains
`package.json`, `cli.mjs`, `editor.mjs`, `libs/common.js`, required
`libs/*-worker.js` files, separate `libs/jq.wasm` and `libs/libavoid.wasm`,
`assets/` and `licenses/`. Install its runtime packages on the destination, then
launch either entry without a source checkout:

```bash
cd /path/to/portable
bun install
bun cli.mjs --help
bun editor.mjs --project /path/to/project
bun cli.mjs doctor --project /path/to/project --check
```

The generated manifest pins runtime dependencies and sets `trustedDependencies`
to an empty list. Bun installs the packages and their available native/platform
builds on the destination without running dependency lifecycle scripts. The full
variant uses the shipped CPU ONNX runtime; CUDA providers are not automatically
downloaded. Optional GPU installation and compatible drivers/system libraries
remain separate. The lean variant installs no Transformers, ONNX or Sharp.

Linux is the primary full-feature target; Linux x64/glibc is the tested platform.
macOS is best effort and untested. If its installed ONNX runtime is unsupported,
use `--without-onnx` when local ONNX is not needed. Bun **1.4.5 or newer** and the
remaining native dependencies must support the destination; this does not
promise every Linux architecture/libc or GPU configuration.

No host native binaries are embedded in the application bundle. Keep the generated
directory layout intact and install dependencies on each target instead of copying
`node_modules` between different platforms. Browser `/assets/*.wasm` requests use
the separate packaged WASM files; an explicit `--assets` directory must supply its
own complete browser tree and WASM. Model weights, agent executables, credentials
and configured external services remain supplied by the project/host. Build and
smoke commands do not upload or publish anything.

See the [portable build guide](docs/portable-build.md) for the directory contract,
installation, maintenance commands and `bun run smoke:portable` verification.

## GLSP editor

Build and start the Eclipse GLSP editor:

```bash
bun run build:editor
bun run start --project /path/to/project
```

Open `http://127.0.0.1:3210`. The same process serves the browser, HTTP API,
and GLSP WebSocket. Without `--project`, it opens the current project.
`bun run start` and `bun run editor` launch the same editor; `bun dist/editor-cli.js`
is the compiled entry point and `dot-local-editor` remains the package executable.
`--host` and `--port` select the listener, for example:

```bash
bun run start --host 0.0.0.0 --port 3210
```

The editor starts without MCP by default. It uses project defaults and the
project's `.local/.config.yaml`; pass `--config <file>` to select a JSON config.
Project-local configuration is trusted operator input: it can select SQLite
native extensions and embedding providers/endpoints, so only run the server
in projects whose `.local/.config.yaml` you have reviewed. Embedding model
files already present in a local cache are likewise trusted as-is; the
offline snapshot path checks presence, not content integrity.

To serve MCP alongside the editor on the same host and port:

```bash
bun run start --project /path/to/project --mcp --tool-catalog core
```

Connect an MCP HTTP client to `http://127.0.0.1:3210/mcp`. The endpoint wraps the
same tool registration used by stdio in a stateless HTTP transport and shares the
editor's source runtime and model service. `--host` and `--port` apply to both.
Omit `--tool-catalog` for the full catalog. An explicit selection accepts the same
names and combinations as stdio. `--mcp` requires project/config mode; the legacy
`--storage` mount does not expose MCP.

The workspace supports models with multiple notation systems, shared objects
across views, editable source forms, and schematic layouts. Native records remain
Markdown under `.local/objects/`. Graph nodes and edges live in
`.local/objects/graph/<owner>/`. Models share the canonical objects but keep
their settings and views separately in `.local/models/<model-id>/`.
See [subsystem objects and relationships](docs/domain-objects.md) for the common
node/edge contract, strict subsystem schemas, cross-domain links, and compatibility.
The [unified object guide](docs/unified-objects.md) covers the `structree_*` tools,
ArchiMate source tools, schema-derived named slots, relation-object references,
field-preserving patches, and references from isolated memory/progress records.
The [semantic workspace guide](docs/semantic-workspace.md) explains canonical
statements, typed values, conditions and evidence, retained memory assertions,
the Facts & vocabulary editor, bounded semantic reads and JSON-LD/SHACL exports,
and exact cross-pack vocabulary dependencies.
Saved views also have a strict source schema and stable model/view identity.
Typed reference nodes let other subsystem objects relate to a view without
copying its layout.
The [cross-subsystem workspace guide](docs/modeling-workspace.md) covers native
work-to-design intent, context navigation, embedded read-only view references,
embedded node Markdown and subsystem details, group/pool membership, five modeling subsystems, and
table/matrix/board/Swimlanes views over the same objects.
The [embedded content catalog](docs/diagram-embedded-content.md) lists supported
nodes and their fields, including class members, planning dates, and registered
ArchiMate attributes.
[Mermaid export](docs/mermaid-export.md) shares a
reviewed model, view, selection, query result, estimate, or planning scope with
explicit fidelity diagnostics and source identity mappings.
The existing MCP server adds `diagram_*` tools without replacing native object
or workflow tools. See the [editor guide](docs/visual-editor.md) for storage and
compatibility details and the [MCP reference](docs/glsp-mcp.md) for tool schemas.

**New view → Fill with existing objects** optionally fills a typed view from a
parameterized query. Choose an existing team, ART, PI, epic, organization,
event/process, service, application, artifact, or capability; select compatible
node and relationship types; then preview the exact existing objects before
applying. **View actions → Fill with existing objects…** adds matches to a saved
view without duplicating its existing occurrences or moving its layout.
Separate TypeScript recipe files drive the generated dialog. The dialog
also shows executable jq and parameters, recalls recent settings, and can save
the query as a dynamic source. See the [prefill guide](docs/typed-view-prefill.md)
and [research and interaction design](docs/typed-view-prefill-research.md).

**Generate view from selection…** is available in the canvas context menu and
object details. Choose a compatible view type, then a template with the selected
objects as parameters. **Expand neighborhood** uses separate incoming and outgoing
depths; **Connect selected objects** finds existing connecting paths and reports
disconnected or budget-limited searches before creating anything. Seeds and query
parameters remain available for reuse. See [selection-generated views](docs/selection-generated-views.md).

**Equivalence & merge…** manages universal **is-the-same** assertions and reviewed
same-type consolidation. Preview shows property and Markdown decisions, relation
rewiring, occurrences in every saved view, and effects in shared project models.
HTTP and MCP expose class discovery, join/detach/split, exact prepared merges and
idempotent receipts. See [object equivalence and merge](docs/object-equivalence-and-merge.md).

Object details and the inspector render Markdown content. Source forms provide a
large editor with **Visual**, **Source** and **Preview** modes. The visual editor
supports headings, lists, tasks, tables, quotes and code; content it cannot preserve
stays in Source mode. Viewing or switching modes preserves the original Markdown
until an actual edit. HTML is sanitized, and remote images remain explicit links.
See [Markdown object content](docs/markdown-object-content.md) for editing modes,
source preservation, and examples of the desktop and mobile interfaces.

**Structree** adds eight native view types and matching queries: project overview,
feature traceability, requirements coverage, scenarios and verification,
contracts and interfaces, change impact, decisions and evidence, and experiments
and evidence. Computed modes find a feature without scenario links; requirements
without recorded feature, scenario, or criterion links; criteria without
acceptance-test records; and experiments without runs. Coverage checks inspect the whole loaded model before
restricting the displayed objects. See the [Structree view guide](docs/structree-typed-views.md)
for anchors, practical uses, reviewed updates, and interpretation limits.

**Auto layout → Specialized for this view type** offers thirteen optional SAFe
and ArchiMate arrangements, including delivery lanes, PI boards, process spines,
realization layers, and deployment tiers. Preview and apply with the existing
scope, pins, manual-route protection, routing, and undo controls. Each algorithm
lives in its subsystem as a separate TypeScript descriptor; compatible choices
and descriptions are generated from the common registry. See the
[typed-layout guide](docs/typed-view-layouts.md) and
[layout research](docs/typed-view-layouts-research.md).

**Layered** keeps each hierarchy level in one strip. **Layered enhanced** packs
levels into type-grouped grids and shortens connections to the immediately
preceding level. Eligible specialized layouts also offer wrapping. The preview
measures the whole view separately from the optimization score.
See [compact layered layout](docs/layered-layout.md).

**Live layout → Keep settling** enables gentle repeated reheating until the
arrangement becomes stable or stops improving. Unchecking lets it cool; Pause
temporarily freezes it. **Stop and keep layout** and the panel's close button
save the final positions before removing the live preview. A failed save keeps
the arrangement visible for an explicit retry. See [live layout](docs/live-layout.md).

**View actions → Check view updates…** reviews generated contents with persistent
keep/exclude choices, source explanations, placement controls, and exact Undo.
**Review affected views…** coordinates selected views; new saved-query views
default to review, with automatic updates available as an explicit policy.
**Evolve model…** adds generated change-recipe forms, immutable snapshots,
isolated target scenarios, and three-way comparison with explicit conflict
resolution. See the [model evolution guide](docs/model-evolution.md) for workflows,
source authority, recovery history, and implementation limits.

Resize or collapse either side panel, drag the divider above **Objects** to
resize the palette, and collapse individual sections to leave more canvas
space. Panel preferences are remembered in the browser. The left view list and
the **Views** dialog show expandable trees of parent views and subviews. Collapse
individual branches or use **Expand all / Collapse all**; branch preferences
are remembered per model and panel. The dialog also supports search, subsystem
grouping, and view property editing.
See [workspace controls and view management](docs/visual-editor.md#workspace-panels-and-palette)
for keyboard controls and compact-screen behavior.

Editor writes retain their revision and checksum guards. Overlapping requests
queue by storage, and temporary lease contention retries automatically with
backoff. Browser and server diagnostics preserve error codes and request context.
Application logs include Unix timestamps in milliseconds: JSON records carry a
numeric `timestamp` field, and plain-text diagnostics start with `[1795939200123]`.
Performance-event timestamps use the same format; elapsed durations remain in
`durationMs`. MCP protocol messages and CLI command results keep their existing
formats.
Named slots choose their side from the majority of linked edge directions,
default to the right when unused or tied, and follow schema order without gaps
on each side.

The [editor performance investigation](docs/performance/README.md) documents
rendering and routing improvements, measurements on a 469-node / 1,253-edge
view, cache invalidation rules, and the reproducible browser benchmark.

## Estimation diagrams

The **Estimation** notation adds roots, sections, estimation items, categories, work types/roles,
three-point estimates, and notes to the shared graph. Choose its **Estimation tree**
view for a balanced mind map; **General** and **All model** show the same entity and
relationship IDs as ordinary graph objects. The tree renderer does not overwrite
the geometry of other views.

Estimates are optimistic / most likely / pessimistic **story points (SP)**, with
`0 <= optimistic <= mostLikely <= pessimistic`. Only explicit estimate nodes add
points. `parent-of` determines the rollup; `depends-on`, `requires`, and `relates`
provide context without counting work again. Missing estimates remain unknown;
the interface distinguishes a known subtotal from a complete total. The weighted
estimate is `(O + 4M + P) / 6`, with no implicit conversion to time.

Use the tree's Add child, Add sibling, Edit, Move, Link, and fold controls, or its
keyboard commands. JSON/YAML downloads preserve the canonical graph and supply
flat rows with contribution flags for external spreadsheet generators. Dedicated
`diagram_estimation_*` MCP tools use the same revision/checksum guards and graph
validation as editor writes.

See the [estimation guide](docs/estimation-diagrams/README.md),
[design and interaction decisions](docs/estimation-diagrams/design.md), and
[interchange contract](docs/estimation-diagrams/export.md).

## Planning and Gantt views

The **Planning** notation adds scope, phase, milestone and synchronization-point
nodes around the existing queued tasks. Choose **Planning Gantt** for a calendar
timeline and editable dates, or use **General** / **All model** to see the same
objects as nodes and edges. Tasks retain their native source identity and can be
included in several scopes with one shared planned date window across project
model presentations.

Use phases for derived summary ranges, FS/SS/FF/SF dependencies with calendar-day
lag, and synchronization inputs with explicit evidence-bound decisions. Planned
dates stay separate from task lifecycle, actual dates, deadlines and estimation
SP. The virtualized grid supports keyboard date editing, mouse date proposals,
native task details, JSON/YAML downloads, and fourteen `diagram_planning_*` MCP
tools. Task creation uses the existing tasks subsystem.

See the [planning guide](docs/planning/README.md), [MCP and HTTP reference](docs/planning/mcp.md),
[interchange contract](docs/planning/export.md), [design decisions](docs/planning/design.md),
[performance measurements](docs/planning/performance.md), and [verification](docs/planning/verification.md).

## Compact agent workflows

Use `context_bundle` with `projectId` to resume from typed project relationships,
current discovery, accepted decision references, and saved diagram identities.
Focused schema and endpoint queries avoid downloading the whole profile.
`diagram_preview_changes` with `prepare:true` retains a validated batch;
`diagram_apply_changes` can commit its reference with an idempotent `requestId`.
`diagram_resolve_view` returns a path-independent view summary or an explicit SVG
preview.

See [agent interfaces and guarded writes](docs/agent-interface.md) for
transport setup, write guards, prepared changes, receipts, and response
budgets. [Project resume and discovery](docs/project-context.md) documents project
scope, typed view links, provenance, limits, and atomic discovery batches.

The optional [editor agent workspace](docs/editor-agent-workspace.md) adds
OpenCode/OpenCode 2 profiles with optional ADP bindings, ACP conversations, a resizable right or
bottom dock, project skill attachments, direct MCP tools, and a durable activity
queue across views. Each prompt captures the current view/selection; dragged
sub-diagrams keep previews and source links. Prepared-change review and
archive/export/history controls keep background work inspectable. Discover
supported local agents automatically:

```bash
bun run editor --project /path/to/project --agent auto
```

Auto mode checks `opencode` and `opencode2` on `PATH`, verifies their version and
ACP handshake, and makes successful profiles available immediately. Aliases for
the same executable appear once. Discovery sends no prompt and does not install
agent packages.
If no compatible agent is found, the editor starts normally and prints the
discovery result. Provider credentials and model availability remain managed by
the runtime.

Use a trusted configuration for other executable names, custom arguments,
environment settings, ADP definitions, MCP servers, or skill sets:

```bash
bun run editor --project /path/to/project --agent-config /path/to/editor-agent.config.json
```

Choose either `--agent auto` or `--agent-config`. Both require project mode and a
loopback listener. Omitting both leaves the agent workspace disabled; public MCP
still requires `--mcp`.

Runtime diagnostics and ADP definition inspection are in **Agent → Settings**.
**Skills** contains prompt instruction references. Tabs keep their natural width
in the bottom dock. The conversation places **You** on the right and **Agent** on
the left, with distinct **Editor** and **Tool** labels/icons, request/response
labels, timestamps and streaming state.

Runtime and Model share one row. **Context & options** expands skills, diagram
attachments and prompt settings. Prepared changes, execution and session details
start collapsed with current summaries; editor/tool events expand individually.
The conversation keeps the main scroll area while the composer stays visible.

Use the **Load models** refresh icon beside **Model** to connect to the chosen runtime before
sending your first prompt. Choices come from the agent's ACP advertisement,
including provider groups; discovery preserves the draft and sends no prompt.
A chosen model is saved for subsequent requests, captured at admission, and
confirmed before dispatch. Model changes wait until that session's active and
queued work finishes. Agents without model-selection support retain their own
default. See [ACP model selection and configuration](docs/editor-agent-workspace-protocol.md#llm-model-selection)
and the [design, UI and UX review](docs/agent-integration-ux-review.md).

Native runtime permissions apply. The
[editor-driven scenarios](docs/proposals/editor-agent-harness/editor-driven-scenarios.md)
and [design and specialist reviews](docs/proposals/editor-agent-harness/README.md)
describe the wider feature set and roadmap.

## SAFe planning

The `safe` subsystem adds eleven record types: portfolios, value streams, Agile
Release Trains, teams, Planning Intervals, iterations, objectives/outcomes,
dated outcome observations, ROAM risks, work assignments, and capabilities. A PI selects `core`, `ai-native`,
or `hybrid` planning. Objectives support commitment and business-value scoring;
outcomes and key results support parent links, metric targets, baselines, and
authored observations.

Planning assignments reference existing `feature` or `work_item` records.
Projects, goals, task queues, dependencies, decisions, evidence, and tests retain
their existing owners. Boards read execution state from those canonical sources.

The planning tools accompany the generated record tools:

| Tool | Purpose |
| --- | --- |
| `safe_context` | Inspect a project's planning hierarchy and related records. |
| `safe_pi_board` | Read a PI's teams, iterations, objectives, risks, and assignments. |
| `safe_wsjf` | Rank comparable assignments from authored WSJF inputs; preserve missing scores. |
| `safe_validate` | Diagnose missing links, inconsistent scope, dates, outcome cycles, and duplicate placements. |
| `safe_outcome_history` | Page dated measurements with their reviewed targets, authors, evidence, and canonical follow-up work. |
| `safe_record_observation` | Append a measurement against an objective checksum with an idempotent request ID. |

The readers expose source coverage and bounded results. `safe_validate` reports
`valid: null` when incomplete evidence prevents a conclusion. Standard CRUD
checks each record's shape; use the validator to check the relationships of a
draft plan. The existing strict read-only and checksum rules apply.

Use `safe_pi_board` for the canonical PI planning read model and
`safe_outcome_history` and `safe_record_observation` for dated measurements.
The old editor's dedicated PI board and Observations tab are not part of GLSP.
In GLSP, **Sources & index** inspects native records, while the SAFe palette
models structures and relationships without creating authoritative SAFe records.

To try a small illustrative plan with the existing example configuration:

```bash
bun scripts/seed-example.ts --config examples/fulltext.config.json --safe
bun run build
bun dist/editor-cli.js --config examples/fulltext.config.json
```

The opt-in seed preserves existing records. See the [subsystem guide](docs/safe-subsystem.md)
for setup and limits, the [research report](docs/safe-research.md) for primary
sources and tool precedents, and the [SAFe MCP reference](src/subsystems/safe/docs/mcp-tools.md)
for exact tool contracts.

## Project knowledge graph

The nine tools from the [MCP reference memory server](https://github.com/modelcontextprotocol/servers/tree/main/src/memory)
are built into the application server: `create_entities`, `create_relations`,
`add_observations`, `delete_entities`, `delete_observations`, `delete_relations`,
`read_graph`, `search_nodes`, and `open_nodes`. They span the structured registry,
including project intent, tasks, memory, SAFe, and custom registered types.

Use `search_nodes` to find a record's exact handle, such as
`dot-local:safe_objective/example-objective`, then `open_nodes` to inspect its
observations and incident links. Add observations to the existing source, or
connect records with authored relations. New standalone concepts reuse the
structured `memory` type. No separate JSONL store or memory server is required.

Canonical typed relationships appear as `native:<field>` edges. Edit those
relationships and domain lifecycles through their existing subsystem tools.
`delete_entities` retires graph-owned memory entities. Authored graph changes
use source checksums and existing workflow guards; multi-source batches report
any changes applied before a late failure. Reads are paged and include explicit
coverage metadata. Strict read-only mode exposes only the three readers.

The optional plain-file memory/progress adapters remain independent. Custom
schemas can participate in reads; annotations require the optional
`knowledgeGraph` schema extension. See the [graph guide](docs/project-knowledge-graph.md)
for compatibility, identities, bounds, and mutation behavior. Discover the
exact call shapes in the connected MCP tool schemas.

## Trace purpose and tests

Use the **Trace** tab on a supported structured object to ask what it is for
and how it is tested. **Purpose**, **Tests**, and **Purpose and tests** show authored paths
through project intent, features, scenarios, acceptance criteria,
implementation objects, and test definitions. Expand a path to inspect its
relation fields or open a referenced object; **Show trace in graph** displays
the same bounded result in the diagram. The LLM-facing `objects_trace` tool uses
the same service.

For an LLM client, replace the ID with an existing structured feature and call:

```json
{
  "name": "objects_trace",
  "arguments": { "type": "feature", "id": "<existing feature id>", "mode": "both" }
}
```

Purpose and test traversals follow declared semantic roles. They do not join
unrelated objects merely because those objects share a project, and they do not
infer relationships from Markdown prose. Test definitions, test-file bindings,
and evidence citations remain distinct from executed passing tests. Source
uncertainty and traversal boundaries remain visible in both tool and interface
results. Project-memory/progress-tracking files and structured memory/work items
retain their existing tools; the trace feature does not reinterpret them as
feature/scenario test coverage. If you know an object's ID, choose **Open by ID**
in the Library, select its source/type, and open it directly even when it is
outside the current Library results.

Tracing reads a fresh, bounded source graph in one pass, bypassing the ordinary
editor inventory's 2,000-record cap. This supports focused queries over larger
observed collections without rendering every object. The ordinary Library and
relationship overview retain their inventory limits. A source scan still obeys
configured scan budgets per registered directory and is not an atomic snapshot
against other filesystem writers. The diagram remains limited to a small working
set; the trace panel distinguishes source objects read from objects shown.

Read [the trace tool reference](.opencode/skills/dot-local/dot-local/references/traceability.md)
for arguments, relation semantics, result limits, and examples.
[Large-graph research](docs/large-graph-research.md) compares Sigma/Graphology,
Cytoscape, G6, MSAGLJS, ELK, and Cosmograph; collection aggregates, semantic zoom,
and a WebGL overview remain proposals for substantially larger working views.
The [editor performance measurements](docs/performance/README.md) cover the
existing SVG renderer on a 469-node / 1,253-edge view.
The [backend benchmark](docs/large-graph-benchmark.md) records 10,000/50,000-node
fixtures and separates source acquisition from indexed traversal. A native
10,000-file read took 11.505 seconds in the recorded environment; fast bounded
traversal alone does not make fresh large-corpus requests instantaneous.

## Project queues and tasks

Organize structured work as **project → queue → task → subtask**. A queue is a
registered `task_queue`; each task extends the existing `work_item` with a typed
`task` contract. Markdown storage, workflow history, claims, checksums and
verification are shared with structured progress. There is one canonical record
for the work.

Tasks support titles, descriptions and Markdown bodies; kinds such as epic, bug,
issue and spike; deadline/scheduled dates; lifecycle timestamps; and the existing
`planned`, `active`, `paused`, `blocked`, `completed`, `cancelled` workflow.
Subtasks remain in their parent's queue. Typed links distinguish a prerequisite
needed to start (`is-blocked-by`), a prerequisite needed to finish
(`requires-to-finish`), and informational context (`relates`). Dependencies can
cross queues within the same project.

Stages are a checklist with stable IDs, explicit status, required flags and
completion evidence. Definition of done uses the work item's existing acceptance
criteria and revision-scoped verification observations. A required stage must be
done; DoD has no independent checkoff flag. Finishing a task requires current
passing DoD support, closed children and satisfied dependency gates. Parent
status is never automatically changed by child status.

Use these MCP tools with the exact connected schemas:

| Need | Tools |
| --- | --- |
| Manage project queues | `tasks_queue_create`, `tasks_queue_update`; `task_queue_get`, `task_queue_list` for reads |
| Create, read and filter tasks | `tasks_create`, `tasks_get`, `tasks_query` |
| Inspect hierarchy, links and readiness | `tasks_tree`, `tasks_ready` |
| Revise work and lifecycle | `tasks_update`, `tasks_transition` |
| Maintain stage/DoD checklists and typed dependencies | `tasks_checklist`, `tasks_relation` |
| Record and assess DoD evidence | Existing `progress_record_verification`, `progress_verification` |

Every task mutation has an idempotent `requestId`; existing-source changes also
require a current `expectedChecksum` and change note. Active claims retain their
existing workflow token requirements. The server records and evaluates declared
evidence; checks execute outside the server.

For example, after creating a queue under an existing project:

```json
{
  "name": "tasks_create",
  "arguments": {
    "requestId": "create-parser-regression-1",
    "queueId": "<existing queue id>",
    "title": "Handle malformed parser input",
    "description": "Return the documented error for malformed input without losing valid records.",
    "kind": "bug",
    "stages": [
      { "id": "implement", "text": "Handle malformed input", "required": true },
      { "id": "regression", "text": "Verify the regression cases", "required": true }
    ],
    "dod": [
      { "id": "invalid-input", "text": "Malformed input returns the documented error." },
      { "id": "valid-input", "text": "Existing valid-input behavior remains supported." }
    ]
  }
}
```

The existing object editor browses queues and task-bearing work items through
the same guarded source paths. `tasks_tree` provides the task-specific graph;
the ordinary diagram displays its registered relationships. The cross-subsystem
work board now displays native state and routes edits to its owning source.
Queue templates, scheduling automation and further task-specific workflows are
[proposed expansions](docs/tasks-subsystem.md#proposed-expansions), separate
from the implemented core.

Read the [task workflow](.opencode/skills/dot-local/dot-local/references/task-workflows.md),
[exact MCP reference](.opencode/skills/dot-local/dot-local/references/task-mcp-tools.md),
and [subsystem design guide](docs/tasks-subsystem.md) for the workflow and limits.

## Choose the existing source owner

| Surface | Sources | Tool family | Purpose |
| --- | --- | --- | --- |
| File progress | `.local/.progress` by default | `progress_files_*` | PG records, authored work notes, interviews, checkpoints, lifecycle and routing indexes |
| File memory | `.local/.memory` by default | `memory_files_*` | PM records, scoped findings, categories, lifecycle and knowledge indexes |
| Structured objects | `.local/objects` by default | Typed CRUD, `objects_*`, `tasks_*`, structured memory/progress and workflow tools | Project intent, PRRs, ADRs, requirements, tests, queues and work items, guarded plans, claims and verification |

These are separate source contracts. File records are not automatically included
in structured `memory_recall`, `progress_resume` or `session_context` results.
Reuse the existing owner and inspect its schema before writing. Keep one live
progress owner for each outcome.

For registered objects, `<type>_delete` hides the record immediately and allows
restoration until garbage collection. `objects_archive` hides a record
indefinitely. Find both in `objects_list_hidden`; use the listed checksum with
`objects_undelete` or `objects_unarchive`. A writable `serve` process collects
soft-deleted source files after seven days by default (`garbageCollection.retentionDays`);
set `garbageCollection.enabled` to `false` to disable it. File memory and file
progress records are not affected.

`structree` is the subsystem name, not a directory. New clients should call
`dot_local_capabilities`; the original
`structree_capabilities` name remains a deprecated alias with the same result.

## Upgrade a v2 project to storage layout v3

Stop all processes that write to the project directory, including MCP servers,
editors, and background tools. Do not edit or sync that directory during the
upgrade. Startup detects v2 but does not move an existing vault. Run Doctor
from a built checkout or the portable distribution:

```sh
bun dist/cli.js doctor migrate --project /path/to/project
bun dist/cli.js doctor --check --project /path/to/project
```

The upgrade stages the new `.local.v3`, renames the original directory to
`.local.old`, and activates the staged directory as `.local`. The command
refuses to start if either sibling already exists. Regular plugin files outside
dot-local’s managed layout are restored at their original relative paths, and
empty `.placeholder` files are ignored. The new store records the same version
and migration history at the end of both `.config.yaml` and `.migration.yaml`.

The standalone script still supports a no-write preview:
`bun dist/migration/261217-v2-to-v3.mjs /path/to/project/.local`. If staging fails,
inspect the reported paths before retrying. Keep `.local.old` until you have
verified the records and views. To roll back before new writes, stop all writers,
move the new `.local` aside, restore `.local.old` as `.local`, and use the
previous release. Do not merge the two stores.

## Local journals and Git

Writable `serve` creates `.local/.gitignore` or refreshes an unchanged generated
copy. Custom rules are left alone. The generated rules exclude nested request
and transaction journals, recovery files, locks, caches, SQLite sidecars and
staging files. They do not untrack files already in Git.

To adjust receipt retention, set these defaults in `.local/.config.yaml`:

```yaml
journalRetention:
  enabled: true
  maxCount: 1000
  maxAgeDays: 30
```

Each journal keeps the newest `maxCount` completed receipts younger than
`maxAgeDays`, measured from `recordedAt`. Both limits are positive integers.
Object requests are checked during reconciliation and after mutations. Diagram
receipts are checked when saving previews and committing prepared changes.
Set `enabled: false` to retain all completed receipts. This is independent of
soft-delete collection and preview expiry. Pending writes, recovery backups,
locks and source data are never pruned by this policy.

**Replay is only guaranteed while the receipt is retained.** After expiry,
check the source before retrying: an old request ID may be treated as new.

## File adapter configuration

### Store `.local` elsewhere in your home directory

The `.local` directory and the `.memory` and `.progress` file adapters may
use configured, permitted links within the project or the current user’s home.
Managed native collections and model directories are direct paths. Startup
does not create routing symlinks.

For a project that does not have a `.local` directory yet:

```bash
mkdir -p "$HOME/project-state/my-project"
ln -s "$HOME/project-state/my-project" .local
```

To relocate only memory in a project that has no `.local/.memory` yet:

```bash
mkdir -p .local "$HOME/project-state/my-project/memory"
ln -s "$HOME/project-state/my-project/memory" .local/.memory
```

Keep using the logical project paths in configuration and tool calls. Memory
categories, record identities, and returned source paths follow that layout.
Local YAML paths still resolve against the project. Linked record updates write
the target atomically and preserve the link; deleting or renaming a linked
record changes the link entry and leaves the target file intact.

Targets must already exist before linking. Dangling links, directory cycles,
and links whose resolved target leaves both project and home are rejected or
reported as incomplete discovery. Active sessions bind configured source roots,
cache paths and lock routes; reopen them after relocating those roots. Read-only discovery
creates no missing storage. Generated output can have a relocated root, while
entries inside that generated directory retain their strict ownership checks.
See the [storage layout reference](.opencode/skills/dot-local/dot-local/references/storage-layout.md)
for the full behavior and reusable API contract.

### Configure file stores

```json
{
  "embeddings": { "provider": "disabled" },
  "progressFiles": { "enabled": true },
  "memoryFiles": { "enabled": true }
}
```

File adapter paths resolve against the trusted application project root, usually
the server working directory. Set `progressFiles.enabled: false` in
`.local/.config.yaml` to turn off the default progress backend. With an explicit
`--config` file, a backend must have a section in the effective configuration
unless the visual editor discovers an existing standard store. Root/config
overrides and the complete bounded-read/search options are
documented in the [file adapter reference](.opencode/skills/dot-local/dot-local/references/file-adapters.md).
Application entry points and operational scripts share `src/config.ts`, while
the reusable library's loader remains independent of application sections.

File writes and direct source edits can require an explicit refresh before cached
discovery sees them. Progress refresh updates its derived cache. Memory refresh
also regenerates generated routing blocks in source `index.md` files. Both retain
uncertainty after incomplete scans. List/search results revalidate returned
sources; they are not an atomic snapshot of all project files.

## Profiles and capabilities

`dot_local_capabilities({})` describes the effective host, registered operations,
schema fingerprints, paths, side effects and concurrency policy. Its
`fileBackends` section distinguishes file stores from structured lifecycles.

| Profile | Behavior |
| --- | --- |
| `ordinary-capture` | Authorized structured work and memory capture with checksum guards |
| `planning` | Guarded discovery and plan persistence; selecting the profile does not authorize implementation |
| `strict-read-only` | Existing-source reads without persistent source, cache or model-cache writes; indexed file search and file writers are absent |

The exported framework without an explicit profile can retain compatibility
writes; inspect the capability receipt rather than assuming checksum enforcement.
An explicit file option cannot weaken a strict host profile.
`concurrency.perOperation` distinguishes ordinary per-type update/delete from
`objects_write`, whose replace/delete protocol always enforces the supplied
checksum when available. `retrieval` separately reports source-backed
`objects_trace`, indexed `objects_relations`, and native list pagination.

In strict mode the file tools are: progress list/read/context/index status/repair
preview, and memory list/read/context/index status/doctor. Progress's combined
doctor/fix operation is omitted because its registration can mutate sources.

Lexical file operations and cache health do not initialize an embedding provider.
Normal hosts can still create a derived SQLite cache. Context byte limits apply
to the aggregate UTF-8 excerpts; metadata and the MCP envelope are outside that
budget. Inspect `returnedBytes`, `truncated`, `omitted`, scan completeness and
checksums before making completeness claims.

The file `*_index_status` tools expose `documentCounts` and `searchReadiness`:
lexical discovery/freshness, provider lifecycle, and embedding coverage have
separate fields. `pendingEmbeddings` describes missing or outdated coverage,
not queued jobs; health checks never assess inference. For file memory,
`recordsOnly: true` on list/search means `valid && !note && !ambiguous`, independently
of category or status filters. See the
[file adapter reference](.opencode/skills/dot-local/dot-local/references/file-adapters.md).

## Bounded tool results and pagination

`objects_validate({})` now returns counts, source coverage, and a bounded diagnostic
summary. Request `inventory: true` for object pages and `includeBody: true` only
when Markdown bodies are needed. The default report budget is 32,768 bytes,
including both text and structured copies inside the tool result. Output paging
still validates the whole configured collection; nonzero offsets require the
previous `observation.revision` as `expectedRevision`. Materialization report
continuation uses a fresh `check: true` observation. Programmatic validator and
materializer results retain their full inventory contract.

Invalid content normally sets `isError:true`. Clients that throw on tool errors can
request `objects_validate({invalidAsData:true,diagnosticLimit:20})`. Check `valid`,
`observation.sourceComplete` and `diagnosticsPage` independently. A successful
transport is not a clean validation. Setup, unsafe paths, read failures and stale
continuations still fail. See [misplaced records](docs/storage-doctor.md#review-misplaced-records-offline)
for the read-only placement preview.

Native `<type>_list` calls can return `continuation.cursor`; `progress_review`
returns it under `source.continuation.cursor`. Pass that cursor with the same query to continue the
retained source observation; omit it to read sources afresh. Retention is bounded
and lasts at most two minutes. Expired, evicted, mismatched, or invalid cursors
fail explicitly so a client can restart. Incomplete discovery remains incomplete
on every page; a final page alone is not exhaustive evidence.

The [implementation guide](docs/tool-improvements.md) documents exact contracts,
compatibility changes, and reproducible measurements. In its generated 10,000-file
fixture, three pages used 10,000 file reads with cursors versus 30,000 with offsets.
In a separate 1,000-object fixture, compact validation reduced the default result
from about 9.6 MB to about 2 KB. These measurements cover source pagination and
report formatting, not browser rendering or cold-storage latency.

## First session

After connecting your MCP client, call `dot_local_capabilities` with `{}`.
Check `sourceVisibility` before treating empty lists as evidence of absence.
For [ownerless project comparison](docs/project-context.md#compare-and-publish-routine-intent),
use `context_bundle` with `projectId` and `includeIntent:true`.
Inspect the available tools and source roots. Load the `dot-local` skill, then
resume the existing owner: use `progress_files_context` and
`memory_files_context` for file records, or the structured resume/context tools
for structured work. For a queued task, use `tasks_get` or a scoped `tasks_query`
and load the task-management skill. An empty result from one backend does not prove the other
backend is empty.

A new writable project prepares its [enabled source roots](docs/storage-doctor.md#startup-maintenance).
With a cold index, list, context and full-text file search can return empty
only after a complete scan finds no documents. This does not populate the
index. Normal writable calls may open a cache. Semantic search still requires
index and model readiness. For a known record, read its ID or path directly.
For discovery without a cache on either profile, try
`progress_files_list({mode:"source",statuses:["active","blocked"],limit:20,offset:0})`.
Inspect `sourcePresent`, `scanComplete`, `scanTruncated` and `scanIssueCount` before
interpreting `total`. Each page observes sources afresh. To use normal cached
listing with existing records, check `progress_files_index_status({})` for lexical
readiness, not just `present`. Only when cache writes are authorized, call
`progress_files_refresh({embeddings:false})` and check again. Revalidation can
drop stale rows; a cache is not an inventory.

In `progress_files_create`, `title`, `phase` and `statusNote` must be nonblank,
single-line Markdown cells without a pipe. Only the latter two have the
120 UTF-16 code unit limit after trimming. A 138-character ASCII note exceeds
it; punctuation alone does not. A rejected cell reports, for example,
`{"error":{"code":"INVALID_INPUT","details":{"field":"statusNote","rule":"maxLength"}}}`
without echoing the value or inserting the record or routing row.

For a new file-backed task, send this MCP tool call:

```json
{
  "name": "progress_files_create",
  "arguments": {
    "title": "Investigate a flaky local test"
  }
}
```

Keep the returned `PG-*` identity and path. Read that path with
`progress_files_read`, author the outcome, next action and observed evidence in
the same record, and call `progress_files_refresh` after source changes before
depending on cached discovery. `progress_files_transition` requires the exact
observed `from` state and a concrete note; changing lifecycle does not prove a
test passed or an outcome was accepted.

When the work produces reusable knowledge, create a file memory record with
`memory_files_create` using a category-bearing Markdown path, title and summary.
New memory defaults to `draft`. Add evidence and scope before activating it,
and read the current checksum before `memory_files_set_status`. Call
`memory_files_refresh` after authored edits to refresh both the derived cache
and generated routing blocks. Default memory context includes active guidance;
request draft records explicitly while developing a finding.

For an inspection-only session:

```bash
bun src/cli.ts serve --config examples/fulltext.config.json --profile strict-read-only
```

Use the [file adapter reference](.opencode/skills/dot-local/dot-local/references/file-adapters.md)
for exact arguments, lifecycle rules, byte budgets, known-path reads and repair.
Use the [structured workflow references](.opencode/skills/dot-local/dot-local/references/workflow-integration.md)
for requirements, discovery, plans, claims and verification linked to registered
objects.

## Validation and maintenance

```bash
bun run check:skills
bun run check
bun run build
bun run smoke:build
```

Build and exercise the editor over HTTP and GLSP WebSocket against disposable data:

```bash
bun run smoke:editor
```

The `GLSP editor smoke` workflow runs the skills/schema gates, the same
protocol-level tests, `bun run test:editor-regressions` (which chains the
editor-agent suite) for planning, layout direction, live Stop, and
saved-view removal, plus edge-label connection regressions, typecheck,
Biome, and the compiled-editor smoke. It is a deliberate subset of the
full local `check` gate (full test suite and stdio smoke run locally).
Neither check exercises rendering or browser gestures: the Chromium
browser smokes are manual tiers — `bun run smoke:browser` runs the listed
browser-smoke subset (the agent UI suites have their own `smoke:editor-agent*`
scripts) after `bun run build:editor` and requires `CHROMIUM_PATH` to point
at a Chromium binary. `scripts/smoke-estimation-idle.ts` is part of that
aggregate; its assertions match the current policy that the inspector stays
editable while activity defers background refresh (see
`docs/editor-workflow-ux-review.md` for the earlier stale-assertion record).
The independent
`check:model` and portable-build smoke are likewise not part of `check`.

`check:skills` validates skill names and frontmatter, unique IDs across grouped
and ungrouped skills, local resource confinement, and canonical cross-skill
dependencies, including missing providers or resources and required cycles.
A skill can sit inside a group but not inside another skill. The normal `check` gate
also runs Biome, TypeScript, the test suite and stdio smoke. Runtime regression
tests verify that advertised file and task tools are named in their canonical
skill references. Core/full tool examples are checked against advertised schemas;
[behavioral skill evaluations](.opencode/skills/evaluations.md) remain separate
from schema checks. External documentation links are outside the local validator's scope.
The [November 10 review](docs/review-2026-11-10.md#verification-record) records
historical test failures. The coverage-gate test now writes its own `bunfig.toml`
in a temporary fixture directory. Unix socket fixtures still require a host
that permits local listeners.

Source-only validation, graph materialization, diagnostics and repair commands
are explained in [server operations](.opencode/skills/dot-local/dot-local/references/server-operations.md).
Doctor, source repair and read-only recovery are subcommands of the same CLI:

```bash
bun src/cli.ts doctor --project /path/to/project --check
bun src/cli.ts doctor --project /path/to/project --repair
bun src/cli.ts repair plan --root /path/to/sources < request.json > plan.json
bun src/cli.ts repair apply --root /path/to/sources --approve < plan.json
bun src/cli.ts repair rollback --root /path/to/sources --approve < plan.json
bun src/cli.ts recover list --root /path/to/sources
bun src/cli.ts recover read --root /path/to/sources --path broken.md --limit 4096
bun src/cli.ts recover doctor --root /path/to/sources
```

The built `dist/cli.js` and portable `dist/portable/cli.mjs` accept the same
subcommands; separate maintenance executables are unnecessary. `bun run doctor`,
`bun run repair` and `bun run recover` delegate to this CLI. Source repair plans
come from explicit JSON requests, and apply/rollback require `--approve`.
Recovery reads and inventories existing bytes without loading project configuration.

For `VIEW_HAS_HIDDEN_SOURCES` or stale diagram placements, run `bun run doctor`
from the project with no flags. It discovers existing storage, backs up and repairs
provably missing placements, and rechecks the result. Use `bun run doctor --check`
for diagnosis only. See [storage doctor](docs/storage-doctor.md) for recovery
boundaries, backup locations, configuration discovery and report meanings.
Use the matching file doctor for PG/PM sources; `objects_validate` checks the
structured registry. A valid intentional memory draft can produce a strict-doctor
diagnostic without being malformed or ready for activation.

The [tool exercise review](docs/tool-exercise-review-2026-11-11.md) distinguishes
the original baseline from its proposed improvements. The subsequent
[implementation record](docs/tool-improvements.md) covers compact validation,
snapshot pagination, memory filtering, and capability/readiness reporting.

## Development boundaries

Generic storage, search, embeddings, graph processing, and MCP infrastructure live
in `src/lib`; follow its
[library boundary](src/lib/AGENTS.md). Application schemas, file lifecycles,
policies and composition live outside that directory. Domain owners are under
`src/subsystems`, shared graph vocabulary is under `src/subsystems/base`, and
GLSP, HTTP, browser code, and presentation MCP tools are under `src/diagrams`.
`src/app` binds those services to the registered project sources. See the
[ownership guide](docs/diagram-architecture.md) for dependency and compatibility rules.

When changing a public tool or workflow, update its registration/schema, focused
behavior tests and the matching skill reference together. The review report
records remaining confinement, refresh coordination, disposal and filter-parity
work; passing tests here do not establish an atomic filesystem transaction or
cross-process cache publication ordering.
