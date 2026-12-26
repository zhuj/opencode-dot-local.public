# Cross-subsystem modeling workspace

The editor can carry the same canonical objects between architecture, work, process, data, estimation, planning, and evidence views. A saved view owns its membership and presentation. It does not own copies of the objects it displays.

This implementation follows the [cross-subsystem proposal](proposals/cross-subsystem-relations-and-views/README.md) with a finite initial modeling vocabulary, explicit source ownership, typed context links, reusable queries, and shared editor interactions. [Mermaid export](mermaid-export.md) describes the separate interchange pipeline and its fidelity limits.

## Walk through design to delivery

1. Create or open an ArchiMate view and select a component, service, work package, or other design object. **Explore context…** remembers its canonical identity while you visit another saved view. The chooser shows how many retained objects each view already contains.
2. Use **Generate purpose view…** or **New view → Fill with existing objects** to select a compatible view type and an existing query. Review the bounded selection before applying it. Adding an occurrence does not duplicate its source object.
3. Create work through the existing native Tasks or Progress owner. Use **Link context…** to connect that work to a design node or a relationship object. **Implements**, **Investigates**, **Verifies**, and **Constrains** are saved in the work item's `intentRefs`; their arrows are read projections of those fields.
4. For a task that needs the BPMN process design, include the process's saved view as a view-reference node. Choose **Uses design view** for explicit contextual usage, or **Investigates/Constrains** for native work intent. Select a live binding or pin the reviewed target revision. An expected qualified view type can detect a later incompatible replacement.
5. On the view-reference occurrence, choose **Show embedded diagram**. The target is displayed inside its frame, with its source revision and omissions disclosed. Its contents cannot be edited from this occurrence. **Ctrl-click**, **Cmd-click**, or **Open referenced view** in the context menu opens the owning view.
6. Map estimation items with **Estimates**. Use **Allocated to** only for an explicit fraction of an individual estimate contribution. Create planning schedules through the existing Planning owner. The new roadmap and estimate pivot read those existing facts; a context relationship does not assign dates or convert story points to days.
7. Switch to a work board, traceability matrix, relationship register, or source-specific review table. Use **Edit source** to return to the owning editor. Export the reviewed scope with **Export Mermaid…** when it needs to be shared outside the editor.

Selection context remains available when a target view cannot display every retained object. It never silently widens a view's allowed types, recursively includes a referenced diagram, or changes task scope. Clearing the context only clears that navigation state.

## Embedded memory content

The same occurrence-level actions also support native work and project records,
annotations, relationship objects, and selected modeling, planning, estimation,
WBS, SAFe, and ArchiMate nodes. The [embedded content guide](diagram-embedded-content.md)
lists each supported kind and the fields or canonical members it displays.

In a graph view, right-click a native memory node and choose **View embedded
content** to render its Markdown inside the node. **Show reference as card**
returns that occurrence to its compact card. The display choice and frame size
are saved with the view; other occurrences of the same memory keep their own
presentation, and the memory source remains unchanged.

Embedded memories and view references retain their node color, shape, and icon.
The title sits in the upper header. The embedded content below it is wrapped in
a rounded rectangle with the same background as the view's working area. The
original node fill remains visible around the panel, and the panel text keeps
its own readable contrast even when the outer node is dark.

The preview uses the same Markdown renderer as object details, including headings,
lists, code, and tables. Move or resize its outer frame as usual; resize it to
reveal more content. Use **Edit source** to read or edit the complete body. Inline
content is read-only, with unsafe HTML removed and remote images shown as text
links without loading them.

A changed source checksum refreshes the embedded content. Loading, empty, and
unavailable sources have explicit preview messages. If a read fails, reopen the
preview to retry. Reads are shared between repeated occurrences, limited to four
concurrent requests per canvas, and cancelled when their last occurrence or the
canvas closes. Only display hints and geometry are saved in the view.

Run the browser regression with `bun run smoke:memory-embed`; set `CHROMIUM_PATH`
when Chromium is installed outside the smoke runner's default location.

## Relationship meanings and owners

The `integration` subsystem resolves endpoint rules against the composed catalog. Incompatible target types do not gain an edge merely because two shapes can be drawn together.

| Meaning | Source of truth | Consequence |
| --- | --- | --- |
| Implements, investigates, verifies, constrains | Native `work_item.intentRefs` | Declares work intent. A resolved link is not proof of completion or an observed test pass. |
| Queued in, requires to finish, related work | Native `work_item.task` fields | Reads queue membership and task dependencies. Change them through the Tasks owner. |
| Addresses requirement, changes, produces, refines, represents, enables | Explicit integration relationship | Records design/delivery context without changing either endpoint's identity or lifecycle. |
| Corresponds to | Explicit, symmetric integration relationship | Records a reviewed correspondence. It is not transitive and does not merge objects. |
| Estimates | Explicit mapping from estimation scope | Groups existing contribution identities for review; shared mappings are not additive totals. |
| Allocated to | Explicit share from an individual estimate contribution | Shares lie between zero and one. Active shares cannot exceed one across targets or duplicate a target. Superseded, disputed, and retracted allocations do not enter active allocation totals; assertion review state takes precedence over legacy properties. |
| Plans delivery of, marks readiness of | Explicit planning context | Does not create a schedule or accept a readiness gate. Those remain owner actions. |
| Governed by, supports, refutes, contributes to | Explicit context/evidence relationship | Retains decision, claim, and outcome scope. Measurement and verification stay separate from a link. |
| Documented by, uses design view, explains, compares | Explicit relationship to/from a strict view pointer | Carries typed usage context. The pointer itself remains only a model/view address. |
| Context member of | Explicit non-owning membership | Supports groups and foreign context around a BPMN pool without asserting execution scope or duplicate costs. |
| Member of pool | Read-only BPMN semantic projection | Resolves pool membership from the native BPMN scope fields and reports its provenance. Ambiguous scope produces no invented membership fact. |

Authored bridges can carry rationale and review state. Creating a bridge starts with a proposed review state. Work-intent source entries retain their existing contract and immutable entry identities. Generic native source writes in the diagram host validate changed intent entries through the workflow owner; unrelated edits can preserve historical unresolved entries for repair.

### Qualified intent and view binding

Native references retain their existing type and ID. A modeled target adds an explicit `modelId` and a qualified `node:<subsystem>:<type>` or `edge:<subsystem>:<type>` address. Model IDs and modeled IDs preserve case. A relationship-object pointer resolves to its backing relationship, not another editable relationship source.

```json
{
  "id": "implement-orders",
  "role": "implements",
  "target": {
    "type": "node:archimate4:applicationComponent",
    "id": "OrderService",
    "modelId": "delivery-design"
  }
}
```

A view target uses `{ "type": "view", "modelId": "delivery-design", "id": "order-process" }`. Views can be investigated or constrain work; an entire view is not implicitly an implementation or verification criterion. A native binding can record `mode`, `expectedViewTypeId`, `expectedRenderer`, explicit `selectedReferences`, and a `membershipFingerprint`. Pinned bindings also require `expectedChecksum`.

Resolution distinguishes changed revision, changed membership, incompatible view type/renderer, missing target, partial source, ambiguous identity, and unavailable reader. Membership fingerprints use canonical identities, so moving a shape does not change membership. Saved-view pinning uses the view source checksum. The UI offers live context for an automatic `@all` view; save a named view when a stable pin is needed. An API caller may retain a model observation checksum as an explicit past-review receipt, but a work change in that model changes the receipt's snapshot immediately. A pin detects change; it does not store a historical copy of the target diagram.

Node/edge targets in another model are resolved by the owning model for traceability. The local graph does not attach an external target to a coincidentally matching local ID. External view pointers keep their explicit address. Cross-model observation is bounded and non-transactional.

Use a model-scoped semantic query or native traceability resolution for qualified modeled intent. The unscoped native semantic projection excludes model-qualified node/edge targets with an explicit incomplete-coverage diagnostic because its canonical URI alone cannot preserve their model address. It never substitutes a same-ID local object for that target.

Plan task entries can carry these modeled intent references. Native plan `requiredCriteria` and verification evidence retain their existing guarded criterion protocol. Declaring a modeled link does not introduce a new native verification criterion or bypass acceptance checks.

## Groups, pools, and embedded references

Group membership is semantic and explicit. Geometry only affects presentation. If a member's shape intersects the group's shape, the linked member is painted above the group, in both the live canvas and saved/SVG rendering. A shape that merely overlaps a group does not become a member.

The shared group controls support selecting members, showing membership, adding/removing context membership, and moving the frame together with its displayed members. Dragging a group's body or header, or moving it with the arrow keys, also moves its nested visible members. Selecting both a parent and a child moves each appearance once and keeps the original selection. Internal connection bends move with the group; bends on connections to external nodes retain their positions. The movement is one undoable edit and persists with the view. **Alt-drag** moves only the frame. An occurrence-specific container assignment can disambiguate repeated appearances without changing canonical membership.

BPMN pools use the same group interaction. For BPMN execution elements, reassignment edits their existing `participantId`, `laneId`, `processId`, and attached-activity scope through one validated operation batch. Moving a scope carries affected nested members and boundary events. Contradictory sequence flows, an external pool without a process, or incompatible inherited scope block the edit with a diagnostic. Foreign subsystem objects use contextual membership instead of BPMN execution fields.

Embedded view references are an occurrence-level display choice (`card` or `embed`). The target remains a separate view. Embedded SVG contains no inner editor handles or duplicated interactive canvas IDs. The outer reference can be selected, moved, resized, and linked; internal content remains read-only. Native use-case, data-type, class, sequence, and ER renderers can provide their own preview. Other specialized representations currently use a labeled graph projection when a faithful native preview is unavailable.

Preview expansion is limited to one level, with explicit cycle/depth, count, and size bounds. A view admits up to **64 embedded referenced-view previews**. An embedded preview admits **zero** additional previews: nested view references and embedded Markdown/content objects remain cards. Markdown/content on the outer canvas does not consume the referenced-view budget, and source reads remain limited to four concurrent requests. Missing, inaccessible, oversized, or over-budget previews retain an actionable outer reference instead of suggesting an empty target. See [preview and SVG export behavior](editor-preview-svg-export.md) for export details.

A failed thumbnail is reported as a preview problem, separately from a missing
target view. If a specialized preview renderer fails, a bounded graph projection
is shown when available. Explicit reference navigation reads the current target
and checks the addressed model and view. A missing target reports its address
and leaves the current canvas open instead
of silently opening **All model**. New-window reference links use the same exact
target check. Ordinary browser-history recovery can still use its usual fallback
after a previously visited view has been removed.

## Five modeling subsystems

The initial catalog adds 28 node types and 46 relationship types across five independently owned subsystems. Each has a specialized renderer and a row representation, while the ordinary graph remains available. Creating a member or message uses a single validated operation batch. Editing a shared type in one view updates its canonical source for all views.

| Subsystem | Canonical objects | Specialized views and authoring |
| --- | --- | --- |
| Use case | Actor, use case, system boundary | Actor/use-case map and coverage view; participation, include, extend, generalization, and boundary membership. |
| Data type | Scalar, record, field, enum/value, alias, collection, union/variant | Type schema and field dictionary; reusable referenced types, ordered members, multiplicity and bounds, defaults, alias-cycle diagnostics. |
| Class | Classifier, property, operation, parameter | Class diagram and interface contract; compartments, ordered members, property/parameter type slots, return parameters, inheritance, realization, and associations. |
| Sequence | Interaction, lifeline, event, execution, fragment, operand | Interaction diagram and message ledger; messages are edges referencing canonical send/receive events. Authored causal order, replies, fragments/operands, and role subjects retain separate identities. |
| ER | Entity, attribute, key, key member, foreign key, foreign-key member | ER diagram and key/reference view; ordered composite keys, corresponding source/target attribute mappings, cardinalities, and refinement links. |

Sequence order comes from causal/order relationships and canonical events, not x/y placement. Several lifelines may represent the same subject in different roles. Incomplete drafts produce diagnostics; contradictory structure is rejected. Complete interaction declarations are checked more strictly. The renderer does not claim to execute or fully verify UML interaction semantics.

ER keys and foreign-key maps are addressable source objects. Reordering a composite key must preserve a valid mapping. Displaying an ER relation is not a DDL migration. Likewise, class and data-type models do not generate executable contracts or provider-specific schemas in this release.

Sources route to `.use-case`, `.data-type`, `.class`, `.sequence`, and `.er`, each with `nodes` and `edges` directories. They remain peers of the existing project-owned subsystem directories. Existing generic source records remain readable under the same canonical IDs. No automatic source-copy migration or ID regeneration occurs. New owner paths reject records from another subsystem.

## Reusable views, queries, and filters

Thirty new bounded recipes use the existing preview, parameter, jq, and saved-source machinery. The selected canonical object is the anchor; depth defaults to two and is capped at four. Node/edge limits are explicit. Additional view context follows direct reference links without recursively adopting the referenced view's contents.

| Recipe family | Included questions |
| --- | --- |
| Traceability | Design to work, recorded implementation mapping gaps, work/design/acceptance context, requirement to outcomes, integration delivery, change review scope, retirement review context. |
| Planning | Design work and schedules, delivery roadmap, cross-scope synchronization, schedule constraint review, team/PI commitments. |
| Estimation | Design estimates, coverage review, component/role views, alternatives. |
| Delivery | Design-scoped work board, WBS dictionary. |
| Verification | Design evidence, interfaces/flows/contracts. |
| Knowledge and outcomes | Governing decisions, claim review context, delivery and recorded observations. |
| Views and models | Project hub, reference integrity, exact object/relationship usage, comparison context, correspondence review, boundary data, responsibility. |

Several recipes intentionally select **review context**, not a computed conclusion. For example, retirement context does not decide readiness, an evidence query does not certify a pass, and a comparison-context query is not itself a baseline diff. The names, help text, and owner-specific actions retain that distinction. Implementation-gap checks use the full loaded model before display filters and mean “no recorded mapping in this scope.”

### Non-graph representations

The integration view catalog includes an object table, relationship register, traceability/dependency/responsibility matrices, work board, Swimlanes, WBS dictionary, program board, delivery roadmap, estimate pivot, synchronization/verification context, decision/experiment/outcome registers, view catalog, and semantic baseline changes. BPMN also offers its own Swimlanes view.

Tables support sorting, bounded pages, keyboard selection, source-owner editing, and CSV export with canonical references. Matrices show directed recorded links and allow edge drill-down. Their axes are limited to 60 displayed objects; an oversized matrix asks for narrower filters instead of silently omitting cells. Empty cells distinguish no recorded match from incomplete source coverage. Hiding an edge occurrence does not erase the underlying direct relationship when evaluating the scoped matrix.

Boards use existing source state. Their columns do not authorize a drag-based lifecycle transition. Swimlanes use resolved BPMN scope or explicit foreign-context membership and disclose ambiguous/unassigned nodes. Native decision, experiment, outcome, and program details can be loaded explicitly, up to 200 scoped sources at a time; missing/stale/partial detail reads remain unknown. Program commitments read the existing assignment's work item, team, PI, and iteration relations; an individual assignee is not treated as a team. Evidence-linked facts are displayed without converting authored verdicts into observed verification.

The estimate pivot deduplicates canonical contribution IDs for the grand subtotal, while explaining overlap between target rows and separating explicit allocations. It preserves missing estimates and authored zero. Active allocations are validated across all loaded targets before display filters, and invalid shares keep allocation results unknown. Baseline comparison accepts an exported snapshot of the same model, compares semantic nodes and relationships, and excludes layout changes.

The view catalog distinguishes missing, external, incompatible, invalid-pin, and unresolved-pin states. It cannot certify saved-view pin freshness without the owning source checksum and therefore shows that state as unresolved. Native work-intent resolution uses the source reader to check the actual saved-view checksum.

Search, owner, state, and predicate controls filter presentation after the logical source calculation. The representation selector and those controls are transient; the saved typed view and saved source query remain the durable definition. Use the existing dynamic-view query machinery for a reusable filter. Loading or exporting a view does not change source status, readiness, or scheduling.

## Backend and extension points

The shared contracts add renderer capabilities (`use-case`, `data-type`, `class`, `sequence`, `er`, `table`, `matrix`, `kanban`, `swimlanes`) and specialized interactions without replacing the existing graph/estimation/planning renderers. The source schema catalog includes every new owner. Native work intent remains in the workflow schema and appears in semantic reads with its native field provenance.

Key implementation boundaries are:

- `src/subsystems/<owner>/vocabulary.ts` and validation/model helpers own domain types and rules.
- `src/diagrams/packs` composes those vocabularies with presentation and typed views.
- `modeling-operations.ts` builds atomic source edits; `modeling-scene.ts` provides bounded read-only scenes.
- `packs/integration.ts` resolves bridge endpoints and validates bindings/allocations.
- `dot-local/work-relations.ts` projects native intent/task fields; `dot-local/modeled-intent.ts` reads qualified targets through their declared model and owner.
- `lens-model.ts` computes logical row/cell data before browser filtering; `client/lens-canvas.ts` supplies the common non-graph controls.
- `container-presentation.ts` keeps group/pool occurrence ordering shared by live and SVG renderers; BPMN source edits live in the diagram adapter over the pure subsystem membership reader.
- `server/view-preview-api.ts` serves bounded read-only previews. Existing model/source APIs, revision guards, source locks, and prepared operations remain the write protocol.

Ordinary diagram create/update operations and Sources schemas expose the new objects to HTTP/MCP callers. Existing source and workflow writers remain authoritative; there is no competing editable store for native work, inherited pool membership, view contents, or relation-pointer objects.

## Validation and release boundary

Focused tests cover catalog composition with optional native sources, type/member ownership, sequence causality, ordered ER mappings, canonical save/edit/reopen behavior, bridge endpoint rules, allocation limits, source-qualified intent, matrix coverage, and baseline semantics. Browser smoke scripts cover the five specialized editors, read-only embeds/navigation, group/pool interactions, native linking, non-graph controls, and Mermaid syntax/rendering.

The [implementation validation record](modeling-workspace-validation.json) records the full regression results, browser scenarios, and the two unchanged Unix-socket tests blocked by this execution environment's permissions.

```sh
bun run typecheck
bun run check:schemas
bun run test:cross-subsystem
CHROMIUM_PATH=/path/to/chromium bun run smoke:modeling-workspace
CHROMIUM_PATH=/path/to/chromium bun run smoke:mermaid
```

This release provides the declared source vocabulary and usable authoring/projection paths. Full UML/BPMN conformance, automatic identity merging, execution/simulation, DDL generation, scheduling optimization, allocation approval workflows, and lossless Mermaid round-tripping remain outside this implementation. The proposal's broader possible relationships and future analytical cases remain options rather than implicit executable semantics.
