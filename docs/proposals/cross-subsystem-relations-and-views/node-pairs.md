# Node inventory and every directed type pair

This analysis covers the current source vocabulary at commit
`c376b90064efc0c0d5f8986eab89380c0badf4b4` (the merge of PR #20). It is
documentation and design-analysis tooling. It does not implement a relationship,
change a runtime schema, create model objects, or claim formal language
conformance.

The pair inventory separates **technical endpoint availability** from **a useful
semantic recommendation**. A generic relationship can technically connect many
objects for which there is no useful predefined domain relationship. Its
availability is not a reason to create a connection, infer equivalence, or change
task state, scheduling, estimation totals, ownership, or membership.

## Artifacts

| File | Contents |
| --- | --- |
| [node-types.json](node-types.json) | Every current modeled node type, distinct native record type, special pointer, logical owner/kind, source file, declared BPMN property references, and proposed semantic-family/grouping classification. Historical profiles and isolated file references are separate. |
| [vocabulary-inventory.json](vocabulary-inventory.json) | Exact imported node/edge descriptors, properties, explicit connection pairs, constraints, BPMN property-reference endpoint rules, native named relation descriptors, additional workflow references, and universal composition policy. |
| [node-pairs.csv.gz](node-pairs.csv.gz) | All 62,500 ordered current-type pairs, including the 250 type-diagonal pairs. UTF-8 CSV compressed with a zero gzip modification time. |
| [pair-rules.json](pair-rules.json) | Forty-one curated relation/projection candidates, exact selectors, purpose conditions, instance-check definitions, membership and identity policies, and computed counts. These are proposed policy descriptors, not installed runtime rules. |
| [generate-node-analysis.mjs](generate-node-analysis.mjs) | Reproducible extraction and matrix generation using Node's built-in TypeScript stripping and standard library only. It writes the four generated data files in this directory. |

The Markdown explanation is maintained separately from generated data. To inspect
the CSV without retaining a second artifact, run `gzip -dc node-pairs.csv.gz` or
read it with a CSV library. Array-valued fields use `|` between identifiers;
ordinary CSV quoting remains available for text containing commas or quotes.

## Universe and counting rules

There are **250 distinct current graph/source type identities**:

| Inventory category | Count | Interpretation |
| --- | ---: | --- |
| ArchiMate 4 | 44 | 42 element kinds and two semantic junction kinds. |
| Unified SAFe modeled vocabulary | 129 | Modeled concepts; these are distinct from native SAFe records. |
| BPMN | 21 | Process, participants, activities, events, gateways, data, annotations and groups. |
| DFD | 3 | Process, external entity and data store. |
| WBS | 6 | Project, phase, deliverable, control account, work package and planning package. |
| Planning | 4 | Scope, phase, milestone and synchronization point. |
| Estimation | 7 | Root, section, sizing item, category, role, estimate and note. |
| Mindmap | 1 | Topic. |
| Dependencies | 2 | Modeled task and milestone. |
| Universal base | 2 | Concept and annotation. |
| Special pointers | 2 | `universal:view` and derived `universal:relation`. |
| Native records | 29 | 15 Structree, 11 SAFe, memory, work item and task queue. |
| **Current type denominator** | **250** | **62,500 ordered pairs = 250 × 250.** |

The denominator includes both `A → B` and `B → A`. It includes `A → A` as a
**type pair**: two different objects of the same type can be endpoints even when
an edge rejects an object linking to itself. Instance-level self-link rules are
never inferred from the type diagonal.

The inventory separately records:

- **124 historical modeled profile node spellings:** 40 in `safe-core`, 77 in
  `safe-ai`, and seven in `structree@1.0.0`. They are compatibility profile
  entries, not 124 extra current canonical concepts or synonyms to merge
  automatically. Historical Structree contains folder, record, memory, feature,
  scenario, task and test, with four edge types. Its authored concepts remain
  distinct from current native Structree v2 even where a local type name matches.
- **Two historical native-source profile aliases:** `dot-local@1.0.0` has 29
  node alias entries and `dot-local@1.1.0` has 18 after excluding retired native
  SAFe palette entries. Those 47 version-qualified alias entries refer to the
  same native source identities already counted; they add zero canonical types.
- **Two isolated file-reference families:** PM memory and PG progress. They
  resolve through their existing readers and are not materialized graph copies.
- The saved **view source** is presentation-owned. Its graph pointer represents
  the target `(modelId, viewId)` address; counting both as separate design assets
  would double-count the same referenced presentation.
- A **queued task** is the task extension of a native `work_item`. A Planning
  task row reuses that work item. Neither is another node type in the denominator.

Native source API types and graph profile types are recorded separately. For
example, native `work_item` retains the historical graph type
`progress:work_item`; a complete queued instance is what Planning can schedule.
Native SAFe records use the mounted source projection's historic `dot-local`
namespace, while their actual owner remains SAFe. They do not become
`safe:<modeled-type>` sources because a renderer uses a similar symbol.
Profile version and `sourceKind` are necessary to distinguish a historical
authored `structree:feature` from a current native Structree feature. Qualified
spelling alone is not a sufficient compatibility key.

**The `owner` fields classify logical vocabularies or native registries.** They
are not a universal mapping to directories or write authority. In particular,
`universal:annotation` routes to the annotation owner, `universal:concept` to
shared objects, and a managed `work_item` uses the task source service despite
its retained `progress` registry/profile classification. Actual writes resolve
through `domainSourceOwner` or the native source service, with their current
guards. Both inventories include these exceptions and source locations.

## CSV columns

| Column | Meaning |
| --- | --- |
| `source_type_id`, `target_type_id` | Analysis inventory keys. `node:` distinguishes authored domain types, `native:` distinct native records, and `derived:` the relationship pointer. These keys are not new runtime object IDs. |
| `source_qualified_type`, `target_qualified_type` | Qualified graph vocabulary identities retained from the composed source contract. |
| `source_family`, `target_family` | Proposed review families used by curated bridge rules. They do not replace exact language matrices. |
| `source_owner`, `target_owner` | Logical vocabulary/native-registry classification, not a universal filesystem or writer map. Read the routing exceptions in the node inventory. |
| `existing_domain_relation_ids` | Exact declared domain edge types permitting the ordered endpoint types, before instance validation. Explicit `connections` take precedence over `sources × targets`. Universal edges are kept in separate columns. |
| `existing_domain_property_reference_paths` | Existing BPMN node property references with this exact declared owner and target type. These are source fields, not additional registered edge IDs or an already implemented `member-of` projection. |
| `existing_backing_relationship_reference_paths` | Existing properties of a particular backing relationship, represented conditionally through `universal:relation`. Currently this is Message Flow's `messageId`; it applies only when the pointer resolves to that exact BPMN relationship type. The pointer remains non-writable. |
| `existing_native_descriptor_relation_ids` | Existing native field-projected edge IDs with this exact source/target type. The original owner and field remain authoritative. |
| `existing_owner_reference_paths` | Existing guarded workflow intent or task-reference structures outside the native relation descriptor table. Bracketed role labels are explanatory path selectors, not newly registered predicate IDs. |
| `contextual_generic_relation_ids` | Technical availability of `universal:relates` and `universal:custom`. Custom still needs an authored verb and meaningful scope. |
| `conditional_prerequisite_relation_ids` | Technical availability of `universal:depends-on`, conditional on an actual authored prerequisite claim. It does not set task blockers or dates. |
| `explicit_identity_relation_ids` | Technical availability of `universal:is-the-same` for a deliberate same-thing assertion between distinct instances. It is not a contextual relation or a suggested equivalence. |
| `annotation_relation_ids` | `universal:annotates` only when the source type is exactly `universal:annotation`. A BPMN or Estimation note does not automatically acquire that source contract. |
| `authored_extension_carriers` | Native `knowledgeGraph.relations` and structured-memory assertions where applicable. These are extensible source fields, not blanket declarations of typed domain predicates. |
| `proposed_rule_ids` | Conditional relation/projection rules from `pair-rules.json`; empty means no curated recommendation for this type pair. Existing meanings can have a proposed normalized projection without requiring another editable fact. |
| `semantic_recommendation` | `conditional-curated-candidate`, `existing-owner-or-domain-semantics-only`, or `explicit-context-only`. These categories never assert that an instance relation is true. |
| `identity_policy` | Reuse the same source instance across views; preserve distinct instances/types; resolve pointers by exact address; never infer equivalence. |
| `required_instance_check_ids` | Check definitions in `pair-rules.json`, including owner guards, pointer resolution, language constraints, scope/revision, and geometry/membership distinctions. |

Every row is present even when all domain/native/curated lists are empty. Empty
lists do not mean the objects cannot be shown together or explicitly related for
context. They mean this analysis does not prescribe a stronger semantic claim.

## Exact existing support versus proposed bridges

The current extraction yields:

| Measure | Count |
| --- | ---: |
| Ordered type pairs | 62,500 |
| Pairs with one or more exact domain relation descriptors | 3,070 |
| Domain source-type / predicate / target-type triples | 5,121 |
| Pairs with existing BPMN node property references | 66 |
| BPMN source-type / property / target-type triples | 68 |
| Conditional relation-pointer pairs with a backing relationship reference | 1 |
| Backing relationship property-reference triples | 1 |
| Pairs with native named relation descriptors | 80 |
| Native named relation triples | 98 |
| Pairs with additional existing owner intent/task references | 15 |
| Owner intent/task reference triples | 39 |
| Pairs matching at least one curated relation/projection rule | 2,248 |
| Pairs with no curated relation/projection rule | 60,252 |
| Source-restricted `universal:annotates` pairs | 250 |

These are overlapping measures, not categories to add together. One pair can
have several existing predicates and several proposed candidate rules. The 39
additional owner reference triples comprise 35 work-intent role/target pairs,
three task extension references, and the task-specific interpretation of
`relations.dependsOn` as `is-blocked-by`. The latter also has a native descriptor;
the columns deliberately show different authoritative behavior surfaces rather
than silently dropping their distinction.

The 68 BPMN property-reference triples come from **51 declared node fields on
16 node types**; they are outside the five registered BPMN edge kinds. Two
owner/target pairs admit more than one field, giving 66 unique pairs. The one
Message Flow payload reference belongs to a relationship rather than a node;
its conditional pointer-backed row does not add another canonical node type.
The historical `pairsWithProposedBridge` count key includes the three new
membership/projection rules as well as bridge proposals.

The **5,121 domain triples are implementation-descriptor counts**, including
local junction segments, all relevant packs and relation variants. They are not
an ArchiMate normative matrix count. The repository separately documents 2,625
ArchiMate direct **ordinary-element** triples; different universes should not be
compared as if they were the same claim.

The current generic composition widens universal endpoints to the composed node
catalog, with the annotation source restriction. Therefore technical generic
availability covers all current pair rows. A real mount may expose only a subset
of profiles/native sources: availability must be checked again against the
mounted catalog and actual source objects.

### Avoiding Cartesian endpoint errors

The extractor uses an edge's explicit `connections` list whenever present. It
uses the `sources × targets` product only when the descriptor has no explicit
connection list. This distinction matters, for example:

- A DFD process can connect to a store, while an external entity cannot connect
  directly to a store through a DFD data-flow edge.
- A WBS work package is a leaf; it does not decompose into another work package
  merely because work packages appear elsewhere in the source/target sets.
- A BPMN event-based gateway has restricted sequence-flow targets.
- ArchiMate's exact ordered relationship matrix is preserved; a permitted
  relation in one direction does not make the reverse relation valid.
- Planning's qualified `progress:work_item` endpoint resolves to the native
  record type; it is not recreated as a Planning-owned task type.

For native named relations, all 29 current registry definition tables were
re-extracted and compared with their corresponding frozen catalog descriptors.
All 98 relationships matched. This comparison checks the relation descriptors;
it does not assert that every current schema field or workflow operation is
described by that historical catalog.

### BPMN property references and scope

The extractor reads `bpmnReferenceFields` and invokes
`bpmnReferenceTargetTypes(field, ownerType)` only for fields declared by that
owner's exact node/edge descriptor. Applying the target function to every node
would incorrectly give groups, messages, stores and foreign tasks BPMN scope.

| Existing field | Declared node owners | Eligible targets | Meaning and limit |
| --- | ---: | --- | --- |
| `processId` | 16 | Process or Sub-Process; **Participant permits Process only** | Direct process scope for eligible children; on a Participant, represents its top-level process. |
| `participantId` | 15 | Participant / Pool | Explicit participant scope. |
| `laneId` | 13 | Lane | Explicit responsibility partition for flow nodes. |
| `activityId` | 1 | Task, Sub-Process, Call Activity | Boundary attachment; not process containment. |
| `calledProcessId` | 1 | Process | Reusable process invocation; not containment of the called process. |
| `messageId` | 5 | Message | Event payload reference, subject to event-kind validation. |
| `messageId` on Message Flow | One relationship kind | Message | Payload of the backing flow; recorded separately from node fields. |

Current `createContext` resolves the fields against BPMN entities in the model
and computes process/participant scope. For a normal scoped element, an explicit
participant takes priority over lane scope and then attached-activity scope.
Process scope uses explicit `processId`, then lane scope, then attached-activity
scope, then the resolved participant's process. Nested process paths lead to a
top-level process; a pool can then be inferred only when exactly one pool
represents that process and no direct or inherited participant already resolves
the scope. Multiple possible pools remain ambiguous.

These distinctions matter for the proposed projection and editor:

- A boundary event can inherit process/participant scope from its activity, but
  the current resolver does **not** inherit `laneId`.
- A bare Process node receives no pool scope from current `createContext`.
  `pool.processId → process` supports a separate inverse **represented by** read;
  it does not establish that the Process is an ordinary child of the pool.
- A Sub-Process remains a process boundary. Moving its descendants to a pool
  must not flatten their direct process scope.
- A BPMN Group has only its category property. Data Store, Message and Text
  Annotation also have no participant/process membership fields. A generic
  link or geometric enclosure cannot supply missing language-owned fields.
- `calledProcessId` and `messageId` never become membership. `activityId` may
  occur in the provenance of inherited scope while retaining attachment meaning.

The current scope resolver returns references, scopes and ambiguity markers;
it does not emit a normalized `member-of` statement or its provenance path.
The new read projection is therefore explicitly a proposal. It should carry
the source reference/path, scope axis, direct/inherited/inferred status and
revision, and suppress or diagnose contradictory/ambiguous results instead of
inventing a membership edge.

### Curated bridge rules

Rules BR01–BR06 propose extending **existing canonical work intent** to modeled
objects, packages and relation pointers. BR07–BR15 cover process/data refinement,
native specifications and decisions. BR16–BR23 cover estimation and explicit
scope/sketch correspondence. BR24–BR27 cover discovery, risks and test
specifications. BR28 supplies a deliberate typed-view context link. BR29 relates
planning intervals to schedule scopes. BR30 lists exact native/modeled delivery
correspondence candidates with a reuse-first policy.
BR31–BR38 add scoped delivery-to-capability enablement, planned delivery scope,
estimation-root/section scope, BPMN/DFD behavioral correspondence, native
requirement/goal and objective/outcome correspondence, organizational/boundary
mapping, and delivery contribution to outcomes.

BR39–BR41 cover explicit grouping and the normalized membership interface:

| Rule | Candidate type pairs | Proposed behavior |
| --- | ---: | --- |
| BR39 | 58 | `member-of` reads from eligible BPMN children to Process/Sub-Process, Participant or Lane, backed by declared scope fields or a valid resolver path. Inverse `contains` is derived. |
| BR40 | 500 | Explicit non-owning collection membership from any of the 250 types to either current group type: ArchiMate Grouping or BPMN Group. Prefer an owner relation when it owns the selected meaning; otherwise store one canonical collection fact. |
| BR41 | 234 | `context-member-of` to a Pool for 229 foreign types plus the five BPMN types without member scope. Preserve context meaning; prefer `participant.processId` when the purpose is to represent a Process. |

The 15 scope-capable BPMN types and Participant itself are excluded from BR41's
default candidate set. Valid BPMN membership uses BR39; contextual links remain
available without falsely changing process membership. BR40/BR41 are deliberate
user grouping choices, not predictions that all such pairs should be grouped.
The `excludeTypes` selector is an explicit negative filter; it cannot broaden
any source-language endpoint contract.

Each rule names a required purpose condition and checks. Family membership
alone is insufficient evidence. BR30 uses explicit ordered pairs, not the
Cartesian product of every native and modeled SAFe type. It deliberately
preserves distinctions such as team versus portfolio and native source versus
modeled representation.

Correspondence rules explicitly set `symmetricCandidate: true`, so the reverse
type-pair row can offer the same conditional correspondence. This does not
reverse directional implementation/refinement/enablement relations, infer a
transitive mapping, assert object identity or create duplicate inverse edges.

The rule predicates beginning with `bridge:` are proposal labels, not registered
runtime edge IDs. The `member-of` / `context-member-of` labels are also proposed
normalized membership interfaces, not current registered edge types. The
`work-intent:` labels name proposed extensions of the
current owner intent mechanism. Existing native-target work intents appear
separately in `existing_owner_reference_paths`; an ArchiMate target never appears
there merely because a proposed rule would support it.

## Shared nodes, groups and typed view references

`universal:view` rows cover references to a view of any compatible declared type.
An actual target's view type, profile version, renderer and source scope are
**instance-level** information. This matrix does not enumerate every possible
view instance as another node type or assume that a view's title determines its
type.

The requested inline view representation is a read-only rendering of the
target view inside a reference occurrence. It can show a task's whole linked
BPMN process view without copying the process nodes into the containing model.
Such a context link does not assert implementation of every current or future
member. Whole-view commitments need explicit member snapshots or a reviewed
live-scope policy. The embedding renderer must bound nested references and
handle unavailable targets while preserving source identity.

The user's group-intersection behavior is a display-order rule: qualifying
linked nodes can be rendered above an intersecting group so that they appear
inside it. This geometric relationship must not create semantic membership,
ownership, WBS parentage, queue membership or estimation contributions. A group
type can still have native semantic membership rules; those rules are evaluated
independently.

**BPMN pools use the same group UX.** A pool is the existing Participant node;
its occurrence behaves as a background container, and directly linked,
intersecting children/context remain visible and pickable above it. A relation
from an inside node to its group/pool is meaningful independently of geometry.
The shared read interface distinguishes authoritative BPMN scope, explicit
non-owning collection membership and context-only membership. An arbitrary
`relates` link can qualify for the overlap rendering rule while conveying none
of those membership meanings.

Common **Add / Remove / Move** controls or a deliberate highlighted drop should
route an eligible BPMN member to its owning fields and scope validation. They
must account for inherited scope: deleting an absent direct `participantId`
does not remove membership derived through a lane or process. A move must show
the affected lane, attachment, process boundaries and flows, preserving them or
preparing a consistent change. It must not reparent a boundary event apart from
its attached activity or silently flatten a Sub-Process. A foreign task or view
reference grouped with a pool instead uses one canonical context-membership
relation; it never receives BPMN process membership or a fabricated
`participantId`. Inverse `contains` is a query/display projection of the same
fact, not another editable edge.

`universal:relation` is a derived pointer to an existing edge or native named
relation. The pair matrix supports work/evidence/context about that relation
without treating the pointer as a separately writable source. It does not make
formal ArchiMate edge-to-edge relationships implemented or conformant.

ArchiMate junctions and BPMN gateways retain their owning language constraints.
They are not generic Boolean connectors for cross-subsystem rules. A task may
explicitly implement or verify gateway behavior, while a generic link to that
gateway cannot import BPMN execution semantics into the task system.
Junctions, gateways, annotations, semantic groups and view/relation-reference
cards are excluded from a default implementation-gap denominator. An explicit
selected scope can opt into work about their meaning or behavior; offering a
candidate rule never schedules or creates that work automatically. This policy
is retained on every type and in instance check C23.

## Reproduce and inspect

From the repository root, with Node 24 supporting direct TypeScript imports:

```bash
node docs/proposals/cross-subsystem-relations-and-views/generate-node-analysis.mjs
```

No package installation, network access, service start, database or browser is
required. Paths resolve from the script's location. Vocabulary modules are
imported from this checkout; current native relation literals and the work-intent
target table are inspected without initializing the application or its writers.
The generator also imports the BPMN reference resolver and validator for small
bounded scope-resolution fixtures; it performs no application mutation.
The self-contained historical Structree v1 descriptor is read after omitting its
unrelated re-export of the current native renderer catalog; its descriptor data
is unchanged. Node's built-in `stripTypeScriptTypes` performs that local type
stripping and can emit its standard experimental-feature notice.

The generator writes deterministic JSON ordering and pair ordering, and gzip
uses modification time zero. It checks:

- Unique inventory and qualified type IDs, with no unclassified current type.
- Native descriptor consistency for all 29 native record definitions.
- Every domain endpoint resolves, including cross-pack native task references.
- Every proposed rule selector/type/family/check resolves; no rule is dead.
- Exactly one row for every ordered pair and all 250 type-diagonal rows.
- The universal annotation source restriction.
- Representative positive and negative ordered endpoint cases for DFD, WBS,
  BPMN and ArchiMate, plus Planning's native task reuse.
- Existing native work intent remains distinct from proposed domain-target
  intent; explicit correspondence pairs are not expanded into products.
- BPMN reference owners must declare the field; Participant and called-process
  target restrictions, boundary attachment and event payload guards remain exact.
- Lane/process/unique-pool resolution, boundary attachment without invented
  lane membership, ambiguous multiple pools and bare-process scope are checked
  against the current resolver. Foreign nodes remain outside that resolver.
- Pool context membership stays separate from BPMN scope membership, and
  property-reference counts agree with the extracted owner declarations.
- Gzip round-trip and fixed modification time.

The generated manifest contains CSV and gzip SHA-256 values and per-rule match
counts. These are static analysis checks of this artifact's construction. They
are not application regression tests, an assessment of an actual user's model,
or certification of ArchiMate, BPMN, SAFe or another standard.

## Scope and limits

This is a complete **type-pair disposition** over the declared current 250-type
universe. It is not a claim that every possible real-world relationship has been
invented or validated. Runtime topology, source availability, business truth,
language-specific instance rules, authorization, accepted scope and evidence
still require their respective checks.

New vocabulary types should be classified deliberately and regenerate the
inventory. A new endpoint without a reviewed family currently fails generation;
it does not silently receive broad integration privileges. If a current native
descriptor diverges from its frozen comparison, update the extractor's baseline
and explain the change rather than suppressing the mismatch.

Files PM/PG, custom mounted source definitions, third-party packs and arbitrary
user-created profile types are outside the 250-type denominator. Their extension
points are recorded, and a mounted-workspace inventory should be generated from
that actual catalog before making an exhaustive claim about a deployment.
