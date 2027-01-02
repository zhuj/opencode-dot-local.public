# Fill typed views from existing objects

Typed view prefill turns a question about the shared model into a selection of
existing nodes and relationships. It creates view occurrences only. The domain
objects, relationship identities, source references, and existing view geometry
remain shared and unchanged by a fill.

## Create a view

1. Choose **New view**, enter a name, and choose the destination **View type**.
2. In **Fill with existing objects (optional)**, choose a query. The empty option
   retains the existing empty-view workflow.
3. Search for and select an existing anchor, such as a team or an event. Names,
   type identifiers, and object IDs distinguish objects with similar labels.
   An already selected canvas object is suggested when it is compatible.
4. Choose the recipe parameters and expand **Node types to add** or
   **Relationship types to add** to adjust the output. The anchor type stays
   selected. Selecting no relationship types creates a nodes-only result.
5. Expand **Parameters and executable query** to inspect the actual jq program
   and its separately bound JSON parameters.
6. Choose **Preview objects**. Review the counts, new-reference count, object
   identities, and existing membership before choosing **Create view**.

Creation and the fill are one guarded change. Cancelling before applying changes
nothing. Changing the query, anchor, parameters, or type choices invalidates the
preview and disables Apply until the new result has been reviewed. A concurrent
model change requires a fresh preview. Invalid anchors and exceeded limits produce
an actionable error without applying a partial result.

### Editor example

The generated event/process form in a seeded verification model:

![New typed view with an existing event anchor and generated parameters](assets/typed-view-prefill-dialog.png)

The same workflow provides a [result preview](assets/typed-view-prefill-preview.png)
and a [narrow-screen layout](assets/typed-view-prefill-mobile.png), with the action
buttons kept visible while the form scrolls.

## Fill or reuse a saved view

Choose **View actions → Fill with existing objects…**. This is additive: manual
members remain, existing occurrences retain their IDs and geometry, and repeating
the same fill does not duplicate them. Matching relationships require both
endpoints to be included. The fill does not discover additional connections
after the preview.

The computed **All model** view already contains every object and does not accept
prefill. Specialized saved views still obey their normal type restrictions.

Four reuse options serve different needs:

| Option | What is retained | Use it for |
| --- | --- | --- |
| **Reuse last settings** | Recipe ID/version, parameter values, selected node/edge types, keyed to model and view type in this browser; up to twelve entries | Repeating a review with a different team or anchor |
| **Copy standalone query** | Executable jq with the current parameters embedded | Adapting a query in the existing View sources editor or running it through the query API |
| **Keep this query for future updates** | Executable query, recipe/version, parameter values, output types, and query digest | Reviewing how generated membership changes as the model evolves |
| **Reuse a saved query** | Structured settings from a compatible saved source | Creating a related view or editing a source through its generated dialog |

The default is a one-time additive fill. New views with a saved query use
**Review updates**: a model change proposes additions and removals before
changing the generated membership. Existing views keep their update policy.
Manual members and their layout are retained; explicit keep/exclude choices
persist. The source editor shows the saved executable expression and its recipe
settings. It does not automatically adopt future changes to the recipe
implementation. Editing the executable query detaches the structured recipe
instead of silently overwriting the edit. Adding the identical enabled source
again does not append a duplicate source rule. See the
[model evolution guide](model-evolution.md) for reviewed refresh, affected views,
history, snapshots, and isolated scenarios.

After filling a saved typed view, use **Auto layout → Specialized for this view
type** to arrange its existing occurrences. The
[typed-layout guide](typed-view-layouts.md) covers SAFe lanes and PI boards,
ArchiMate process and realization layouts, and protected reruns. Applying a
layout remains a separate action from filling or refreshing a source.

## Query catalog

Every row is implemented by its own TypeScript descriptor under
[`src/diagrams/view-prefill`](../src/diagrams/view-prefill).

| Query | Anchor | Main boundary |
| --- | --- | --- |
| Team delivery and context | SAFe team | Team's direct work/backlog and objectives; adding its parent ART does not expand sibling teams |
| ART organization and delivery | ART | Teams and work explicitly attached to that train |
| PI objectives and planned work | Planning interval | Explicitly planned work and iterations; objectives are not invented hierarchy levels |
| Epic decomposition and outcomes | Epic | Bounded recorded decomposition and optional context |
| Organization and responsibility | Business actor or collaboration | Organizational structure and optional responsibility context |
| Process from an event | Event, process, or function | Directed process spine, followed by bounded context enrichment |
| Service realization and consumers | Service | Realizing behavior and its roles/performers, with optional consumers |
| Applications supporting behavior | Process or function | Existing service, realization, and assignment paths |
| Application services and cooperation | Application component | Its services and direct providers/consumers; no recursive expansion of unrelated peer work |
| Application implementation and deployment | Application component, artifact, or supported runtime anchor | Existing artifact/host and runtime support links |
| Capability realization | Capability | Decomposition, realizers, resources, and outcome context |
| Project overview | Native Structree project | Explicit project ownership, optional subprojects, and bounded planning context |
| Feature traceability | Native feature | Goals and PRRs, committed scenarios, criteria, and optional design/test context; optional missing-scenario mode |
| Requirements coverage | Project or PRR | Bounded requirement scope; all records or missing feature/scenario/criterion links |
| Scenarios and verification | Scenario | Criteria and explicit test-specification paths; optional missing acceptance-test mode |
| Contracts and interfaces | Contract or interface | Recorded structure, consumers, ADR commitments, and test context |
| Change impact | Any native Structree record | Bounded traversal of recorded connections to form a candidate review scope |
| Decisions and evidence | ADR | Declared requirement/scenario commitments and linked implementation/test records |
| Experiments and evidence | Project or experiment | Investigation context and authored runs; optional missing-run mode |
| Existing objects by type | None | All existing objects of selected compatible types within the explicit result limits |

The repository's ArchiMate profile is version 4. Recipes use its generic
`process`, `function`, `event`, `service`, and `role` types. Allocation follows
the actual matrix, including the role between a performer/component and behavior.
Eight focused presets supplement the existing domain presets: **Organization**,
**Process**, **Service realization**, **Application usage**, **Application
cooperation**, **Technology usage**, **Deployment**, and **Capability realization**.
These are editor conventions informed by the sources in the
[research document](typed-view-prefill-research.md), not a claim that SAFe or
ArchiMate mandates these exact graph queries.

The [Structree view guide](structree-typed-views.md) explains the eight native v2
presets, computed modes, and recurring project/feature/requirements/scenario
review workflows. Native origin metadata distinguishes these records from the
historical Structree v1 diagram vocabulary.

## Composition and limits

A destination view's permitted node and edge types constrain traversal. User
checkboxes further constrain the objects added to the view; traversal can still
pass through a compatible intermediate node that is not selected for addition.
This permits node-only views while retaining meaningful discovery paths.

Computed missing-link checks are the deliberate exception to the traversal
scope: they inspect the full loaded model before restricting their output.
Hiding a test or scenario type must not create a false coverage gap. The dialog
explains this scope; saved computed sources use **General** input scope while
the query retains the selected destination node/edge types. An explicitly
partial relevant source record blocks a gap check. These checks describe
recorded links in the loaded model, not evidence outside it.

**Query links only** includes recorded links followed by the recipe. **All
existing links between result nodes** also includes the selected compatible
relationships already present between those nodes. Neither option infers or
creates a transitive relationship.

The inventory query has no traversal, so it always includes the selected existing
relationship types between its result nodes and does not show this traversal-mode
choice. Clear the relationship-type selection for a nodes-only inventory.

Context does not become an unrestricted traversal frontier. For example, an event
query follows the directed execution spine, then adds its roles, performers,
accessed objects, and services. It does not discover every process associated
with a shared actor or information object.

Defaults cap the result at 100 nodes and 200 relationships; the parameter bounds
allow up to 500 nodes and 1,000 relationships. Recipes with recursive stages
also expose a bounded depth. Independent traversal ceilings and the existing
worker input, output, memory, time, and cancellation limits bound execution.
Results exceeding a budget fail explicitly instead of appearing complete after
silent truncation. Large valid fills are divided into existing 256-object
operations and submitted together as one change.

If a preview exceeds the selected cap, the dialog explains which limit was hit
and offers **Raise node limit to 500 and preview again**, or the corresponding
relationship-limit action, when the recipe permits it. The action updates the
visible parameter and executable query, then runs a fresh preview. It does not
apply the result. At the recipe maximum, narrow the anchor, depth, context, or
selected types. Independent traversal ceilings still apply.

## Add a recipe

The [model evolution guide](model-evolution.md) documents the implemented recipe
envelope, per-source explanations, durable membership overrides, reviewed
refresh, and snapshot/scenario workflows. The earlier
[design proposal](model-evolution-and-view-reconciliation.md) records the
motivation and initial audit; use the current guide for available behavior.

The feature belongs to the diagram/application layer. It does not add SAFe or
ArchiMate knowledge to the reusable `src/lib` package.

Create a separate `.ts` file in `view-prefill/<subsystem>/`. Export a
`PrefillRecipe` with a stable ID and explicit version, a question-oriented label
and description, parameter definitions, named traversal stages, and source links.
Register that descriptor in `view-prefill/catalog.ts`. The dialog requires no
recipe-specific markup or event handlers.

Supported parameter controls are:

| Kind | Generated UI | Validation |
| --- | --- | --- |
| `node` | Search and existing-object selector | Model identity, subsystem origin, permitted anchor types, destination type |
| `boolean` | Checkbox | Boolean |
| `integer` | Number input | Finite integer within declared min/max |
| `enum` | Select | One of the declared values |

Traversal stage rules specify edge types, direction (`out`, `in`, or `both`),
optional source types, target types, and an optional Boolean condition. A stage
starts from a node parameter or a previous stage. A depth parameter enables a
bounded breadth-first walk; otherwise the stage adds one hop. Named stage sets
contain their roots and reached objects, so use type restrictions on subsequent
stages to prevent accidental enrichment from unrelated roots.

A stage may declare `missingLinks` cases selected by an enum parameter. Each
case identifies candidate node types and exact recorded-link rules; the
compiler evaluates absence against the full graph. Covered candidates are
removed even when selected as the anchor, while other anchor types remain
context. This stays declarative: a new computed recipe needs no custom dialog
or arbitrary query-code hook. Native recipes set `sourceKind: 'dot-local'` to
exclude similarly named legacy or project-owned types.

Vocabulary selectors use declared origin and local type IDs. Composed model IDs
are resolved through the profile, so recipes do not guess namespace prefixes or
use object labels as types. Explicit native source selectors such as
`dot-local:safe_team` target the corresponding source objects; these are distinct
from modeled SAFe vocabulary objects.

`view-prefill/index.ts` exports catalog discovery, defaults, compatible anchor
and type options, and `compileViewPrefill`. The compiler returns the exact
`GraphQueryRequest` consumed by the existing query runner. It does not mutate
the model. The editor applies validated results through the established
`includeObjects` or `setViewSources` operations.

Increment the descriptor version when parameter meaning or traversal behavior
changes. Browser recent settings reject a mismatched recipe version. Already
saved source expressions remain executable snapshots of the earlier query.

## Verification

The regression coverage exercises real jq execution and the real domain write
path, including compatible types, shared-context boundaries, cycles, depth,
budgets, origin resolution, native references, stale anchors, node-only fills,
idempotency, and saved-source equivalence.

Run the targeted tests and browser workflow with:

```bash
bun run typecheck
bun test src/diagrams/__tests__/view-prefill.test.ts \
  src/diagrams/__tests__/prefill-ui-state.test.ts \
  src/diagrams/__tests__/archimate-view-presets.test.ts \
  src/diagrams/__tests__/structree-view-prefill.test.ts \
  src/diagrams/__tests__/structree-view-types.test.ts --timeout 60000
CHROMIUM_PATH=/path/to/chromium bun run smoke:prefill
CHROMIUM_PATH=/path/to/chromium bun run smoke:structree-views
```

The browser smoke uses a temporary model and tests the generated UI, the displayed
query against actual membership, typed anchors, type exclusions, repeat fills,
stale preview rejection, source refresh, SAFe composition, cancellation, compact
viewport behavior, and the production Content Security Policy. Screenshots and
the verification report are written to `.tmp/view-prefill-smoke`.

The Structree browser workflow uses an actual mounted native store and checks
hidden covering evidence, saved General-scope query replay, repeated reviews,
reuse, narrow-screen behavior, and preservation of source-file bytes. See the
[Structree guide](structree-typed-views.md) for that feature's validation.

Initial SAFe/ArchiMate prefill verification recorded on 29 November 2026:

| Check | Result |
| --- | --- |
| Diagram and project TypeScript checks | Passed |
| Editor production build | Passed |
| Full diagram regression suite | 782 passed, 0 failed |
| Focused prefill, UI-state, and view-preset tests after final recipe corrections | 30 passed, 0 failed |
| Real Chromium prefill workflow against the latest build | Passed, including standalone/composed SAFe and 390 × 844 layout |
| Browser errors and production CSP violations | None |
| Existing query-engine browser compatibility checks | 18 cases passed, including cancellation/recovery |

## Useful next expansions

The most useful additions are named shared parameter presets, server-stored
recipe provenance, a refresh diff showing additions/removals before applying,
explicit per-object pins/exclusions, and dedicated value-stream and AI
outcome/evidence recipes. They fit the same descriptor and guarded-write model.
The [research and interaction design](typed-view-prefill-research.md) describes
their stakeholder questions and suggested boundaries.
