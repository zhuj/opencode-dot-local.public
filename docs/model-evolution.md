# Evolving models and maintaining generated views

Model Studio supports reviewed changes to models, maintained query views, and
isolated target scenarios. These workflows build on the
[typed prefill recipes](typed-view-prefill.md) and
[specialized layouts](typed-view-layouts.md).

Open **View actions → Check view updates…** to maintain the current view,
**Review affected views…** to check several views, or **Evolve model…** to change
the shared model and work with snapshots and scenarios.

## Three separate decisions

| Action | What changes | What remains under separate control |
| --- | --- | --- |
| Change model | Canonical objects, properties, and relationships, or the authoritative native source record | Each generated view's update policy and each diagram's layout |
| Update view contents | References to existing objects and relationships, together with manual/source ownership and exclusions | Canonical model objects are not created or deleted |
| Arrange view | Occurrence positions, routing, and layout settings | Model semantics and the query's selection |

New saved-query views use **Review updates** and **Place new objects** by
default. Legacy saved queries retain their existing refresh-on-open behavior.
Opening an existing file does not silently migrate its policy.

## Review view updates

1. Open the saved view and choose **Check view updates…**, or click its update
   status beside the view controls.
2. Run **Check updates**. The check evaluates the complete selection against
   one observed model state. It does not save membership, source changes, or
   geometry.
3. Inspect the **Contents**, **Placement**, **Issues**, and **Sources** tabs.
   The review distinguishes added/removed references, source support, manual
   support, exclusions, and intent changes that do not add another visible node.
4. Make keep/exclude decisions or adjust source parameters, then check again.
   Changing an input invalidates the prepared result.
5. Apply the reviewed result. The server checks the original model revision,
   checksum, composed profile, and view inputs. Concurrent edits require a new
   review; applying does not silently rebase the old result.

The preview includes the current and proposed saved diagram. Counts and text
explanations accompany visual differences. Closing or cancelling a check leaves
the saved view unchanged. The dialog has keyboard controls and a compact layout
for narrow screens.

![Production view-update review with diagram comparison and source explanations](assets/model-evolution-view-review.png)

### Keep, exclude, pause, and convert

| Choice | Persistent effect |
| --- | --- |
| Keep manually | Adds manual support to the existing occurrence without creating a duplicate; later query changes do not remove that support |
| Exclude | Records a semantic object/relationship exclusion for this view, so a subsequent query does not immediately reintroduce it |
| Remove exclusion | Allows future complete query results to include the object again |
| Pin position | Protects layout position; it does not by itself retain membership |
| Pause generated updates | Preserves the saved materialized contents while generation is paused |
| Keep current contents as manual | Retains every current occurrence and its placement; detaches generation and keeps the source definitions as reusable templates |

Relationship endpoints are accounted for explicitly. A manually retained link
continues to support its endpoints. Excluding an endpoint with manual incident
links requires a decision about those links. Repeated manual occurrences keep
their own identities and positions.

Source contributions are tracked independently. If two queries select one
object, removing one source's contribution does not remove the other source's
claim. A manual contribution can coexist with generated contributions.

### Placement choices

**Place new objects** preserves existing positions, pins, manual routes, and
caption placement. It searches for free space near retained neighbors, uses
compatible typed-layout information for directional hints, and avoids existing
node/port envelopes and saved route corridors. A separate overflow area is
reported if nearby space is unavailable. A bounded retired-placement cache can
restore a returning generated occurrence when that location is still free.
An existing automatic connection that crosses a node body can be rerouted to
make the additions readable; the review reports that routing change. Protected
manual routes remain unchanged.

The review also supports preserving candidate placement, explicitly arranging
the affected part, and explicitly rebuilding the layout. Full rebuilding is a
separate choice because it can move existing content. Membership updates never
implicitly select a new full-layout algorithm.

### Failure and size limits

A failed query, traversal bound, missing endpoint, or incomplete result blocks
that view's update. Successful sources are not committed as a replacement for
a failed source's contribution. The saved view stays available with repair
controls, including when a legacy refresh fails while opening it.

The prefill dialog retains its explicit limit recovery: narrow the scope or
raise the supported maximum and rerun the complete preview. The default
100-node guard is not a request to silently truncate and delete the rest.
No partial query result is applied as a complete selection.

## Saved recipes and reuse

Saved recipe sources retain their recipe ID/version, parameter values, selected
node/relationship types, executable query, and query digest. In **Sources**,
choose **Adjust parameters…**, inspect **Parameters and query**, or use the
source editor for custom expressions.

Changing the expression independently detaches it from the parameterized recipe
until an explicit compatible source change is reviewed. An installed recipe
with a different version offers an explicit comparison; the saved expression
continues unchanged until the author applies the new definition.

**Fill with existing objects…** offers **Reuse last settings** and saved queries
from compatible views in the same model. Converted manual views also contribute
their retained templates. Reusing a source creates a new view-local definition;
it does not create a hidden live dependency between the two views.

## Freshness and automatic updates

| Status | Meaning |
| --- | --- |
| Check updates | The saved result has not been checked against the relevant current inputs |
| View current | The relevant model/profile/source/membership inputs match a successful check or saved result |
| Updates available | A successful check found a change to review |
| Updates need attention | A query, source, validation, or recovery issue blocks the update |
| Updates paused | Generation is paused; saved contents remain inspectable |
| Manual contents | Membership is explicitly curated |

Freshness checks are conservative. Structured recipe inputs and semantic model
content have fingerprints; custom jq invalidates on model revisions. Queries
that may depend on the evaluation clock remain unchecked after a prior run.
An unchecked status is a candidate for evaluation, not proof of a known delta.

Select **Update automatically** explicitly in **Sources → Update policy** to
enable background membership updates. The scheduler coalesces observations,
uses the same complete planner and guarded apply path, and places additions
without rebuilding existing geometry. Blocked views retain their saved contents.
Automatic updates are recorded in the same history as reviewed updates.

**Review affected views…** checks a selected batch, shows each view's result,
and permits applying ready views while leaving blocked views unchanged. The
batch has one guarded model commit and a receipt identifying every affected
view. At most 64 views are admitted to one review; automatic work is chunked to
that bound.

## Undo and recovery history

An applied view update returns the actual committed before/after states and
inverse operations. Editor Undo/Redo therefore includes source definitions,
derived references, ownership, exclusions, and geometry. It does not rely only
on the optimistic source-list edit.

The **History** tab reads saved reviewed and automatic update receipts, including
after an editor reload. **Undo this update** is available from a confirmed
receipt. It requires the affected views still to match that receipt's result,
and preserves unrelated model edits. A newer edit to an affected view requires
a fresh decision instead of overwriting it.

Apply request IDs are idempotent. A repeated request resolves to its recorded
outcome. Recovery records distinguish a confirmed commit from a pending or
uncertain outcome; missing confirmation is not presented as proof that nothing
was saved.

History is bounded. Per model, the default journal admits up to 128 receipts
within 256 MiB, protects confirmed receipts for at least 24 hours, and prunes
older receipts only when space is needed. Unresolved intents are retained in a
separate bounded recovery inventory rather than silently discarded. If recent
history or unresolved recovery reaches capacity, admission stops before a new
view mutation. An individual journal record is limited to 64 MiB; reviewing
fewer views together reduces the required receipt size.

## Model-change recipes

Open **View actions → Evolve model… → Change model**. Select a recipe and fill
the generated fields. Existing-object selectors use the current model's type
catalog. Preview shows exact operations/source patches, validation issues,
identity lineage where applicable, and a layered difference before Apply is
enabled.

| Recipe | Explicit choices and resulting behavior |
| --- | --- |
| SAFe: Change assigned team | Choose one assignment or modeled delivery relationship and the new team; retain work identity and its other planning data |
| SAFe: Move team to an ART | Change the selected team's recorded ART; existing assignments and PIs remain separate explicit records |
| SAFe: Move work to a planning timebox | Select the PI and optional iteration, or reconnect one modeled Plans relationship; optional iteration removal is explicit |
| ArchiMate: Add an explicit process branch | Choose a starting event/behavior, identify the new process, and optionally select a rejoin target; create explicit Triggering links without inferring exclusive/parallel semantics |
| ArchiMate: Split a service | Identify two new services and map each selected consumer/realization relationship; retiring the original requires all incident links to be mapped or removed |
| ArchiMate: Move an artifact to a runtime host | Move one selected deployment or explicitly add a coexisting deployment with its own relationship identity |
| Common: Reconnect relationships | Name replacement endpoints and required per-view occurrence mappings |
| Common: Merge objects | Select surviving identity and explicit relationship/occurrence consequences; no matching by label or visual proximity |

Each subsystem recipe is a separate TypeScript file. Its descriptor drives the
form; its builder produces validated operations or a native source intent. The
two common refactorings use the same interface. Add a new descriptor/builder to
the catalog to expose a new form without writing a separate dialog.

**Edit an existing object** supports reviewed name/property edits for authored
objects. **Advanced: review explicit operations** accepts the editor's validated
operation format for changes beyond the initial recipes.
Live operations that evaluate saved view sources use **Check view updates…**
and its prepared view plan. This prevents a time-dependent query from producing
a different result between model-change preview and application.

Native SAFe records remain authoritative. Supported native recipes patch their
owning source through whole-model revision/checksum and source-checksum guards,
under the repository write lease. They preserve unrelated fields and body text.
Generic diagram operations cannot edit native source projections. One native
record can be changed in a reviewed native commit; mixed native/authored or
multi-record native transactions are rejected explicitly.

## Snapshots and target scenarios

### Capture a baseline

In **Evolve model… → Snapshots**, name a capture and choose whole-model or
saved-view scope. **All model view** captures the observed graph and its saved
All-model layout without unrelated ordinary views. The snapshot stores model
objects, relationships, saved view
state and geometry, the composed vocabulary, and available encoded native
records/schemas. Coverage metadata names the scope, captured/omitted counts, and
source completeness.

Open a snapshot to inspect its captured diagram, pan/zoom, choose a saved view,
or compare it with live state. Historical rendering uses the captured payload;
it does not rerun live source queries. Linked external documents/assets remain
references rather than embedded copies.

### Explore a target

Choose **Create target scenario** from a snapshot. Scenario edits use a separate
revisioned artifact and the captured vocabulary/native records. They do not
write live sources. The same recipe forms and reviewed operations target the
selected scenario, and the UI makes that target visible.

Comparisons separate **Model objects and relationships**, **View contents**,
**Positions and connections**, and **View and model settings**. A rename is
therefore distinct from removing an occurrence or changing its position. Large
lists show 200 rows at a time with explicit expansion and complete counts.
Partial captures compare covered identities and disclose their limits; they do
not invent deletions for everything omitted from a view-scoped snapshot.

### Apply a target to live

Choose **Target scenarios → Review application to live**. The comparison uses
three states: the immutable baseline, current live model, and target scenario.
Independent live edits are preserved. Conflicting fields, additions, deletions,
or endpoints require an explicit choice of current, target, or baseline value.
After changing a resolution, choose **Check chosen resolutions** before Apply.

Application checks both live and scenario revision/checksum pairs. If either
state changed after review, the old plan is rejected. Applying a scenario keeps
the source snapshot and scenario available for later comparison.

![Production three-way target review with explicit conflict resolution](assets/model-evolution-target-review.png)

The initial merge vocabulary covers supported model/view operations. Model
identity changes, incompatible profile/system-pin changes, and unsupported type
changes are rejected rather than silently discarded. Source-backed scenario
edits/merges use the supported native recipe adapter and its one-record commit
boundary. This is an explicit target-planning workflow, not a generic Git merge
of arbitrary repository files.

## Storage and integration

Snapshots and scenarios live in the repository's `.model-evolution` artifact
directory; reviewed view plans, intents, and receipts live below `view-updates`.
These are persistent artifacts, separate from disposable indexes. Writes use
bounded regular files, atomic publication, and file/directory synchronization.
Snapshot creation refuses to overwrite an existing snapshot identity. Stored
artifacts are checked for identity, schema, and checksum before use.

Defaults bound each snapshot/scenario to 16 MiB and the artifact inventory to
200 entries; captures admit at most 5,000 entities, 10,000 relationships, and
200 views. A comparison admits at most 20,000 changes. Oversized work is rejected
with a scope/budget action, not silently truncated. The historical canvas has
its own visible rendering cap, disclosed separately from capture completeness.

HTTP and MCP share the same service instances and prepared-review contracts.
The new MCP entry points are documented in the
[MCP reference](glsp-mcp.md#model-evolution-and-view-reconciliation).
HTTP routes are implemented in
[`view-evolution-api.ts`](../src/diagrams/server/view-evolution-api.ts) and
[`model-evolution-api.ts`](../src/diagrams/server/model-evolution-api.ts).

The implementation is split into
[`view-evolution`](../src/diagrams/view-evolution),
[`model-evolution`](../src/diagrams/model-evolution), and separate
[SAFe](../src/diagrams/packs/safe/model-changes) /
[ArchiMate](../src/diagrams/packs/archimate/model-changes) recipe modules. The earlier
[design and research](model-evolution-and-view-reconciliation.md) records the
reasoning and precedents behind these choices.

## Repeatable validation

Verified on 29 November 2026:

| Check | Result |
| --- | --- |
| Combined diagram, source authority/recovery, native writer, and MCP regressions | 953 tests across 131 files passed |
| Final view-evolution and existing source-view tests, including the locked profile guard and hidden ownership | 31 tests passed |
| Final model-evolution, native adapter, HTTP scope/merge, and MCP integration tests | 34 tests passed |
| TypeScript | Full `bun run typecheck` passed |
| Build | Server, model declarations, browser assets/workers, and compiled editor CLI built successfully |
| Schema and style gates | Exported source schemas current; Biome and whitespace checks passed |
| Production browsers | View evolution, model evolution, and the existing prefill smoke passed, including 390px reviews and zero console/CSP errors |
| Compiled application | Assets, jq worker/YAML, guarded edits, stale-token rejection, retry, and restart passed |

The focused test runs cover the final guard/scope corrections and overlap with
the combined suite.

`bun run smoke:evolution` builds the editor and exercises both real-browser
workflows. `CHROMIUM_PATH` may select an installed Chromium executable.

The view smoke covers read-only review/cancel, durable keep/exclude and endpoint
closure, repeated occurrences, pins/manual routes, exact Undo/Redo, stale review
rejection, ready-only batch application, receipt Undo after reload, and saved
view fallback. The model smoke covers an explicit process branch, immutable
capture, isolated scenario edits, layered comparison, three-way conflict
resolution, unchanged geometry, independent live edits, and a 390px review.
Both record screenshots and console/CSP results under `.tmp`.

The checked-in [compact review screenshot](assets/model-evolution-mobile.png)
shows the production dialog at 390px.

Focused backend tests cover source authority, native guarded writes, explicit
mapping requirements, persistence/restart, artifact integrity and limits,
complete query failure, idempotency, and exact receipts. HTTP/MCP tests exercise
the public guard and shared-preview behavior.
