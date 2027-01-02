# Semantic traceability

Use `objects_trace` to explain the purpose of a supported structured object and
the authored paths to related test definitions. Discover the connected tool
schema first; older or custom hosts may not advertise this application tool.
Use `objects_relations` for stored-direction neighbors and impact semantics,
and `progress_traceability` for a work item's typed intent references.

## Contents

- [Call the tool](#call-the-tool)
- [Supported paths](#supported-paths)
- [Scope and interpretation](#scope-and-interpretation)
- [Read an answer](#read-an-answer)
- [Handle incomplete results](#handle-incomplete-results)
- [Use the visual editor](#use-the-visual-editor)

## Call the tool

Use the exact connected wire name; client namespaces may add a prefix.
Replace these fictional IDs with verified target IDs from the selected source.

```json
{
  "name": "objects_trace",
  "arguments": {
    "type": "feature",
    "id": "restartable-imports",
    "mode": "both",
    "depth": 8,
    "maxNodes": 120,
    "maxEdges": 400
  }
}
```

| Argument | Default | Contract |
| --- | --- | --- |
| `type` | Required | Registered canonical project-intent type; use `objects_definitions` to inspect the host |
| `id` | Required | Portable stored ID; normalized to lowercase before lookup |
| `mode` | `both` | `purpose`, `tests`, or `both` |
| `depth` | `8` | Integer from 1 to 20 |
| `maxNodes` | `120` | Integer from 1 to 250; shared output bound, including the root |
| `maxEdges` | `400` | Integer from 1 to 1,000; shared output bound |
| `includeRetired` | `false` | Retired nodes remain visible boundaries; true permits walking through and returning them as results |

Ask a narrower question when appropriate:

```json
{ "type": "adr", "id": "import-checkpoint-policy", "mode": "purpose" }
```

```json
{ "type": "scenario", "id": "resume-import", "mode": "tests", "depth": 12 }
```

There is a fixed traversal work budget of 20,000 incident-edge inspections.
The result includes at most 100 declared test-file bindings and 100 authored
test-result citations. Evidence truncation sets `testing.complete` to false and
adds `EVIDENCE_TRUNCATED`; narrow the starting object to inspect further
declarations. Oversized evidence paths/identity fields are omitted with the
same diagnostic instead of returning a shortened identifier: paths above 4,096
characters, evidence IDs above 200, symbols/locators above 500, and `recordedAt`
above 100. Citation descriptions are excerpts of at most 1,000 characters.
Source diagnostics retain the first 100 entries, followed by an omission summary
when necessary. Returned unresolved identities also carry diagnostics.

Tracing obtains a fresh `sourceGraph` observation and builds an in-memory
adjacency index for that query. Source scanning retains the configured limits;
the structured store's scan budgets apply per registered directory, not as a
single aggregate vault budget. It does not use the visual Library's
2,000-record/8 MB inventory cap or publish a persistent graph cache.

## Supported paths

The application accepts the registered canonical schemas for `project`,
`project_goal`, `prr`, `feature`, `scenario`, `scenario_acceptance_criteria`,
`experiment`, `experiment_run`, `adr`, `contract`, `interface`, `entity`, `unit_test`,
`scenario_test`, and `acceptance_test`. A definition must use the canonical schema and compatible
curated relation descriptors; matching a type name alone does not give a custom
schema these semantics. The source host must also provide `sourceGraph`.
The MCP tool is registered only when both supported definitions and that source
capability are available; a legacy/custom facade without it does not advertise
`objects_trace`.

The following fields are relative to the object's `relations` block. Read the
returned `field`/`role` and authored holder rather than guessing from labels.

| Authored holder and field | Target | Meaning in the trace |
| --- | --- | --- |
| `prr.commitment.goals` | Project goal | Requirement supports a goal |
| `feature.commitment.goals` / `commitment.requirements` | Goal / PRR | Feature purpose |
| `scenario.commitment.features` / `commitment.requirements` | Feature / PRR | Scenario behavior |
| `scenario_acceptance_criteria.scenario` / `requirements` | Scenario / PRR | Acceptance criterion |
| `experiment.goals` / `features` / `scenarios` / `scenarioAcceptanceCriteria` | Goal / feature / scenario / criterion | Investigation purpose only, not reversed for tests |
| `experiment_run.experiment` | Experiment | Run of that investigation, not a test definition |
| `adr.commitment.scenarios` / `commitment.requirements` | Scenario / PRR | Decision purpose |
| `contract`, `interface`, or `entity` `commitsTo` | ADR | Implementation commitment |
| `interface.usedBy`, `entity.usedBy` / `usedIn` | Contract / interface | Implementation relationship |
| `acceptance_test.commitsTo` | Criterion | Test specification, role `verifies` |
| `scenario_test.commitsTo`, `unit_test.commitsTo` | Interface / entity | Test specification, role `verifies` |
| `scenario_test.relatesTo`, `unit_test.relatesTo` | Acceptance test / scenario test | Role `supporting-test`; an association, not independent proof of verification |
| Registered `project` ownership and `partOf` hierarchy | Project or same-type parent | Purpose only; not reversed to collect sibling tests |

Ordinary `dependsOn`, arbitrary `relatesTo`, and prose links do not contribute
semantic test coverage. Use `objects_relations` when those relationships are
the subject of the question.

## Scope and interpretation

Treat upstream and downstream as semantic directions. The application declares
which relation fields lead toward purpose and which reverse paths lead toward
implementation and test definitions. Do not infer these roles from a field's
English name, an edge's screen position, Markdown wikilinks, or shared words.

Start from the exact registered type and ID. IDs are unique within a type, so
an ID alone is insufficient. A target in the wrong type, duplicate identity,
partial source, or missing object remains a diagnostic; do not substitute an
object with the same ID from another type.

Purpose and test walks remain separate even when requested together. Do not
climb from a feature to its project and descend into unrelated features' tests.
Likewise, an ADR's purpose may include a scenario, but that does not make every
test attached to the scenario a test of the ADR's implementation.

Project-memory and progress-tracking files retain their independent source and
identity contracts. A PM/PG record, structured memory, or work item does not
gain feature/scenario verification semantics because it appears in the editor.
Use its existing file/workflow tools when semantic tracing is unsupported.

## Read an answer

| Result | Interpretation |
| --- | --- |
| `root`, `nodes`, `edges` | Bounded observed graph; edges retain the authored holder in `source`, its purpose target in `target`, plus `field`, `role`, and `label` |
| `purpose.results`, `purpose.paths` | Eligible upstream objects and one shortest discovered explanation path per object |
| `testing.results`, `testing.tests` | Eligible linked test definitions; the selected root is included when it is itself a test |
| `testing.files`, `testing.citations` | Authored test bindings and `test-result` citations on the root or eligible downstream objects, each with its `origin` |
| `testing.paths` | One discovered path to each test or returned file/citation origin |
| `source` | Source completeness, observation time, observed node count, and `consistency: "non-transactional"` |
| `purpose.complete`, `testing.complete`, `complete` | Completeness of the requested bounded answer; an unrequested section is empty and does not make the overall result incomplete |
| `frontier`, `diagnostics` | Continuation boundaries and source/identity/evidence problems |
| `limits`, `stats` | Effective bounds and actual inspected-edge/returned-node/returned-edge counts |
| `executionAssessed` | Always `false` |

Each path has `{ target, path, edgeIds }`. `path` is ordered from the selected
root even when the walk goes against the authored edge direction. Follow
`edgeIds` back to `edges` for provenance. The tool returns one shortest
discovered path per target, not every possible path through the collection.

Node states are `resolved`, `partial`, `retired`, `missing`, `ambiguous`, and
`unavailable`. A valid request for an unobserved identity can return a diagnostic
root instead of a not-found error. When the scan is incomplete, an unobserved
target is unavailable rather than proven missing. The service reports
unsupported type/profile or invalid input with `VALIDATION_ERROR`; MCP input
validation can reject arguments before that service runs. A host without
`sourceGraph` fails with `UNSUPPORTED_CAPABILITY`.

Source diagnostics can include `path`. Ambiguous nodes expose up to ten
`candidates` with source path/checksum and a summary stating the total number of
conflicting observations. No candidate is silently chosen as the authoritative
object. Use these locations to inspect the conflict before an authorized repair.

Inspect paths, authored relation fields, source paths, checksums, and the time of
the source observation. Read the relevant object bodies before explaining
specific rationale or claiming implementation behavior. A structural path is
evidence of an authored relationship, not a substitute for its explanation.

Keep these questions separate:

| Question | Evidence to inspect |
| --- | --- |
| What is this for? | Authored purpose path and rationale in the linked records |
| Which tests are linked? | Test-definition paths and relation provenance |
| Is a test implemented? | Applicable file binding and the actual source |
| Was it run successfully? | Scoped execution evidence, actual result, revision and freshness |
| Was the outcome accepted? | The canonical acceptance decision and its provenance |

The trace operation does not execute tests, assess execution freshness, grant
acceptance, or rewrite relationships. A `test-result` evidence kind or test file
binding alone does not establish a passing run. Use the applicable verification
workflow and inspect actual evidence for that question.

## Handle incomplete results

Check source completeness and each requested section's completeness. Section
completeness includes source uncertainty as well as traversal/evidence limits;
use frontier reasons to distinguish those causes. A source scan
can be incomplete because of configured scan budgets, invalid/ambiguous files,
or unreadable content. A traversal can stop because of depth, node, edge, or
visited-work bounds even when the observed sources were complete.

Frontier reasons are `depth`, `nodes`, `edges`, `inspection`, `source`,
`unresolved`, and `retired`, with the affected object and question direction.
Cycles terminate through visited identities; they do not require enumerating
every cyclic path.

Inspect boundary objects and diagnostics. Increase a relevant bound within the
advertised maximum or start another trace from a boundary. Prefer a focused
question over requesting the entire collection. Do not describe a bounded empty
test result as “untested everywhere” or turn it into a global coverage score.

A fresh source scan is not an atomic snapshot against independent filesystem
writers. Read current source/checksum values again before any authorized edit.
Tracing does not require resync, materialization, an embedding model, or a
renderer change.

## Use the visual editor

For a supported selected object, use its Trace panel to choose purpose, tests,
or both, inspect the explanation paths, and open individual source records.
Show the returned trace in the graph when topology helps; use the result list
for precise names and evidence. The panel and MCP tool use the same semantic
service, while the editor adapts its result into source-qualified browser refs.
Opening another object from a trace preserves the selected question and depth;
use Refresh trace to observe external source changes.

The ordinary Library and relationship overview keep their own inventory bounds.
An expanded source scan for semantic tracing does not make those views
exhaustive or render every object in the collection at once. For controls and limits:
Load skill `dot-local:dot-local`, then read `references/visual-editor.md` from its returned base.
