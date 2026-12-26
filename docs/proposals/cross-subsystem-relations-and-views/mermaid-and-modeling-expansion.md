# Mermaid export and modeling expansion

Status: **proposal**, extending the [cross-subsystem design](README.md) at repository baseline `c376b90064efc0c0d5f8986eab89380c0badf4b4`. Requested 2026-12-01. The five subsystem families and APIs below are proposed additions, not installed runtime capabilities. The observed 250-type inventory remains unchanged; proposed types have a separate catalog and pair analysis.

## Recommendation

Add **use-case, data-type, sequence, class and ER** as versioned semantic vocabularies with owning validators. Add specialized representations through a shared view adapter contract. Make **Mermaid export available from any supported object, relationship, selection, saved view or query result**, using a native Mermaid representation when the target supports it and a labeled graph projection when it does not.

Keep canonical source identity, semantic relationships, view membership and presentation separate. A sequence diagram has meaningful event order. A swimlane display groups existing objects by a declared responsibility or scope. A class property, ER attribute and data-type field can use the same type definition without becoming the same member. A Mermaid file is an exported artifact with provenance; editing it does not silently mutate the model.

The recommended combination is:

| Decision | Recommendation | Alternative and trade-off |
| --- | --- | --- |
| Source model | Versioned subsystem vocabularies over existing node/edge sources, with explicit domain validators | One large UML/schema metamodel has more shared machinery but a much larger compatibility and validation surface |
| Member identity | Stable source objects for fields, properties, operations, keys and ordered interaction structures; show them as compartments when useful | Nested structured members reduce source-file count, but require a new versioned property contract and stable addressable member IDs |
| Representation | Shared graph appearance for compatible diagrams; dedicated order-aware sequence and membership-aware swimlane adapters | Treating every display as freeform graph is quicker but loses useful order, lane and compartment interactions |
| Mermaid integration | Pure export compiler with capability-specific emitters and a fidelity report | Using Mermaid as the canonical editable database would lose owner workflows, source identity and unsupported semantics |
| Swimlanes | Reusable representation over source-backed membership/assignments, initially BPMN | A separate authored swimlane subsystem duplicates responsibility and process sources unless it represents a new semantic domain |
| Import | Separate future reviewed import/reconciliation feature | Round-tripping arbitrary edited Mermaid cannot be promised by the export feature |

The UX specialist and visual designer proposals are [ux-modeling-expansion.md](ux-modeling-expansion.md) and [design-modeling-expansion.md](design-modeling-expansion.md). Their common direction is one shell, one identity picker, one inspector, shared selection/navigation, domain-specific edit commands and explicit export scope.

The machine-readable [Mermaid export catalog](mermaid-export-catalog.json) contains **43 proposed export cases**, **nine target syntax families**, and an explicit export mapping for each of the **17 non-graph renderer proposals**. Its runtime verification is deliberately marked not run: these files specify the feature rather than install a Mermaid compiler.

## What the repository currently supports

The existing design already separates `NotationVocabulary` from its presentation `Profile`, and separates canonical entities/relationships from `NodeOccurrence` geometry. Vocabulary dependencies and `nodeReferences` support explicit reuse of compatible types. The semantic projection already resolves native source identity and maps relation pointers back to their backing relationship. These are suitable foundations for the expansion.

There are concrete extension points to handle:

| Current contract | Consequence for this proposal |
| --- | --- |
| `Properties = Record<string, Scalar>` and scalar `PropertySpec` kinds | Arrays of attributes, parameters, composite keys or sequence operands cannot simply be placed in existing `properties` as arbitrary nested JSON |
| Renderer union is `graph`, `estimation`, `planning`; interaction union is `freeform`, `hierarchy`, `calendar` | Sequence, swimlane, matrix and typed-compartment behavior require coordinated schema, dispatch and UI extensions |
| Node shapes and edge markers are finite enums | New appearance capabilities need declared glyph/compartment/endpoint support; an arbitrary string will not register a new shape |
| Domain source ownership has a fixed known-system list | Add the five proposed owners to routing, source enumeration, schema export, indexing and mutation paths; otherwise custom types fall back to generic storage |
| Planning and Estimation have versioned JSON/YAML exports | Reuse their read models and completeness policy for Mermaid adapters, preserving dates, units and contribution identity |
| Working exports already distinguish pending local edits from the confirmed model revision | Mermaid exports should preserve that distinction; the confirmed checksum must not be presented as the checksum of an unsaved working snapshot |

Sources: [notation contracts](../../../src/subsystems/base/notation.ts), [diagram contracts](../../../src/diagrams/contracts.ts), [profile schemas](../../../src/diagrams/profiles.ts), [storage routing](../../../src/subsystems/domain-objects/storage.ts), [semantic projection](../../../src/diagrams/semantic-projection.ts), [working export](../../../src/diagrams/client/working-export.ts), [planning export](../../../src/subsystems/planning/export.ts), [estimation export](../../../src/subsystems/estimation/export.ts).

## New modeling families

Use the requested names as the proposed vocabulary/owner IDs: `use-case`, `data-type`, `sequence`, `class`, `er`. Pin an initial version explicitly when implemented. Do not mix their proposed types into the current 250-type denominator.

The [exact catalog](proposed-modeling-types.json) and [type/relationship explanation](proposed-modeling-types.md) propose this finite first surface:

| Proposed subsystem | Canonical node kinds | Node / edge-kind count |
| --- | --- | ---: |
| `use-case` | `actor`, `use-case`, `system-boundary` | 3 / 5 |
| `data-type` | `scalar`, `record`, `field`, `enum`, `enum-value`, `alias`, `collection`, `union`, `variant` | 9 / 9 |
| `sequence` | `interaction`, `lifeline`, `event`, `execution`, `fragment`, `operand` | 6 / 12 |
| `class` | `classifier`, `property`, `operation`, `parameter` | 4 / 8 |
| `er` | `entity`, `attribute`, `key`, `key-member`, `foreign-key`, `foreign-key-member` | 6 / 12 |
| **Total** | **28 proposed node kinds** | **28 / 46** |

A class/interface is a classifier variant, an operation return is a parameter with return direction, and a sequence message is a canonical edge with event references. This keeps the initial catalog finite while allowing detailed elements to be linked. The [expanded node matrix](expansion-node-pairs.csv.gz) covers all 14,784 additional directed pairs involving these proposed types; the [subsystem matrix](expansion-subsystem-pairs.csv) covers all 205 additional subsystem positions.

| Family | What it owns | Specialized views | Useful cross-subsystem links |
| --- | --- | --- | --- |
| Use case | Actors, use cases, subject/system boundaries and their declared relationships | Actor/use-case map, system scope, actor-by-use-case matrix, scenario/acceptance coverage | Use case → native scenario/criterion; actor → architecture role; use case → BPMN process or sequence interaction; work → implementation intent |
| Data type | Reusable value/contract type definitions and addressable members | Type graph, schema tree, field dictionary, type usage, compatibility comparison | Class property, operation parameter, ER attribute, sequence payload, BPMN message and native interface/entity → declared type |
| Sequence | Interaction roles, event order, messages, activation spans, fragments/operands and referenced interactions | Sequence canvas, message ledger, participant interaction matrix, scenario comparison | Lifeline → architecture/native subject; message → operation/contract/payload type; interaction → scenario/use case; message relation → work/verification |
| Class | Classifiers, properties, operations, parameters and structural relationships | Class diagram, interface contract, property/operation table, hierarchy, dependency matrix | Class → architecture component/native entity; interface → native interface/contract; member → data type; operation → sequence message; class → ER representation mapping |
| ER | Entity/attribute/key structure and declared logical/physical associations | ER diagram, attribute dictionary, key/reference inspector, relationship matrix, logical-to-physical mapping | Entity → native entity/data object; attribute → data type; class ↔ entity mapping; data store → schema scope; work → schema change |

### Reuse and abstraction

Use the same canonical data-type definition wherever it expresses the same contract. A class property and an ER column may point to that definition while retaining their own optionality, nullability, storage/default and ownership rules. A mapping between them records transformation or persistence intent; it is not automatic equivalence.

A use case is not automatically a native scenario or a BPMN process. A native scenario may describe one path through a use case; a sequence interaction may specify one path or variant; BPMN can describe the broader process. Preserve explicit `elaborates`, `realizes`, `corresponds-to` or `covers` roles and the selected scenario/baseline.

A sequence lifeline is an interaction role. Two lifelines can represent the same architecture component in different roles or instances, and one role can reference a classifier. Their shared represented object does not collapse the two lifelines into one participant. An ER entity may describe a logical concept or a physical table; declare that modeling level before allowing physical key/index assumptions.

There are three useful levels of sharing, plus one larger alternative:

| Mechanism | Use it when | Trade-off |
| --- | --- | --- |
| Direct canonical reuse | The same type definition, native object or member is relevant in another representation | The renderer needs a declared adapter for that actual source type; drawing it in a class-style body does not retype it |
| Derived representation | A supported native entity/interface schema can supply a read-only schema/class/ER-shaped projection | Keep original owner edits and stable source/member mapping; do not pretend arbitrary prose has a fully extracted schema |
| Explicit semantic mapping | A class, ER entity, payload record, architecture object or native specification represents a different concern/granularity | More links to author, but transformations, cardinality and independent changes stay explainable |
| Shared multi-facet object | The product deliberately wants one source to own class, storage and contract facets | Requires a new multi-type/facet ownership and validation contract beyond the current single-type sources; consider after direct reuse and mapping prove insufficient |

Start with direct reuse and derived representations wherever a typed adapter can support them. Author a second modeling object only when it carries additional meaning that needs its own identity and lifecycle. View switching itself never manufactures modeled twins.

### Addressable members versus nested structures

The recommended first implementation normalizes linkable members into source objects and ownership/order relationships. The view renders a field or operation as a compartment row rather than forcing it to occupy a separate box. Selecting that row selects its stable canonical member. A requirement, task or test can then target the exact property, operation, key or type field.

This fits the existing scalar property contracts and enables each-to-each traceability. It needs projection work: member rows have canonical identity, owner scope and typed edit routes even when they are visually part of a larger card. Hiding a compartment or collapsing a classifier does not delete members or their links.

An alternative is a typed structured schema extension for ordered member arrays. If chosen, specify stable member IDs, canonical addressing, merge/conflict policy, JSON Schema export, mutation receipts and semantic projection before exposing it. Storing a JSON string or comma-separated field list in an ordinary scalar property would make references, validation and comparison unreliable.

### Sequence order is source data

Maintain a declared interaction, lifeline roles and explicit event/order structure. Message send/receive occurrences and fragment ownership need stable references. A message should have **one** canonical source identity: the preferred edge model can retain the existing relationship-pointer mechanism for work, evidence and annotations about that message. A node-backed message is an alternative only if the subsystem makes its endpoint projection derived, rather than maintaining a second mutable edge.

Do not derive semantic order from the vertical coordinate, the order of object IDs, or a topological sort of an arbitrary BPMN graph. A freeform arrangement change is presentation. A **Move message before/after** operation is a source edit that validates the affected send/receive order, fragment boundaries and activation spans. The finite first catalog defers creation/destruction lifetimes, found/lost messages and timing constraints; those need an explicit later semantic extension before their editing affordances are enabled.

Concurrency produces partial order. Preserve parallel operands and alternatives explicitly. A deterministic export may choose a stable textual ordering for independent events, but should record the choice and retain concurrency structure where the target notation supports it. Cyclic business processes do not themselves define a finite sequence trace; choose a concrete scenario, branch and loop policy before generating an interaction.

### Validation boundaries

Each vocabulary validates its own reference targets, owners and cycles. The use-case subset defines its supported include/extend/generalization policy and extension conditions. Data types distinguish legal recursive references from an invalid alias cycle and keep missing/nullable/optional/empty values distinct. Class membership and inheritance have explicit ownership and cycle rules. ER composite keys preserve member order and logical versus physical intent. Sequence validates order and interaction scope, not executable-system behavior.

These are proposed supported subsets. Neither a successful internal validation nor a Mermaid render is a claim of full UML, database or executable BPMN conformance.

## Specialized swimlane views

Introduce a `swimlane` representation with a declared lane provider, member provider, ordering policy, connection types and edit adapter. It operates over canonical sources. Saved lane ordering, orientation, width, folds, filters and occurrence placement belong to the view.

| Source | Lane meaning | Cards/steps | Meaning of moving a card across lanes |
| --- | --- | --- | --- |
| BPMN collaboration/process | Participant and, within a participant, eligible lane | Existing events, activities and gateways; optional contextual data | Explicit validated participant/process/lane reassignment through the BPMN owner |
| Native delivery work | Team, assignee, queue or workflow stage, selected as one declared dimension | Canonical work items | Invoke the actual assignment/queue/lifecycle writer; a stage lane is not the same operation as a team lane |
| SAFe delivery | Team/ART and selected PI/iteration context | Existing assigned work/capabilities/objectives | Guarded assignment change; date/capacity conflict stays visible |
| Architecture | Layer, owner, domain, transition state or value-stream stage | Existing architecture elements | Usually presentation-only or an explicit modeled attribute/relation change; never infer authority from lane position |
| Use-case/scenario review | Actor or declared responsibility | Use cases or selected scenario steps | Change an explicit participation/responsibility relation, not use-case ordering by geometry |
| Sequence analysis | Participant/role or system boundary | Projected messages/events | Use the sequence ordering/endpoint command; a responsibility swimlane is a separate projection from the sequence timeline |
| WBS/planning | Phase, package owner or delivery scope | Linked work/deliverables | Route membership and schedule changes to their separate owners |
| Verification | Reviewer/team or evidence/readiness state | Criteria, work and observed results | Keep observed verdicts derived; dragging cannot turn an observation into a passing result |
| Data ownership | Domain, bounded context or steward | ER entities, class/type definitions and mappings | Edit an explicit responsibility mapping or view-only grouping, according to the selected lane provider |

Do not mix teams, workflow states and calendar phases under one unlabeled lane dimension. Two dimensions can be deliberate—for example teams as rows and iterations as columns—but that is a board contract with separate edit semantics per axis.

### BPMN pools and common group behavior

The earlier pool requirement remains binding: pools share group selection, member actions, foreground rendering, coordinated movement, resize, collapse/expand, fit and inspectable **member node → pool** relations. Use the existing scope fields and resolver for execution membership. Foreign tasks/view references can have explicit contextual membership without becoming BPMN flow elements.

The BPMN swimlane view is another occurrence arrangement of those same sources. Switching between freeform process view and swimlanes does not create another pool, duplicate an activity or infer sequence flow from position. The view can expose direct/inherited/contextual membership and separate unresolved or ambiguous assignments into an explanatory state.

Support several pool occurrences or several appearances of the same source through occurrence identity. Coordinate movement only for member occurrences assigned to the selected container occurrence. A read-only embedded swimlane view obeys the same **Ctrl+click / Open referenced view** navigation contract; its inner membership cannot be edited from the parent.

## Mermaid support checked against the requested reference

The official syntax index lists flowchart, sequence, class, ER, Gantt, mindmap and additional diagram families. Two relevant additions are explicitly documented as beta: **`usecase-beta` from 12.0.0+** and **`swimlane-beta` from 11.16.0+**. Their documentation warns that syntax can change incompatibly before stabilization. A destination that renders Mermaid does not necessarily ship those versions or diagram modules.

Sources: [syntax index](https://mermaid.ai/open-source/intro/syntax-reference.html), [use-case syntax](https://mermaid.ai/open-source/syntax/usecase.html), [swimlane syntax](https://mermaid.ai/open-source/syntax/swimlanes.html). These were consulted for this proposal; implementation must pin and test its actual runtime rather than follow a floating latest URL.

Mermaid is an export language and rendering target here. Its `architecture` syntax is not an ArchiMate serializer, and its swimlanes are not a full BPMN exchange format. Native sequence/class/ER output can preserve the supported subset of their corresponding model, but still does not retain every source property, source edit workflow or exact editor geometry.

### Target compatibility profiles

Propose a versioned target profile containing the Mermaid package/build version, supported diagram declarations, syntax feature flags, theme/layout options and parser/render verification status. Keep separate profiles for the app's pinned runtime, an explicitly tested external host, and a conservative flowchart subset. A profile called “GitHub compatible” requires a tested host/version observation; a generic Mermaid claim is insufficient.

The export dialog defaults to **Auto**, displays the chosen target syntax and lets the user choose a portable fallback. A beta choice is visible and bounded to a tested version. If a target lacks a required feature, the preview shows the projection change rather than producing source that is known to fail there.

## Export anything: scopes and result contract

“Anything” means every supported source selection has an honest export path. It does not mean every view is natively representable, that a file preserves interactive editing, or that semantic omissions can be hidden.

| Export scope | Resolution policy |
| --- | --- |
| One canonical object | Export its supported detail as a card/record plus explicitly selected related context |
| One relationship | Include its endpoint identities, direction/type and selected conditions; preserve the relationship's own identity in the manifest |
| Selection | Use selected canonical identities and, when requested, selected occurrence identities; disclose boundary endpoints |
| Current visible view | Freeze the actual visible membership/filter/fold policy and report hidden context excluded by that scope |
| Saved complete view | Read saved view membership and source revisions independently of temporary UI filtering |
| Query/preset result | Freeze parameters, recipe version and source observation; retain unknown/incomplete states and contributing identities |
| Native object family or model | Resolve through the existing owner/read APIs; split a large export into declared diagrams instead of silently truncating |
| File-backed memory/progress | Export the selected resolved record or relations as typed context cards; preserve separate source URIs and availability |
| View reference or embedded frame | Keep a target card, expand a bounded compatible graph snapshot, or include the target as another document section |

For a selected edge whose endpoint is outside scope, the default is a labeled boundary stub with its canonical identity. It is not a new domain source. An option can include immediate endpoints; unrestricted graph traversal is never implicit.

**Visible view** means logical visibility after the chosen filters/fold policy, not whichever SVG nodes happen to be mounted by viewport virtualization. Panning off-screen does not remove a member from export. If a viewport-only excerpt is useful, give it an explicit separate scope and record its bounds; it must not become the default interpretation of a saved view.

### Proposed API shape

The following is a design sketch, not an accepted current tool payload:

```ts
type MermaidExportRequest = {
  source: ExportSource; // discriminated view/selection/object/relation/query/model
  snapshot: "confirmed" | "working";
  targetProfileId: string;
  representation: "auto" | MermaidRepresentationId;
  scopePolicy: ExplicitScopePolicy;
  references: "cards" | "graph-preview-once" | "document-sections";
  fidelity: "annotated-projection" | "require-supported-semantics";
  package: "mmd" | "markdown" | "bundle";
  limits: ExportLimits;
};

type MermaidExportResult = {
  artifacts: ExportArtifact[];
  manifest: ExportManifest;
  diagnostics: ExportDiagnostic[];
  completeness: ExportCompleteness;
  verification: TargetVerification;
};
```

The manifest records exporter/schema version, target profile, source refs/revisions, confirmed-versus-working snapshot state, observation consistency, scope/query/filter settings, canonical-to-Mermaid symbol mappings, occurrence aliases, diagram files, supporting relationship IDs and fidelity diagnostics. The manifest is auxiliary export metadata, not a second model authority.

Use `.mmd` for one diagram, Markdown for several diagram sections and explanations, and a bundle for source files, manifest and optional table data. A relationship matrix or estimate pivot can export an explanatory Mermaid graph plus a CSV/Markdown companion, with the change in representation stated explicitly. A raw scalar query can be a labeled value card. Empty and unknown results have different visible cards and manifest states.

### Choosing a Mermaid representation

| Source/view | Preferred output when supported | Fallback and important limit |
| --- | --- | --- |
| Mixed graph / cross-subsystem traceability | `flowchart` with qualified type and relation labels | Generic export works for all resolvable canonical nodes/edges, but notation glyphs, validation and exact geometry are not transferred |
| ArchiMate | Labeled `flowchart` preserving elements and exact relationship names | Optional architecture-style view only when its reduced mapping is explicit; never label it lossless ArchiMate |
| BPMN process/collaboration | `swimlane-beta` for responsibility flow, or `flowchart` with pool/group boxes | Preserve labels for event/gateway/flow kind; advanced BPMN behavior is annotated, not executed or inferred |
| Use case | `usecase-beta` | Flowchart ellipses, actor labels, boundaries and explicit include/extend/generalization labels |
| Data type | `classDiagram`-style record/schema projection or `flowchart` | Recursive/union/constraint details may need labeled nodes or sidecar detail; no automatic class identity |
| Sequence | `sequenceDiagram` from authored order/fragment structure | Message ledger graph if unsupported; arbitrary source edges do not invent message order |
| Class | `classDiagram` with supported members/relationships | Flowchart with type/member labels; unsupported advanced classifier/member semantics are reported |
| ER | `erDiagram` with supported cardinality and attribute/key notation | Labeled graph; composite-key groupings, physical indexes and vendor constraints may need companion detail |
| Mindmap / simple WBS tree | `mindmap` for a supported tree; otherwise flowchart | Cross-links and non-tree relations need a separate graph or explicit annotations |
| Native planning / roadmap | `gantt` with authored dates and milestones | Undated work remains an unscheduled section/card; do not generate dates from story points or generic dependency order |
| Estimation | Hierarchy flowchart or mindmap with known O/M/P and derived subtotal labels | The full contribution table accompanies the graph; unknown values stay unknown, and totals come from the owner calculator |
| Kanban / delivery board | Supported `kanban` or grouped flowchart | Columns map the selected native state/assignment dimension; output does not retain task transition commands |
| Traceability / dependency matrix | Bipartite or dependency flowchart plus matrix table | Mermaid graph is a different representation; retain row/column and cell provenance in the companion |
| Decisions, outcomes, experiments, evidence | Object/relationship flowchart with selected facts; a chart only when inputs/units fit | No passing verdict, time series or metric is invented from the existence of a link |
| View hub / nested reference | Cards plus related diagram sections | A `.mmd` declaration cannot contain an arbitrary different diagram grammar as a live editable nested view |

The full emitter catalog should enumerate every supported representation and its preservation/loss rules. Unsupported native syntax still has a generic graph/card path; `require-supported-semantics` may reject a lossy choice and identify the specific elements that need another target or companion.

### Four fidelity dimensions

Report these independently rather than calling an export simply “lossless”:

1. **Semantic facts:** which nodes, predicates, source properties, conditions, units and references are preserved, annotated or omitted.
2. **Structure:** which memberships, hierarchies, event order, multiplicities and boundary relations survive in the selected grammar.
3. **Presentation:** which labels, orientation, grouping and style survive; exact positions/routes/folds may be recomputed by Mermaid.
4. **Interaction:** navigation, editing, read-only embeds, workflow actions and owner validation do not become equivalent Mermaid interactions.

Diagnostics identify affected canonical references and an action: change syntax/profile, include a companion, split the export, choose an occurrence policy or narrow scope. They are part of the preview and downloadable result, not an easily missed log message.

## Consequential export cases

### Multiple occurrences and swimlane membership

The Mermaid swimlane documentation assigns a node to one lane. Repeating the same ID under a later lane does not create an additional appearance, and nested subgraphs behave as boxes rather than another swimlane tier. This differs from a repository view that can show several occurrences or separate participant/lane levels. Source: [swimlane membership rules](https://mermaid.ai/open-source/syntax/swimlanes.html#lanes).

Offer three explicit policies: one canonical appearance with a chosen primary lane and additional memberships annotated; separate occurrence symbols mapped to the same canonical source in the manifest; or split diagrams by pool/lane scope. Never silently merge appearances or lose a lane because its members reused an ID. For BPMN pool-plus-lane views, choose one lane level for the native target and preserve the other as labels/boxes/sections; report the change.

### View references and embedded diagrams

Default export of a reference is a labeled card with target identity and binding freshness. A graph-to-graph expansion can use a bounded static snapshot with local aliases. A graph containing a Gantt or sequence reference should export another Markdown diagram section or retain a card; it must not splice a second grammar into a flowchart.

Retain the distinction between a link to the whole referenced view and a link to an actual inner source object. Bound cycles/depth/bytes using the same read-only embed policy. Export does not edit the target, establish task scope, or copy its sources into the parent model.

### Schedules and estimates

Use existing schedule windows explicitly. Mermaid Gantt supports authored dates and dependency-based placement, but a generic `after` conversion is insufficient for the repository's full FS/SS/FF/SF and lag semantics. Preserve the authored date snapshot and list unrepresented dependency constraints in the manifest/companion instead of re-solving a different schedule. Source: [Mermaid Gantt syntax](https://mermaid.ai/open-source/syntax/gantt.html).

Estimate labels use the existing calculator and distinct contribution IDs. Repeated appearances can repeat the label for context but are not summed again. A chart requires compatible units and a declared aggregation policy; SP, currency, duration and count remain separate. Known subtotal, incomplete coverage and absent input are distinguishable in every export.

### Text, identifiers and rendering

Generate deterministic Mermaid-safe symbols from canonical identity plus an occurrence discriminator where needed. Labels do not serve as identity. Use grammar-specific escaping for quotes, delimiters, newlines and reserved tokens; quoting every string is not a complete cross-grammar escaping strategy. Stable ordering and collision handling make meaningful diffs possible.

Compile from a typed intermediate representation, not concatenated arbitrary user text. The common snapshot carries identity, scope, provenance and completeness, while graph, hierarchy, record, interaction and schedule variants carry their own structure. Each emitter declares target capabilities, validation rules and known losses.

Preview locally with a pinned runtime, escaped text, bounded resources and an isolated render surface. The default generated source contains no arbitrary scripts, HTML handlers or callback directives. A future **Open in external editor** action needs an explicit user action because it transmits the selected source to that service; local Copy/Download/Preview do not. Mermaid exposes parsing/render APIs and security settings, so implementation can validate syntax independently from source-model validation. Sources: [Mermaid usage](https://mermaid.ai/open-source/config/usage.html), [security policy](https://mermaid.ai/open-source/community/security.html), [accessibility](https://mermaid.ai/open-source/config/accessibility.html).

### Completeness and unsaved content

An export is either a complete result for its declared bounded scope, an explicitly partial snapshot, or a failed request with actionable diagnostics. Do not produce a truncated diagram and call it complete. Large selections can be split into declared files with boundary stubs and a manifest index.

Default to confirmed source snapshots for reproducible artifacts. Allow **Export current working view** when local edits are pending, carrying the existing pending/failed state and the confirmed base revision separately. A multi-owner export remains a nontransactional observation unless a coherent snapshot mechanism is implemented. Its manifest records that limitation and the actual revision set.

## Consistent UX and view design

Use the existing editor shell and Actions/context-menu conventions. Make two choices explicit in the shared navigation launcher:

- **Show these objects in…** selects another compatible representation of the same canonical objects.
- **Follow related work/design…** applies a declared relation/query recipe and shows a different related result set while preserving the original focus context.

The distinction prevents a switch from architecture to planning from appearing to convert a component into a task. Keep the selected source, its reference/owner and a return location visible. Offer compatible saved views first, then a reviewed new-view preview using existing prefill mechanisms.

Use the same identity picker, inspector, relation creator and source-versus-occurrence action labels in every representation. New class/ER/data-type compartments show the same canonical member in diagrams, dictionaries and matrices. Sequence and swimlane commands can have specialized drag affordances, but they disclose whether the gesture changes source order/membership or only presentation.

The existing requirements remain common rules: linked overlapping members paint above container bodies; selecting a container does not obscure them; view-reference internals are read-only; **Ctrl+click** and right-click **Open referenced view** navigate to the source. Palette, canvas, preview, export and accessibility labels use the same semantic family/appearance descriptors.

The export panel contains scope, representation/target, preview/source, fidelity diagnostics and Copy/Download. Scope is explicit for filtered views and selected rows/cells. The app preserves its own visual vocabulary where the target allows it, but never changes relation meaning merely to make diagrams look uniform. Details and alternative gestures are in the specialist companion documents.

## Worked case across all five new families

Consider a proposed **Place order** change. The following are illustrative objects and relationships, not objects created in this repository by the proposal.

| Step | Reused or authored source | View and relation purpose |
| --- | --- | --- |
| 1. Describe the need | Native feature/scenario/criterion, a use case and its Customer actor | Use-case view connects participation and the selected scenario path; an architecture role can be an explicit actor correspondence |
| 2. Establish the design | ArchiMate service/component plus an existing BPMN process | The process refines the architecture behavior; a swimlane view displays the same process by pool/lane responsibility |
| 3. Define the contract | A reusable `OrderRequest` data type with stable field objects | Schema tree and dictionary show the same fields; native interface/entity specifications link to the contract type deliberately |
| 4. Specify software structure | An order-service classifier, its `placeOrder` operation and parameter | The parameter references `OrderRequest`; the class view and member table select the same operation/parameter sources |
| 5. Specify interaction | A sequence interaction with checkout and payment lifeline roles and an authored message | The message names the operation/contract and payload type, with explicit send/receive events; work can target its canonical relationship pointer |
| 6. Specify persistence | An ER entity, attributes, key and optional physical foreign-key mapping | Attribute types reuse compatible data types; class-to-ER persistence mappings stay explicit and may describe transformations |
| 7. Plan delivery | One canonical work item with implementation intent, estimate contributions and a schedule | Follow related work/design into implementation, Estimation and Planning; keep the design/scenario baseline and scope visible |
| 8. Review in one view | The work item plus BPMN and sequence view-reference frames | The frames embed read-only source diagrams; Ctrl+click/right-click opens each source for editing |
| 9. Verify | Criteria, test specifications and actual observations against the selected revision | Coverage matrix distinguishes planned coverage from observed results and stale evidence |
| 10. Export the review | A frozen selection of those views and cross-system trace links | A bundle can contain use-case, swimlane, sequence, class, ER and Gantt sections plus a traceability flowchart and manifest |

Only genuine shared definitions retain the same canonical identity. The use case, scenario, BPMN process, sequence interaction, class and ER entity remain distinct meanings connected by reviewed relationships. A shared type can be reused directly; a conversion between a money value object and physical decimal/currency columns needs a mapping rather than a false equality.

When a BPMN activity moves to another pool, its owner-backed membership updates every semantic read while each view retains its own layout. When an operation or payload contract changes, the impact query follows declared references to messages, work and verification. A live embedded view can show that change immediately, while pinned work scope and evidence report revision drift instead of silently adopting a different commitment.

## Suggested delivery order

| Increment | Deliverable | Why this order |
| --- | --- | --- |
| 1. Export foundation | Shared frozen read model, symbol/escaping policy, manifest, flowchart fallback, local preview and scope selector | Gives every existing source a useful export path before all specialized emitters exist |
| 2. Pool/group and swimlane foundation | Source-backed member projection, shared group UX, BPMN swimlane adapter and explicit contextual membership | Directly supports the user's group/pool requirement and provides reusable lane mechanics |
| 3. Shared type structure | Data-type vocabulary, member identity/compartment rendering, type dictionary and usage queries | Provides reusable contracts for class, ER and message payloads |
| 4. Class and ER | Validated vocabularies, diagram/dictionary/key views, mapping recipes and native Mermaid emitters | Reuses the type/member foundation without conflating class and storage semantics |
| 5. Use-case integration | Actor/system/use-case views and native-scenario/criterion/BPMN links; native beta export behind capability profile | Connects requirements and design with a relatively small semantic surface |
| 6. Sequence | Interaction/event-order model, sequence editor/ledger, fragment validation and sequence export | Requires the most specialized editing and source-order behavior |
| 7. Broader specialized export | Gantt, estimation, boards, matrices, multi-view bundles, advanced beta/native targets | Adds domain-specific fidelity guarantees to the universal fallback |

Use case can be delivered alongside the type work if the immediate priority is requirements-to-process planning. Sequence should not be rushed as ordinary arrows whose meaning depends on saved pixel positions. The user-facing pool/reference improvements can proceed while these larger vocabularies are designed.

### Implementation touchpoints

Proposed new subsystem modules belong under `src/subsystems/{use-case,data-type,sequence,class,er}` with vocabulary, validation and reference adapters. Presentation packs belong alongside the existing packs; view types, appearance and specialized interactions remain presentation-owned. Extend profile registration/composition, source owner routing, semantic catalog/projection, reference indexing, workflow intent target resolution and public schemas together.

If pilot custom vocabularies with these names already have sources in the generic object store, introducing a dedicated owner needs a reviewed location migration that preserves canonical IDs, source content and references. Detect conflicting duplicate sources rather than resolving them by scan order. Keep profile versions explicit and provide a read-only compatible fallback for an unavailable renderer; an older writer must not discard new member/order semantics it cannot interpret.

A shared export service can live under `src/diagrams/export` (proposed), with pure snapshot-to-intermediate-model and emitter stages. Browser download, preview and MCP export call the same compiler. Add a dedicated render adapter registry rather than branching separately in every toolbar, schema, embed and export path. Keep application semantics out of the generic `src/lib` layer.

## Validation and decisions to carry into implementation

The implementation needs behavioral fixtures that protect meaning: exact endpoint and owner constraints; recursive type/alias handling; class member identity; ordered composite keys; sequence alternatives/concurrency and same-subject lifelines; pool reassignment with boundary events and conflicting flows; repeated occurrences in one-lane Mermaid output; embedded mixed grammars/cycles; Unicode and delimiter escaping; pending edits; unknown query coverage; and native versus fallback output under a pinned runtime.

Parser success alone is insufficient. Verify the exported semantic inventory against its manifest, render representative fixtures with the selected target, and check that diagnostics identify every unsupported feature. Do not expand tests merely to mirror each serializer line; concentrate on loss, identity, order, scope and boundary cases.

Recommended defaults are recorded above. The remaining product choices can be reviewed from this concrete design: normalized members versus a structured-property extension, primary-lane versus occurrence-alias export, which host capability profiles to certify, and the delivery priority of use-case versus type/class/ER work. None requires changing the current source model merely to approve the proposal.
