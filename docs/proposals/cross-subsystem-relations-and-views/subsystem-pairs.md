# Directed subsystem-pair coverage

Status: proposal analysis, based on `c376b90064efc0c0d5f8986eab89380c0badf4b4` (PR #20, semantic workspace). The proposed predicates and responsibilities are not newly implemented behavior.

[subsystem-pairs.csv](subsystem-pairs.csv) contains **324 unique directed rows: all 18 × 18 pairs**, including the 18 diagonal pairs, for the actual directories under `src/subsystems` other than `__tests__`.

## How to read the matrix

The source and target columns identify the direction of inquiry. For example, `archimate → tasks` answers “which implementation tasks deliver this design?” while `tasks → archimate` answers “which design does this task implement?” These are two useful navigation directions over a fact. They do not require two stored inverse relationships.

The matrix separates current mechanisms from proposals. A broad universal link can often be authored today, but that does not make the proposed verb a registered typed predicate, give it native workflow effects, or establish that a specific pair of instances is valid.

| Column | Meaning |
| --- | --- |
| `sourceSubsystem`, `targetSubsystem` | Exact directory names; together they form the unique directed-pair key. |
| `role` | Internal relationship policy, semantic bridge, existing native integration, shared native identity, or infrastructure responsibility. |
| `sourcePlane`, `targetPlane` | Whether the directory supplies native sources, modeled notation, independent file adapters, common contracts, or read/orchestration services. |
| `existingMechanism` | Inspected current source/adapter mechanism. A generic edge is deliberately distinguished from a dedicated domain relation. |
| `proposedRelationsOrResponsibility` | Recommended semantic bridge, reuse of an existing integration, or adapter responsibility. Descriptive verbs are proposals unless the row expressly identifies an existing native slot. |
| `directionalInterpretation` | How to interpret the directed row without creating an inverse duplicate or mistaking a service contract for a business edge. |
| `boundaryNoAutomaticEffect` | Source, lifecycle, unit, validation and aggregation boundaries that the proposed integration preserves. |
| `usefulViewOrCase` | A practical question, view or workflow that motivates the relationship. |
| `evidencePaths` | Repository sources establishing the current ownership and implementation boundaries. Proposed semantics remain design recommendations. |
| `analysisBasis` | Explicitly records that rows are curated family-rule analysis, not runtime conformance certification. |

This matrix is about **subsystem responsibilities and semantic opportunities**. Exact node-type pairs require the native relation descriptors and vocabulary `connections` rules; instance validity also depends on constraints such as BPMN process scope, planning task eligibility and source availability. A permissive subsystem cell does not authorize every node pair inside it.

## The 18 directories do not all represent node populations

| Directory | Source or service role |
| --- | --- |
| `archimate` | Modeled architecture objects and typed relations. The vocabulary uses `archimate4`; storage ownership resolves to the `archimate` directory. |
| `base` | Mixed foundation: universal concepts/annotations/relations and shared notation/property/object contracts. Its infrastructure role must be separated from its universal semantic objects. |
| `bpmn` | Modeled process notation, including process/participant/lane context and typed flows. |
| `dependencies` | Modeled task/milestone dependency sketch. Its tasks and statuses are independent of native execution work. |
| `dfd` | Modeled data-flow notation and domain validation. |
| `domain-objects` | Strict source envelopes, validation, field-preserving changes and source-directory routing. It is not another business domain. |
| `estimation` | Sizing/decomposition objects, explicit estimate contributions and derived story-point rollups. |
| `knowledge-graph` | Compatibility adapter over registered native records and optional authored observations/links. It is not a second authoritative graph store. |
| `memory` | Structured native memory and its assertions, with a separately owned PM file backend. These are not two presentations of the same memory record. |
| `mindmap` | Modeled topic forest for discovery and organization. |
| `planning` | Calendar/scope sources and their references to existing eligible queued work. |
| `progress` | The native `work_item` definition and workflows, with a separately owned PG file backend. |
| `safe` | Native SAFe planning/outcome records and a distinct modeled SAFe vocabulary. Similar labels do not establish shared source identity. |
| `semantics` | Read projection, predicate catalog, typed assertion contracts and bounded export/query services. |
| `structree` | Fifteen native requirement/design/evidence types and the common object-access surface. Common access does not relocate another subsystem's sources. |
| `tasks` | Native project-owned `task_queue` plus task fields and workflow behavior on the existing `work_item`. |
| `wbs` | Modeled deliverable/scope decomposition with package and budget/effort fields. |
| `workflows` | Native-source orchestration, claims, discovery, intent, plans, verification, changes and receipts. |

Sources: [domain storage routing](../../../src/subsystems/domain-objects/storage.ts), [Structree definitions](../../../src/subsystems/structree/registry.ts), [task registry](../../../src/subsystems/tasks/registry.ts), [progress registry](../../../src/subsystems/progress/registry.ts), [SAFe definitions](../../../src/subsystems/safe/registry.ts), [canonical object guide](../../unified-objects.md), [knowledge-graph contract](../../project-knowledge-graph.md).

### Tasks and progress share one native work identity

The task registry imports `workItemDefinition` from progress. A queued task is the same native `work_item` with task fields, queue membership and task-specific rules. The two directed task/progress cells are therefore marked `shared-native-identity`. They do not recommend `corresponds-to`, `is-the-same`, source synchronization or a second task record.

PG files are a separate case. A PG reference can provide context for a native task, but a matching label does not make it the same work item. The same separation applies to PM files and structured memory.

### Infrastructure rows describe interfaces, not semantic edges

The five foundation/service categories used for classification are `base`, `domain-objects`, `knowledge-graph`, `semantics` and `workflows`. Their pairs describe the responsibility to supply schemas, resolve identity, project facts, preserve provenance or invoke the owning writer. They are **not a proposed TypeScript import graph** and do not imply that each pair should create a business relationship.

The `base` rows have a mixed role: shared notation contracts are infrastructure, while universal relationships connect actual composed objects. Neither role transfers native lifecycle authority to the base subsystem.

## Why most semantic pairs are bridges rather than conversions

The current model composition permits universal contextual links between composed node types. A dedicated bridge is useful when it supplies an agreed question and directional meaning, for example:

| Question | Preferred meaning |
| --- | --- |
| Which work delivers this architecture change? | Canonical work implements or changes the identified architecture node/edge. |
| Which detailed process explains this architecture behavior? | BPMN process elaborates architecture behavior, with explicit abstraction and scope. |
| What does this estimate size? | Estimate or estimation item applies to a named change, deliverable or canonical work outcome. |
| Which calendar plan delivers this WBS package? | WBS package links to canonical work included in planning scopes. |
| Why is this dependency necessary? | Source-owned evidence/decision explains the exact relationship. |
| Which scenario or contract does a data flow elaborate? | An explicit DFD-to-native-design correspondence retains logical/implementation distinctions. |

Existing native slots take precedence when they already express the intended fact. Examples include native SAFe assignment/work links, project-owned queues, native work intent references and planning schedules over canonical tasks. A normalized read projection can present these together without copying them into new “trace” edges.

For domain pairs with no broadly valid direct mapping, the matrix offers a contextual case, such as a discovery topic referencing a schedule or a draft dependency sketch discussing a DFD change. It does not invent an automatic conversion between their topologies or lifecycles.

## Exact boundaries that affect the proposals

### Native work intent does not yet accept arbitrary modeled targets

`IntentTargetTypeSchema` and `INTENT_ROLE_TARGETS` currently constrain native work intent to supported native Structree targets. A universal task-to-ArchiMate link with verb `implements` is technically useful today, but does not automatically enter the native intent/checksum/coverage workflow. Extending modeled target resolution is a separate implementation proposal.

Source: [workflow intent contracts](../../../src/subsystems/workflows/contracts.ts).

### Dependency directions and effects differ

`dependencies:dependsOn` is dependent → prerequisite. `planning:precedes` is predecessor → successor with explicit FS/SS/FF/SF policy and calendar-day lag. Native work-item dependency affects readiness through its own writer and evidence policy. `universal:depends-on` remains informational. Translating between these needs an explicit decision about direction and operational meaning.

Sources: [dependency vocabulary](../../../src/subsystems/dependencies/vocabulary.ts), [planning vocabulary](../../../src/subsystems/planning/vocabulary.ts), [progress registry](../../../src/subsystems/progress/registry.ts), [universal vocabulary](../../../src/subsystems/base/universal.ts).

### Estimate, duration, capacity and value are separate quantities

Estimation uses explicit O/M/P story-point contributions. Planning uses authored calendar dates. WBS may contain effort hours and budget amounts/currencies. SAFe assignments may contain authored WSJF inputs. Cross-subsystem views can place these side by side, but the matrix does not authorize implicit unit conversion or duplicate counting of shared contributions.

### Catalog discovery is not a complete relation validator

The semantic catalog's broad domain/range sets do not preserve every exact `connections` pair or instance/topology rule. `semantic_validate` currently checks source completeness, canonical references and endpoint resolution. Exact pair analysis should read the underlying declarations and distinguish those checks from formal language conformance.

Sources: [semantic catalog](../../../src/subsystems/semantics/catalog.ts), [semantic service](../../../src/app/semantic-service.ts), [notation contracts](../../../src/subsystems/base/notation.ts).

### Equivalence is stronger than correspondence

Current equivalence-class computation consumes existing `is-the-same` edges without a claim-review-state filter. A candidate mapping should therefore not be expressed as `is-the-same` merely annotated `proposed`. The proposal uses explicit correspondence/elaboration links for different notations and reserves equivalence for a deliberate identity decision. Native and modeled sources remain distinct; actual merge eligibility is narrower than equivalence.

Source: [equivalence implementation](../../../src/diagrams/object-merge/equivalence.ts).

## Special endpoints beyond the directory matrix

The following objects are covered by the overall proposal but are not additional `src/subsystems` directories and therefore do not create extra rows.

| Endpoint or surface | Treatment |
| --- | --- |
| Saved view | Presentation source identified by `(modelId, viewId)`. Use a view reference, not copied layout or the currently visible node set as a frozen scope. |
| Typed view reference | Current pointer identifies a view; proposed type-specific links should validate its resolved current view type/capabilities. Keep pointer identity independent of its view type. |
| Virtual `@all` | Referenceable computed presentation; not an immutable baseline or deletable saved view. |
| Relationship object | Existing edge represented by a derived `universal:relation` pointer. Enables work, evidence or notes to target an integration edge without creating a duplicate source. |
| Shared annotation | Canonical note can annotate nodes, relationships or view pointers. Domain annotations, such as BPMN text annotations, retain their own types. |
| Group | Separate domain grouping/aggregation from a visual group shape, palette grouping or view-tree parent. A reusable neutral semantic collection would be an explicit new type. |
| Port / named slot | Logical endpoint meaning stays with the source schema; occurrence position and slot visibility remain presentation. |
| PM/PG file reference | Typed, one-hop reference into its existing independent file reader. No automatic native graph copy or reciprocal source write. |
| Literal / unknown / none | Typed assertion values; not ordinary graph nodes or evidence that an unasserted fact is false. |

`src/diagrams` owns presentation/composition/query/rendering adapters and `src/app` binds them to sources. They are outside the 18-directory subsystem set. A subsystem switch should use those adapters to retain canonical selection, context and return navigation, while each editable field still invokes the source owner.

Sources: [domain objects and views](../../domain-objects.md), [unified object references](../../unified-objects.md), [view references](../../../src/diagrams/view-references.ts), [relationship objects](../../../src/diagrams/relation-objects.ts), [semantic workspace](../../semantic-workspace.md).

## Coverage and validation record

The matrix was produced by applying **78 curated unordered domain-pair families** in both directions, 10 curated unordered foundation/service interfaces in both directions, domain/service adapter rules and 18 diagonal policies. Directed output contains:

| Row classification | Rows |
| --- | ---: |
| Intra-subsystem | 18 |
| Semantic bridge proposals | 140 |
| Existing native integrations | 14 |
| Shared native identity | 2 |
| Mixed foundation interfaces | 26 |
| Adapter contracts | 104 |
| Infrastructure interfaces | 20 |
| **Total** | **324** |

Mechanical checks confirmed that the directory inventory matches the 18 named subsystems; every ordered pair occurs once; every required field is populated; and each cited repository evidence path exists. The native integration exceptions and source/target direction families were inspected against their declarations.

This is **rule-reviewed design coverage**, not a claim that 324 runtime scenarios were individually executed or that every pair of node instances is valid. No application runtime behavior was changed and no product test suite was run for these two analysis files.
