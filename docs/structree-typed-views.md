# Structree typed views: project questions from recorded relationships

Structree views turn the native project model into focused working diagrams:
what a project contains, why a feature exists, which scenarios refine a
requirement, where test specifications are linked, and what deserves review
when a recorded dependency changes. Prefill selects existing model objects and
relationships. It does not create missing requirements, tests, or evidence.

The intended workflow is **choose a question → select an existing anchor →
review the parameters and query → preview → fill or save the query**. The view
type determines which kinds of objects and relationships the diagram admits;
the query determines which existing instances answer the question.

## Native v2 vocabulary and boundaries

These presets target the native Structree **2.0.0** records registered in
[registry.ts](../src/subsystems/structree/registry.ts). They are distinct from
the archived Structree v1 conceptual vocabulary. A matching local type name,
such as `feature` or `scenario`, does not establish compatibility: native source
origin and the actual profile matter, including in composed models.

The native vocabulary contains fifteen types: `project`, `project_goal`,
`prr`, `feature`, `scenario`, `scenario_acceptance_criteria`, `adr`, `contract`,
`interface`, `entity`, `acceptance_test`, `scenario_test`, `unit_test`,
`experiment`, and `experiment_run`.

### What the relationships actually say

All paths below are under `relations`. The arrow follows the stored record:
the record holding the field points to the referenced object. Query traversal
may follow an incoming edge without changing the edge's meaning or direction.

| Recorded connection | Meaning and useful traversal |
| --- | --- |
| Goal, PRR, feature, scenario, or experiment → `project` | Explicit project ownership. Start from a project and follow these incoming references to find its objects. |
| Project, goal, PRR, or scenario → `partOf` → same type | Explicit hierarchy where that field exists. Features have no native `partOf` hierarchy. |
| Feature → `commitment.goals` / `commitment.requirements` | Recorded goal/PRR commitments; incoming scenario commitments identify behavioral refinements of a feature. |
| Scenario → `commitment.features` / `commitment.requirements` | Explicit feature and PRR traceability. Similar names or neighboring diagram positions do not create this trace. |
| Criterion → `scenario` and optionally `requirements` | Criterion ownership and direct PRR traceability. One PRR can be linked through several independently recorded paths. |
| Acceptance test → `commitsTo` → criterion | A linked test specification for a criterion. This edge does not record a test execution. |
| Scenario test → `relatesTo` → acceptance test; unit test → `relatesTo` → scenario test | The available test-specification chain. There is no direct native scenario-test-to-scenario relationship. |
| Scenario test → `commitsTo` → interface; unit test → `commitsTo` → entity | Recorded implementation-level test commitments. |
| ADR → `commitment.requirements` / `commitment.scenarios`; contract, interface, or entity → `commitsTo` → ADR | Recorded rationale and the objects that commit to it. An ADR is a record of type `adr`, not a separate `decision` node. |
| Interface or entity → `usedBy` → contract; entity → `usedIn` → interface | Explicit contract/interface context. A shared contract does not imply that every connected object belongs to the same project. |
| Experiment → goals/features/scenarios/criteria; run → `experiment` | Investigation context and authored runs. Experiment context links do not assert requirement verification. |
| `dependsOn` and PRR `supersedes` | Recorded dependency or replacement history. Supersession is not execution order, and neither kind of edge proves test coverage. |

ADRs, contracts, interfaces, entities, and test specifications have no direct
native `project` field. Their project relevance must come from explicit trace
paths. Expanding an arbitrary shared ADR or contract into every neighbor would
leak unrelated work into a focused project review.

### Three different kinds of evidence

A `prr` represents a requirements record. Stable requirement identifiers inside
its Markdown body are not independently addressable graph nodes. Coverage in
these views therefore concerns PRR records and their recorded links. A PRR's
accepted state expresses agreement; the schema explicitly separates it from
implementation, verification, release, and achieved outcomes. See
[prr.ts](../src/subsystems/structree/schemas/prr.ts).

Test records declare specifications and traceability. Common `fileBindings`
and `evidences` fields can cite implementation/test files and reports, but those
citations are not executed or authenticated by a view query. The existing
[traceability service](../src/subsystems/structree/traceability.ts) likewise
reports `executionAssessed: false`.

An `experiment_run` is different: it stores an authored procedure, timestamp,
report, verdict, and per-criterion results. Its procedure is captured independently
of the current experiment definition. A recorded passing run describes that
run's assessment; it does not automatically mark the linked feature, scenario,
PRR, or later procedure as passed. See
[experiment.ts](../src/subsystems/structree/schemas/experiment.ts).

## Eight focused view questions

The local preset IDs below become qualified when composed with other systems.
Each corresponding query has the `structree.` prefix and its own TypeScript
descriptor under
[`view-prefill/structree`](../src/diagrams/view-prefill/structree).

| View / local ID | Question and stakeholder | When it helps |
| --- | --- | --- |
| **Project overview** — `project-overview` | What goals, requirements, features, scenarios, and investigations are explicitly attached to this project? Project lead, product owner, new contributor. | Project orientation and scope review; keep deep test/implementation detail in focused companion views. |
| **Feature traceability** — `feature-traceability` | Which goals and PRRs justify this feature, which scenarios refine it, and which criteria/test records support those scenarios? Does this selected feature have any recorded scenario link? Product owner, analyst, reviewer. | Refinement, acceptance discussions, and checking the consequences of a changed feature commitment. |
| **Requirements coverage** — `requirements-coverage` | Which PRRs have recorded refinement/coverage links, and which have no recorded coverage in the loaded model? Analyst, project reviewer. | Find traceability omissions before requirements review; investigate whether to add a valid link, clarify scope, or document an exception. |
| **Scenario verification** — `scenario-verification` | Which criteria belong to a scenario, and what acceptance/scenario/unit test specifications are linked to them? Analyst, developer, tester. | Preparing a scenario for implementation or review; identifying criteria with no acceptance-test record. |
| **Contracts and interfaces** — `contracts-interfaces` | How are contracts, interfaces, entities, ADR commitments, and test specifications connected? API maintainer, implementer. | Contract change discussions, integration handover, and determining which recorded consumers or tests need inspection. |
| **Change impact** — `change-impact` | Which explicitly linked objects become candidates for review around a selected change? Maintainer, change reviewer. | Reviewing a changed PRR, feature, scenario, ADR, interface, entity, or test record. Reachability is a review scope, not proof that every reached object must change. |
| **Decisions and evidence** — `decisions-evidence` | What requirements/scenarios does an ADR address, which contracts/interfaces/entities commit to it, and which test specifications are linked? Architect, reviewer. | Reconsidering or replacing a decision and checking the rationale and affected commitments. Evidence remains in the linked records; the diagram does not validate external files. |
| **Experiments and evidence** — `experiment-evidence` | What question/context does an experiment address, which authored runs belong to it, and which investigations have no recorded run? Product researcher, engineer, reviewer. | Preparing an investigation and reviewing its recorded outcomes without conflating a run with product-wide success. |

The broad **Change impact** preset intentionally admits the full native
vocabulary. The other presets use purpose-specific subsets. The generic
**Existing objects by type** query remains useful for a compatible inventory;
it does not answer a missing-link or impact question on its own.

The preset definitions live in
[structree-views.ts](../src/diagrams/packs/structree-views.ts). With the complete native
catalog, their permitted type counts are:

| Preset | Node types | Relationship types |
| --- | ---: | ---: |
| Project overview | 8 | 25 |
| Feature traceability | 13 | 46 |
| Requirements coverage | 13 | 46 |
| Scenarios and verification | 14 | 47 |
| Contracts and interfaces | 12 | 42 |
| Change impact | 15 | 52 |
| Decisions and evidence | 13 | 46 |
| Experiments and evidence | 9 | 28 |

These counts are permitted kinds, not numbers of selected objects. Mounted
partial catalogs trim unavailable types and relationships; a preset is hidden
when its focus types are absent. Recipes are offered according to compatible
anchors, so a suitable preset can expose several useful queries.

## Computed questions: absence needs an exact definition

A useful computed view does more than choose object types: it derives a set
from relationship predicates. The first coverage predicates operate on recorded
native links in the **loaded model**. They do not search unmounted projects,
parse prose, inspect external test repositories, or execute tests.

Six available gap modes name the exact absent link:

| Query mode | Computed match |
| --- | --- |
| Feature traceability: `withoutScenarios` | The selected feature, only when no scenario records a `commitment.features` link to it. This is a single-feature question, not a project-wide inventory. |
| Requirements: `withoutFeatures` | Candidate PRR with no incoming feature `commitment.requirements` link. |
| Requirements: `withoutScenarios` | Candidate PRR with no incoming scenario `commitment.requirements` link. |
| Requirements: `withoutCriteria` | Candidate PRR with no incoming criterion `requirements` link. |
| Scenario verification: `withoutAcceptanceTests` | Candidate criterion with no incoming acceptance-test `commitsTo` link. |
| Experiment evidence: `withoutRuns` | Candidate experiment with no incoming run `experiment` link. |

Each query also offers its `all` mode. The PRR modes are separate questions;
another valid trace path may exist. The schema does not require every PRR to
have all three link kinds. A criterion with no acceptance-test record is not a
failing test or a failing scenario. An experiment with no run record has no
recorded run in this model; it is not evidence that the experiment was never
performed elsewhere.

In the feature gap mode, a selected feature with a recorded scenario link is
excluded even though it was the anchor, so the query returns an empty result.
If the feature has no recorded scenario link, its direct goals, PRRs, and
owning project can be included as optional context. Project and scenario
anchors in other gap queries can remain as context when their candidate set
has no matches.

Evaluate these predicates against the full loaded graph before applying the
destination view's output-type checkboxes. Otherwise hiding the acceptance-test
type would incorrectly manufacture missing coverage. Distinguish matching
candidates from explanatory context: a preview's total node count can include
the project or scenario root. Optional direct prerequisites and supersession
history are also context; they can include PRRs that do not match the chosen
gap predicate. The preview's total object count is therefore not a gap total.

Use wording such as **No recorded coverage in the loaded model** and
**No recorded acceptance test**. A relevant record explicitly marked
`sourcePartial` blocks a gap query, because missing fields in a partial header
cannot establish a missing link. The graph snapshot does not carry a global
source-completeness/ambiguity manifest. Unavailable records and unmounted
projects therefore remain outside the claim: these queries cannot establish
absence elsewhere. Graph limits and traversal depth bound what the query
inspects; exceeded limits fail visibly rather than return a silently shortened
complete answer.

The relationship vocabulary needed by a gap mode must also be present in the
loaded profile. A custom or partial catalog without that declared relation is
an unsupported coverage question, not evidence that every candidate lacks the
link. Saved gap queries evaluate from general model input and retain their own
explicit output-type constraints; a narrower display must not hide evidence
before the predicate runs.

### Why these questions are useful

NASA's SWE-052 guidance describes maintained traces among requirements, design,
code, and verification, and uses those links to identify products affected by a
requirement change. The product-design inference here is to offer both a
requirements trace view and a bounded change-review view. It is not a claim of
NASA compliance or a mandated Structree diagram. [R1]

Cucumber's Gherkin reference organizes concrete examples around initial
context, action, and expected observable outcome, with executable behavior
provided by matching step definitions. The design inference is to review a
scenario together with its criteria and linked test specifications. Structree
does not become an executable Gherkin runner merely by recording those links.
[R2]

## Working with the dialog

In **New view**, choose a Structree preset and then an optional query under
**Fill with existing objects**. Select a native object as the anchor. Similar
labels are disambiguated by type and identity. Query fields are generated from
its descriptor: the anchor, any scope/depth and optional-context controls, result
mode where supported, and node/relationship limits.

Choose output types after deciding the question. Clearing a relationship type
removes that type from the output; it does not reverse links or invent a shortcut
between two retained nodes. A nodes-only result remains possible. Inspect
**Parameters and executable query**, then preview the actual existing objects.
Change an input and preview again before applying.

The generated dialog in the native-store browser fixture:

![Requirements view with a native project anchor and a missing-scenario question](assets/structree-view-dialog.png)

The [selection preview](assets/structree-view-preview.png) shows the saved-query
option and explains context counts. The same form adapts to a
[390 px viewport](assets/structree-view-mobile.png).

The two edge modes answer different presentation needs. **Query links only**
keeps the links followed by the recipe. **All existing links between result
nodes** also shows selected compatible relationships already recorded between
the selected nodes. Both preserve stored identities and directions.

Use an additive fill for a curated review diagram. Repeating it does not create
duplicate occurrences. Use **Keep this query for future updates** for a view
that should continue to express the question. The saved source retains the
recipe version, parameters, output-type choices, and executable expression.
Existing source expressions do not silently adopt a future recipe version.

All saved views still obey their own allowed type sets. Cross-system context is
not inferred from matching labels or native IDs. Project hierarchy, dependency
depth, and implementation/test enrichment should be selected deliberately when
the recipe exposes them; they are not an unrestricted expansion of the project.

## Recurring review and reuse scenarios

### A project's working set

Create a project overview for orientation, a requirements-coverage view for
trace review, and feature/scenario views for the work under discussion. Give the
views question-oriented names, such as **Checkout requirements — recorded gaps**
and **Checkout confirmation — criteria and test records**. The overview supplies
context; the focused views keep review scope manageable.

The native project schema supports `viewLinks` containing registered model and
view identities. Such links can record a project's useful views; they do not
establish object ownership or prove that the view has been validated. A richer
project-view hub UI is a possible extension, rather than an implication of the
schema field alone.

### Close a recorded gap

Save the requirements or criteria gap query. Investigate a match in its native
record and create or correct a relationship only when justified. Then choose
**Check view updates…**. The match should leave the computed result when the
recorded predicate no longer holds. Review that removal as a change in the
query's answer, not deletion of the PRR or criterion itself.

Choose **Keep manually** if the object is still useful discussion context.
Choose **Exclude** to persist an intentional view exception. Neither action
changes the source requirement or asserts that the missing evidence exists.
Pinning protects a position; it is separate from retaining membership.

![Review proposes removing a resolved gap and its generated links while keeping the native requirement](assets/structree-view-update-review.png)

### Review a proposed change

Start from the object being changed and generate a bounded change-impact view.
Inspect paths and native relation meanings to identify who should review what.
Dependency context and rationale context are useful evidence for that review,
but require judgment; the view does not automatically change every reached
object. Capture a model/view snapshot for the review record when a historical
comparison is needed.

After source edits, **Review affected views…** can check saved queries together.
The existing review separates membership changes from placement. Prefer
**Place new objects** for continuity; existing occurrences, manual routes, and
pins retain their protections. Choose full layout rebuilding explicitly when
the diagram's purpose or scale changes. Structree presets do not imply a new
Structree-specific layout algorithm.

### Reuse a question with a different anchor

Choose **Reuse last settings** or a compatible saved recipe source, change the
anchor, and preview. Reuse creates a view-local query definition; it does not
establish a hidden dependency on another diagram. The standalone copied query
is available for adapting the question in the source editor. Manually changing
that expression detaches its parameterized recipe provenance until an explicit
compatible update is reviewed.

New query-backed views default to **Review updates**. Automatic updates are an
explicit policy choice. Query/source failures preserve the saved view rather
than turning a failed observation into an empty successful selection. Historical
snapshots render their captured payload and do not rerun the current query.
See the [model/view evolution guide](model-evolution.md) for these shared
behaviors and their limits.

## Useful expansions, separate from the initial recipes

| Extension | Exact question and needed capability |
| --- | --- |
| Project-wide feature gap inventory | Find all features owned by a chosen project with zero incoming `scenario.commitment.features` links. The current feature gap mode checks one selected feature; aggregate project candidate selection is a separate extension. |
| Scenarios without criteria | Candidate project/feature scenarios with zero incoming criterion `scenario` links. Distinguish no criteria from criteria lacking tests. |
| Evidence-citation inventory | Find records with no declared `test-result` citation or test file binding. Requires exposing the structured source fields to a supported query surface; citations still do not establish passing execution or accessible files. |
| Accepted-requirement review | Filter on nested `requirements.status`, with explicit historical/superseded treatment. The current scalar graph projection does not expose this nested field. |
| ADR reconsideration view | Filter on nested `decision.status` and explicit replacement/dependency context. Do not infer decision acceptance from a `commitsTo` link. |
| Experiment-run comparison | Compare the chosen runs' captured procedures, criteria, verdicts, and reports. Latest-by-time needs a documented tie policy; runs using different procedures need an explicit difference before aggregation. |
| Project view hub | Present registered project `viewLinks`, saved recipe sources, query purpose, last successful check, and review status together. Labels and storage paths must not replace stable model/view identities. |

These are product recommendations. They should be added through versioned
descriptors and supported graph/source projections, with explicit labels for
incomplete observations. Avoid a single aggregate coverage percentage until
its denominator, accepted trace paths, scope, and treatment of missing records
are defined.

## Implementation and verification

The eight view types are declared in
[`src/diagrams/packs/structree-views.ts`](../src/diagrams/packs/structree-views.ts).
Each query has its own versioned descriptor under
[`src/diagrams/view-prefill/structree`](../src/diagrams/view-prefill/structree).
Their node, enum, Boolean, and depth/limit controls use the existing generated
dialog. No query-specific form component is required.

Verification on 29 November 2026:

| Check | Result |
| --- | --- |
| Combined diagram, native-source, query/MCP, and Structree domain regression suites | 1,032 passed, 0 failed across 137 files |
| New Structree recipe cases | 17 passed, including all eight queries, six gap questions, hidden evidence, saved-query parity, cycles, limits, and native/legacy identity |
| New Structree preset cases | 7 passed, including built-in, mounted, composed, partial, and historical catalogs |
| Project and diagram TypeScript | Passed |
| Server, model, and editor production build | Passed |
| Source schema freshness | Passed |
| Chromium native-store workflow | Passed: generated controls/query, preview, saved General input, reuse, review/apply, 390 px layout, and source-file preservation |
| Browser errors and production CSP violations | None |

Reproduce the focused query checks and the browser workflow with:

```bash
bun test src/diagrams/__tests__/structree-view-prefill.test.ts \
  src/diagrams/__tests__/structree-view-types.test.ts \
  src/diagrams/__tests__/prefill-ui-state.test.ts --timeout 60000
CHROMIUM_PATH=/path/to/chromium bun run smoke:structree-views
```

The browser fixture contains synthetic native Markdown records. It verifies
that a recorded scenario hidden from the view still covers its PRR, and that
adding a real native commitment changes the saved query's answer without
deleting the requirement. Preview and review are read-only; applying the
membership update preserves the native source-file bytes. The reproducible
script is [`smoke-structree-views.ts`](../scripts/smoke-structree-views.ts), with
reports and screenshots written under `.tmp/structree-views-smoke`.

## Source register

Repository definitions are authoritative for native Structree semantics.
External sources motivate useful review patterns; they do not define Structree
types or require these exact presets. Sources were checked on 29 November 2026.

| ID | Primary source | Applied point |
| --- | --- | --- |
| R1 | [NASA Software Engineering Handbook, SWE-052: Bidirectional Traceability, version D](https://swehb.nasa.gov/spaces/SWEHBVD/pages/102695427/SWE-052%2B-%2BBidirectional%2BTraceability) | Trace requirements through implementation/verification artifacts; use recorded links when assessing change impact. |
| R2 | [Cucumber: Gherkin reference](https://cucumber.io/docs/gherkin/reference/) | Concrete scenario context/action/outcome, observable outcomes, and step definitions as the execution mechanism. |
| L1 | [Native Structree registry](../src/subsystems/structree/registry.ts) and [schemas](../src/subsystems/structree/schemas) | Actual types, ownership, directions, and field meanings. |
| L2 | [Native traceability service](../src/subsystems/structree/traceability.ts) | Canonical source authority, completeness limits, and separation from execution assessment. |
| L3 | [Native diagram projection](../src/diagrams/dot-local/repository.ts) and [live profiles](../src/diagrams/dot-local/live-profiles.ts) | Observed canonical graph properties and the limits of current scalar projection. |
| L4 | [Prefill engine](../src/diagrams/view-prefill/engine.ts) and [model/view evolution guide](model-evolution.md) | Type-aware selection, query reuse, reviewed updates, and membership/layout separation. |
