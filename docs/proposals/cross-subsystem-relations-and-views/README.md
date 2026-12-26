# Cross-subsystem relations and reusable views

Status: proposal, with the user-supplied embedding, grouping, BPMN-pool, navigation, Mermaid-export and modeling-expansion requirements retained explicitly. Date: 2026-12-01. Baseline: [`c376b90064efc0c0d5f8986eab89380c0badf4b4`](https://github.com/zhuj/opencode-dot-local/commit/c376b90064efc0c0d5f8986eab89380c0badf4b4), the merge of PR #20, **semantic workspace**. Proposal branch: `proposal/cross-subsystem-relations-and-views`.

## Reading the proposal

| Document | Review focus |
| --- | --- |
| This document | Current subsystem/node inventory, cross-subsystem relations, reusable context, groups/pools, embedded references, queries and specialized views |
| [Mermaid and modeling expansion](mermaid-and-modeling-expansion.md) | Export-anything contract; proposed use-case, data-type, sequence, class and ER subsystems; reusable swimlanes; backend architecture and delivery options |
| [UX specialist proposal](ux-modeling-expansion.md) | Shared navigation/editing/export flows, domain-specific interactions, keyboard behavior and end-to-end cases |
| [Visual and interaction design](design-modeling-expansion.md) | Consistent element/compartment/edge/lane appearance and interaction across existing and proposed representations |
| [Mermaid export catalog](mermaid-export-catalog.json) | 43 proposed export cases across nine target syntax families, including all 17 proposed non-graph renderers |
| [Proposed modeling types](proposed-modeling-types.md) and [catalog](proposed-modeling-types.json) | Exact proposed node/edge families, validation, source ownership and relation candidates for the five additional subsystems |

These are design artifacts and reproducible analysis, not runtime implementations. The current-source inventories and the future-modeling inventories are kept separate so proposed types are never presented as already supported.

## Recommendation

Build **typed cross-subsystem relationships and purpose-specific views on the existing canonical sources**. Switching from architecture to planning should retain the selected architecture object as context, find its implementation work, and present that work in its appropriate renderer. The work item, estimate, schedule, architecture object, relationship and saved view retain their existing identities and source owners.

The principal missing capability is meaning that can be followed reliably across owners. Generic links already connect the objects. The next step is to describe which links mean implementation, verification, estimation scope, delivery contribution, correspondence or design context, and to make those meanings available to queries, navigation and guarded workflows.

The recommended first user journey is:

1. Select an architecture component, process or integration relationship.
2. Open **Implementation work** to find existing work with that intent; explicitly create or associate work when needed.
3. Open **Estimate** over the same work/scope and its existing sizing objects.
4. Open **Schedule** over the associated canonical queued tasks.
5. Open **Verification** over the requirements, criteria and recorded evidence.
6. Return to the same design object, keeping the chosen project, architecture baseline and focus.

The additional requirements are retained explicitly:

- **An expanded view-reference node embeds its target diagram read-only.** For example, an execution task can link to a BPMN process view defined elsewhere and show that process inside the same parent view. The enclosing reference can move and resize; editing the embedded process happens in its source view.
- **A linked node overlapping a group renders above the group shape.** This is a painting and hit-testing rule. Overlap does not create membership, move source ownership or change a calculation.
- **Ctrl+click on a view reference opens its target view.** The right-click context dialog contains **Open referenced view**. Both routes apply to collapsed and embedded references and use the same target resolution/navigation action.
- **BPMN pools behave as groups in both UX and membership relations.** Nodes inside a pool can expose a **node → pool** membership relation, and pools share the group's add/remove/move/select-member controls, foreground rendering and container movement. BPMN membership reads and writes use the existing participant/process/lane fields and validation; deliberately grouped foreign context uses a distinct context relation.
- **Export any supported source selection as Mermaid.** Prefer a compatible native syntax and provide a labeled graph/card fallback, source mapping, scope and fidelity diagnostics. Native use-case and swimlane syntax are now documented as beta and need a tested target capability profile.
- **Add use-case, data-type, sequence, class and ER modeling families.** Reuse shared type/member identity and existing native sources through explicit mappings. Add specialized representations such as sequence timelines, class/ER compartments and source-backed swimlanes without duplicating source ownership.

### Options

| Option | What changes | Strength | Main limitation | Recommendation |
| --- | --- | --- | --- | --- |
| A. Conventions on existing generic links | Agree a few `universal:custom` verbs, add focused queries and navigation | Small first increment; uses present storage and APIs | Verbs remain weakly constrained; native workflows do not automatically consume them | Useful bridge while implementing B |
| B. Typed bridges and reusable purpose views | Add versioned endpoint policies; extend existing intent contracts; add mixed views, reference bindings and renderer adapters | Preserves ownership while making cross-domain questions dependable | Requires explicit adapters and compatibility rules | **Recommended** |
| C. A global metamodel and reasoning platform | Recast every subsystem under an ontology and global inference/query layer | Potentially useful for broad external federation | Much larger migration; risks changing lifecycle, identity and language semantics | Consider later as an optional analytics/export surface |

Option B does not require a second authoritative graph database. Native fields and domain edge sources remain authoritative; normalized statements, backlinks, coverage and renderer rows are derived.

## What the merged repository already provides

| Capability | Observed baseline | Consequence for this proposal |
| --- | --- | --- |
| Canonical sources and view occurrences | Native records and domain nodes/edges are distinct from their occurrences in saved views | Reuse the same source identity across views |
| Cross-system relationships | `universal:relates`, `depends-on`, `custom`, `annotates` and `is-the-same` are composed across node types | Introduce typed meanings without claiming cross-linking itself is new |
| Task-to-architecture link | The unified-object guide already shows `work_item → custom("implements") → node:archimate4:applicationComponent` | This is informational today; native intent coverage needs an explicit extension |
| Native work intent | `intentRefs` supports `implements`, `investigates`, `verifies`, `constrains`, with a role-specific whitelist of 13 native target types | Qualified domain nodes, edges and view bindings need deliberate support |
| Special context in typed views | Composition adds annotations, view references, relation pointers and universal relations to typed presets | Strict domain views can show context without admitting every foreign ordinary node |
| Saved typed views and references | A reference resolves `{modelId, viewId}`; the canonical pointer target is immutable | Add a binding contract to the use of the reference; preserve pointer identity |
| Reference navigation | The context dialog already includes **Open referenced view** for a resolved reference address | Preserve that action and add Ctrl+click as an equivalent route, including expanded frames |
| BPMN membership | Eligible nodes carry process/participant/lane fields; the BPMN model context resolves direct and inherited pool scope | Add a shared group/member UI and a source-backed node-to-pool relation projection; current flat graph geometry does not reparent members |
| Relations as objects | `universal:relation` is a derived pointer to an existing edge, including a native named-slot edge | Work, decisions and evidence can concern an integration relationship directly |
| Existing specialized renderers | Renderer kinds are `graph`, `estimation`, `planning` | Additional representations require renderer/schema support, not only a query |
| Estimation | Explicit O/M/P story-point estimates roll up along `parent-of`; missing input stays unknown | Reuse contributions and keep context links out of arithmetic |
| Gantt | Scope/phase/milestone/sync-point nodes surround canonical queued work items | Reuse tasks and schedules rather than creating architecture-specific task copies |
| Query-based view membership | Existing prefill, selection generation and reviewed dynamic refresh preserve occurrences and geometry | Extend the existing recipes and provenance model |
| Semantic workspace | Typed statements, source provenance, review state, bounded reads, JSON-LD/SHACL export | Extend this projection and its catalog; do not make exported assertions another source owner |
| Isolated PM/PG files | Typed references resolve through their own readers | Provide navigation/backlinks without mirroring files into native objects |

Source anchors: [unified objects](../../unified-objects.md), [semantic workspace](../../semantic-workspace.md), [domain objects](../../domain-objects.md), [workflow intent contract](../../../src/subsystems/workflows/contracts.ts), [composition](../../../src/diagrams/composition.ts), [view references](../../../src/diagrams/view-references.ts), [planning](../../planning/README.md), [estimation](../../estimation-diagrams/README.md).

### Important implementation distinctions

`semantic_validate` currently checks bounded completeness, canonical references and endpoint resolution. It does not establish formal language conformance or validate every domain/range, topology and lifecycle condition. The semantic catalog also omits exact `connections` restrictions from some vocabulary descriptors. Consequently, a legal-pair analysis must inspect the owning descriptor and validator, rather than take the Cartesian product of the catalog's domain and range sets.

The current equivalence implementation includes stored `is-the-same` edges without filtering their assertion review state. A candidate mapping marked `proposed` is therefore already an equivalence assertion for that algorithm. Use a distinct correspondence predicate for candidate mappings. Any future review-state activation policy is a separately reviewed behavior change.

Sources: [semantic catalog](../../../src/subsystems/semantics/catalog.ts), [semantic service](../../../src/app/semantic-service.ts), [equivalence implementation](../../../src/diagrams/object-merge/equivalence.ts), [equivalence and merge](../../object-equivalence-and-merge.md).

## Inventory and scope of each-to-each analysis

The analysis distinguishes **source owners**, **notation vocabularies**, **presentation objects** and **infrastructure**. A directory is not automatically a new family of business objects.

| Subsystem | Role | What can be reused or related |
| --- | --- | --- |
| `structree` | Native requirements/design/verification records; common source access | Project, goal, PRR, feature, scenario, criterion, ADR, contract, interface, entity, experiment/run and test specifications |
| `tasks` | Queue and execution workflow over `work_item` | The existing work item plus its task extension and queue membership |
| `progress` | Native work lifecycle and separate file-progress adapter | Structured work and PG files retain different identities and owners |
| `archimate` | Versioned architecture vocabulary and source owner | Architecture elements and relationships, including junctions and grouping |
| `safe` | Native planning records plus a richer modeled vocabulary | Native teams/PIs/assignments/outcomes and modeled SAFe concepts stay distinguishable |
| `bpmn` | Process modeling vocabulary | Processes, activities, events, gateways, pools, lanes, groups, data and process links |
| `dfd` | Data-flow vocabulary | Processes, external entities, data stores and flows |
| `wbs` | Scope decomposition vocabulary | Project, phase, deliverable, control account, work package and planning package |
| `estimation` | Sizing hierarchy and calculations | Root, section, estimation item, role, category, estimate and note |
| `planning` | Calendar plan around canonical queued tasks | Scopes, phases, milestones, synchronization points and schedule/dependency links |
| `mindmap` | Exploratory topic hierarchy | Topics linked to accepted requirements, design or scope |
| `dependencies` | Lightweight modeled dependency notation | Task and milestone concepts; these are not automatically execution records |
| `memory` | Structured memory and separate PM file adapter | Retained assertions, decisions/context and source references |
| `knowledge-graph` | Adapter over existing native knowledge owners | Read/write the owner's relations; do not invent another business-node population |
| `semantics` | Read projection, catalog and export | Normalize statements and explain sources; it owns no replacement domain graph |
| `workflows` | Discovery, plans, verification and mutation orchestration | Connect owner-controlled operations and evidence |
| `domain-objects` | Domain schema, storage and patch infrastructure | Resolve and route to the canonical owner |
| `base` | Shared notation/property contracts and universal vocabulary | Shared concepts, annotations and general relationships; contracts support all packs |

The diagram/presentation and application-composition layers sit outside `src/subsystems`. Saved views, occurrences, view-reference pointers and relation pointers require additional endpoint rules. PM/PG references are analyzed separately from graph-node types because resolving a file URI does not materialize a graph node.

The companion inventories and pair matrices make the coverage explicit. They distinguish implemented endpoint rules, proposed semantic candidates and generic contextual-only links. The matrix is a **type-level policy analysis**, not evidence that any particular pair of instances is related and not a substitute for instance/topology validation. Compatibility vocabularies are inventoried separately so their aliases do not inflate the canonical population.

### Coverage and companion files

| Deliverable | Coverage |
| --- | --- |
| [Subsystem pair matrix](subsystem-pairs.csv) and [interpretation](subsystem-pairs.md) | All 18 × 18 = **324 directed subsystem pairs**, including service/infrastructure pairs |
| [Node inventory](node-types.json) | **250 current types**: 219 authored vocabulary nodes, two special pointers and 29 distinct native records |
| [Node pair matrix](node-pairs.csv.gz) and [interpretation](node-pairs.md) | All 250 × 250 = **62,500 directed type pairs**, including the type diagonal; compressed CSV |
| [Bridge rule catalog](pair-rules.json) | **41 conditional proposal rules**, separate from current endpoint rules and native owner references; includes owner-backed membership, explicit collections and contextual pool membership |
| [Vocabulary inventory](vocabulary-inventory.json) | Exact current descriptor data, native relations, owner-reference contracts, all declared BPMN property-reference pairs, compatibility profiles and provenance |
| [View catalog](view-catalog.json) | **30 proposed presets**, **17 non-graph renderer proposals**, eight filter families and the **22 existing prefill recipes** |
| [Reproduction script](generate-node-analysis.mjs) | Dependency-free Node extraction, pair generation and consistency checks |

The compatibility inventory includes 117 historical SAFe type spellings and seven modeled Structree v1 types, for **124 compatibility node spellings**. Historical dot-local native aliases point to the existing native population and add no new canonical objects. PM and PG file-reference families remain separate from the graph-node denominator. Version and source kind matter: a historical modeled Structree feature is not identified with a native feature just because part of its graph type spelling is similar.

BPMN's 5 edge types are supplemented by 51 declared reference fields on 16 node types, yielding 68 source-field-target triples across 66 type pairs. Message Flow's payload reference is recorded separately as a relationship-backed reference. These source properties are distinguished from the proposed normalized node-to-pool membership projection.

### Coverage of the five proposed subsystems

The separate expansion has **28 proposed node types** and **46 proposed edge kinds** across `use-case`, `data-type`, `sequence`, `class` and `er`. Its [subsystem matrix](expansion-subsystem-pairs.csv) contains **205 additional directed cells**: 180 new-to-existing/existing-to-new and 25 new-to-new. Its [node matrix](expansion-node-pairs.csv.gz) contains **14,784 additional directed type pairs**: 7,000 in each new/existing direction and 784 new-to-new.

Together, the current and proposed inventories cover the full **23 × 23 = 529 subsystem positions** and **278 × 278 = 77,284 type positions** for this hypothetical expanded model. Only the original 18 directories and 250 canonical type identities are current implementation facts. The expansion matrix uses proposed endpoint/bridge policies, with future generic composition explicitly conditional on registration and validation. [Reproduce the expansion analysis](generate-expansion-analysis.mjs).

Shared pointers stay shared. A new sequence message uses the existing relationship-pointer type, and the new typed views use the same view-reference identity with different binding expectations. Future semantics involving two existing pointer types, such as a sequence reply reference, are cataloged as an additional conditional rule without duplicating an already counted type-pair row.

## Identity and the relationship contract

### Four different actions

| Action | Appropriate behavior | Inappropriate shortcut |
| --- | --- | --- |
| Reuse an object | Place another occurrence or project another row/cell referencing the same canonical source | Copy a component or task when switching views |
| Connect distinct meanings | Author a typed bridge with endpoints, direction, conditions and provenance | Declare equal identity because labels match |
| Assert equivalence | Explicitly assert identity under the existing equivalence contract | Use equivalence to mean similarity, refinement or implementation |
| Consolidate sources | Use reviewed same-type merge and its rewiring/conflict preview | Merge an estimation item, a BPMN activity and an execution work item into one record |

ArchiMate capability and SAFe capability illustrate the problem: an organizational ability and a delivery-planning item can be related without being the same object. Likewise, a BPMN task describes behavior, `estimation:task` describes sizing/decomposition, and a queued `work_item` describes execution work.

### Preserve source authority

Prefer an existing native slot when it already owns the meaning. Extend the existing `work_item.intentRefs` target contract for design intent rather than keeping a native intent and an independent `implements` edge as competing truth. Its normalized statement can be visible in the graph and in semantic queries while edits route back to the work owner.

Use a domain edge for meaning internal to that notation. Use a typed bridge edge in the existing relation source family when neither endpoint has an appropriate canonical slot. Use assertions with qualifiers when the statement is conditional, disputed or evidence-dependent. An inverse label is presentation; store one directed relationship instead of maintaining two mutable copies.

Each bridge definition should declare:

- Stable qualified ID and version, plain-language sentence, source and target role.
- Exact allowed endpoint families and any explicit pair restrictions.
- Cardinality, self/parallel-edge policy, symmetry, traversal direction and cycle policy.
- The authoritative storage/writer route and normalized read projection.
- Required qualifiers, applicability scope, revision/baseline binding and provenance.
- Whether it is navigational, informational, intent, evidence, membership, scheduling or arithmetic.
- Validation and effect rules. Default effect is **informational**; lifecycle, schedule and estimates require their own owner operations.

These are proposed catalog capabilities. Current `SemanticPredicate` does not expose all of them. Preserve the existing schema-derived contracts and provide adapters instead of independently reimplementing their constraints.

### Reference kinds

| Target | Identity and handling |
| --- | --- |
| Native object | Canonical native type and ID; use its source owner |
| Modeled node | Qualified `node:<vocabulary>:<type>` and ID |
| Modeled edge | Qualified `edge:<vocabulary>:<type>` and ID |
| Native named relationship | Existing stable relation ID and derived relation pointer; owner slot remains authoritative |
| Saved view | `{modelId, viewId}` through the current view-reference mechanism |
| Typed view use | The saved-view address plus an expected view-type/capability and binding policy on the use/link |
| File memory or progress | Existing `dot-local://memory/<id>` or `dot-local://progress/<id>` reader; no implicit node copy |
| External evidence | Explicit source reference with revision/locator where available; not presumed equivalent to a local object |

Keep workspace/source scope explicit. A URI or type/ID from another workspace must be resolved through an explicit external-reference contract rather than interpreted as a local source. Preserve existing encoding and scope behavior; the proposed examples do not introduce a new `dot-local://view` URI scheme.

## Proposed relation families

Names below describe the recommended vocabulary. A name marked proposed is not an implemented new MCP operation. Existing native roles should remain native and gain compatible targets; cross-pack predicates can be qualified under a small integration vocabulary.

| Meaning and direction | Suitable endpoints | Ownership/effect | Priority |
| --- | --- | --- | --- |
| Work **implements** design | Work item → component, behavior, interface, data design, work package, deliverable or explicit design relationship | Extend native `intentRefs`; records intent, not completion | First |
| Work **investigates** subject | Work item → design object, requirement, risk, relationship or bounded view context | Extend existing intent role with a discriminated target/binding contract | First |
| Work **verifies** criterion/claim | Work item → requirement, criterion or explicit design assertion with a verification criterion | Extend native role; actual verification observations remain separate | First |
| Work **constrains** target | Work item/accepted decision → appropriate requirement/design subject | Keep existing role semantics; no automatic prohibition or workflow transition | First |
| Design **addresses requirement** | Architecture/process/data design → native PRR/criterion | Bridge; claimed coverage awaiting evidence | First |
| Work **changes** object | Work item → existing component/process/data object or edge | Bridge or an explicitly designed native intent role; distinguishes change from implementation | Next |
| Work **produces** deliverable | Work item/work package → deliverable/artifact | Bridge; evidence needed to claim it has been produced | Next |
| Design/process **refines** concept | Detailed process/data/design node → broader requirement/architecture/behavior node | Bridge; directional, no identity merging | First |
| Objects **correspond to** each other | Comparable concepts in different notations | Symmetric mapping, normally nontransitive; record mapping confidence/scope | First |
| Modeled object **represents** native record | Existing SAFe/dependency/WBS descriptive node → canonical native work/plan record | Explicit mapping; prefer direct native reuse for new views | Next |
| Delivery item **contributes to** outcome | Feature/capability/work → native or modeled objective/outcome | Preserve native SAFe assignment/objective slots when applicable | First |
| Work/package **enables** capability | Native work or delivery capability → architecture capability | Bridge; avoids equating delivery scope with organizational ability | Next |
| Sizing item **estimates** subject | Estimation item/root → explicit work, feature, deliverable or architecture-change scope | Bridge; only existing estimate nodes contribute SP | First |
| Sizing item **allocated to** dimension | Estimation item → work package/team/category or delivery scope | Optional allocation metadata; independent from canonical estimate ownership | Later |
| Planning scope **plans delivery of** scope | Planning scope/phase → feature, work package, release/change scope or accepted collection | Bridge; actual task schedules remain `planning:schedules` | First |
| Milestone/sync point **marks readiness of** subject | Planning node → deliverable, plateau, release or criterion | Bridge; native evidence-bound readiness decisions remain authoritative | Next |
| Design **governed by** decision | Design object, interface or relationship → applicable ADR | Bridge; include ADR status, applicability and baseline; the inverse wording can be displayed | First |
| Evidence **supports/refutes** claim | Test/experiment run/observation → a claim, criterion or relation assertion | Evidence-specific bridge with recorded outcome, provenance and revision | First |
| Object **documented by** view | Design/work/project → view reference | Navigation/context only; the view is not automatically the object's definition | First |
| Work **uses design view** | Work item → typed view reference/binding | Context at a live or pinned revision; no automatic task-scope fan-out | First |
| View **explains/compares** object or view | View reference → node/edge/another view | Read/navigation role; cycles are allowed semantically but bounded in embedding | Next |
| Node **member of** group/pool | Eligible node → semantic group or BPMN participant/pool | Common read/UX contract over the owner's membership relation or BPMN scope fields; explicit member operations route back to that owner | First |
| Object **context member of** frame/pool | Deliberately grouped task, annotation, view reference or other context → compatible group/pool | Proposed explicit non-execution membership; does not assign BPMN process scope, lifecycle or estimate contributions | First |
| Collection **includes** member | Proposed non-owning collection → node, edge or view | Explicit membership or declared query; no lifecycle/cost/schedule inheritance | Next |
| Note **annotates** subject | Shared annotation → node, relationship pointer or view reference | Existing `universal:annotates` | Existing |
| Object **depends on** prerequisite | Explicitly compatible object pair | Use native/domain dependency if operational; generic dependency stays contextual | Existing/extend |

Do not treat `implements`, `addresses requirement` or `supports` as automatically transitive. A work item implementing a component that addresses a requirement gives a candidate trace path; it does not prove that the work implements every requirement of that component.

## Cross-subsystem pair recommendations

The exhaustive subsystem-pair file includes both directions and the self cases. The following table explains the most useful nontrivial combinations and the semantic choices behind them.

| Pair | Recommended links and views | Boundary |
| --- | --- | --- |
| Structree ↔ ArchiMate | PRR/goal/feature → design trace; ADR → design/edge; architecture → contract/interface/entity; architecture coverage matrix | An ArchiMate relationship remains governed by its own versioned endpoint rules |
| Work ↔ ArchiMate | Work implements/changes/investigates design; work verifies a linked criterion; component delivery board | Native intent target extension is needed for typed workflow integration |
| Work ↔ BPMN | Work changes or automates a modeled activity/process; work uses a process view; inline read-only BPMN context | Process-definition tasks are not execution tasks or process instances |
| Work ↔ DFD | Work implements or changes a process/store/flow; flow/interface verification | Data-flow arrows are not schedule dependencies |
| Work ↔ WBS | Work fulfills a work package/deliverable; WBS-to-work coverage | WBS hierarchy does not establish queue ownership |
| Work ↔ SAFe | Reuse native feature/work references in assignment; team/PI/outcome board | Modeled SAFe story/feature and native records remain distinguishable |
| Work ↔ Estimation | Sizing item sizes canonical work or scope; missing/duplicate sizing report | Estimation item is not promoted into a work item merely by linking |
| Work ↔ Planning | Existing queued-task projection and shared schedule; design-context links in Gantt inspector | Nonqueued/partial work stays outside schedulable rows |
| Work ↔ Mindmap | Topic proposes/refines work intent; convert a selected idea through explicit creation | Topic tree does not become an execution hierarchy automatically |
| Work ↔ Dependencies | Explicit correspondence to an existing modeled task/milestone; implementation impact table | Generic dependency does not block or schedule canonical work |
| Work ↔ Memory | Owner-preserving context/evidence links and retained claims | Memory activation and task completion remain independent |
| ArchiMate ↔ SAFe | Delivery capability enables architecture capability; runway work addresses design constraints; architecture-to-PI roadmap | Capability, role, team and outcome homonyms require semantic review |
| ArchiMate ↔ BPMN | BPMN process/activity refines architecture behavior; participant corresponds to actor/role; design/process portal | Control-flow semantics stay in BPMN; architecture serving stays in ArchiMate |
| ArchiMate ↔ DFD | DFD process refines behavior/component concerns; store corresponds to data/artifact design; flow documented by interface/contract | A data store is not automatically the same object as a data object or runtime node |
| ArchiMate ↔ WBS | Work package implements change; deliverable realizes a target result; scope-to-design matrix | Reuse exact concepts only after checking abstraction and scope |
| ArchiMate ↔ Estimation | Estimate a bounded change to a component/service/work package; architecture effort heatmap | Size the change scope, not the mere existence of a component |
| ArchiMate ↔ Planning | Plateau/deliverable readiness, change roadmaps, linked-work Gantt | Architecture target dates do not reschedule tasks implicitly |
| ArchiMate ↔ Mindmap | Topic elaborates/records rationale for architecture concept; design ideation map | Idea/decision/accepted design states stay explicit |
| ArchiMate ↔ Dependencies | Canonical architecture dependency path plus coarse task/milestone mapping | Do not flatten Serving, Access, Flow and Triggering into one executable dependency |
| ArchiMate ↔ Memory | Decisions, observations and assumptions about objects/edges; evidence ledger | Accepted memory assertion does not make the target architecture deployed |
| SAFe ↔ BPMN | Operational value stream ↔ process; capability/feature changes activity; process responsibility context | A SAFe event and BPMN event have different semantics |
| SAFe ↔ DFD | Feature/capability scope affects data flow; data ownership and quality evidence | Team planning relationships do not create data access authority |
| SAFe ↔ WBS | Feature/capability delivery scope mapped to work packages and deliverables | Preserve independent backlog and scope decompositions |
| SAFe ↔ Estimation | Estimate assigned work; team/PI/category pivots | SP are not interchangeable across teams without an explicit comparison policy |
| SAFe ↔ Planning | PI/iteration windows, milestones and sync points over native assigned tasks | Read native cadence and schedule separately; surface conflicts |
| SAFe ↔ Mindmap | Strategy/portfolio exploration linked to accepted initiatives | A topic does not create a portfolio commitment |
| SAFe ↔ Dependencies | Cross-team handoffs and recorded prerequisites | Native task blockers and informational team coordination are distinct |
| SAFe ↔ Memory | Outcome observations, retrospective evidence, risk/decision context | Preserve dated measurements and their native owner |
| BPMN ↔ DFD | Activity/process ↔ data transformation; BPMN data object ↔ data design; interface/flow correspondence | Sequence flow, message flow and data flow are different relation types |
| BPMN ↔ WBS | Work package changes a process/activity; process modernization scope | Workflow decomposition is not project-scope decomposition |
| BPMN ↔ Estimation | Estimate implementation/change of selected process scope | Runtime event frequency is not development effort |
| BPMN ↔ Planning | Process-change task schedule with embedded process context | Do not schedule process-definition activities as project tasks by default |
| BPMN ↔ Mindmap | Topic elaborates activity/rule/exception; process-discovery case | Branch adjacency is not BPMN sequence flow |
| BPMN ↔ Dependencies | Artifact prerequisites and process support context | BPMN gateways/loops retain BPMN rules |
| BPMN ↔ Memory | Rule rationale, exception evidence, process-review notes | Notes do not change executable process semantics |
| DFD ↔ WBS | Work package changes a flow/store; data-integration deliverables | Preserve scope decomposition separately from data topology |
| DFD ↔ Estimation | Size pipeline/store/interface changes | Throughput/volume are separate units from SP |
| DFD ↔ Planning | Data migration tasks, cutover milestones and acceptance sync points | Flow direction does not determine predecessor direction |
| DFD ↔ Mindmap | Topic captures data-domain discovery and questions | Topic membership is exploratory context |
| DFD ↔ Dependencies | Implementation artifacts support flows/stores | Dependency edges do not invent a valid DFD flow |
| DFD ↔ Memory | Data contracts, quality observations, decisions and lineage evidence | Link to exact flow/claim where evidence concerns an edge |
| WBS ↔ Estimation | Sizing items map to work packages; coverage and rollup comparison | Count each estimate contribution once; distinguish hours, currency and SP |
| WBS ↔ Planning | Work-package delivery to task scopes/phases/milestones | Summary dates derive from the chosen schedule, not the WBS parent link alone |
| WBS ↔ Mindmap | Refine discovery topics into explicit scope | Retain idea-to-scope provenance instead of moving a topic into a new type |
| WBS ↔ Dependencies | Work-package prerequisites and artifact deliverables | Decomposition and precedence remain separate |
| WBS ↔ Memory | Scope assumptions, exclusions and completion evidence | A narrative claim does not complete a work package |
| Estimation ↔ Planning | Estimate-to-scheduled-work coverage; scenario comparisons | Never infer dates or duration directly from SP |
| Estimation ↔ Mindmap | Topic-to-sizing-scope refinement and assumptions | Exploratory tree parents do not contribute estimate rollup |
| Estimation ↔ Dependencies | Dependencies explain uncertainty and scope boundaries | Context links do not add another numeric contribution |
| Estimation ↔ Memory | Estimate basis, range assumptions, revision evidence | Preserve estimate revision and comparison basis |
| Planning ↔ Mindmap | Idea-to-planned-outcome context and planning questions | Do not schedule ideas without canonical work |
| Planning ↔ Dependencies | Reviewed proposals to map a relevant prerequisite to an FS/SS/FF/SF constraint | Mapping is an explicit planner operation, never an automatic cast |
| Planning ↔ Memory | Readiness evidence, calendar assumptions and planning decisions | Store evidence in the existing owner and reference it |
| Mindmap ↔ Dependencies | Topic-associated artifacts and prerequisites | Topic parentage remains a forest; cross-links are contextual |
| Mindmap ↔ Memory | Idea provenance and retrieved notes | Retrieved similarity is a suggestion, not a stored fact |
| Dependencies ↔ Memory | Rationale and evidence for prerequisites | Preserve the distinction between asserted and observed dependencies |

For `base`, `domain-objects`, `semantics`, `knowledge-graph` and `workflows`, most cross-subsystem pairs describe **adapter, validation or orchestration responsibilities**, not new domain edges. For example, `semantics ↔ planning` means projecting canonical schedule statements with provenance, not creating a semantic-system node linked to each task. `tasks ↔ progress` is largely shared `work_item` ownership and workflow integration; it must not create two copies of the work.

## Node-family rules and special endpoints

The generated node matrix applies exact current vocabulary endpoint rules and curated proposal rules to every directed pair of inventoried current node types. A broad allowed technical connection remains weaker than a recommended business relation. For uncurated pairs, allow only deliberately authored contextual association; do not infer a relation from type compatibility alone.

### Family-level interpretation

| Family | Recommended cross-system use | Restriction |
| --- | --- | --- |
| Requirements, goals, principles, constraints and outcomes | Trace intent, design response, decision applicability and measurable outcomes | Approval, implementation and observed achievement are separate |
| Actors, roles, teams and organizations | Responsibility, participation and delivery ownership | An architecture role is not automatically an assignee or team |
| Processes, functions, activities and services | Refinement, implementation/change intent and behavior-to-interface trace | Respect BPMN versus ArchiMate behavior semantics |
| Components, nodes, software, devices and facilities | Implementation/deployment work, owners, operational evidence | Model existence does not prove installation or operation |
| Data objects, stores, materials and artifacts | Data/implementation correspondence, flow subjects and delivery artifacts | Information, physical carrier and deployment artifact can differ |
| Work packages, features, capabilities, stories and tasks | Scope-to-execution trace and planned delivery | Similar names do not establish equal abstraction or identity |
| Estimates, roles and categories | Sizing contribution and breakdown dimensions | Category/role membership is not queue/assignment membership |
| Milestones, phases, intervals and synchronization points | Schedule, readiness and cadence context | Time windows and evidence-bound acceptance have different owners |
| Tests, experiments, runs and observations | Verification specifications and dated evidence | A test specification is not a successful execution |
| Junctions and gateways | Their notation's local topology; annotations and design context | Never use them as generic group, work package or cross-domain dependency hubs |

### Groups and collections

Keep five concepts separate:

| Concept | Meaning | Reuse policy |
| --- | --- | --- |
| Domain container | ArchiMate grouping, BPMN group/pool/lane, WBS parent or planning scope with its own rules | Preserve its existing type and membership semantics |
| Non-owning collection, proposed | Reusable cross-system scope containing explicitly selected objects/relations/views | Reference members; no lifecycle, source or arithmetic ownership |
| Query collection, proposed | A saved selector plus declared scope and result/review policy | Membership is derived; pin a reviewed result when a commitment needs stability |
| Visual group/frame | Presentation region and stacking behavior | Geometry is local to the view; movement/overlap does not author a semantic relation |
| View hierarchy | `parentViewId` and subview navigation | A parent view is not a semantic parent of all objects in its children |

Initially, reuse existing domain groups and explicit cross-links. A new shared collection is valuable when the same mixed set must drive several views, a baseline or a planning action. Give it a distinct type and explicit member references; do not overload `universal:concept` with hidden membership semantics. Static and query-based membership can share an interface while keeping authored and computed membership distinguishable.

A relationship to a group targets the group itself. Expanding it to members requires an explicit query step with a named membership predicate, a depth bound and a snapshot/review policy. This is especially important when a task uses a view or group as its design context.

Expose a common **member → group/pool** interaction and read interface, with an inverse **contains** label computed from that same fact. Retain the concrete meaning and writer underneath: a BPMN participant assignment, ArchiMate grouping relationship, explicit non-owning collection member, and presentation-context membership are different contracts. A generic `relates` link can trigger the requested foreground painting rule without becoming membership. The common interface lets the UI offer consistent controls while queries can filter by membership kind and provenance.

### Relation pointers and annotations

Use the existing relationship pointer when a task implements an integration, an ADR constrains a flow, or evidence concerns an architecture arrow. The pointer retains the backing relationship ID and routes editing to that edge/slot. Annotate the relationship itself when conditions apply to the link, rather than attaching the note to one endpoint and losing scope.

The pointer is not a second independently creatable relationship. Exclude relation-pointer nodes from merge operations that would turn them into domain objects. Keep reference/deletion checks and occurrence-only removal behavior intact.

### Typed view references

The reference pointer keeps its current immutable target address. Place expectations on the **binding that uses it**, because two consumers may use the same view for different purposes.

Proposed binding fields include role, expected qualified `viewTypeId` or declared capability, binding mode, optional reviewed target revision, selected member references and the membership fingerprint used by a reviewed action. These fields require a schema extension; they are not currently valid extra keys in the strict view-reference `properties` object.

| Binding | Use | Change behavior |
| --- | --- | --- |
| Live context | Navigation, discussion, embedded current design | Reflect target changes; show revision/freshness; do not change task scope |
| Pinned design baseline | Work planned against an accepted design | Retain a baseline/snapshot reference; report differences from live design |
| Query contract | A repeatable view question with typed parameters | Version the recipe and scope; preview changed membership before committing scope |
| Selected scope | Work explicitly concerns a subset of a diagram | Store the selected canonical targets and reviewed membership; view remains supporting context |

Resolution reports missing target, unavailable source, incompatible target type, stale baseline or incomplete preview separately. A type mismatch should retain the reference and explain the mismatch; silent retargeting or copying would lose the user's intent.

View-to-view links may cycle for navigation. Embedded rendering must bound recursion and show a cycle reference instead of recursively expanding it forever.

## Required presentation: embedded referenced diagrams

### User-facing behavior

A view-reference occurrence has **Card** and **Embedded diagram** presentation modes. Expanding it shows the separately saved target diagram inside a frame. The parent view can contain a task, a connector to that frame, and the BPMN process diagram within it.

The frame shows the target name, type, **Read-only** indicator, live/baseline state and freshness. It offers **Open referenced view**, **Fit contents**, **Collapse**, and a refresh action when needed. Moving, resizing, folding or panning the frame changes its presentation in the parent view only. Several occurrences of the same view reference may have different sizes and modes.

The embedded view retains its original objects, occurrences and routes. Its preview is not a copy of the target model and does not add its internal objects to the parent view's editable object population.

### Per-occurrence configuration

Add an optional, versioned presentation hint to `nodeHints[occurrenceId]`, validated only for a view-reference occurrence. Keep the current strict `{modelId,viewId}` pointer properties unchanged. This illustrative schema is proposed:

```ts
embeddedView?: {
  version: 1;
  mode: "card" | "embedded";
  fit: "contain" | "viewport";
  binding: "live" | "snapshot";
  snapshotRef?: string;
  viewport?: { x: number; y: number; zoom: number };
  notation?: "inherit" | "subsystem";
};
```

Pinned content references an existing registered snapshot/baseline. It does not embed an independent mutable model body in the hint. A task's accepted design baseline belongs to its semantic context binding; an occurrence's preview choice belongs to the view. If the two differ, the UI should label both rather than letting a display change silently alter the work commitment.

The current target view does not have a persisted global Subsystem/Structree display-mode preference. Inherit the active display convention or use an explicit occurrence override; do not claim to restore a nonexistent saved target preference.

### Read-only interaction boundary

| Interaction | Result |
| --- | --- |
| Click frame or inner drawing | Select the outer view-reference occurrence |
| Ctrl+click the collapsed reference or embedded frame/body | Open the referenced view using the same action as the context dialog |
| Right-click the reference/frame | Show the context dialog, including **Open referenced view** |
| Drag/resize frame | Change outer occurrence geometry only |
| Fit or inner pan/zoom | Change only the preview transform/crop |
| Edit/drag/delete an inner shape | Unavailable in the embedded presentation |
| Draw a connector from task to frame | Create/edit a relation to the view-reference object |
| Open referenced view | Navigate to the existing full target view for normal editing |
| Delete outer occurrence | Remove that occurrence; target view and inner sources survive |
| Copy/paste outer occurrence | Preserve the same pointer identity and its occurrence presentation |
| Inspect contents, optional later | Read-only canonical-object inspection through a separately scoped preview interaction mode |

Do not instantiate an editable nested GLSP model for the first implementation. Embedded primitives should not carry outer `[data-node-id]` or `[data-edge-id]` edit selectors. Pointer handling, keyboard routing, operation preparation and model lookup all need to respect this boundary; CSS alone is insufficient. Inner primitives can use namespaced preview metadata for a future read-only inspector.

The merged implementation already adds `open-reference` / **Open referenced view** to the context dialog in `client/editor-ui.ts`. Ctrl+click should invoke that same command after resolving the outer reference, rather than implement a second target-opening path. It is navigation within the workspace, not a command to create a browser tab or duplicate the view. Preserve the current return/history behavior and pending-geometry handling.

Activate on a completed primary-button Ctrl+click, not during a drag, resize, edge draft or text edit. The gesture should take precedence over normal reference selection/movement only for a view reference. Other object gestures remain governed by their own existing interaction contract. Inside an embed, route the gesture to the enclosing reference rather than a preview-only inner ID. A missing/unavailable target reports the resolution problem and retains the parent location. Right-click must remain the context-dialog gesture. The menu may display **Ctrl+click** as the action's shortcut hint.

### Three distinct connection meanings

| User intent | Semantic endpoint | Initial visual behavior |
| --- | --- | --- |
| Work uses/reviews the process diagram | View reference with a declared design-context role | Connector attaches to the outer frame |
| Work implements the modeled process | Exact canonical BPMN process node | A typed relation to that node, with a normal outer occurrence or linked detail |
| Work changes one internal activity or flow | Exact canonical node/relationship | Explicit object selection; preview remains read-only |

The requested task-to-BPMN-view example is fully served by the first row. The second and third are useful additional choices, not an automatic reinterpretation of a link to the view.

An advanced connector that visually enters the frame and terminates on an inner occurrence needs a new presentation-endpoint contract. Current `EdgeOccurrence` contains local source/target occurrence IDs only. A future endpoint could identify the outer frame and target model/view/occurrence while keeping the canonical semantic endpoint unchanged. Treat a missing inner occurrence as a broken presentation anchor, not permission to retarget the relationship to the frame.

### Geometry, loading and revisions

Fit content with a uniform scale, preserving aspect ratio, inside a clipped rectangle below the frame header. Include visible edge labels, ports and markers in the content bounds. Namespace clip paths, masks and marker IDs by parent occurrence and target observation so two embeds cannot interfere.

The initial implementation should embed graph-rendered target views, including BPMN. Existing `renderViewSvg` is graph-only. A read-only Gantt or specialized estimation embed needs an explicit adapter; an unsupported target should show its type and **Open referenced view**, rather than silently pretending to render the specialized view as an ordinary graph.

Resolve the target's saved presentation through a read-only service. Do not enter the editable open-view workflow, rerun a target layout, or apply dynamic-view reconciliation merely to draw an embed. Report stale generated membership and let the existing target review workflow handle it.

Use live target observations or explicit immutable snapshot references. Cache by target identity, source observation/profile digest, renderer version and display/crop settings. Parent-view revision alone is insufficient. Coalesce repeated reads of the same target, render only visible expanded frames, cancel superseded reads and invalidate affected previews on committed changes. Outer pan/zoom should transform cached graphics; it should not fetch the target again.

Default nested references to cards inside an embed. If recursive expansion is added, impose depth and aggregate node/edge/byte/time limits and detect repeated `(workspace,modelId,viewId,binding)` addresses. A cycle becomes a navigable cycle card. Partial or failed reads remain visibly partial/unavailable, with counts where available; an empty valid diagram is a different state.

The current SVG preview starts with ceilings of 200 nodes and 400 edges and reduces output for its byte limit. Those provide a starting point for an embed budget, not evidence of interactive performance. Add an aggregate visible-embed budget and measure it with the editor's existing performance harness.

Source anchors: [reference identity](../../../src/diagrams/view-references.ts), [view contracts](../../../src/diagrams/contracts.ts), [strict view schema](../../../src/diagrams/domain.ts), [node rendering](../../../src/diagrams/client/profile-views.ts), [SVG preview](../../../src/diagrams/svg-preview.ts), [view resolver](../../../src/diagrams/mcp-view-resolver.ts).

## Required presentation: linked nodes above intersecting groups

For a rendered group occurrence **G** and another occurrence **N** in the same view:

1. Their displayed body regions overlap, including full containment.
2. Their canonical objects have a direct recorded relationship, in either direction, or the container's owner adapter resolves **N as a member of G** through a valid declared membership path.
3. Paint the group surface before the node, so **N appears above G**.

Use direct adjacency or a recognized source-backed membership projection, not arbitrary graph reachability. BPMN lane/activity/process inheritance can establish pool membership because its owner defines that resolution; an unrelated multi-hop path cannot. A hidden relationship occurrence should not make a linked node disappear behind the group: known adjacency/membership determines the rule even when the connector is hidden. Where multiple occurrences of either object exist, evaluate geometry for each occurrence pair.

The paint rule alone does not move N, clip it to G, create a membership edge, change ownership or couple dragging. Partial overlap stays partial overlap. A linked node wholly within the frame appears inside because its body remains visible. Moving actual members with a container is a separate group/member interaction described below; an arbitrary overlapping linked node does not become a member merely to participate in that movement.

### Classify containers by presentation role

Do not use the palette's `group` category as the classifier. Do not check only `shape === "group"`: ArchiMate grouping currently uses `shape:"rect"`, and BPMN containers have their own appearance.

Use one shared presentation classifier or explicit visual-role descriptor covering generic group shapes, ArchiMate grouping, BPMN group/process, **BPMN pools/participants**, native/modelled group-like types, and expanded view-reference frames. Pool inclusion is an explicit user requirement, not an optional styling suggestion. Lanes can use the same background policy through their own visual-role declaration. Keep this policy in the presentation layer; it should not alter vocabulary containment semantics.

In this repository a BPMN pool is the `bpmn:participant` node, labeled **Participant / Pool**. Treat its body as a group background. A linked activity/event/gateway/data node that overlaps the pool paints above it and remains pickable; changing selection or moving/resizing the pool must preserve that order. Pool header/participant labeling remains visible where it does not cover the foreground node. The same renderer policy applies to saved views, live geometry, embedded BPMN previews and exports. A pool's process reference, participant boundary, sequence-flow scope and message-flow validation remain BPMN-owned. Geometry alone does not move an activity to a different process or invent a message flow.

### Pools share group membership UX and node-to-pool relations

The user's pool requirement includes both the container interaction and an actual inspectable relation from its members to the pool. Implement a shared group/member UI with an adapter for each container's semantics. For a BPMN member the relation reads **node → member of → pool**, with a more specific BPMN predicate and source-path provenance underneath. The reverse **pool contains node** is a view of that fact, not a second editable edge.

The current BPMN vocabulary already provides `participantId`, `processId`, `laneId` and activity attachment references on eligible node types. A participant has a `processId` for its top-level process. The model context resolves a node's participant from direct references, lane/activity scope, inherited process scope, or the unique participant representing the top-level process. Expose that result as a derived, queryable membership relation. Retain whether it was direct or inherited and the source path that justified it. An unresolved or ambiguous participant produces a diagnostic/unknown membership, not a guessed pool. A top-level `process` itself has no `participantId`; its represented-in-pool relation is the inverse of `participant.processId` and can yield several candidates. Do not fabricate a unique containing pool for that case.

These scope values are currently model-local string IDs, not generic object-reference properties. Their semantic interpretation therefore needs a specific BPMN adapter; a scalar-to-statement projection will not automatically produce node endpoints or correct backlinks. Current GLSP occurrences also form a flat graph, with node reparenting disabled and bounds changes writing only occurrence geometry. The group/member controls and coordinated movement described here are new behavior, not an already available drag-and-drop feature.

| Common action or state | Recommended group/pool behavior | BPMN owner contract |
| --- | --- | --- |
| Add to group/pool | The member selector and a deliberate highlighted drop offer the same explicit operation | Validate eligible node type and the intended participant/process/lane assignment; update existing fields through the domain writer |
| Move to another pool | Preview the reassignment and affected scope, boundary attachments and flows before committing | Apply the coherent field changes together; reject incompatible process/participant/lane scope and invalid flows rather than saving a half-moved model |
| Remove from group/pool | Remove membership while retaining the source object and its occurrence unless separately requested | Show the backing path; clearing a redundant `participantId` alone is not removal if lane/activity/process inheritance still yields that pool |
| Select members / show relations | Select this view's member occurrences and reveal their **node → pool** links on demand | Distinguish direct, inherited and contextual membership; hiding the connector does not hide the membership fact |
| Move container with contents | Use the same group-move command/gesture for groups and pools; recommended header drag moves the pool and its assigned visible member occurrences | Change only this view's geometry; preserve canonical scope, other views and other occurrences of the same object |
| Move frame only | Provide an explicit alternate action for arranging the background independently | Geometry only; a pool sliding underneath unrelated nodes does not capture them |
| Resize container | Resize the boundary/header and preserve foreground picking | Do not scale/reposition children or assign/remove members just because the boundary crosses them |
| Member drawn outside pool | Show membership and an optional layout diagnostic; offer fit/arrange members | Membership survives geometry changes; a visual drag outside is not automatically semantic removal |
| Collapse/expand or fit members | Offer the same container controls, scoped to this occurrence | Hide/show or arrange the selected member occurrences; preserve their source objects and all membership facts |
| External/black-box pool | Keep the group controls but require an explicit process choice before adding internal flow elements | A participant with no represented process remains a valid external participant; do not silently invent a process |
| Foreign work item or view reference inside pool | Allow deliberate **context member of** grouping and the same foreground/move/select UX | Keep this distinct from BPMN flow membership; no unsupported `participantId` on foreign types and no change to sequence/message-flow semantics |
| Delete a pool | Preview direct references, inherited dependants and resulting scope changes | Deleting incident graph edges alone does not clear BPMN scope properties; reconcile or reject the source mutation, and retain member objects unless explicitly deleted |

The group-move operation needs an occurrence-level membership assignment when the same object or pool occurs several times. Move the member occurrences assigned to the selected container occurrence, once each, using a stable local association or an explicit selection. Do not move every occurrence of the canonical node across the workspace. A contained shape and a semantic member are separate observations; show either mismatch without silently repairing meaning from geometry.

For native BPMN membership, expose the source-backed relation rather than materializing an independently editable `member-of` edge beside `participantId`. A common inspector can offer **Edit membership** and then route to the actual scope fields. Removing an inherited relation requires changing its owning assignment, reparenting a coherent scope, or declining the operation with the affected paths explained. It must not write a hidden override to deny an otherwise valid inherited relation. A boundary event and its attached activity, a lane and its members, and a sub-process subtree require scope-aware treatment rather than a blanket field replacement.

Field eligibility matters. Lanes have process/participant scope but no nested-lane field. Data Objects have process/participant scope without a lane field. Data Stores, Messages, Text Annotations and BPMN Groups do not have ordinary process/pool/lane membership fields in the current vocabulary; a BPMN Group has a category but no existing member list. Those types require the explicit contextual or semantic-group relation where appropriate. A `calledProcessId` is an invocation reference, and `messageId` is a payload reference; neither is containment. The exact field/target inventory accompanies the node-pair analysis.

Use the existing batch operation boundary to validate the proposed final BPMN model, including affected flow and data associations. Remove absent fields with `unsetProperties`; an empty string is still a supplied invalid reference. Current validation permits some unspecified scope, so a saved model is not by itself proof that every member has an assigned pool. The new membership UI reports unassigned, ambiguous and resolved states separately.

For semantic groups or contextual mixed collections without a suitable owner slot, a versioned membership relation can be the canonical fact. This relation is opt-in and explicit. It is not inferred from arbitrary adjacency, a generic palette group, matching labels or overlapping rectangles. The graph can render the membership connector, suppress it while drawing the member inside the frame, or show it on selection; the relation remains available to queries in all three modes.

Embedded BPMN diagrams inherit these visual and relation-display rules, but their members remain read-only in the parent view. **Open referenced view** leads to the source diagram for membership edits. The parent can move the embedded frame without moving the referenced pool's actual member geometry.

Source anchors: [BPMN vocabulary and reference targets](../../../src/subsystems/bpmn/vocabulary.ts), [BPMN scope resolution](../../../src/subsystems/bpmn/model-context.ts), [BPMN validation](../../../src/subsystems/bpmn/validation.ts).

### Ordering and selection

Two implementation options satisfy the user requirement:

| Option | Behavior | Trade-off |
| --- | --- | --- |
| Container surfaces first | Paint all container backgrounds before ordinary nodes, followed by separate outlines/controls | Simple, stable and cheap; also foregrounds unrelated overlapping nodes |
| Linked-overlap ordering | Add group-before-node constraints only for linked overlapping occurrence pairs; preserve other relative order | More precise; requires a deterministic ordering policy and fast invalidation |

Prefer the second when retaining unrelated overlap order matters. In either case, separate container surface painting from selection feedback. Selecting a group must not lift its opaque fill or filled header over the linked node. Ports, outlines and handles can use an overlay without covering foreground content. SVG sibling/VDOM order determines the result; ordinary CSS `z-index` is not a substitute.

For group-to-group overlaps, avoid contradictory “both above each other” constraints. Geometric nesting can order the enclosing background first; ambiguous overlaps need a stable explicit presentation order or deterministic tie-break. That ordering does not establish semantic nesting. Preserve stable ordering during small movements to avoid flicker.

Picking follows visible order: clicking the visible linked node selects it, not the underlying group. Embedded inner graphics remain within their read-only interaction boundary. Label, port, edge-handle and selection rendering should use the same policy.

The ordering function must run for saved projection, graph deltas, drag/resize, live layout, undo/redo, thumbnails and export. The current geometry fast path updates SVG transforms and routes without rebuilding the model; it therefore needs an overlap-order invalidation/repaint path. Test both moving a node over a group and moving a group under a node.

Source anchors: [GLSP projection](../../../src/diagrams/glsp/diagram-projection.ts), [graph delta](../../../src/diagrams/graph-delta.ts), [geometry viewer](../../../src/diagrams/client/geometry-viewer.ts), [geometry painter](../../../src/diagrams/client/geometry-painter.ts), [generic body](../../../src/diagrams/node-body.ts), [BPMN appearance](../../../src/diagrams/bpmn-appearance.ts), [ArchiMate glyphs](../../../src/diagrams/archimate-glyphs.ts).

## Switching between subsystems without losing context

Add a capability-driven **Continue in…** launcher to an object, selected relationship, selection and view. Following the UX specialist review, separate **Show these objects in…** (another representation of the same identities) from **Follow related work/design…** (a declared traversal to related identities). Retain a working context containing canonical focus references, source/workspace/project scope, selected architecture state or baseline, date/iteration filters, query parameters, observation metadata and a return location.

Back these routes with the existing **Generate view from selection…** and reviewed typed-prefill workflow. The same-object route preserves its current compatible-seed guarantee; the related-object route explicitly retains incompatible starting objects as context while projecting compatible result objects. A shortcut launcher and the existing action should lead to the same workflow and saved-view chooser.

Focus and displayed rows are different. Selecting an architecture component and continuing to Gantt keeps the component as the anchor but displays its linked schedulable work. It does not convert the component into a calendar bar. If a strict destination view cannot display the anchor type, retain it in a context strip, inspector or embedded reference and show the compatible result objects.

| Destination | Selection transformation | What remains shared |
| --- | --- | --- |
| Architecture | Select relevant architecture nodes/edges and optional contextual references | Source identities and domain relationships |
| Implementation work | Follow declared intent/bridge paths to existing work | Native work, queues, states and evidence |
| Estimation | Follow sizing mappings to existing estimation hierarchy/contributions | O/M/P inputs and contribution IDs |
| Calendar | Select linked complete queued tasks plus relevant planning nodes | Canonical schedule windows and native task identity |
| Verification | Follow criteria, test specifications, runs and observations | Evidence provenance and recorded revisions |
| Decisions | Select applicable ADRs and decision context | ADR status, rationale and source |
| Statements | Show normalized facts/claims about the focus | Owners, qualifiers and review states |
| View hub | Resolve related typed views and embedded references | Saved-view identity, bindings and backlinks |

Use existing compatible views first. Offer a generated-view preview when a new one is useful. If there are no recorded related tasks, show **No matching work in this observed scope** with an explicit creation/link action; do not silently create tasks from every selected shape. Explain unavailable sources, incompatible renderer/type and incomplete discovery separately.

Preserve independent zoom/scroll/folds for each representation. Undoing a presentation change should not undo task lifecycle or another subsystem's source edit. A cross-owner operation needs an explicit prepared plan and receipts through the existing mutation infrastructure; a view switch itself is read/navigation.

## Predefined views, queries and cases

The repository already has 22 prefill recipe descriptors: three generic, four SAFe, seven ArchiMate and eight Structree. Extend those facilities rather than create a parallel recipe system. The companion [view catalog](view-catalog.json) describes the proposed additions and the existing baseline.

### First delivery bundle

| Preset | Anchor and traversal | Best representation | Crucial condition |
| --- | --- | --- | --- |
| Design implementation | Architecture/process/data node or relationship → declared work intent | Mixed graph and table | Intent is not completion evidence |
| Work design context | Work → native intent, requirements, decisions and referenced views | Work inspector with embedded diagrams | View context is separate from task scope |
| Integration delivery | Canonical design edge → work, contract and verification links | Relationship/interface register | Keep the exact backing edge identity |
| Design sizing | Selected design/work scope → sizing items and contribution hierarchy | Existing estimation tree plus link table | Deduplicate contributions and expose unknowns |
| Unscheduled design work | Design → existing queued work → absent/partial current schedule | Task table and Gantt | Scope must be complete before calling a schedule absent |
| Design verification | Design/requirements → criteria → specifications → actual observations | Coverage/evidence matrix | Distinguish specification, observed result and acceptance |
| Project view hub | Project's stored view links plus typed context roles | Catalog/cards with inline previews | Resolve stable identity and declared capability |
| Object and relationship usage | Exact object/edge → occurrences, generic links, native references and file backlinks | Usage table | Cross-model and PM/PG coverage stays explicit |
| Reference health | View pointers and their typed/baseline bindings | Exception table | Missing, incompatible, stale and unavailable are separate |
| Cross-scope synchronization | Planning sync point → inputs, evidence decisions and revisions | Synchronization matrix | Task completion does not automatically accept an input |

### Additional presets

| Area | Useful questions |
| --- | --- |
| Change and transition | Which work/estimates/decisions need review after this design delta? What must finish before retiring this application? Which dependencies cross the transition boundary? |
| Requirements | Which native requirements have no recorded design response? Which design objects have no explicit requirement or accepted rationale? Which requirements have test definitions but no current observations? |
| Process and data | Which BPMN activities change data exposed by these contracts? Which DFD flows cross a chosen boundary? Which process/data mappings are ambiguous or stale? |
| Groups and pools | Which nodes are direct, inherited or contextual members? Which pool assignments are ambiguous or absent? Which member occurrences lie outside their drawn container, or overlap a pool without membership? What changes if this member is reassigned? |
| Scope and sizing | Which WBS work packages lack work coverage or estimates? Which estimate contributions appear under several presentation groups? Which alternatives have comparable scope and units? |
| Delivery | Which canonical tasks are ready, blocked, unplanned or overdue? Which design responsibilities and delivery responsibilities differ? Which team/PI assignments have conflicting windows? |
| Outcomes | Which delivery items contribute to an objective? Which objectives have no dated observations? What changed between target and latest recorded measure? |
| Knowledge | Which relevant assertions are disputed, proposed or outside validity? Which ADRs govern changed relationships? Which experiment results used a different procedure/baseline? |
| Views | What differs between two views or baselines? Which view references are stale? Which saved query is responsible for a member? Which objects are retained but hidden by representation/filter? |

### Filters to make reusable

Provide filters with named meaning rather than one ambiguous “status” menu:

| Filter family | Examples and rules |
| --- | --- |
| Source scope | Workspace, model, project, native owner, loaded subsystem and explicit inclusion/exclusion |
| Identity/type | Canonical type, native versus modeled source, node/edge/view/reference, semantic family |
| Relationship | Qualified predicate, native slot/intent role, direction, path template, depth, informational versus operational |
| Architecture state | Live, target, transition, alternative, pinned baseline and changed-since comparison |
| Work state | Native lifecycle, queue/stage, blocker/readiness; do not reuse assertion state for this |
| Claim state | Accepted, proposed, disputed, superseded, retracted, unreviewed; current does not mean accepted |
| Time | Planned dates, actual dates, deadline, validity period, recorded time, PI/iteration; each has its own field |
| Evidence/coverage | Specification present, observation present, observed verdict, stale revision, unknown/incomplete, not applicable |
| Sizing | Has O/M/P, complete subtree, known subtotal, role/category, unit, estimate baseline |
| Presentation | In this view, used elsewhere, generated/manual/kept/excluded, hidden by type/filter, embedded/collapsed |

For group/pool queries, combine relationship and presentation filters: container kind, direct/inherited/contextual membership, resolved/ambiguous/unassigned state, backing source path and visible enclosure. Keep **member of pool** separate from **drawn inside this pool occurrence** so the UI can explain discrepancies without inventing scope.

Persist reusable query filters and explicit keep/exclude membership choices with the existing reviewed-generation model. Keep temporary display filtering separate from semantic scope. Hidden tests or tasks must not create artificial coverage gaps.

## Query and coverage contract

### What is available now

`semantic_query` filters statements by subject, predicate, object, literal inclusion, review state and derived-claim inclusion. It is not a general multi-hop query language. Diagram recipes use the existing bounded jq/graph machinery over a selected model. Generic JSON output can support exploratory tables, but it is not already a complete persisted row/cell renderer contract.

Native relation descriptors do not enumerate all workflow references. In particular, work intent and task queue/prerequisite fields need explicit adapters in the normalized projection if cross-domain recipes are to consume them consistently. An existing native field and a custom edge with the same English verb should not be silently combined as equally authoritative.

Sources: [semantic read contract](../../../src/subsystems/semantics/read-contracts.ts), [native projection definitions](../../../src/app/semantic-native.ts), [prefill guide](../../typed-view-prefill.md), [graph queries](../../graph-queries.md), [project context](../../project-context.md).

### Proposed recipe envelope

Each recipe declares its version, question, accepted anchors, input scope, relevant source owners, predicate/path policy, traversal bounds, required normalized fields, output types, renderer capabilities, completeness requirements and edit route. Save parameters and recipe/query digest through the existing source-generation mechanism. Compiling a recipe should not infer new source relationships.

For example, the following is a proposed algorithm, not a currently accepted MCP payload:

```text
Design implementation coverage(anchor, baseline, projectScope):
  targets = explicit in-scope design targets at baseline
  work = source-owned work reachable by approved implements/changes intent paths
  criteria = explicitly linked criteria for targets or work
  observations = actual verification observations for those criterion revisions
  normalize by canonical identities and retain each traversed source/path
  classify each target: mapped / no recorded mapping / unknown / stale
  return rows with sourceRefs, relationshipRefs, evidence, coverage and reasons
```

The design-target set needs a deliberate rule. A view's decorative annotations, junctions and view-reference cards should not automatically become implementation work. An explicit selected scope may include a relationship or a special object for review; a default gap recipe should exclude such objects unless its purpose says otherwise.

### Completeness and unknowns

Evaluate missing-link conditions against the full eligible observation before applying output-type or presentation filters. Define the denominator: unique design objects, unique queued tasks, unique criteria, unique contribution IDs, or a declared weighted set. Report it with the result.

Use separate result states:

- **Present:** a matching recorded relation/evidence item exists.
- **No recorded match in scope:** the relevant eligible source observation is complete and no match was found.
- **Unknown:** a required owner, page, referenced source or bounded scan is incomplete/unavailable.
- **Stale:** a relation, acceptance or evidence binding concerns an older revision.
- **Invalid/conflicting:** explicit incompatible sources or contradictory current assertions exist.
- **Not applicable:** an explicit rule excludes the target from this question.

Existing semantic reads report nontransactional observations; a multi-call join must carry that limitation or use a newly designed coherent observation service. Do not convert an empty page or final page into proof of global absence. A larger response budget does not remove all upstream source-scan limits.

### Traversal and calculation policies

Use predicate-specific path templates. An actor shared by two processes should not expand a process-change query into every process that actor touches. A group or view reference should not become an unrestricted traversal frontier. A generic relationship should not accidentally bridge all domains in an impact calculation.

Distinguish a displayed connecting path from an inferred direct edge. Keep paths with supporting relationship/source references, and label derived results. If inference is added later, store its rule/version and source provenance; do not quietly upgrade candidates to authored facts.

For estimation and financial pivots, deduplicate canonical contribution IDs. A contribution mapped to two architecture components can be shown under both as context, but its grand total is counted once. Allocated per-component totals require explicit shares or a chosen primary allocation, with unallocated/double-allocation diagnostics. Never sum SP, hours, currency amounts and counts into one metric. Rates, calendars, capacity and conversion policies are additional authored inputs.

## Non-graph representations over the same objects and relationships

Gantt and the estimation tree already show the essential pattern: source identities survive a renderer change. Extend it with the following projections.

| Representation | Rows/cells | Edit route | Main condition |
| --- | --- | --- | --- |
| Object table | One row per canonical object; owner fields and selected linked context | Guarded owner patch | Preserve full source fields not displayed in the table |
| Relationship/statement table | Source–predicate–target, conditions, evidence and owner | Backing edge or native owner slot | Preserve direction and statement identity |
| Traceability matrix | Requirements/design × work/tests; cells contain links or path evidence | Explicit typed relation action | Empty and unknown cells differ |
| Dependency structure matrix | Chosen nodes on axes; cells show selected dependency/flow types | Domain-aware edge editing | Runtime, schedule and informational dependencies stay distinct |
| Task Kanban | Canonical tasks grouped by real queue/workflow stage | Existing task transition workflow | A drag proposes a valid owner transition; non-task nodes do not gain task state |
| WBS dictionary/tree table | Scope hierarchy, acceptance, work links and sizing context | WBS reparenting plus separate native work actions | Scope tree and execution hierarchy remain separate |
| PI/program board | Teams × iterations with assigned canonical work | Native SAFe assignment and task owners | Do not revive the removed editor board as if it were already implemented in GLSP |
| Architecture delivery roadmap | Components/capabilities as lanes; linked task windows and milestones | Planning owner | Missing dates remain unscheduled |
| Estimate pivot | Distinct contributions by component, role, category or team | Estimation owner | Explicit counting/allocation and compatible units |
| Synchronization matrix | Inputs × synchronization points with pending/accepted/rejected/stale state | Existing evidence-bound readiness operation | Decisions remain bound to target revisions |
| Verification matrix | Criteria/targets × specifications/runs/observations | Relevant evidence/work owner | Specification existence is different from a passing observed run |
| Decision register | ADR, target scope, choice, status, evidence and review trigger | Native ADR owner | Read nested source facts through supported source readers |
| Experiment comparison | Runs with procedure/baseline, criterion results and measures | Experiment/run owner | Compare compatible procedures and units |
| Outcome scorecard | Objective, target, baseline and dated observations | Native SAFe observation workflow | Unknown is not zero; latest value needs a deterministic timestamp policy |
| View catalog/evidence pack | Stable typed view references, purpose, freshness and backlinks | View metadata/binding operations | Distinguish live context from pinned evidence |
| Baseline/change table | Object/edge deltas and affected work/views | Existing model-evolution review | Separate semantic changes from geometry changes |
| Responsibility matrix | Design/delivery/verification subjects × explicit roles/teams/owners | Declared responsibility owner | Do not infer responsibility from location, labels or palette categories |

Additional possibilities need more input data: resource-load calendars need availability/capacity and assignments; cost forecasts need rates, currency and allocation; burndown/control charts need a reliable event history. Provide an explicit prerequisite state rather than a chart filled with inferred zeroes or reconstructed events.

### Renderer adapters

A new renderer adapter should declare its ID/version, input/read-model contract, accepted view capability, required fields and supported interactions. Derived row/cell identities retain canonical source and relationship references. Aggregate cells include their contribution set and policy so selection/drill-down can explain the value.

Keep columns, grouping, sorting, folds, zoom, baseline comparison and embedded-preview settings in view-local presentation. Keep edit commands separate from calculation: a roadmap bar changes a planning schedule, a Kanban card uses a task transition, an estimate cell edits an estimate, and a traceability cell creates a specific relation. A row is not a new task or object source.

Begin with object/relationship tables and traceability matrices; then add Kanban and roadmap/synchronization views. A small shared selection/drill-down contract will make switching between these and graph views useful sooner than many independent dashboards.

## Worked case: implement a design and show its process inline

Assume the workspace contains an ArchiMate application component, a native feature and requirement/criterion, a separately saved BPMN process view, and an integration relationship. The identifiers in this case are illustrative; all actual references should come from source readers.

### Design and scope

Select the application component and integration relationship. Open **Design implementation**. It finds existing work through authoritative intent/bridge paths and shows which selected targets have no recorded mapping within the observed scope.

Create or reuse one canonical work item for the integration change. Link it to the native feature/criterion through existing intent fields. Until the proposed qualified target extension exists, the architecture link can be an explicit informational custom relation, with that limitation visible. After the extension, the work owner's intent is the authoritative task-to-design fact.

Add a **uses design view** binding to the separately saved BPMN view. Use a live binding for navigation and a pinned design baseline when the work commitment depends on a reviewed scope. The work's selected design targets stay explicit; changes to other objects in the diagram do not silently expand the task.

### Single-view presentation

Place the work item and the same view-reference object in a mixed view. Expand the reference to show the BPMN diagram read-only and connect the work item to its outer frame. Open the source process with **Ctrl+click** or **Open referenced view** in the right-click context dialog. The parent view stores the frame geometry and preview hint, not a duplicate process model.

If the work item overlaps a linked group/frame, it paints above that background as requested. This affects neither its queue nor its relationship to the process. Moving or resizing the frame changes the preview presentation; it does not move the BPMN activities in the source view. Inside the source BPMN view, pool members have inspectable node-to-pool relations and the shared group/member controls. A deliberately grouped planning task uses contextual membership rather than becoming an executable BPMN activity.

### Size and schedule

Continue to **Estimate** using the same focus. Reuse an existing estimation item or explicitly create one to size the bounded change. Link its scope to the work/design targets; author O/M/P contributions through the estimation owner. If the item concerns both the component and the integration, count its contribution once in totals.

Continue to **Schedule**. The canonical queued task appears with its existing planned window or as unscheduled. Add it to the appropriate planning scope/phase. A second project's view can show the same task and schedule; it does not create another independently movable commitment. Use an explicit synchronization input for a cross-project deliverable and retain its evidence-bound acceptance decision.

No story-point-to-day conversion is implicit. If planning requires a forecast, use an explicitly authored calendar/capacity/conversion scenario and label it separately from the estimate and committed schedule.

### Verify and respond to change

Link verification criteria and actual observations to the intended design revision. The evidence view distinguishes a test definition, a recorded run, a passed result and accepted delivery. Task done, sync-point readiness and objective achievement stay separate facts.

When the component, integration or BPMN baseline changes, show **Design changed since planning**. Compare canonical targets and relationships, review affected work and sizing, and use existing reviewed view updates to refresh presentation. A live embedded preview can show the new design while the task's pinned baseline remains clearly labeled.

## Suggested implementation sequence

This is an implementation proposal. The files in this branch describe the design and reproduce its inventories; they do not enable these new runtime behaviors.

This sequence covers the cross-subsystem foundation and the group/reference requirements. The [modeling expansion](mermaid-and-modeling-expansion.md#suggested-delivery-order) adds Mermaid export and the five new vocabularies on that foundation; its UX and visual-design contracts share the same source identity, membership and renderer adapters.

| Slice | Changes | Concrete review outcome |
| --- | --- | --- |
| 1. Embedded references and group/pool UX | Add occurrence embed hints/resolver/renderer, Ctrl+click navigation through the existing context action, shared container paint/picking policy, and group/member controls backed by BPMN scope adapters | Task linked to a separate BPMN view displays it read-only; Ctrl+click/context opens its source; groups/pools preserve foreground nodes and expose node-to-container membership with consistent movement/select controls |
| 2. Canonical intent and relation contracts | Extend work/plan target resolution, add normalized adapters for native intent/task references, define a small bridge vocabulary | One authoritative work-to-design fact is visible in native, diagram and semantic views |
| 3. Purpose navigation and core mixed views | Shared focus/context, typed-view binding resolution, design/work/sizing/schedule/verification recipes | Switch through the main journey without copying objects or silently dropping focus |
| 4. Tables and matrices | Shared row/cell provenance, edit routes, coverage/unknown states and selection | Inspect implementation and verification coverage with explainable cells |
| 5. Delivery and comparison views | Kanban, roadmap, synchronization, estimate pivots, baseline differences | Reuse owner operations and arithmetic without duplicate totals |
| 6. Reusable collections and federation | Static/query collections, optional deeper embeds, advanced inner presentation endpoints, optional external graph export | Add these when multiple workflows need the same mixed scope or external analytics |

The rendering/navigation parts of slice 1 and the canonical intent work in slice 2 can be developed in parallel; the shared membership interface and any new contextual membership predicate need an agreed contract between them. The first slice directly addresses the additional presentation and pool-membership requirements, and the second enables reliable cross-subsystem planning. A small initial bridge set is sufficient: extend native intent, add correspondence/refinement, sizing-scope links, explicit contextual membership and typed design-view bindings. Expand the catalog when a concrete query needs another meaning.

### Source locations for implementation

| Concern | Primary source locations |
| --- | --- |
| Vocabulary and exact endpoint contracts | `src/subsystems/base/notation.ts`, each subsystem's vocabulary module, `src/diagrams/composition.ts` |
| Canonical owner routing and patches | `src/subsystems/domain-objects/*`, `src/subsystems/structree/*`, `src/app/*` |
| Work intent and plan publication | `src/subsystems/workflows/contracts.ts`, `workflow-record-schemas.ts`, plan/work-item publication code, task guards |
| Semantic catalog and normalized adapters | `src/subsystems/semantics/catalog.ts`, `read-contracts.ts`, `src/app/semantic-native.ts`, `semantic-service.ts` |
| View identity and bindings | `src/diagrams/view-references.ts`, `view-links.ts`, `mcp-view-resolver.ts`, native project `viewLinks` schema |
| Embed occurrence/schema | `src/diagrams/contracts.ts`, `domain.ts`, view source schema export and UI settings |
| Embed rendering and safe picking | `src/diagrams/client/profile-views.ts`, `diagram-preview.ts`, `canvas-gesture.ts`, `editor-ui.ts`, `svg-preview.ts` |
| Group ordering including live updates | `src/diagrams/glsp/diagram-projection.ts`, `graph-delta.ts`, `client/canvas.ts`, `geometry-viewer.ts`, `geometry-painter.ts` |
| Group/pool membership and coordinated movement | `src/subsystems/bpmn/vocabulary.ts`, `model-context.ts`, `validation.ts`, `src/diagrams/glsp/model.ts`, `operations.ts`, `client/canvas-gesture.ts` and owner-routed domain patches |
| Recipes and renderer dispatch | `src/diagrams/view-prefill/*`, view type definitions, browser renderer dispatch and query runtime |
| Specialized writes | Planning, Estimation, task and SAFe owners and their existing guarded operations |

Keep application semantics outside `src/lib`, following its repository boundary. Update public schemas, advertised tools and relevant skill references together when a future slice changes an actual workflow. The proposed documentation does not require adding these domain policies to the generic library.

### Behavioral acceptance scenarios for later implementation

| Scenario | Expected result |
| --- | --- |
| Same object in architecture, work table and roadmap | One canonical identity and owner; view state remains independent |
| Task uses an embedded BPMN view | Task-to-frame link persists; target process is visible and read-only inside |
| Ctrl+click collapsed or expanded view reference | Opens the same target as **Open referenced view** in the right-click dialog, with no source duplication or inner edit |
| Ctrl held during a drag/resize/connection/text gesture | No accidental navigation; completed click and editing gestures are distinguished |
| Right-click collapsed reference or embedded frame | Context dialog contains **Open referenced view**, with clear unavailable-target behavior |
| Same view embedded twice | Independent frame geometry/clip IDs; shared target identity and coalesced source read |
| Delete/copy/resize outer frame | Target sources survive; only occurrence presentation changes |
| Keyboard, drag, edge creation or programmatic edit on inner preview | No outer edit operation can mutate target contents |
| Target unavailable, partial or incompatible | Explicit state and preserved pointer; no empty-success substitute |
| A references B and B references A | Bounded preview with cycle/depth card; no unbounded recursion |
| Target edited in its own view | Live embed invalidates; pinned baseline stays pinned; parent geometry survives |
| Node moved over linked group, or group moved under node | Node stays above group during drag, save and undo |
| Group selected while linked node overlaps | Group fill/header does not cover foreground node; visible node remains pickable |
| BPMN pool/participant overlaps a directly linked activity/event/gateway/data node | Pool behaves as a group background during saved rendering, drag/resize, selection, embedded preview and export; the foreground node stays visible/pickable |
| Eligible BPMN node is explicitly added/dropped into a pool | Common group/member action writes a validated coherent scope assignment; **node → pool** membership becomes inspectable/queryable with its backing source path |
| Pool membership is inherited through lane/activity/process | Relation reports the inherited path; removing a redundant direct field does not falsely report successful removal |
| More than one pool represents the same process | Resolve from explicit valid scope when available; otherwise report ambiguity/candidates without choosing from geometry |
| Pool header/group move with member occurrences | Pool and its assigned visible member occurrences move together once each; other views and other occurrences remain unchanged |
| Pool is resized or moved under an unrelated node | Boundary changes do not create or remove semantic membership |
| Node is reassigned across pools with conflicting sequence flows | Preview scope and affected relations; the validated mutation succeeds coherently or is rejected without partial source changes |
| Planning task or view reference is deliberately grouped inside a pool | Explicit contextual membership provides group UX and a node-to-pool relation without treating the object as a BPMN flow element |
| Pool has no represented process | Adding internal flow elements requires an explicit represented-process decision; no hidden process creation |
| Pool membership is edited through an embedded preview | Inner edit remains unavailable; **Open referenced view** leads to the source diagram |
| Hidden connector but known direct group link | Overlap ordering remains stable |
| Multiple occurrences and nested/overlapping groups | Occurrence-local, deterministic paint order; no accidental semantic membership |
| Work targets an integration relationship | Backing edge identity and owner retained; no duplicate edge source |
| Candidate correspondence marked proposed | Does not join an equivalence class |
| Filter hides a linked test or task | Coverage is computed before output filtering and does not create a false gap |
| Required source read is incomplete | Result is unknown/incomplete, not “unimplemented” or zero |
| One estimate contribution mapped to two components | Grand total counts it once; per-component allocation is explicit |
| Architecture dependency added | No task blocker, FS constraint or schedule change without the relevant owner action |
| View membership changes after work planning | Context can update, but accepted work scope does not silently expand |
| Kanban/roadmap/matrix edit | Routes to native workflow, planning or relation owner with existing guards |

These are proposed acceptance cases, not a claim that the runtime tests have already run.

## External standards and interoperability

Keep local cross-pack bridges clearly distinguished from ArchiMate, BPMN and other notation relationships. The repository's declared language/vocabulary versions and exact implementation validators determine current support. This proposal does not assert a complete normative relation matrix for any external standard.

The existing assertion-record export is a useful interoperability boundary. W3C SHACL supplies a vocabulary for expressing graph constraints, and PROV-O supplies provenance terms; either can inform export mappings without replacing native validation or source ownership. The current exporter supports a subset of shapes and does not execute SHACL validation or OWL inference. Any external normalized-graph projection must preserve claim review state, applicability and evidence, rather than turning a qualified proposal into an unconditional fact.

Primary references: [W3C SHACL](https://www.w3.org/TR/shacl/), [W3C PROV-O](https://www.w3.org/TR/prov-o/). Project export contract: [semantic workspace](../../semantic-workspace.md) and [export implementation](../../../src/subsystems/semantics/export.ts).

## Analysis deliverables and verification scope

The accompanying files contain the full type inventory, exact descriptor data, directed pair dispositions, subsystem matrix and view/renderer proposals. Their generators inspect this repository's declarations and record the analyzed baseline. Proposed families and pair rules are authoring recommendations; exact descriptor admissibility is an implementation fact with runtime checks still required.

Repository access used the authenticated GitHub connector. The local shallow source checkout is anchored to the verified merge commit and its reconstructed Git tree; all materialized files were checked against their Git blob hashes. Two vendored upstream `.tar.gz` source archives exceed the connector's binary contents limit and remain outside the local sparse checkout. They are unchanged in the branch's base tree and were not needed for this source/design analysis.

Validation for this proposal covers inventory consistency, exact endpoint extraction, pair coverage, deterministic generated files, JSON/CSV integrity, documentation links and the documentation-only diff. It is not a runtime implementation, browser test, formal language conformance audit or application build.
