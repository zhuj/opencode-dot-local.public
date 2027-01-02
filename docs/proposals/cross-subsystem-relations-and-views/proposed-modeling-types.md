# Proposed use-case, data-type, sequence, class and ER vocabularies

Status: **design proposal, not runtime implementation**. Baseline:
`c376b90064efc0c0d5f8986eab89380c0badf4b4`. The proposed initial vocabulary
version is `0.1.0`, subject to review before registration.

The recommended first implementation adds **28 addressable node types across
five finite vocabularies**, with **46 proposed edge kinds**. It reuses canonical
native records, architecture objects, shared type definitions, view references
and relationship pointers. A new diagram shape does not justify another source
object. A distinct structural model is useful when it adds meaning that the
retained source does not already own.

The existing **250-type inventory and 62,500 current-type pairs remain
unchanged**. This companion describes only the additional proposed universe.
It does not claim complete UML, JSON Schema, ER/database or Mermaid conformance.

## Artifacts and exact coverage

| Artifact | Contents |
| --- | --- |
| [proposed-modeling-types.json](proposed-modeling-types.json) | Proposed nodes, scalar properties, exact ordered edge endpoints, reference-target rules, owners, constraints, 44 bridge candidates, view capabilities, integration gates and computed counts. |
| [expansion-node-pairs.csv.gz](expansion-node-pairs.csv.gz) | Every additional directed type pair involving at least one of the 28 proposed types. Each row distinguishes proposed owner semantics, property references, conditional bridges and context-only cases. |
| [expansion-subsystem-pairs.csv](expansion-subsystem-pairs.csv) | All 205 directed subsystem cells involving the five new IDs among the combined 23-subsystem universe. Infrastructure responsibilities remain separate from business relationships. |
| [generate-expansion-analysis.mjs](generate-expansion-analysis.mjs) | Reproducible generator. It reads the baseline node/subsystem inventories and writes the three data artifacts above; it never changes the baseline or runtime sources. |

| Measure | Count |
| --- | ---: |
| Observed canonical types retained | 250 |
| Proposed node types | 28 |
| Proposed edge kinds | 46 |
| Exact proposed edge endpoint pairs / triples | 92 / 106 |
| Proposed node-property reference pairs / triples | 5 / 5 |
| Conditional message-property pairs / triples through a relation pointer | 8 / 9 |
| Additional current → proposed node pairs | 7,000 |
| Additional proposed → current node pairs | 7,000 |
| Proposed → proposed node pairs | 784 |
| **Additional directed node pairs** | **14,784** |
| Curated bridge candidates | 44 |
| Additional pairs matching a curated bridge | 911 |
| Additional pairs without a curated bridge | 13,873 |
| Additional pairs without any specific proposed owner/reference/bridge semantics | 13,774 |
| Directed new ↔ existing subsystem cells | 180 |
| Directed new ↔ new subsystem cells, including five self cells | 25 |
| **Additional directed subsystem cells** | **205** |

Descriptor, reference and bridge counts overlap; they are not disjoint
categories to add together. A row can have both an owner rule and a conditional
mapping candidate.

The node denominator is `2 × 250 × 28 + 28² = 14,784`; it excludes all 62,500
already analyzed current/current pairs. The subsystem denominator is
`23² − 18² = 205`. A diagonal is a **type pair**, not permission for an object
to link to itself. For example, two class instances/types can be association
endpoints, while generalization still rejects instance self-links and cycles.

One proposed property needs explicit treatment outside this denominator:
`sequence:message.replyToMessageRef` relates two backing message edges through
the already counted `universal:relation` pointer type. Its complete target rule
is retained in `propertyReferences` and `referencesOutsideAdditionalPairs`.
It does not justify another message node or a repeated current/current CSV row.

## Source model and identity decisions

The current notation contract has `Properties = Record<string, Scalar>` and
scalar `PropertySpec` kinds. It already supports scalar object-reference
strings, exact vocabulary dependencies and explicit reused node references.
Consequently, a record's fields, an operation's parameters and a composite
key's ordered members should be separate sources with stable IDs. They should
not be hidden arrays or serialized JSON in a text property.
See [notation.ts](../../../src/subsystems/base/notation.ts) and
[object-reference-values.ts](../../../src/subsystems/object-reference-values.ts).

The following decisions apply to the entire proposal:

- **Reuse first.** A native scenario, entity or interface can be displayed as
  itself with a compatible read-only representation. A separate use-case,
  classifier, ER entity or type definition is created only for a distinct
  purpose, with an explicit refinement/mapping relationship.
- **Members remain sources.** A property or field displayed as a compartment
  row retains the same canonical ID used by requirements, tasks and tests.
  Collapsing the card does not delete members or their relations.
- **Types are reusable; uses remain distinct.** A class property, ER attribute
  and operation parameter may reference the same type definition. Their
  ownership, required presence, nullability, multiplicity and storage/wire
  mapping still belong to their respective member sources.
- **A message has one identity.** The recommended sequence message is a
  canonical edge with event references. Its relation pointer, message-ledger
  row and arrow all address that edge; there is no independently editable
  message node.
- **A lifeline is a role.** Two roles can reference one canonical participant
  or be typed by one classifier. They remain two lifeline nodes. Two visual
  occurrences of one role are a different concept.
- **No automatic equivalence.** An alias, mapped property, corresponding
  record, shared label or similar shape never generates `is-the-same`.
- **Source semantics do not change with the view.** An ER entity's modeling
  level and storage family are source facts. A view can filter or explain them,
  but switching to a physical-looking diagram does not retype the source.

Package/schema frames can use explicit shared context groups. They are not
additional core types in this first catalog. Class enumeration uses
`data-type:enum`; a second independently mutable class enum is unnecessary.

The `owner` fields classify logical vocabularies or registries. Actual writer
routing remains a separate lookup. The baseline exceptions still matter:
universal annotations route to annotations, universal concepts to objects, and
managed work uses Tasks despite its retained Progress registry/profile label.

## Exact proposed node types

All properties below are scalar. Core source identity/name is retained from the
existing object contract. The JSON catalog contains the complete property
descriptors, defaults, required flags, enums and numerical bounds.

### `use-case` — three nodes, five edge kinds

| Qualified type | Meaning | Principal scalar properties |
| --- | --- | --- |
| `use-case:actor` | A subject-relative actor role when an existing canonical actor alone is insufficient | `roleKind`, `description` |
| `use-case:use-case` | A user-visible goal at a declared scope | `goal`, `level`, `precondition`, `successCondition`, `description` |
| `use-case:system-boundary` | Explicit subject scope with group-style presentation | `subjectRef`, `scopeStatement`, `description` |

| Edge | Exact endpoint family and direction |
| --- | --- |
| `participates-in` | Proposed actor, existing ArchiMate business actor/role, or native SAFe team → proposed use case |
| `in-scope` | Use case → system boundary |
| `includes` | Including use case → included use case |
| `extends` | Extension use case → extended use case; authored condition and narrative location hint |
| `generalizes` | Specific actor → general actor **or** specific use case → general use case; no cross-kind product |

The direct participation alternatives allow compatible existing actors to be
reused without creating proxy records. Participation is not work assignment,
call direction or execution order. `in-scope` is explicit non-owning subject
membership; geometry is insufficient. A reusable use case can have several
explicitly declared subjects rather than being moved merely because one view
shows it inside another frame.

This finite subset rejects generalization and include cycles. It deliberately
does not model formal addressable UML ExtensionPoint objects: `locationHint`
is narrative context only. A future requirement to reference extension points
individually would add an explicit member type and expand the pair inventory.

### `data-type` — nine nodes, nine edge kinds

| Qualified type | Meaning | Principal scalar properties |
| --- | --- | --- |
| `data-type:scalar` | A declared scalar contract | `scalarKind`, numeric/length bounds, `pattern`, `formatHint`, `unit` |
| `data-type:record` | Reusable named record shape | `openness`, `namespace`, `contractVersion` |
| `data-type:field` | Addressable owned record field | `ordinal`, `wireName`, `required`, `nullable`, `readOnly` |
| `data-type:enum` | Reusable literal-domain type | `literalDomain` |
| `data-type:enum-value` | Addressable owned literal | `ordinal`, `literalKind`, `literal` |
| `data-type:alias` | Named transparent or nominal type alias | `opaque` |
| `data-type:collection` | List, set or map contract | `collectionKind`, `minItems`, `maxItems` |
| `data-type:union` | Any-of, one-of or tagged union contract | `unionKind`, `discriminator` |
| `data-type:variant` | Addressable owned union branch | `ordinal`, `tagValue` |

The six **type definition** endpoints are scalar, record, enum, alias,
collection and union. Field, enum-value and variant are members; they cannot
stand in for arbitrary type definitions.

| Edge | Exact endpoints |
| --- | --- |
| `has-field` | Record → field |
| `field-type` | Field → one of the six type definitions |
| `has-value` | Enum → enum-value |
| `alias-of` | Alias → one of the six type definitions |
| `item-type` | List/set collection → one type definition |
| `key-type` | Map collection → scalar, enum or alias, subject to resolved key-domain policy |
| `value-type` | Map collection → one type definition |
| `has-variant` | Union → variant |
| `variant-type` | Variant → one type definition |

A member has one structural parent and a unique authored ordinal within that
parent. A field has one accepted-model type. List/set and map slots are
exclusive. Enum literals and union variants are nonempty in the complete-model
subset; literal domains, tag uniqueness, bounds and scalar applicability need
owner checks.

Pure alias cycles are rejected. Guarded recursive record/collection types can
remain valid, but readers expand them with explicit limits. Reference recursion
is different from a cycle in structural ownership. An alias retains its own
identity, especially when `opaque` declares nominal distinction.

This is a storage-neutral structural contract vocabulary. JSON Schema's
by-reference/recursive structure and its separate presence, type and enum
constraints are useful reference points, but the catalog does not implement
the complete keyword language or prove assignment compatibility. See
[JSON Schema Core 2020-12](https://json-schema.org/draft/2020-12/json-schema-core)
and [JSON Schema Validation 2020-12](https://json-schema.org/draft/2020-12/json-schema-validation).

### `class` — four nodes, eight edge kinds

| Qualified type | Meaning | Principal scalar properties |
| --- | --- | --- |
| `class:classifier` | A class or interface | `classifierKind`, `abstract`, `namespace` |
| `class:property` | Addressable property of one classifier | `ordinal`, visibility, multiplicity, `static`, `readOnly`, `nullable`, opaque default expression |
| `class:operation` | Addressable operation of one classifier | `ordinal`, visibility, `static`, `abstract`, `query` |
| `class:parameter` | Addressable input/output/return parameter of one operation | `ordinal`, `direction`, multiplicity, `nullable`, opaque default expression |

| Edge | Exact endpoints |
| --- | --- |
| `owns-property` | Classifier → property |
| `owns-operation` | Classifier → operation |
| `has-parameter` | Operation → parameter |
| `property-type` | Property → shared type definition or classifier |
| `parameter-type` | Parameter → shared type definition or classifier |
| `generalizes` | Specific classifier → general classifier |
| `realizes` | Class-kind classifier → interface-kind classifier |
| `association` | Classifier → classifier, with scalar role/multiplicity/navigation/aggregation metadata |

The return is `class:parameter(direction=return)`, with at most one return
parameter in this subset. It is not a hidden nested return-type field competing
with the parameter source. The chosen language profile controls overload and
multiple-inheritance restrictions. Generalization remains acyclic; drawing a
realization edge does not establish implementation conformity.

Binary associations have one canonical edge. Self-type associations can describe
recursive structures such as a tree; that does not assert an object contains
itself. N-ary associations, association classes, individually addressable
association-end objects and executable bodies are deferred. They can be added
deliberately if users need to target those members independently.

### `sequence` — six nodes, twelve edge kinds

| Qualified type | Meaning | Principal scalar properties |
| --- | --- | --- |
| `sequence:interaction` | A chosen interaction/scenario specification | `scenarioScope`, `completeness` |
| `sequence:lifeline` | A canonical interaction role | `roleName`, optional `displayOrder` |
| `sequence:event` | Addressable send, receive or other occurrence | `eventKind`, optional `displayOrder` |
| `sequence:execution` | An activation/execution span with referenced bounds | optional `displayOrder` |
| `sequence:fragment` | Alt, opt, loop, par, critical or referenced interaction | `operator`, loop bounds, `referencedInteractionRef`, optional `displayOrder` |
| `sequence:operand` | An owned branch/body of a fragment | `ordinal`, `guard` |

| Edge | Exact endpoints |
| --- | --- |
| `has-lifeline` | Interaction → lifeline |
| `contains` | Interaction or operand → event, execution or fragment |
| `has-operand` | Fragment → operand |
| `on-lifeline` | Event → lifeline |
| `execution-on` | Execution → lifeline |
| `starts-at` / `finishes-at` | Execution → event |
| `precedes` | Event → event |
| `message` | Lifeline → lifeline; self-role and parallel messages allowed, subject to occurrence checks |
| `typed-by` | Lifeline → class classifier |
| `represents` | Lifeline → proposed actor or an exact retained architecture/native participant type |
| `executes` | Execution → class operation |

#### One canonical message edge

`sequence:message` has scalar properties `messageKind`, `sendEventRef`,
`receiveEventRef`, optional `payloadTypeRef`, optional `signatureRef` and optional
`replyToMessageRef`. The first subset supports sync-call, async-call,
async-signal and reply. It requires both endpoint occurrences; found/lost
messages, gates, creation/destruction lifetimes and timing constraints are
deferred rather than guessed.

| Message property | Exact target and instance guard |
| --- | --- |
| `sendEventRef` | One send event on the source lifeline in the same interaction |
| `receiveEventRef` | One distinct receive event on the target lifeline in the same interaction |
| `payloadTypeRef` | One shared type definition; source field is authoritative |
| `signatureRef` | A class operation for an explicitly compatible call/reply; an async signal is not silently treated as an operation call |
| `replyToMessageRef` | A canonical earlier sync-call edge in the same interaction with reversed roles |

A send/receive occurrence cannot be shared by two message edges in this subset.
The message ledger edits this edge. Queries may project payload/signature links
with source-path provenance; they do not create competing editable edges. Work,
contracts, decisions and verification can target the existing relationship
pointer, reusing the baseline proposal rules for work about a relation.

For illustration, the **proposed** message source can contain these fields:

```json
{
  "id": "message-authorize",
  "type": "sequence:message",
  "sourceId": "role-checkout",
  "targetId": "role-gateway",
  "properties": {
    "messageKind": "sync-call",
    "sendEventRef": "dot-local://object/node%3Asequence%3Aevent/send-authorize",
    "receiveEventRef": "dot-local://object/node%3Asequence%3Aevent/receive-authorize",
    "payloadTypeRef": "dot-local://object/node%3Adata-type%3Arecord/authorize-request",
    "signatureRef": "dot-local://object/node%3Aclass%3Aoperation/authorize"
  }
}
```

This illustrates scalar canonical-reference syntax; it is not a currently
accepted mutation request. Registration, source-schema validation and the
interaction checks are still required.

#### Source order and fragments

Semantic order is the acyclic union of authored `precedes`, message
send-before-receive and execution-start-before-finish constraints, interpreted
within declared fragment scope. Coordinates, source-file order and
`displayOrder` do not assert this order. A **Move message before/after** command
prepares an owner edit to the applicable occurrence constraints. A freeform
arrangement command edits presentation only.

The first subset uses these explicit fragment rules:

- `alt` and `par` have at least two operands; `opt`, `loop` and `critical` have
  one; `ref` has no operands and one referenced interaction.
- Operand ordinals organize branches for reading. They do not serialize
  alternative or parallel execution.
- Ordering between mutually exclusive alternatives is rejected. An explicit
  cross-par ordering can be retained when acyclic.
- Complete message endpoints and execution bounds must share compatible
  conditional and iteration scope. The first implementation rejects ends in
  different alt/opt/loop contexts instead of improvising partial-message rules.
- Loops remain declared repeated behavior. Their bodies are not duplicated into
  an arbitrary finite trace without a selected export/scenario policy.
- Nested interaction references are bounded during reading/export. A reference
  does not clone its interaction into the caller or grant the embedded view a
  separate writer.

This is a deliberately constrained application design inspired by interaction
modeling. The [OMG UML specification index](https://www.omg.org/spec/UML/2.5.1)
and [OMG Foundation topic outline](https://www.omg.org/certification/uml/UML2-Foundation.pdf)
identify the relevant interaction/member/use-case concepts. They do not make
these proposed storage choices a complete UML implementation.

### `er` — six nodes, twelve edge kinds

| Qualified type | Meaning | Principal scalar properties |
| --- | --- | --- |
| `er:entity` | Conceptual, logical or physical entity structure | `modelLevel`, `storageFamily`, `namespace` |
| `er:attribute` | Addressable attribute of one entity | `ordinal`, `nullable`, optional storage-type hint and opaque default expression |
| `er:key` | Addressable candidate/primary/unique key | `kind` |
| `er:key-member` | One ordered member of a composite key | `ordinal` |
| `er:foreign-key` | Optional relational reference refinement | optional physical `onDelete`, `onUpdate` policies |
| `er:foreign-key-member` | One ordered source-to-target member mapping | `ordinal` |

| Edge | Exact endpoints |
| --- | --- |
| `owns-attribute` | Entity → attribute |
| `attribute-type` | Attribute → shared type definition |
| `owns-key` | Entity → key |
| `has-key-member` | Key → key-member |
| `key-member-attribute` | Key-member → attribute of the key's entity |
| `owns-foreign-key` | Source entity → foreign-key |
| `references-key` | Foreign-key → referenced key |
| `has-foreign-key-member` | Foreign-key → foreign-key-member |
| `source-attribute` | Foreign-key-member → attribute of the source entity |
| `target-key-member` | Foreign-key-member → member of the referenced key |
| `relationship` | Entity → entity, with declared endpoint cardinalities/roles and identifying flag |
| `implements-relationship` | Foreign-key → relation pointer backing the corresponding `er:relationship` |

An attribute can use a record or collection type in an appropriate logical or
document model. A relational provider profile may restrict that choice; the
general vocabulary does not silently impose SQL scalar-column rules.

Composite members have stable IDs and unique nonnegative ordinals. Gaps in
ordinal numbers are acceptable: relative sorted order defines the declared
tuple. A foreign key supplies a complete ordered one-to-one mapping to the
referenced key members; matching numeric ordinal values are not required.
Source attributes belong to the owning source entity. Referenced members belong
to the chosen target key. Type compatibility uses a declared profile, not
matching labels.

Logical binary relationships and optional foreign-key refinements are distinct
facts. A many-to-many conceptual relation does not automatically create a join
entity, and a relation in the diagram does not execute a database migration.
Physical referential actions require a physical relational source and an
explicit provider policy. PostgreSQL's
[constraint documentation](https://www.postgresql.org/docs/current/ddl-constraints.html)
is one concrete reference for multi-column relational constraints; it is not
the definition of the storage-neutral core.

## Cross-subsystem relation choices

The exact selectors and conditions for XR01–XR44 are in the JSON catalog.
Every other additional type pair explicitly remains without a stronger
recommendation. Generic context is conditional on future registration, mounted
capabilities and endpoint resolution; it is **not currently available merely
because a row exists**.

### Among the five proposed families

| Families | Recommended conditional relation or reuse | Deliberate limit |
| --- | --- | --- |
| Use case ↔ data type | Use case consumes/produces an explicitly declared contract type | No actual data production or event order inferred |
| Use case ↔ sequence | Interaction elaborates a chosen use-case path; lifeline may reference an actor role | A whole use case is not one generated linear trace |
| Use case ↔ class | Classifier/operation realizes a selected part of the behavior | Design relation is not proof of implementation |
| Use case ↔ ER | No default direct semantic bridge; follow declared scenario/message/contract mappings | Co-location does not imply CRUD or persistence |
| Data type ↔ class | Property/parameter uses the canonical type; optional explicit record/member mapping | A type use is not identity of the two members |
| Data type ↔ sequence | Canonical message `payloadTypeRef` points to the shared type | Lifeline/event is not itself a payload contract |
| Data type ↔ ER | Attribute uses the canonical type; entity/record and field mappings are explicit | Storage and wire optionality remain separate |
| Class ↔ sequence | Lifeline typed-by classifier; execution refers to operation; message signature points to operation | No duplicate editable signature relation |
| Class ↔ ER | Classifier persists-as entity; property maps-to attribute with transformation policy | No automatic class/table equivalence |
| Sequence ↔ ER | A pointer to an actual message may have an authored accesses-data relation | No default lifeline/event-to-table mapping or observed execution claim |

### With the current subsystem families

| Current subsystem or owner | Proposed integration |
| --- | --- |
| ArchiMate | Use-case/interaction behavior context; retained participant reuse; classifier implementation detail; information-contract/ER refinement |
| BPMN | Use-case/process elaboration; chosen interaction scenarios; message/data-object payload types; operation implementation of selected automated tasks; store/entity scope |
| DFD | Flow-relation payload types, operation/transformation implementation and store/entity scope; no default use-case/data-flow shortcut |
| Structree | Reuse native scenario, entity and interface first; retain requirements, ADRs, contracts and test specifications; target exact new members when justified |
| Tasks | Extend canonical work intent to selected new targets; retain queue, claim, lifecycle and guarded mutation behavior |
| Progress | The same canonical work item can investigate/implement/verify a new target; file PG records remain separate |
| Native/modeled SAFe | Delivery intent names a bounded design result; native and modeled capability/feature identities remain distinct |
| Planning | Scope/phase plans delivery of a bounded design change; linked canonical queued tasks alone receive schedules |
| Estimation | Item/contribution sizes a scoped change; root/section defines scope without adding points; contribution identity prevents double counting |
| WBS | Work package/deliverable names a bounded result in the new design scope; no automatic task/source parentage |
| Dependencies | Design is context for a sketch; resolve canonical work before operational planning effects; no new default direct semantic bridge |
| Mindmap | Reviewed typed concepts refine retained discovery topics without automatic promotion or equivalence |
| Memory | Source-owned assertions/evidence reference new registered targets; confidence is not implementation or acceptance |
| Base | Scalar notation, qualified identities, universal context, annotations and pointers; endpoint registration remains a gate |
| Domain objects | Owner routing, source enumeration, schema and guarded patch integration |
| Semantics | Typed projections, exact property/edge provenance and bounded queries; no second writer |
| Knowledge graph | Native-owner authored knowledge can reference new sources; no graph-owned copies of the modeled objects |
| Workflows | Prepared multi-object edits, revision checks, canonical intent extension, deletion/impact plans and receipts |

The directed subsystem CSV includes both navigation directions. It preserves
the stored direction from the relation/property/rule catalog; an inverse read
does not create another editable inverse edge. Tasks/Progress can both navigate
the shared `work_item`, which is still counted once in the node universe.
Subsystem property-path direction follows the declaring owner. Thus message
payload paths belong to Sequence even when a node-level query reaches them
through the shared relationship-pointer type.

## Groups, views and relationship pointers

Shared groups can explicitly collect new types under the same distinction used
by the baseline proposal: authoritative domain membership, non-owning
collection membership and context-only membership have different meanings.
The source row remains authoritative even if it is rendered inside a classifier
or key card.

New nodes are foreign to BPMN participant scope. An intentional context group
with a pool uses `context-member-of`; it never writes `participantId` or makes
the node part of the BPMN process. A system boundary has its own
`use-case:in-scope` relation for use cases; foreign tasks, view references and
other contextual material can be explicitly grouped without becoming system
owned behavior. The actor remains an external role by meaning, not by whatever
coordinates happen to place its shape.

The linked-overlap painting rule applies to compatible group/pool/boundary
backgrounds. Painting above a frame, arbitrary `relates` links and geometric
intersection do not create membership. Add/Remove/Move controls or a deliberate
highlighted drop select an explicit valid owner operation.

Typed view references retain `(modelId, viewId)` identity and can render a
compatible target read-only inside the reference occurrence. A task may embed
the whole sequence/use-case/ER view as context without copying its members or
asserting all of them are implementation scope. Whole-view commitments require
explicit snapshots or reviewed live-scope drift policy.

A relation pointer can address a sequence message, class association, ER
relationship or member/type edge. Source-property projections retain their
backing owner. The pointer remains derived and is not independently writable.
The baseline relation-focused work/contract/ADR/test proposal rules can be
reused for these new backing edge kinds after registration; their existing
pointer-type pairs need not be counted again.

## Specialized views and export contract

The catalog proposes eleven view capabilities: ten family-specific views and
one shared swimlane representation. These are adapters, not extra canonical
business types.

| View | Important source contract |
| --- | --- |
| Actor/use-case map and coverage matrix | Canonical actors, explicit subject membership and retained scenario/criterion coverage |
| Type schema tree and field dictionary | Canonical member rows, bounded recursive references and presence/nullability distinctions |
| Class diagram and contract table | Canonical property/operation/parameter rows; signature and type links |
| Sequence canvas and message ledger | Authored partial order/fragments, role identity and one canonical message edge |
| ER diagram and key/reference inspector | Source modeling level, exact ordered composite members and mapping provenance |
| Shared responsibility swimlane | Existing scope/assignment source facts, with context membership kept visibly distinct |

Current renderer and interaction unions are finite, so merely writing
`renderer: sequence` in a profile is insufficient. Registration must update the
schema, dispatcher, projection and mutation contract together. The existing
source/occurrence separation remains useful for every renderer.
See [diagram contracts](../../../src/diagrams/contracts.ts) and
[profile schemas](../../../src/diagrams/profiles.ts).

Mermaid is an export target for a selected bounded projection. The adapter can
choose a native family when supported by the selected target version, or a
labeled graph/table projection with a fidelity report. Independent events may
need a textual linearization; that export choice must not become authored model
order. Unsupported member, type, key or fragment semantics should remain in the
report rather than disappear under a claim of full round-trip fidelity. The
shared architecture and capability/version policy are in
[mermaid-and-modeling-expansion.md](mermaid-and-modeling-expansion.md).

## Example: design → interaction → implementation → verification

Start with a retained native scenario for authorizing an order and an ArchiMate
application/service design. The use case expresses the user-visible goal; the
scenario remains one path through it. Reuse an existing actor directly when
its role already fits.

Create an interaction only for the chosen path. Its checkout and gateway
lifelines are roles that reference the retained architecture participants and
can be typed by classifiers. The `authorize` message is one canonical edge with
its two event references. It points to the existing shared `AuthorizeRequest`
record and the addressable class operation; the operation's input parameter uses
that same type definition.

If the scenario changes persistence, retain the native entity as context and
add a distinct logical ER model only when its typed attributes/keys are useful.
An attribute can use the same scalar type as a request field. A property-to-
attribute mapping states the actual transformation; shared type use alone is
not the mapping. A message-to-entity accesses-data claim is authored explicitly
through the message's relation pointer.

Create or reuse canonical implementation work and target the exact operation,
message relationship or key member through the proposed work-intent extension.
The current native intent contract does not accept those new targets until it
is extended. Planning reuses the work item and its canonical dates; Estimation
reuses distinct estimate contributions for the bounded change. Neither system
turns a classifier or message into another task.

Verification specifications can name the same member/message revision. A
passing claim still needs the criterion, procedure and observed evidence.
Switching from the architecture view to sequence, class contract, ER inspector,
task list or Gantt keeps those identities and the selected context rather than
copying their content into each subsystem.

## Integration gates and unresolved choices

| Gate | Required implementation work |
| --- | --- |
| Vocabulary/version registration | Register five modeled-source vocabularies/profiles, exact dependency pins and node references; add native subsystem entries only for explicit tools/adapters |
| Owner routing/enumeration | Add the owner IDs to canonical routing and source discovery together; preserve compatibility and generic fallback behavior |
| Scalar schemas/references | Register exact reference-target rules and source schemas; keep members addressable and arrays out of scalar source properties |
| Guarded edits | Prepare ownership/order/key changes, affected-source checks and receipts; extend canonical intent once |
| Semantic projection | Expose exact fields, edges and derived paths with revision provenance and incomplete-scope reporting |
| View adapters | Extend finite schemas/dispatch and keep member/edge selection and owner edit routing consistent |
| Export | Pin emitter capabilities, bound the selected revision/scope and record omissions or linearization |

The current known-owner list is explicit; unknown/custom vocabularies use the
shared object/relation fallback. Dedicated proposed source directories do not
become available simply by naming them here. See
[storage routing](../../../src/subsystems/domain-objects/storage.ts).

The main unresolved implementation choices are intentionally visible:

- **Draft completeness:** decide whether incomplete nodes are accepted with
  diagnostics or created through an atomic complete-source plan. The catalog's
  required type/owner slots describe accepted complete models, not an already
  implemented draft API.
- **Compatibility profiles:** select concrete language, wire and provider
  rules before claiming type assignment or physical key compatibility. The
  finite core deliberately avoids an implicit SQL-only or one-language policy.
- **Membership storage for new collections:** project an existing owner fact
  when it owns the meaning; otherwise choose one canonical collection/context
  relation. Never persist both independently.
- **Message alternative:** a first-class message node is viable only if its
  arrow is a derived endpoint projection and the edge cannot be edited as a
  second source. The edge model is recommended here because the repository
  already supports relationship pointers and source-property projection.
- **Nested-member alternative:** a future structured property contract could
  store members in arrays, but it would first need stable member addressing,
  schema versioning, merge/conflict policy, projection and receipts. The present
  normalized design fits the current scalar contract more directly.

## Reproduce and inspect the analysis

From the repository root:

```bash
node docs/proposals/cross-subsystem-relations-and-views/generate-expansion-analysis.mjs
```

The generator uses the Node standard library, reads the current checked-in
baseline inventories and requires no package installation, network access,
application service or database. It writes deterministic JSON/CSV and a gzip
with modification time zero. Source-input hashes and output CSV/gzip hashes are
recorded in the generated catalog.

The CSV columns separate:

- Current versus proposed type status and logical owner/family.
- Exact proposed domain edge IDs.
- Proposed scalar node-reference fields.
- Conditional reference properties of a particular backing relationship.
- Curated bridge IDs, whose source/target selectors and instance conditions
  remain in the catalog.
- Future generic context, prerequisite, explicit identity and source-restricted
  annotation capabilities, all gated on registration.
- No-specific-semantics dispositions, identity policy and required checks.

`proposed:` prefixes are analysis inventory keys. They are not proposed runtime
object-ID prefixes. Proposed source API types retain the existing
`node:<vocabulary>:<type>` / `edge:<vocabulary>:<type>` shape.

Generation checks every endpoint/property reference, same-kind use-case
generalization, the single message-edge model, shared class/ER type targets,
the two distinct message occurrence roles and the documented pointer-to-pointer
exception. It verifies all 14,784 additional unique node pairs, all 205 unique
subsystem cells, the 28 future annotation-target pairs and that every curated
rule matches a row. These are consistency checks of the proposal artifacts,
not application regression tests or certification of the modeled languages.
