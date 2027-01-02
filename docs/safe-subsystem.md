# SAFe planning subsystem

The `safe` subsystem provides local, source-backed planning for Core and
AI-Native SAFe. It adds planning records to the existing object framework and
links them to the project's authoritative work, goals, decisions, and evidence.
The normal application composition includes it automatically. Existing source
files need no migration.

The [research report](safe-research.md) describes the published framework,
tooling precedents, and the rationale for supporting both planning modes. The
[subsystem MCP reference](../src/subsystems/safe/docs/mcp-tools.md) documents
the tool contracts. This guide covers the model and its current limits.

## Records and ownership

| Record type | Source directory | Responsibility and reused records |
| --- | --- | --- |
| `safe_portfolio` | `safe-portfolios` | Groups one or more canonical projects. |
| `safe_value_stream` | `safe-value-streams` | Describes a development or operational stream in a portfolio. |
| `safe_art` | `safe-arts` | Associates an Agile Release Train with one development stream and one project. |
| `safe_team` | `safe-teams` | Associates a team with an ART and optional canonical task queues. |
| `safe_pi` | `safe-pis` | Records a Planning Interval's dates, ART, and planning mode. |
| `safe_iteration` | `safe-iterations` | Records iteration dates within a PI. |
| `safe_objective` | `safe-objectives` | Records a PI objective, outcome, or key result, with links to goals, work, decisions, and tests. |
| `safe_observation` | `safe-observations` | Appends a dated measurement, reviewed target, objective checksum, author, evidence, and optional canonical follow-up work. |
| `safe_risk` | `safe-risks` | Records a PI risk's ROAM disposition and its owner, decision, or mitigation work. |
| `safe_assignment` | `safe-assignments` | Places one existing feature or work item in a PI, optionally by team, iteration, and objective. |
| `safe_capability` | `safe-capabilities` | Groups existing features and goals within a value stream. |

All directories are relative to the configured structured source root. The
records inherit the existing Markdown body, base identity, timestamps,
retirement, file bindings, evidence, and review fields. Standard object tools,
source checksums, graph operations, and editor adapters apply. Observations are
append-only through application writers: their `retiredAt` stays null and the
editor does not offer generic creation, editing, or deletion for this type.

Reuse a canonical `feature` for feature intent and a canonical `work_item` for
execution. Managed tasks retain their queue, kind, lifecycle, claim, dependencies,
checkpoints, and verification on the work item. Assignments contain planning
placement and estimates. Their board summaries read the work item's current
status and dependencies, and omit claim bearer tokens. Existing `project_goal`,
`prr`, `adr`, scenarios, criteria, and test types retain their original meaning.

The implementation currently scopes each ART to one canonical project. A
portfolio can contain multiple projects. Teams reference existing task queues;
the model adds no person directory. Capabilities can group features across ARTs
in a value stream, but do not schedule a Solution Train. The framework does not
require a capability or an iteration to start a small PI plan. A valid ART still
references a value stream, portfolio, and canonical project.

## Planning and measurement

Set a PI's mode deliberately:

| Mode | PI-scoped objective kinds |
| --- | --- |
| `core` | `pi-objective` |
| `ai-native` | `outcome`, `key-result` |
| `hybrid` | All three |

A Core PI objective has an explicit `committed` or `uncommitted` commitment.
Its optional planned business value is an integer from 1 to 10; actual business
value permits 0 to 10. Values are authored assessments. Completing associated
tasks does not award business value.

An outcome can belong to a portfolio, ART, team, or PI. A key result requires
a parent outcome and a metric with a unit and finite target. Metrics can also
hold a baseline, actual value, and desired direction. Actual business value or
a metric observation requires an assessment author and note; an optional
RFC3339 `observedAt` records when it was observed. These existing fields remain
available as the legacy assessment; recording a dated observation does not
replace them.

Use `safe_record_observation` for a sequence of measurements. Supply the active
objective's current checksum, a unique request ID, a finite measured value
(including zero), a timestamp with an explicit timezone, an author, and one to
ten typed project evidence citations. Optional follow-up IDs refer to existing
active `work_item` records. The source writer checks the objective and linked
work under its lock, snapshots the objective's unit, target and direction, and
creates a separate `safe_observation` record. It preserves the objective and
earlier readings byte-for-byte. Repeating the same request ID and payload
returns its receipt; reusing the ID for another payload is a conflict.

`safe_outcome_history` returns newest-first readings with their authored times,
evidence, target snapshots, and canonical follow-up state. It also reports the
current target and any legacy actual/assessment separately. Editing the planned
target later does not rewrite earlier snapshots. Corrections are new readings.
Native creation validates the same target and reference rules; application
updates, retirement, deletion and knowledge-graph annotation cannot rewrite an
observation. These rules govern supported writers, not direct filesystem edits.

ROAM risks support `untriaged`, `resolved`, `owned`, `accepted`, and `mitigated`.
An owned risk needs an owner; resolved or accepted risks need a decision
rationale; mitigated risks need an explicit action or canonical mitigation work.
The skill asks the agent to preserve the responsible person's decision and the
evidence behind it.

WSJF estimates live on assignments. A case-sensitive `cohort` identifies work
estimated on a comparable relative scale. With all four inputs present, the
reader computes:

```text
(businessValue + timeCriticality + riskReductionOpportunityEnablement) / jobSize
```

The size is positive, inputs are finite and bounded, and the resulting score
must be finite. A zero numerator remains a valid zero score. Missing estimates
remain unscored. Ranking is deterministic for equal scores and makes no changes
to priorities or execution. Capacity, dependency constraints, and scheduling
decisions remain outside this calculation.

## Tool surface

Ten planning types provide 50 generated CRUD tools. The observation type adds
guarded create/get/list tools, five aggregate readers include outcome history,
and one dedicated writer records observations: 59 SAFe tools in a fully writable
host. Strict read-only exposes 22 generated get/list tools and the five readers.
Other host profiles and custom registries can expose a smaller surface; inspect
actual capabilities. At SAFe rollout the standard application advertised 231 tools overall.

| Reader | Scope | Result |
| --- | --- | --- |
| `safe_context` | Required `projectId` | Planning hierarchy, derived scope, references, and diagnostic coverage. |
| `safe_pi_board` | Required `piId` | PI/ART/project context plus teams, iterations, objectives, risks, and assignments. |
| `safe_wsjf` | Required `piId` and `cohort` | Ranked and unscored assignments, input estimates, reasons, and provisional status. |
| `safe_validate` | Optional `projectId` or `piId` | Relationship findings and `valid: true`, `false`, or `null`. |
| `safe_outcome_history` | Required `objectiveId` | Current planned metric and legacy assessment, dated readings with target snapshots and follow-up work, and coverage. |

`safe_record_observation` is the dedicated writer. Its required arguments are
`requestId`, `objectiveId`, `expectedObjectiveChecksum`, `measuredValue`,
`observedAt`, `author`, and `evidences`; `note` and `followUpWorkItemIds` are
optional. The [tool reference](../src/subsystems/safe/docs/mcp-tools.md)
contains the full request and result contract.

Example MCP invocations after the opt-in seed:

```json
{"name":"safe_context","arguments":{"projectId":"example-project"}}
```

The seeded PI has ID `example-pi` and its WSJF cohort is
`example-art-feature-estimates`:

```json
{"name":"safe_pi_board","arguments":{"piId":"example-pi"}}
```

```json
{"name":"safe_wsjf","arguments":{"piId":"example-pi","cohort":"example-art-feature-estimates"}}
```

```json
{"name":"safe_validate","arguments":{"piId":"example-pi"}}
```

For another project, use its existing identities. The
[tool reference](../src/subsystems/safe/docs/mcp-tools.md) documents exact
names, arguments, result bounds, and CRUD checksum behavior.

### Observation boundaries

Each aggregate call reads a fresh, non-transactional source observation. Pages
default to 50 records and allow at most 100. `offset` is a nonnegative safe
integer. `maxScan` defaults to and cannot exceed 20,000 inspected sources.
Relationship inspection has a separate 100,000-reference limit. Reference,
dependency, issue, and finding previews have their own bounds and counts.

When the facade supplies a source graph, its acquisition follows the host's
source limits; `maxScan` limits subsequent SAFe inspection. It is not a promise
that the host reads only that many files. The compatibility list path uses the
same inspection budget while acquiring pages. No cache or model is initialized
by these readers.

`complete` requires an observed root, complete source and relationship
inspection, and no applicable findings. It describes confidence in the observed
scope, independently of whether more result pages exist. Offset pages are not
retained snapshots: concurrent source edits can change their contents. Check
`page.hasMore`, coverage fields, and diagnostic counts; use per-type gets for
full current records. A partial source, ambiguous identity, missing root, or
unresolved work scope is explicit. WSJF marks uncertain rankings provisional.

### Validation boundary

Schemas reject invalid dates, unsupported enums, invalid estimates, duplicate
relation identifiers, missing required fields, and contradictory single-record
shapes. An assignment needs exactly one canonical feature or work-item target.

Cross-record diagnostics check typed references, project/ART/team/queue scope,
development-stream ownership, iteration containment, PI mode, parent outcome
scope and cycles, and duplicate active assignments for the same target in one
PI. A work item's project comes from its canonical queue or supported intent
references. An unscoped legacy work item stays unresolved.

Generated planning CRUD permits drafts while linked sources are still being authored.
Observation creation requires a reviewed objective and valid follow-up sources.
Call `safe_validate` before treating a plan as consistent. An observed error
gives `valid: false`; complete clean inspection gives `true`; incomplete
evidence gives `null`. The validator does not repair sources or implement a
multi-record transaction. Continue using `objects_validate`, `tasks_ready`,
and the existing progress verification tools for their own checks.

## Try the example and editor

```bash
bun install --frozen-lockfile
bun scripts/seed-example.ts --config examples/fulltext.config.json --safe
bun run build
bun dist/editor-cli.js --config examples/fulltext.config.json
```

The optional `--safe` seed adds illustrative planning records around the existing
canonical example project, goal, feature, and queue. It skips already existing
identities and preserves their contents. The ordinary seed command retains its
previous behavior. No measured result or stakeholder acceptance is claimed by
the sample.

Use `safe_pi_board` to read authoritative PI planning data and
`safe_outcome_history` / `safe_record_observation` for dated measurements. GLSP's
SAFe palette models relationships and views; those modeled nodes are not native
planning records. Use **Sources & index** to inspect native projections and the
native tools for guarded authoring. See the [GLSP editor guide](visual-editor.md).
The [earlier editor review](safe-editor-review.md) describes the retired PI board.

## Implementation and verification

SAFe schemas, registry definitions, inventory handling, readers, and validation
live in `src/subsystems/safe`. Application composition and schema exports expose
them. `src/diagrams` projects native records and presents the modeled vocabulary.
The reusable `src/lib` receives generic definitions and persistence contracts.
`isSafeAvailable` checks canonical schemas and relation declarations before
enabling specialized readers on a custom host.

The test coverage includes schema constraints, hierarchy and outcome validation,
partial/ambiguous sources, canonical task-state joins, bearer redaction,
deterministic WSJF with missing inputs, MCP registration, checksum conflicts,
and strict-reader behavior. Observation tests cover target preservation,
concurrent writes, timestamp ordering, canonical follow-ups, idempotency,
append-only routes and custom registry isolation. GLSP's mounted-source tests
verify the native projection without reinterpreting SAFe semantics. Run the
repository gates with:

```bash
bun run check
bun run smoke:build
bun run smoke:editor
```

`smoke:editor` exercises the compiled editor and backend regressions; it does
not run a Chromium journey. See [SAFe editor verification](safe-editor-review.md#browser-automation-and-verification)
for focused tests and the limits of the earlier browser evidence.

The development executor used for this branch denies `AF_UNIX` stream socket
creation with `EPERM`. Two existing socket-fixture tests therefore stop before
their assertions: the Markdown-socket cases in
`src/lib/doctor/__tests__/doctor-boundaries.test.ts` and
`src/lib/cache-recovery/__tests__/cache-recovery-sources-safety.test.ts`.
Their code is unchanged. Re-run those cases on a Linux runner that permits
Unix-domain sockets. The repository's two live ONNX integration tests are
separately opt-in through `OBJECT_MCP_ONNX_TEST_CONFIG`; they are unnecessary for
the model-independent SAFe readers and editor.

## Expansion priorities

1. Add a Sense and Respond summary over the implemented dated observations.
   Show changes against each reading's reviewed target and require explicit
   evidence for any proposed adjustment; keep canonical follow-up work linked.
2. Introduce capacity and explicit estimate scales before displaying utilization
   or recommending schedules. Consider multi-project ARTs and Solution Trains
   only when the user's planning structure needs them.
3. Add an optional read-only external-tracker adapter with stable external IDs,
   field ownership, provenance, and conflict reporting. Azure DevOps MCP and
   Atlassian MCP are researched candidates; remote integrations are not bundled.
4. Add portfolio/ART summaries and predictability metrics with explicit scoring
   coverage, missing-value behavior, and separate Core and outcome measures.

The [research report](safe-research.md) links supporting primary sources and
distinguishes framework guidance from these repository design choices.
