# Model evolution and reviewable view updates

Status: implementation and design record. Research and repository audit:
29 November 2026. Original audit baseline:
`cecbb9d7e5793a9842f3510042b4862468933a87` on
`feat/typed-view-prefill-queries`.

The four implementation increments are delivered on this branch: reviewed view
updates, provenance and stable placement, model-change recipes and automatic
policies, and immutable snapshots with isolated target scenarios. Start with the
[implemented workflow guide](model-evolution.md). Section 17 records the backend
contracts, source authority, persistence, resource limits, and supported merge
boundaries.

Sections 1–13 retain the original design rationale and audit findings; the audit
describes the baseline above. The earlier interactive mockup remains design
evidence. Production browser workflows and tests now exercise the implemented
HTTP/MCP services, rather than that mockup's example data.

## 1. Recommendation

Make a generated view a maintained specification with a reviewable materialized
result. Preserve authored presentation and stable identities when that result
changes.

Expose three independent operations:

1. **Change the model:** add, edit, reconnect, retire, split, or merge canonical
   objects and relationships.
2. **Update view contents:** reconcile saved queries and explicit membership
   decisions with the current model.
3. **Arrange the view:** place additions, arrange an affected area, or rebuild
   the layout using a compatible algorithm.

The recommended default for a new saved-query view is **Review updates** with
**Place new objects**. Open the saved view immediately, check for changes without
saving, and let the author apply an explained diff. Surviving occurrences keep
their positions. Existing on-open behavior receives an explicit compatibility
policy during migration; it is not silently changed by an application upgrade.

The first useful release should deliver reconciliation preview, exact undo,
durable keep/exclude decisions, structured recipe provenance, and honest update
status. Automatic membership, model refactoring recipes, snapshots, and target
scenarios can then build on that contract.

```mermaid
flowchart TD
  A["Model or source changes"] --> B["Identify candidate views"]
  B --> C["Evaluate source rules"]
  C -->|"Complete result"| D["Review contents and placement"]
  C -->|"Incomplete or failed"| E["Keep saved view and explain issue"]
  D -->|"Inputs still current"| F["Apply guarded view update"]
  D -->|"Inputs changed"| C
  F --> G["Record receipt and undo"]
```

This flow describes the proposed reviewed-update policy. It does not make
opening a view an authorization to change its underlying model.

## 2. Research: patterns worth adopting

These are product precedents and engineering recommendations. They are not
additional SAFe or ArchiMate language requirements. Primary source links and
access limits appear in the source register.

| Precedent | Observed behavior | Design consequence for this editor |
| --- | --- | --- |
| Structurizr regeneration [R1] | Regeneration merges saved JSON layout into the DSL-derived workspace; unstable matching and view keys can lose placement | Preserve model IDs, view IDs, and occurrence IDs; never match by label or collection order |
| Sirius synchronization [R2] | Model-driven and user-controlled diagram membership are separate modes | Make membership policy visible and allow intentional curation |
| yFiles incremental layout [R3] | Incremental placement uses an existing drawing to limit disruption; it differs from full layout | Offer stable insertion, local arrangement, and full layout separately |
| Archi view operations [R4] | Removing an occurrence and deleting a model concept have different scope; duplicate views still reference original concepts | Name removal scope explicitly; do not call an ordinary duplicate a historical baseline |
| EMF Compare [R5] | Structured differences, compared versions, and merge consequences are shown together; a common ancestor supports conflict analysis | Combine a visual comparison with an actionable change list; retain the previous generated result |
| Structurizr versions [R6] | Historical workspace versions and rollback are separate features | Capture semantic content as well as geometry for actual historical snapshots |
| SAFe Solution Intent [R7] | Current/intended solution knowledge includes fixed and variable information and traceability | Distinguish observed state, proposed alternatives, and accepted intent |

A useful synthesis is **stable identity + explicit author intent + explained
reconciliation + bounded presentation change**. No new graph-layout dependency
is implied by the yFiles precedent; the existing typed algorithms and shared
router remain the initial implementation base.

## 3. Original repository audit

The audit was read-only. This table records behavior at the original baseline,
before the implementation in this branch.

| Area | Current behavior | Evidence |
| --- | --- | --- |
| Identity | Model entities/relationships and their view occurrences have separate IDs; repeated occurrences are supported | [contracts.ts](../src/diagrams/contracts.ts), [domain.ts](../src/diagrams/domain.ts) |
| Source membership | Generated occurrence IDs are recorded in two arrays; all other occurrences are manual | `ViewSourceMembership` in [contracts.ts](../src/diagrams/contracts.ts) |
| Refresh | Enabled sources are unioned; obsolete generated membership is removed; manual members and surviving geometry are retained | `reconcileViewSources` in [dynamic-views.ts](../src/diagrams/dynamic-views.ts) |
| Triggers | Explicitly opening a saved-source view refreshes it before mounting; toolbar/API/MCP can also refresh; watcher events do not regenerate sources | `openModel`, `refreshViewSources` in [client/main.ts](../src/diagrams/client/main.ts); [service.ts](../src/diagrams/service.ts) |
| Failed opening | A failed opening refresh reaches the load-error path; a last-saved-membership fallback is absent | `openModel` in [client/main.ts](../src/diagrams/client/main.ts) |
| Source failure | One failing source fails the union evaluation; it is not committed as an empty successful result | [view-source-evaluation.ts](../src/diagrams/view-source-evaluation.ts) |
| Explicit inclusion | `includeObjects` promotes matching generated occurrences to manual without duplicating or moving them | `includeObjects` in [domain.ts](../src/diagrams/domain.ts); `promoteViewSourceMembers` in [dynamic-views.ts](../src/diagrams/dynamic-views.ts) |
| Removal | Removing an occurrence does not change its query; refresh can restore it | `removeNodeOccurrence` in [domain.ts](../src/diagrams/domain.ts); [planning-view-deletion.test.ts](../src/diagrams/__tests__/planning-view-deletion.test.ts) |
| Paused rules | Disabling all sources produces an empty generated selection and can remove generated membership | [view-source-evaluation.ts](../src/diagrams/view-source-evaluation.ts) |
| Query provenance | Saved prefill becomes executable jq with embedded parameters and a recipe comment; the original parameter dialog cannot reliably be reconstructed | `standalonePrefillQuery`, `prefillSourceOperation` in [view-prefill-state.ts](../src/diagrams/client/view-prefill-state.ts) |
| Layout | Typed layout is explicitly applied; algorithm ID/version, direction, spacing, and geometry are saved | [typed-layout/engine.ts](../src/diagrams/typed-layout/engine.ts) |
| Native source absence | Unavailable records can be hidden from the projection while authored placements are retained for recovery | [view-source-retention.ts](../src/diagrams/dot-local/view-source-retention.ts) |
| View lineage | `parentViewId` organizes navigation; it is not a live derivation dependency | `DiagramView` in [contracts.ts](../src/diagrams/contracts.ts); `cloneView` in [domain.ts](../src/diagrams/domain.ts) |

### Consequential gaps

**Refresh is not in editor undo history.** Open-time and toolbar refresh call
the endpoint directly, bypassing the ordinary history submission path. Saving
source definitions also has a confirmed history omission: the optimistic edit
changes only the source list, and the acknowledgement normalizes only locally
changed fields. Server-derived occurrences can be omitted from the remembered
transition. See [history-transition.ts](../src/diagrams/client/history-transition.ts),
[optimistic-projection.ts](../src/diagrams/client/optimistic-projection.ts), and
[edit-history.ts](../src/diagrams/client/edit-history.ts).

The audit reproduced the latter in memory: begin with an empty view and an
existing canonical node; save a source selecting that node; the confirmed view
contains it but history's after-state does not; undo removes the source while
leaving the generated node. Fix complete command receipts before expanding
automatic updates. The branch now fixes this issue with authoritative command
receipts; the original reproduction is covered by derived-view history tests.

**Ownership changes are not counted in prefill preview.** One-time fill passes
all matching IDs through explicit inclusion. Filling an already generated
selection can therefore convert it to manual ownership even with zero new
references. The proposed review includes a separate membership-intent count.

**Pin position is not keep membership.** Pinning or dragging a generated node
does not adopt it. An unmatched pinned node can disappear during refresh.
Conversely, a manual edge can currently promote its endpoints permanently to
manual membership. The proposed ownership model records those reasons separately.

**Pausing, freezing, and capturing history differ.** Turning off sources is not
a freeze operation. A duplicate view still shows live shared objects. Neither
operation produces an immutable historical model state.

## 4. Product concepts and update policies

### Three layers of change

| Layer | Owns | Appropriate control |
| --- | --- | --- |
| Shared model | Concept meaning, type, properties, relationships, evidence, assignments | Edit object, add relationship, review model change |
| View definition and membership | Query, anchors, selected types, manual support, exclusions, visible occurrences | Check for updates, update contents, keep/exclude |
| Presentation | Position, size, routes, labels, pins, layout selection | Place new objects, arrange affected area, rebuild layout |

Ordinary referenced object details remain live: a renamed entity appears with
its new name without regenerating occurrence membership. If the query itself
filters on that name, membership also needs checking. The UI should say
**Object details are current; contents last reviewed at …** when that distinction
matters. Historical display requires a snapshot.

### Membership policies

| Policy | Opening the view | Model changes | Appropriate use |
| --- | --- | --- | --- |
| **Manual selection** | Open saved membership | Show updated object details; no query-driven additions/removals | Explanatory diagrams, workshops, intentionally curated views |
| **Review updates** — recommended for new query views | Open saved membership; optionally check in the background | Mark potentially affected contents; save only a reviewed result | Architecture reviews, team/ART/PI coordination |
| **Automatic updates** — explicit opt-in | Reconcile according to its configured trigger | Apply complete successful query results with recorded overrides and receipts | Operational inventories and disposable monitoring views |
| **Existing on-open behavior** — compatibility policy | Retain today's refresh-before-open behavior, with a proposed saved-view fallback on failure | No watcher-triggered regeneration | Migrated views until their owner chooses another policy |

Expose the first three policies in new-view/source settings. Show compatibility
policy only where it already applies. Historical snapshots have their own
read-only identity and banner; they are not another synchronization setting.

**Pause updates** changes the refresh trigger while preserving the current
result and source definition. It must not be implemented by merely disabling
every source. **Keep current contents as a manual view** is a separate guarded
conversion that adds manual support and detaches active generation; retain the
old query as a reusable template/history record.

Automatic updates need an activity record and undo/revert path. They preserve
surviving geometry and never automatically run a full layout. Missing anchors,
query errors, incomplete observations, invalid source data, and unresolved
manual-edge consequences stop application for that view.

## 5. Use precise actions instead of one ambiguous Regenerate button

| Action | Changes | Retains |
| --- | --- | --- |
| **Check for updates** | A read-only candidate and its status | Model, saved view, geometry |
| **Update view contents** | Reviewed generated additions/removals and intent changes | Shared objects and surviving geometry |
| **Add new matches only** | Adds matching objects; explicitly adopts retained historical members if needed | Existing members and geometry; becomes an intentional cumulative view |
| **Place new objects** | Positions newly added/restored occurrences and repairs affected routes | Existing occurrence positions and protected routes |
| **Arrange affected area** | Rearranges a clearly previewed local scope | Pins and the rest of the diagram |
| **Rebuild layout** | Runs a compatible layout over the chosen existing membership | Semantic objects and membership |
| **Rebuild from rules…** | Reviews membership plus optional full layout together | View identity, manual inclusions, exclusions, annotations, and protections by default |
| **Keep in this view** | Adds explicit manual membership support | The object and occurrence identity, geometry, and source support |
| **Exclude from this view** | Creates a persistent membership exclusion and removes affected placements after consequence review | Canonical objects and relationships |
| **Remove this occurrence** | Removes a particular placement | Canonical object; source may regenerate its automatic placement |
| **Capture snapshot** | Creates an immutable record of content and presentation | The live model and view |
| **Create target scenario** | Creates an isolated proposed state with baseline lineage | The baseline and live source records |

For a generated occurrence, the context menu should foreground **Exclude from
this view** when the user's intent is durable removal, and explain the temporary
effect of **Remove this occurrence**. Repeated manually authored occurrences
still need occurrence-specific removal.

**Delete model object** remains a separate semantic command. It displays affected
relationships and views. Refresh never deletes a model object because it drops
out of a selection. Retiring a concept is also distinct from deleting it, and
uses the model's declared lifecycle representation rather than an invented
universal SAFe/ArchiMate relationship.

## 6. Change classification

An update panel should report consequences, not just two membership counts.

| Observed change | Default treatment | What the author sees |
| --- | --- | --- |
| Label/property changed | Update live display; check membership if relevant to a predicate | Before/after field values; no unnecessary movement |
| New matching node | Propose inclusion and compatible existing links | Source, anchor/path, type, proposed position |
| New relationship between existing members | Add only if selected by a source/relationship policy | Typed source → relation → target statement |
| Object no longer matches | Remove only unsupported generated occurrences | Why it stopped matching; Keep manually option |
| One source stops selecting a shared member | Remove that source contribution only | Retained by the other named source/manual intent |
| Semantic edge endpoint changes | Resolve per-view endpoint mapping and route consequences | Old/new endpoint; ambiguous occurrence choices |
| Type/view type changes | Validate semantics; distinguish stored membership from type-hidden presentation | Hidden by this view type; reversible visibility choices |
| Confirmed model deletion | Reflect deletion; show historical comparison evidence if available | Deleted from model, affected relations/views; no fake live object |
| External source is unavailable | Retain authored information under the existing preservation rules | Source unavailable; Retry/Inspect source |
| Anchor is absent/incompatible | Block query application, retain prior materialized result | Choose replacement anchor; no guessed name match |
| Query or recipe changes | Compare the old and new definitions on the same model observation | Parameter, scope, membership, and intent differences |
| Node is manually moved | Save geometry; do not silently change membership ownership | Pin position and Keep in this view remain distinct |
| Only geometry changes | Do not mark membership stale unless an explicitly declared query dependency requires it | Presentation changed, contents unchanged |

Changed canonical objects may already be visible in a live view before this
review. Therefore **model changes since last review** are evidence, not operations
to execute again. Put candidate model edits in a clearly separate proposal stage.

## 7. UX surfaces

### 7.1 View status and entry points

Keep the existing canvas and view list. Add a small status next to a sourced
view's name and a toolbar action **Check for updates** or **Review updates**.
Do not interrupt a normal edit with a modal simply because another object changed.

Use distinct states:

| State | Meaning | Primary action |
| --- | --- | --- |
| **Current** | Complete evaluation for the relevant inputs; accepted result/overrides agree | Check for updates |
| **Changes not checked** | A relevant input may have changed; no difference count is known yet | Check for updates |
| **Updates available** | A complete candidate differs from accepted contents | Review updates |
| **Preview outdated** | Model, view, rules, or layout inputs changed after the candidate | Recheck changes |
| **Source unavailable** | Observation/query cannot be completed | Retry / Inspect source |
| **Query needs narrower scope** | A declared cap or traversal budget was reached | Adjust scope or explicitly raise an allowed limit |
| **Manual selection** | Membership is intentionally curated | Add existing objects |
| **Snapshot · revision/date** | Display comes from an immutable captured state | Compare with current |

Source health, membership freshness, and recipe upgrade availability are separate
indicators. A view is not stale merely because a global revision incremented.
Do not show exact addition/removal counts before actually evaluating the query.

On query failure, open the last saved membership against the available current
model projection, show the failure, and allow inspection. Do not imply that this
is a historical model snapshot. Missing-source retention and existing edit
restrictions still apply.

### 7.2 Review drawer: the primary single-view experience

Use a wide right-hand review panel that keeps the diagram visible. At narrow
widths, use a full-width review sheet with the same sequence and a persistent
action area. The proposal mockup explores this interaction.

![Proposed view-update review with example data](assets/view-evolution-review.png)

The panel has three sections:

1. **Contents:** additions, removals, retentions, source-support changes, and
   excluded/type-hidden objects. Counts distinguish new references from ownership
   changes.
2. **Placement:** Place new objects, Arrange affected area, or Rebuild layout;
   compatible algorithm, direction/spacing, and protection controls appear only
   when relevant.
3. **Issues:** missing anchors, failed sources, endpoint ambiguities, incompatible
   types, and geometry conflicts, with a specific repair action for each.

Selecting an entry locates its occurrence and its affected links. Expand
**Why?** for named sources, anchor identities, recorded paths, manual support,
or the reason for removal. Advanced details may expose IDs and query parameters;
ordinary users should not need to interpret hashes or JSON.

The canvas offers **Current**, **Proposed**, and **Difference** with the same
camera. Addition/removal/change markers combine text or symbols with color.
Removed objects can appear as comparison ghosts from the baseline cache; they
are not editable live model entities. A list remains available for keyboard and
screen-reader use.

Two useful per-entry actions have different persistence:

- **Skip for now** leaves that difference pending; the view does not become
  falsely Current.
- **Exclude from this view** or **Keep manually** records lasting intent, so
  future refreshes can become Current relative to that intent.

The footer shows the exact consequence: for example, **Update view** with
“2 objects added · 1 kept manually · existing positions retained.” Apply creates
one guarded command with the actual result and its inverse. Undo restores the
complete view result. After other edits, reverting becomes a new reviewed change
against the current state.

Preserve selection and camera where possible; provide **Show additions** rather
than automatically fitting the whole drawing. Optional short transitions should
respect reduced-motion preferences. Escape closes without saving, and reopening
can recover the draft until its inputs change. Apply remains keyboard accessible.

### 7.3 Changes across views

Add a model-level **Affected views** panel for large edits/imports. List only
relevant candidates, with stages **Potentially affected**, **Checked**, **Updates
available**, **Unchanged**, and **Blocked**. A potential dependency is not an exact
query result.

Prioritize the current view and views containing the changed identities. Show
progress as checked views, not fabricated percentages of architectural impact.
Provide per-view review and **Update selected views** with an explicit selection.
Successful views may be committed independently in a batch with per-view receipts;
failed views remain unchanged and are named. Do not claim cross-storage atomicity.

Closed views can be marked for checking without being regenerated immediately.
This prevents a small edit from triggering layout and query work across the
entire repository. Keep full-workspace rebuild under an explicit advanced action.

### 7.4 Model-change proposal sheet

A model edit starts from the inspector, a relationship action, a selected object,
or an explicitly requested suggestion. Each proposal contains:

- Intent in domain terms: “Move this assignment to Team B.”
- Exact objects and typed relationships affected, including before/after values.
- Evidence and origin: user instruction, source record/revision, deterministic
  rule, imported fact, or an unverified suggestion.
- Certain structural consequences, potential dependent concerns, and affected
  views, clearly separated.
- Required choices such as consumer mapping for a service split or occurrence
  mapping for a reconnected relationship.
- A preview and **Apply reviewed model changes** action when current and valid.

For ordinary renames or property edits, use the existing inspector and a concise
impact hint. Reserve the full sheet for reassignments, retargeting, deletion,
splits/merges, migrations, and imported change sets. Avoid confirmation fatigue.

**Add related object** should search compatible existing objects first. The same
surface can create a new object explicitly, using the type's normal fields.
An absent relationship can be a question or proposed link; type compatibility
alone is not evidence that the relation exists.

Make the scope of creation explicit: **Add existing object**, **Create object
and add here**, and **Create in model** have different effects. An object or
relationship deliberately authored in the active view receives manual membership
support there. Other views only gain it through their own inclusion decisions
or generation policy. A new relationship between two displayed nodes should not
automatically appear in every view if those views use different relationship
selection rules.

## 8. Membership ownership and reconciliation rules

### Independent reasons for an occurrence to remain

Replace the single generated/manual distinction with independent support claims:

- Explicit manual support for a particular occurrence.
- Contributions from one or more source IDs.
- Support as an endpoint of an explicitly retained manual relationship.

Keep the last successful per-source selection separately from overrides. A manual
occurrence may also satisfy multiple sources. Removing one reason does not remove
the occurrence while another remains. Removing a manual edge removes its endpoint
support; it need not leave a permanent hidden manual inclusion behind.

### Durable overrides

Generated exclusions are keyed by semantic identity and declared scope. **Exclude
this object from this view** prevents future generated placements of that object
across sources. **Remove this occurrence** affects one visual placement. Commands
to include again clear the conflicting exclusion explicitly.

Avoid unresolved “always include and always exclude” states. An exclusion that
would remove a manual edge's endpoint must show those incident placements and
offer removal of those placements or cancellation. Exclusions cannot produce a
dangling view edge or delete canonical data.

At the semantic selection level, candidate membership is the union of complete
source results and explicit inclusions, minus exclusions, subject to model
validity. Occurrence realization is a separate step because one semantic entity
can have several manual placements. Type-hidden stored members remain a separate
category; changing a view type must not silently destroy them.

### Reconciliation invariants

1. Preserve every surviving occurrence ID and its geometry unless the reviewed
   plan explicitly changes presentation.
2. Preserve repeated manual occurrences; never collapse them by entity ID.
3. Reuse a stable designated occurrence for generated membership/edges when
   several occurrences can represent an entity. Do not choose by screen position.
4. Keep each generated edge's existing endpoint occurrence mapping when valid.
   Require a choice for ambiguous retargeting, especially for manual routes.
5. Remove source contributions before deciding whether their occurrence is
   unsupported. Complete the union across all sources.
6. A failed, partial, timed-out, or over-limit source is not an empty selection.
   Initial implementation retains all-or-nothing evaluation for each view.
7. A confirmed model deletion and temporary source unavailability have different
   reasons and recovery paths. Do not recreate deleted semantic objects to keep
   a diagram visually unchanged.
8. Reconciliation changes only the view and its generation configuration. It
   never infers new semantic edges from graph reachability.
9. A repeated accepted reconciliation is idempotent, including metadata and
   ownership; it produces no new revision when nothing changed.
10. A reviewed candidate is bound to observed inputs. A stale candidate is
    rechecked, not silently upgraded to authorize newer changes.

### Removed placement memory

Keep a bounded retired-placement cache for generated occurrences that leave the
selection, with geometry, hints, semantic ID, occurrence ID, and reason. If the
same identity returns, offer its prior placement when still usable. A confirmed
deletion followed by reuse of the same textual ID must not inherit prior
exclusions or presentation without a deliberate identity decision. Prefer
non-reusable canonical IDs; where providers can reuse IDs, record incarnation or
explicit restoration evidence.

The cache is not historical model storage and must not be presented as such.

## 9. Incremental presentation

The new typed layouts are useful full-arrangement strategies. Calling them with
a small selection is not yet a semantic incremental insertion algorithm: the
current planner arranges logical cells for the whole context and protects fixed
geometry afterward. A dedicated incremental mode should use previous placement
and explicit added/changed IDs.

**Place new objects** is the first target:

1. Preserve existing node bounds as hard constraints.
2. Use the typed algorithm's semantic group/rank as a placement hint for each
   addition: team/timebox, process predecessor/successor, deployment tier, etc.
3. Search nearby free space using measured node/port envelopes and protected
   route corridors. Keep new groups together where their recorded evidence agrees.
4. Route new/changed connections and only previously automatic routes that have
   become invalid because of the new obstacles. Preserve all other valid routes.
5. If placement cannot satisfy protections, show an overflow placement area or
   request **Arrange affected area**. Do not move a pinned node silently.

**Arrange affected area** previews a bounded semantic neighborhood, not every
node connected through arbitrary relation types. Show the nodes that will move
and retain hard pins. Preserve relative order and minimize displacement of other
participants as soft objectives.

**Rebuild layout** invokes the existing algorithm over the chosen scope. Keep
membership fixed unless the user explicitly selected **Rebuild from rules**.
Full rebuild still honors manual membership, exclusions, sizes, and protections
unless the author deliberately changes those controls.

For the SAFe PI board, existing team/timebox lanes should retain their ordering
where the plan is unchanged. New timeboxes use recorded chronology when valid.
For a process, insert a new step near its explicit Triggering neighbors. For
deployment, place a new artifact near its recorded application/host context.
Missing ownership, timebox, or allocation evidence remains unresolved.

Measure changed position count, total/max displacement of existing nodes,
changed route count, overlap count, and hard-constraint violations. Report actual
counts in the preview. Do not invent a single aesthetic quality score or claim
global optimality.

## 10. Proposed data and execution contract

The following is an illustrative application schema, not a language-standard
extension or drop-in implementation.

```ts
interface ViewGenerationSpec {
  version: 1;
  updatePolicy: 'review' | 'automatic' | 'manual' | 'legacy-on-open';
  placementPolicy: 'place-new' | 'review-affected' | 'review-full';
  sources: GenerationSource[];
  overrides: MembershipOverrides;
}

type GenerationSource = {
  id: string;
  name: string;
  enabled: boolean;
  inputViewTypeId?: string;
  query: { expression: string; digest: string };
  recipe?: {
    id: string;
    version: number;
    parameters: Record<string, unknown>;
    nodeTypeIds: string[];
    edgeTypeIds: string[];
  };
};

interface OccurrenceSupport {
  manual: boolean;
  sourceIds: string[];
  requiredByManualEdgeIds: string[];
}

interface ViewReconciliationPlan {
  id: string;
  guards: {
    revision: number;
    checksum: string;
    profileDigest: string;
    generationDigest: string;
    viewDigest: string;
  };
  complete: boolean;
  differences: ReconciliationDifference[];
  operations: Operation[];
  warnings: ExplainedIssue[];
}
```

`MembershipOverrides`, `ReconciliationDifference`, and `ExplainedIssue` need
strict discriminated schemas, including scope and evidence fields. They are
omitted here to keep the example focused. Source support is persisted with the
accepted materialization; evaluation progress and disposable previews belong in
bounded caches, not frequent canonical model writes.

### Planning and applying

Reuse source observation outside the write lock, fixed query clocks, worker
budgets, and the current prepared-change/receipt infrastructure.

1. Capture semantic data, profile, generation rules, and current view state.
2. Evaluate all enabled sources, retaining complete contribution sets and bounded
   explanatory witness paths.
3. Reconcile identity, overrides, endpoint closure, and membership support.
4. Plan the requested placement/routing against that candidate membership.
5. Validate the complete result and produce its semantic/membership/geometry diff.
6. Prepare the exact plan with its guards and a bounded expiry.
7. Apply that plan once with an idempotency key. Record the actual committed
   before/after effects and inverse in the receipt/history.

Changing a checkbox or exclusion in review invalidates the prepared candidate
and replans the consequences. Do not let arbitrary deselection yield an invalid
graph. A user-reviewed stale plan asks for **Recheck changes**; background derived
evaluation may retry against fresh data before presenting a new candidate.

Model refactoring can be validated with the active view update as one transaction
when both use the same store and fit existing limits. Updates to other views
should usually follow separately. If the model commit succeeds and an optional
view update fails, report **Model updated; view update pending** and retry only
the view work. Do not replay the semantic mutation.

### Freshness and dependency tracking

Separate semantic, generation, profile, membership, and geometry fingerprints.
A layout write must not make its own membership calculation perpetually stale.
Source result equality should avoid writes even if a broader model revision changed.

Declarative recipes can advertise relevant types, fields, relationship families,
anchor IDs, and time dependencies. Candidate invalidation must account for newly
created matching objects and previously absent edges, not just last result IDs.
For arbitrary jq, conservatively depend on the whole allowed semantic input
unless a narrower dependency analysis is proven sound.

Queries using current time need a captured evaluation clock and declared expiry
or a manual recheck policy. Source/vocabulary changes invalidate candidates too.
Geometry-only changes still invalidate a geometry plan even when membership
evaluation can be reused.

If future views explicitly derive from other views, give those dependencies their
own field, cycle validation, topological planning, and failed-parent handling.
Do not reinterpret existing `parentViewId` navigation trees as data dependencies.

### Performance and limits

Keep the current node/edge/traversal limits and explicit retry UX. Evaluate only
potentially affected views, debounce bursts, prioritize the active view, cancel
obsolete work, and use bounded worker concurrency. Choose concrete concurrency
and time thresholds from measurements rather than an untested scale promise.

Large results should suggest a split into meaningful views by team, ART, PI,
service, event, or domain. A capped partial result is never authoritative input
for removals. One failed source initially blocks that view's reconciliation;
successful independent views can still be reviewed and applied separately.

## 11. Evolving the model itself

Introduce deterministic **model-change recipes** as a separate extension family.
As with prefill and layouts, each recipe should live in its subsystem in a
separate TypeScript file and implement a common application interface.

Candidate examples:

| Recipe | Required user intent | Consequences to preview |
| --- | --- | --- |
| Reassign SAFe work | Replace a specified team assignment or add another owner | Old/new team and ART views, shared ownership, unchanged dependencies |
| Move a team to another ART | New parent organization | ART membership, retained PI references, unresolved historical scope |
| Move a planning assignment | Destination PI/iteration | Explicit timebox links, objectives needing review, cross-timebox dependencies |
| Add a process branch | New/existing behavior and explicit typed links | Bounded process view additions, depth/type exclusions, cycles |
| Split a service | New identities/definitions and a consumer mapping | Realization, Serving, interfaces, old anchors, transitional compatibility |
| Migrate a deployment | Target runtime and coexistence/replacement intent | Artifacts/hosts, related deployment views, shared infrastructure |
| Retire a concept | Lifecycle/effective-state intent | Still-active consumers, retained historical references, affected queries |
| Merge duplicate concepts | Evidence that identities actually represent one concept | Property conflicts, relation deduplication, occurrence mapping, source lineage |

A common descriptor can expose parameter definitions, applicability, an
`analyze` function, and a pure `plan` function returning typed operations,
evidence references, unresolved choices, and potential view impacts. Generic
forms handle object selectors and before/after fields; reusable mapping tables
handle split/merge endpoint choices. Exact source adapters remain authoritative
for native records.

The first suggestions should be explainable local rules: dangling references,
missing selected anchors, ambiguous assignments, incompatible endpoints,
unmapped consumers in a requested split, and new matches outside the current
view. Missing domain facts should become questions, not automatic facts.

Optional assisted suggestions can propose a change set with cited evidence,
explicit uncertainty, and the same schema/endpoint validation. A type-compatible
edge is only a candidate. The accepted model change or scenario application is
explicit; no suggestion engine silently changes canonical data.

Observed, inferred, and proposed assertion status must be distinct from lifecycle
status such as active/retired and decision status such as accepted/deferred.
Use the existing model's declared fields or a documented application metadata
extension; do not claim these are universal ArchiMate or SAFe property names.

### Reusable view blueprints and view families

Keep a reusable blueprint separate from a concrete view. It combines a typed
query/parameter schema, layout recommendation, membership policy, and presentation
defaults. Binding the blueprint to an existing team, ART, PI, event, service, or
application produces an independently identifiable view. Rebinding is a reviewed
scope change, not a rename.

Useful families include team delivery + ART coordination + PI plan, and event
process + supporting applications + deployment. Link the family through shared
anchor identities and explicit navigation; each view retains its own bounded
query and presentation. A family is not an instruction to expand every neighbor.

**Build another view from these settings** should be available before introducing
full family management. A later **Review family updates** action can collect
per-view plans without requiring identical layouts or update policies. If a family
generator also creates new views for newly discovered teams, creating and retiring
those view objects is an additional explicit policy. Removing a team from an ART
does not automatically delete a manually annotated team view.

### Vocabulary and profile evolution

Adding an instance differs from adding a new node/relationship type. A profile
change needs versioned declarations, endpoint constraints, source-schema changes,
query compatibility, and layout coverage review. Preserve the repository's
ArchiMate 4 origins and local IDs; do not infer domain from labels or colors.

Show newly available types as an explicit recipe/type-selection change. Existing
explicit type selections stay explicit. If a future “all compatible types” mode
is offered, persist that intent and review its expansion on profile upgrades.
Changing a concept's type must validate incident relationships and affected
views. Do not silently downgrade a meaningful relationship to Association to
make a migration pass validation.

## 12. Snapshots, baselines, and target scenarios

| Operation | Semantic content | Membership/layout | Future edits |
| --- | --- | --- | --- |
| Duplicate live view | Shared with current model | Independent copied presentation | Model changes appear in both |
| Create filtered variant | Shared with current model | Another query/selection | Follows its declared update policy |
| Freeze membership | Live references | Chosen membership retained | Names/properties still change; deletion can invalidate references |
| Capture snapshot | Immutable captured payload and vocabulary context | Captured geometry, queries, and settings | Read-only; compare/fork |
| Create target scenario | Isolated proposal based on a baseline | Its own views and generation policies | Editable without changing the baseline |

A snapshot records resolved entities, relationships, meaningful properties,
source provenance, model revision/checksum, profile/rule identity, view
membership, geometry, recipe/query configuration, and layout implementation
identity. Geometry is authoritative for replay; recording an algorithm version
does not ensure an old executable implementation remains installed.

Referenced external documents/assets require an explicit capture or a stated
availability limitation. Capture enough bounded model context to answer the
snapshot's declared question, and disclose whether it covers one view or the
whole model. Do not query absent snapshot data against the live model silently.

A baseline is a selected architectural state, not simply the oldest version.
A target is a proposed state, not simply the latest version. Label architecture
state and evidence separately from capture time. Suggested commands are
**Capture baseline**, **Create target scenario**, and **Compare states**.

For target scenarios, an isolated copied source store is the simplest first
option. A patch overlay over an immutable baseline supports later comparison and
merge but needs additional tooling. Shared identities with state-qualified
relationships/properties can support rich analysis, but are a larger semantic
and query change. Recommend snapshots plus isolated scenarios first.

This repository shares native sources across project model presentations by
default. A new view, model name, or Git branch is not sufficient isolation unless
all authoritative sources are actually versioned/isolated by that operation.
Use explicit isolated storage or a verified overlay. Preserve stable IDs for
unchanged concepts and lineage mappings for splits, merges, and replacements.

When merging a scenario back, compare baseline, current live state, and target
proposal. Surface field/endpoint conflicts and downstream consequences. A
two-way visual diff is useful for review but cannot identify the origin of
independent changes on its own.

## 13. Domain walkthroughs

### Team assignment changes

An author moves a work assignment from Team A to Team B. The proposal specifies
whether this replaces one ownership link or adds another. The work ID,
dependencies, and PI membership remain unless separately edited. After the model
commit, Team A and Team B views are candidates for checking. A's generated
occurrence can leave; a manually retained occurrence stays with an explanation.
B receives a proposed addition near its existing lane. An ART/PI view may show
only changed ownership or geometry, not a new semantic work item.

### A process acquires a new branch

The author records a new process and explicit Triggering relations. A saved
event-anchored view discovers the new branch within its declared bounds. The
review shows the actual path and keeps old steps stationary. If depth or type
selection excludes part of it, offer a parameter adjustment and a fresh preview.
Do not expand through a shared actor into unrelated processes.

### A service is split

The author defines two new services and maps each consumer and realization to
the intended service. Unmapped consumers remain unresolved before retirement of
the old service. Existing views anchored to it receive **Anchor needs a decision**,
with choices to retain a transitional anchor, rebind one view, or create two
focused views. Name similarity never selects a replacement automatically.

### A deployment migrates

The target scenario introduces a new runtime/host while retaining the logical
application identity. Coexistence is explicit if both deployments are intended.
Compare deployment views using stable placement for shared applications; newly
introduced runtime elements are marked. Removing the old runtime from one query
does not delete shared infrastructure from the canonical model.

### A generated member is intentionally retained

An object no longer matches a team query but explains a dependency discussed in
the review. Choose **Keep manually**, optionally with a note. The source's claim
is removed while explicit support remains. Pin its position independently. A
later change to the query cannot remove this manual support.

### A source disappears temporarily

The native record is unavailable or invalid. Keep authored placements under
the existing retention machinery and show source health. The query does not
produce an authoritative empty replacement. When the same identity is restored,
recover its placement; if deletion is confirmed, handle it as a semantic change.

### A recipe is upgraded

Show old/new recipe versions and parameters. Compare both against the same
model observation. Preserve IDs and compatible parameter values. A customized
jq source remains opaque and editable; do not reconstruct or overwrite it from
a comment. Upgrade only through an explicit source-definition change and review.

## 14. Migration and implementation roadmap

The four increments below are implemented in this branch. The workflow guide
and section 17 describe the exact delivered behavior and supported boundaries.
The order records their implementation dependencies, not calendar estimates.

### First increment: dependable reviewed updates

- [x] Record exact derived effects and inverses for source saves and refreshes.
- [x] Add a read-only reconciliation planner and prepared application path.
- [x] Open saved membership with repair controls when source evaluation fails.
- [x] Add the review dialog with membership reasons, intent-change counts, and
  explicit placement selection.
- [x] Persist Keep manually and durable Exclude decisions with endpoint closure.
- [x] Preserve existing on-open policy during migration; default new recipe views
  to Review updates.

### Second increment: provenance and stable evolution

- [x] Persist structured recipe/version/parameters alongside executable queries.
- [x] Record per-source contributions and bounded inclusion explanations.
- [x] Add conservative input-fingerprint freshness indicators and affected-view
  discovery without watcher-triggered writes.
- [x] Implement Place new objects and bounded removed-placement restoration.
- [x] Add explicit recipe upgrade review and reusable view templates.

### Third increment: model changes and coordinated review

- [x] Add separate subsystem change-recipe files for reassignment, planning moves,
  process branches, and deployment changes.
- [x] Add consumer/occurrence mapping UI for splits, merges, and retargeting.
- [x] Add selected-view batch updates with exact per-view before/after data in
  an atomic batch receipt and guarded recovery.
- [x] Introduce opt-in automatic membership after history, provenance, and failure
  handling meet the acceptance cases.

### Fourth increment: historical and alternative states

- [x] Capture immutable bounded snapshots with explicit completeness metadata.
- [x] Create isolated target scenarios with baseline and identity lineage.
- [x] Compare semantic state separately from membership and geometry.
- [x] Add three-way scenario reconciliation with explicit conflict decisions.

### Conservative migration rules

Map existing generated arrays to legacy source support without inventing which
source contributed each object. Obtain exact contributions only on successful
reevaluation. Preserve current manual memberships, including earlier implicit
endpoint promotions; expose cleanup as an optional reviewed change.

Do not parse jq comments as authoritative metadata. Keep legacy expressions
executable. Offer **Convert to parameterized recipe** only when an exact trusted
recipe/expression match or explicit author mapping is available. Preserve a copy
of the old definition.

Keep existing source union and all-or-nothing failure semantics initially. Preserve
type-hidden stored members. Do not reinterpret navigation lineage, change
refresh triggers, or apply a new layout merely because a schema migration ran.

## 15. Acceptance scenarios and evidence

These criteria drove the implementation. The
[workflow guide's validation section](model-evolution.md#repeatable-validation)
maps the shipped behavior to backend, HTTP/MCP, and production-browser tests.
The initial mockup checks recorded below remain separate from that evidence.

| Scenario | Required observable result |
| --- | --- |
| Rename a shared object | Same semantic/occurrence IDs; live labels update; no membership or layout churn unless the query depends on the renamed field |
| Add a matching branch | Complete explained additions; old positions retained in Place new objects mode |
| Remove one of two source contributions | Occurrence remains, with the surviving source named |
| Keep a generated object manually | No duplicate; intent change counted even with zero new references |
| Exclude an object | It stays excluded after refresh; generated incident links disappear; manual-edge consequences are reviewed |
| Remove one repeated occurrence | Other authored occurrences survive; automatic slot behavior is explained |
| Reconnect to an ambiguous target | Explicit per-view occurrence choice; no guessed mapping |
| Pin an unmatched generated object | UI distinguishes position protection from membership retention |
| Disable/pause generation | Pause preserves materialized contents; changing enabled source union has a separate reviewed consequence |
| Lose a native source temporarily | Authored retention preserved; no empty-result deletion; useful saved-view inspection remains possible |
| Exceed 100/500-node or traversal bounds | Incomplete status, actionable scope/limit controls, no partial application or removals |
| One source fails | Whole view stays unchanged; successful sources do not erase the failed source's members |
| Edit the model during review | Candidate becomes outdated; author choices retained where possible; exact plan cannot apply with new guards |
| Refresh and undo | Actual derived members, support, geometry, and source definition restored as one command |
| Apply the same prepared request twice | One committed result; idempotent receipt |
| Reevaluate an unchanged result | No redundant write or revision increment |
| Capture then edit live data | Snapshot stays identical; live duplicate changes; labels distinguish them |
| Apply a target scenario after live edits | Common baseline used; field/endpoint conflicts explained before application |
| Upgrade a recipe or profile | Explicit comparison; no silent new type selection or overwritten custom jq |
| Keyboard/narrow-screen review | All choices and actions reachable; no color-only difference meaning; retained drafts and focus are predictable |

Collect usability evidence from realistic tasks: can a reader identify why an
object appeared, retain context intentionally, distinguish exclusion from model
deletion, and predict whether an update will move their diagram? Measure review
time, reversals caused by misunderstanding, displaced existing nodes, relevant
view evaluation time, and cancellation responsiveness. Establish numerical
targets after a baseline measurement.

## 16. Source register and validation boundary

All web references were inspected on 29 November 2026. The audit concerns the
implementation commit named at the top, not a claim about later branches.

| ID | Primary source | Evidence and limits |
| --- | --- | --- |
| R1 | [Structurizr — Troubleshooting](https://docs.structurizr.com/local/troubleshooting) | Saved geometry merging, identity mismatch, and stable view keys |
| R2 | [Eclipse Sirius — Diagram specification](https://eclipse.dev/sirius/doc/specifier/diagrams/Diagrams.html) | Synchronized, not synchronized, and user-switchable mappings; useful interaction precedent |
| R3 | [yFiles — Incremental layout](https://docs.yfiles.com/yfiles-html/dguide/layout-incremental_layout/) | Preserving existing drawing structure through changing graphs; does not specify this editor's implementation |
| R4 | [Archi User Guide](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf) | PDF pages 16 and 52: duplicate references and view/model deletion. UI precedent only; not this repository's ArchiMate 4 endpoint authority |
| R5 | [EMF Compare — User guide](https://eclipse.dev/emfcompare/documentation/latest/user/user-guide.html) | Structured difference/consequence review and two-/three-way comparison; no dependency adoption proposed |
| R6 | [Structurizr — Workspace versions](https://docs.structurizr.com/server/workspace-versions) | Viewing prior workspace versions and reverting changes, separate from live filtering |
| R7 | [Scaled Agile — Solution Intent](https://framework.scaledagile.com/solution-intent/) | Public introduction: current/intended knowledge and fixed/variable information. Full article requires sign-in |

The architecture and UI recommendations are original synthesis. Schema validity,
language-rule validity, truthful architecture assertions, and usability remain
separate checks. The mockup is local interaction evidence for the proposed screen;
it does not demonstrate a production reconciliation engine or implemented model
versioning.

The mockup was rendered and checked in real Chromium at 1,024px, 390px, and 320px
widths, including light and dark appearance. Current/proposed/difference states,
placement choices, pin stability, manual retention, durable exclusion, endpoint
closure, local application, and exact local undo were exercised. The final run
had no console/runtime errors or horizontal overflow. The fragment makes no
network/API calls. Relative document links and Markdown whitespace checks passed.

## 17. Implemented model-evolution backend

This section describes the implemented backend on this branch. The interaction
precedents in the source register inform the design; they are not dependencies
or claims that another product implements these exact semantics. The service
entry point is [`ModelEvolutionService`](../src/diagrams/model-evolution/service.ts),
with its JSON contracts in
[`contracts.ts`](../src/diagrams/model-evolution/contracts.ts).

### Change recipes and extension boundary

The catalog contains eight versioned recipes. Each subsystem recipe has a
separate TypeScript file under its actual subsystem's `model-changes` module.
The shared catalog exposes descriptions and parameter schemas without executable
functions. Object selectors include the captured object identity, type, label,
and native-source status. Dialogs can render object/object-list, text, number,
boolean, select, and explicit mapping parameters from those descriptors.

| Recipe ID | Recorded change | Required decisions and limits |
| --- | --- | --- |
| `safe.reassign-work` | Change one native assignment's `team`, or reconnect one modeled `delivers` relationship | Select the assignment/work and destination team. Modeled work also requires the exact relationship; work identity and PI stay unchanged. |
| `safe.change-team-art` | Change a native team's `art`, or reconnect one modeled `organizes` relationship | Existing assignments are not moved. A native move that contradicts existing team/PI ART references is blocked. |
| `safe.replan-work` | Change one native assignment's PI/iteration, or reconnect one modeled `plans` relationship | An iteration requires an explicit PI that contains it. Selecting PI-only explicitly removes the optional iteration reference. Team and work identity stay unchanged. |
| `archimate.process-branch` | Add a named process and explicit Triggering relationship from an event or behavior; optionally rejoin existing behavior | Supply the new ID/name and anchors. Existing paths remain. No exclusive or parallel branch semantics are inferred. |
| `archimate.service-split` | Add two named services and map selected incident relationships to explicit endpoints | Removing the original requires every incident relationship to be mapped or explicitly removed. No properties or consumers are inferred for the new services. |
| `archimate.deployment-move` | Retarget a selected runtime-host-to-artifact Assignment, or add an explicitly identified coexisting deployment | Choose move/coexistence. Coexistence requires a new relationship ID and retains the old Assignment. No cutover, date, or completion claim is added. |
| `common.reconnect` | Change the endpoints of one selected authored relationship | Explicit replacement endpoints and valid endpoint types; view occurrences must also be unambiguous or explicitly mapped. |
| `common.merge-objects` | Retain one selected survivor, redirect/remove every incident relationship, and remove the selected originals | All incident mappings are required. The survivor's existing facts remain; metadata from removed objects is not guessed or combined. |

ArchiMate recipes use the repository's pinned ArchiMate 4 vocabulary, including
the Common `process`, `event`, and `service` types. They do not introduce legacy
layer-prefixed type names. Final domain validation still checks the actual
composed profile and its endpoint rules.

Semantic endpoint changes and diagram occurrence changes are separate decisions.
For a retargeted relationship, the recipe can reuse existing endpoint occurrences
when each is unique. Repeated or absent endpoints require explicit occurrence
mappings, or the explicit choice to remove affected connection occurrences from
their views. The latter leaves the semantic relationship in the model. Routes
belonging to the old endpoint pair are not silently reused. Newly created model
objects do not automatically appear in every saved view; generated-view updates
remain a separate reviewed action.

The adapter distinguishes canonical native records from authored domain objects.
Native SAFe assignment/team changes patch the owning source fields through the
guarded source writer. Derived relationships are not edited as independent
lookalikes. Unsupported source types, incomplete source records, inconsistent
PI/iteration/ART references, and missing atomic-writer support produce invalid
previews with diagnostics. Generic operations cannot change native identities,
write native relationships, or cascade-delete an incident native relationship.
Authored ArchiMate objects stored through the domain-object subsystem remain
editable through the normal guarded model writer.

### Preview and exact application

Recipes and advanced operations first produce a read-only candidate with
operations, proposed state, layered differences, warnings, and diagnostics.
Unknown parameters, incompatible selected objects, unsupported recipe versions,
invalid endpoints, unresolved conflicts, and budget failures do not produce an
applicable preview ID.

Prepared plans bind the model/scenario revision and checksum, the captured
profile checksum, and, for native changes, the owning source checksum. Apply
uses the existing guarded writer and the reviewed operations. It does not rerun
a recipe or substitute a later observation. A concurrent model, source, profile,
or scenario change requires a new preview. Successful authored live changes
return exact before/after command snapshots; a repeated request returns the
cached receipt. Native receipts identify the committed source and distinguish
a fresh projection from a blocked projection, so the caller does not mistake a
later reload for the original command result.

Advanced live operations that evaluate saved sources (`setViewSources` and
`refreshViewSources`) must use the reviewed view-update API. The model-evolution
API rejects them before producing an applicable preview, because replaying a
time-sensitive query could change its derived result despite unchanged model
guards. Exact saved-state restoration remains available for scenarios and
reviewed merges and does not execute captured source expressions.

The native writer currently supports one owning record per live change. A mixed
native/authored batch or a multi-record native merge is explicitly rejected
before writing. Coordinated native creation, deletion, and multi-record migrations
require a subsystem transaction rather than a series of partially committed
generic graph operations. Native changes are not advertised as generic diagram
Undo commands.

### Durable captures and isolated scenarios

Snapshots and scenarios are bounded JSON artifacts in the configured evolution
directory. A snapshot records its originating model revision/checksum and embeds
the composed profile, captured entities and relationships, saved view definitions,
generation metadata, occurrences, geometry, routes, and layout preferences. When
available, it also embeds complete encoded native records, their Markdown bodies,
and the native schemas needed for isolated validation. Historical reads use this
payload, not the current profile registry or a live source fetch.

Model scope captures the observed visible model projection. View scope captures
the saved view and represented semantics, including canonical relationship
endpoints. The `@all` scope captures all currently projected semantic objects and
its layout, without capturing unrelated saved views. These are not raw-vault
backups: hidden, retired, unavailable, or otherwise unprojected source records
are not implicitly recovered.

Coverage records observed/captured/omitted counts, requested scope, source health,
and whether the captured model and native source inventory were complete. Pending
or incomplete native inventories remain partial. A graph-only capture can stay
readable when native source capture is unavailable, but cannot later fetch those
missing records into an isolated scenario.

Forking a snapshot creates a separate scenario with its own revision/checksum
and a baseline snapshot ID. Edits apply to its captured document and native
records only. Recipes use the same dialogs and validation boundary as live
changes, with frozen native schemas instead of live source requests. Split/merge
lineage is recorded. Editing a scenario does not modify the baseline or live
model. A partial scenario removes dangling navigation-parent pointers from its
editable copy; the original snapshot preserves that historical metadata.

Persistence uses exclusive immutable snapshot creation, scenario locks, atomic
replacement, file and directory synchronization, safe bounded IDs, regular-file
checks, and refusal of symbolic-link artifacts. Artifact reads use nonblocking
open and a bounded read loop even if a file grows after inspection. Canonical
checksums detect changed artifact content, and reads validate the captured
document and composed-profile shape. Snapshot immutability is enforced by the
service; this is not a claim of tamper resistance against someone controlling
the host filesystem.

### Comparisons and three-way merge

Differences are reported in four independent layers:

| Layer | Examples |
| --- | --- |
| Semantic | Entity labels/properties/attributes, relationships/endpoints, authoritative native fields and captured native body changes |
| Membership | Added/removed view occurrences, occurrence endpoint mappings, source membership |
| Geometry | Bounds, routes, node hints, layout preferences, `@all` geometry |
| Definition | Saved source/generation definitions, view names/types, model definitions |

For a partial capture, comparison is explicitly restricted to captured identities.
Objects outside that scope are unknown rather than reported as deleted. A
snapshot and its own scenario can also compare explicitly added scenario
identities. Partial comparisons omit uncaptured `@all` geometry; model-scoped
and explicitly captured `@all` layouts compare only geometry for covered object
identities. The response
includes `comparisonScope` and an explanatory warning; counts describe the
reported comparison scope.

Scenario application uses baseline/current/scenario comparison by stable identity.
Independent field changes combine; conflicting edits, add/add collisions,
delete/modify changes, and conflicting relationship endpoints require explicit
choices. A relationship created or retargeted to an endpoint deleted on the
other side exposes both the relationship and endpoint dependency decisions.
Resolutions choose current, scenario, baseline, or an explicit custom value or
deletion. Stale/unknown resolution IDs are rejected, and the resulting document
must still pass domain validation.

Uncaptured live objects are preserved during partial merges unless the user
explicitly resolves a dependency conflict that affects one. Exact saved-view
state and `@all` layout restores preserve the reviewed candidate without query
reevaluation. Pinned vocabulary/profile migrations and unsupported scenario
model-definition changes are rejected rather than silently discarded. Native
record conflicts are compared against the captured baseline separately from
their derived graph representation, then applied through the native adapter
under the same live guards.

### Operational bounds and validation evidence

Defaults are 5,000 entities, 10,000 relationships, 200 views, 20,000 difference
rows, 16 MiB per artifact, and 200 artifacts in the configured store. The prepared
cache accepts at most 64 entries, defaults to 15-minute expiry, limits each
encoded prepared payload to 16 MiB, and reserves up to a 64 MiB aggregate encoded
budget including room for exact receipts. Resolved conflict payloads participate
in that reservation. A scenario retains at most 256 lineage records. Limits fail
clearly before applying or saving a partial state; model/diff results are not
silently truncated. These are service configuration limits, not promises about
the JavaScript heap's exact resident size.

Snapshots and scenarios survive service restarts. Prepared previews and their
idempotent receipts are process-local, bounded, and expiring; after restart,
expiry, or cache eviction, the caller must preview again. The store does not
silently delete older artifacts when its inventory limit is reached.

The focused backend/native/HTTP integration run passed **33 tests, 225
assertions, zero failures**. It covers deterministic read-only previews, stale
guards and repeated receipts, complete relationship mappings, deployment
coexistence, persistence/restart/corruption, unsafe paths and bounded reads,
scenario isolation, partial comparisons/merges, semantic versus presentation
differences, concurrent changes, explicit structural conflicts, resolved-preview
byte budgets, unsupported definition changes, TTL expiry, native source authority,
explicit iteration removal, and native captures that must not consult live data.
Time-sensitive source-query reproduction verifies that advanced live query
operations require reviewed view updates, while exact isolated view restores
never execute the captured expression.
Both diagram TypeScript compilation and the strict root typecheck passed; the
subsystem recipes use the `#diagram` declaration boundary. Browser/API workflow
evidence is recorded separately by the integration work.
