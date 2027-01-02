# Dot-local repository skills

Use methods for reasoning, adapters for the available workspace operations, and
the existing source owner for persistence. Installing or reading a skill grants
no write authority and does not change the connected server's catalog or profile.

Request memory and intent operations directly, for example
`@dot-local:project-memory preview the cache findings from this session` or
`@dot-local:project-intent check the proposed retry rule against our commitments`.
The [memory](project-workflows/project-memory/references/session-requests.md) and
[intent](project-workflows/project-intent/references/session-requests.md) guides define the operations.
`/pm/…` and `/st/…` are shorthand in prompts, not separately installed commands.

## Choose by task

| Task | Skills |
| --- | --- |
| Find the existing project owner or recover context | `dot-local:dot-local` |
| Decide what a user answer or code finding means, choose a Structree type, fill its fields or trace relations to tests | `dot-local:dot-local-structree` |
| Check existing commitments, control session capture or publish an authorized intent change | `dot-local:project-intent` |
| Start tracking complex multi-stage work, coordinate handoffs in one PG record, or resume interrupted PG work | `dot-local:progress-tracking` |
| Retrieve or maintain file-backed project knowledge | `dot-local:project-memory` |
| Render a status list without changing authoritative work | `checklist-conventions` (local only, under `.opencode/skills/`) |
| Read/edit a model, reuse objects in views, prepare changes or recover receipts | `dot-local:dot-local-diagrams` |
| Choose a Structree view, parent or membership; trace a feature or scenario | `dot-local:dot-local-structree-view-structure` |
| Place Structree cards, route fans or check SVG body coverage | `dot-local:dot-local-structree-view-layout` |
| Model current behavior from code and select an event/service/data or ownership layout | `dot-local:dot-local-archimate` for evidence and mounted types, `dot-local:archimate-design` for the pattern |
| Check source versus projection and export a native SVG or presentation copy | `dot-local:dot-local-diagrams` |
| Estimate scope and review three-point coverage | `dot-local:dot-local-estimation` |
| Manage a queue, subtask, dependency, stage, DoD or guarded transition | `dot-local:dot-local-tasks` |
| Review or edit canonical-task calendar schedules | `dot-local:dot-local-planning` |
| Inspect predicates, statements, provenance or conflicting assertions | `dot-local:dot-local-ontology` |
| Use a domain in this workspace | `dot-local:dot-local-archimate`, `dot-local:dot-local-safe`, `dot-local:dot-local-bpmn`, `dot-local:dot-local-dfd`, `dot-local:dot-local-wbs` |
| Interpret ArchiMate semantics, exchange a model file or plan a TOGAF engagement | `dot-local:archimate`, `dot-local:archimate-tooling`, `dot-local:togaf-architecture` respectively |
| Choose a viewpoint, pattern, or baseline/target comparison | `dot-local:archimate-design` |
| Improve readability or check rendered ArchiMate geometry | `dot-local:archimate-diagram-layout` |
| Deliver an ArchiMate view set and coordinate the design handoff | `dot-local:archimate-designer` |
| Own an assigned model edit from preview through verified save | `dot-local:dot-local-diagram-editor` |
| Curate an explicitly assigned memory or project-intent packet | `dot-local:memory-curator`, `dot-local:structree-curator` |
| Reconcile an assigned PG checkpoint or handoff, previewing before any authorized routine write | `dot-local:progress-tracker` |
| Choose or apply a SAFe method | `dot-local:safe-framework`, `dot-local:safe-planning`, `dot-local:safe-portfolio`, `dot-local:safe-architecture`, `dot-local:safe-ai-native` |

File PM/PG records, structured memory/work, queued tasks and modeled objects
retain separate ownership and workflow semantics. Reusing an object in a view
does not copy its source. A statement projection or export does not become an
additional authoritative store.

## References and distribution

`agent-workflows/`, `project-workflows/`, `dot-local/`, `dot-local-diagrams/`,
`enterprise-architecture/` and `scalable-agile-framework/`
are grouping directories, not skill IDs. Use the host's advertised ID, such as
`dot-local:dot-local` on the default MCP connection, not the repository path
`dot-local/dot-local`. Read supporting files from the returned base.

The server preserves the original public bases for project workflows, ArchiMate,
TOGAF, diagram adapters and native SAFe. For example, `skill://project-memory/SKILL.md`
still identifies the entry now under `project-workflows/project-memory/`. A checkout
path is not a resource URI. The old task guides, memory scenario names and Guard
reference files route to their new owners rather than maintaining duplicate copies.

The selectors here and in dependency declarations target the default MCP
server. For a renamed connection use its exact advertised IDs from the same
provider. For standalone distribution map dependencies and load instructions
together to the exact IDs registered by that installation; validate the
resulting bundle with its required providers. Never switch sources or infer
a bare ID to get around a denial. `checklist-conventions` remains local only.

The workflow skills can be loaded without an OpenCode agent profile. Loading
an MCP skill does not install an agent or enforce permissions. Background
curation still requires an eligible restricted worker supplied by the host.

Keep each skill's directory and internal resources intact. Include its declared
`cross-skill-refs/requires` providers; optional companions can be omitted and
their branches must remain bounded. Load by registered skill ID, then resolve
resources from its returned base. Do not assume sibling installation paths.
Shared procedures stay with their owning skill rather than a new common-reference
package. The task router loads only the reference needed for the current task.

The method skills' source registers retain their research dates and access
limits; the initial ArchiMate/TOGAF and SAFe baseline is 27 November 2026. A
framework release, application profile version, exchange format and tool-library
version are different claims. The optional ArchiMate Python checker checks Open
Exchange 3.x structural integrity, not full XSD/metamodel/ArchiMate 4 conformance.
ArchiMate XML/PlantUML examples remain explicitly 3.2. Do not infer native tool
round-trip or rendering success from those artifacts.

## Validate changes

From the repository, run `bun run check:skills`. Blocking checks cover metadata,
local links and heading fragments, registered selectors, dependency declarations,
required providers, hard cycles and recognizable executable tool calls against
the generated catalog. The prose check is heuristic, not an API or permission
check. Run `bun scripts/check-skills.ts <standalone-directory>` to validate a
subset without enforcing the repository's MCP namespace on local providers.

Use `bun run check:skills --details` for nonblocking advisories: entrypoints over
500 words, descriptions over 250 characters, overlapping discovery terms,
repeated instructions, long required chains and large individual schema sections.
Review them in context. Shared template text and complete schemas can be intentional.

The [tool index](dot-local/dot-local/references/tool-schemas.md) links to signatures
and descriptions. Follow **Input** for constraints and **Output** only for result
details. Verify generated files with `bun scripts/export-mcp-tool-schemas.ts --check`.
Run `bun test --timeout 30000 scripts/__tests__/check-skills.test.ts scripts/__tests__/skill-tool-examples.test.ts scripts/__tests__/export-mcp-tool-schemas.test.ts`
for validator regressions, split contracts and example checks against in-process MCP schemas
for `core` and `full`. This does not launch OpenCode or verify installed skills.
The examples are illustrative fixture inputs; their IDs/checksums are not write
tokens for a user's project. Existing task-contract tests also check advertised
arguments and bounds.

[Behavioral evaluations](evaluations.md) define fresh-task scenarios for routing,
identity, recovery, evidence and truthful reporting. A passing format/schema test
does not imply these agent evaluations ran or passed. Record the observed call
trace and source delta when executing them. Keep historical validation claims
scoped to the tested skill subset and actual commands.
