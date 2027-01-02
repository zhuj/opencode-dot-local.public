# Relationship semantics and careful inference

## Contents

- Scope and sources
- Read relationships as propositions
- Common confusions
- Construct and check an edge
- Derivation and impact analysis
- Notation, nesting, and junctions
- Repair workflow

## Scope and sources

The compact meanings below paraphrase individual relationship hints in the
[pinned Archi source](sources.md#archi-language-hints), whose implementation profile
is 3.2. They are not an endpoint permission table. For v4, first read
[language versions](language-versions.md), choose the correct generic or retained
types, and check version-matched rules. Familiar relationship names do not prove
identical legal endpoint sets. Evidence and repair procedures below are this
skill's practice conventions, not additional standard requirements.

## Read relationships as propositions

Use source and target columns. “A depends on B” hides both the dependency kind
and the stored direction.

| Relationship | Useful reading | Endpoint interpretation | Review question |
|---|---|---|---|
| Composition | The whole includes this constituent | Whole to constituent; filled diamond at whole | Is this part-of, or merely a visual collection? |
| Aggregation | The aggregate brings these members together | Aggregate to member; hollow diamond at aggregate | Why do these members belong together? |
| Assignment | This structure performs, executes, stores, or carries this responsibility | Allocating element to role/behavior/artifact as permitted | Which assignment meaning applies to these types? |
| Realization | This concrete thing gives effect to that abstraction | Realizer to realized abstraction | What is made real, and at what level? |
| Serving | This provider makes functionality available to that consumer | Provider to consumer | Are we confusing this with the consumer's call direction? |
| Access | This structure/behavior can inspect or change this passive thing | Accessor and accessed concept; inspect mode separately | Read, write, both, or unspecified? |
| Influence | This affects achievement of that motivation concept | Influencer to affected motivation | Is the sign/strength supported by evidence? |
| Triggering | This precedes or initiates that | Preceding/causing to subsequent element | Ordering/causality, or only data exchange? |
| Flow | This transfers something to that | Sender to receiver; label the payload | Information, material, money, or what else? |
| Specialization | This is a more specific kind of that | Specific to general | Is it is-a rather than part-of? |
| Association | These concepts are related in the stated way | Direction only if explicit; retain the label | Deliberately unspecified, or just unexplained? |

Do not import stronger UML lifecycle assumptions into a part-whole relation
without checking this language edition and the organization's convention.

## Common confusions

### Serving, invocation, and data transfer

A validation service can serve a registration process while that process initiates
the network call. The service provides functionality; the consumer sends a request;
the response returns. These are distinct statements. Use Serving for provision and
explicit labeled Flow or linked sequence/API documentation for transfers when
needed. Never infer that a consumer cannot transmit sensitive data from the
direction of Serving.

### Realization and Assignment

A component performs a checking function; the function supplies a checking service.
The first claim allocates execution. The second connects internal behavior to an
externally useful abstraction. A direct realization shortcut may also be allowed;
distinguish it from the explicit explanation trace. An unqualified “implements”
label does not identify which claim is intended.

### Access and Flow

Access describes use of a passive element. It does not establish message transfer,
physical storage, ownership, authorization, or an actual runtime occurrence. Flow
describes transfer. Read-access arrowheads can face the accessing element although
the stored source remains accessor and target remains accessed concept. Inspect
the access property or original file when the image is ambiguous.

### Triggering and Flow

Sending information need not determine when the recipient executes. A scheduler
can trigger work without conveying its business payload. Do not turn Flow into a
timing guarantee. Keep detailed retries, deadlines, ordering, and concurrency in a
linked behavioral specification when the architecture view cannot express them.

### Composition and Specialization

“Portal includes search module” is part-whole. “Partner portal is a kind of portal”
is classification. “Portal v2 replaces portal v1” is lifecycle change. A newer
version is not automatically a specialization of its predecessor.

### Influence and measurement

An influence sign is a modeled claim, not an estimated causal coefficient. Record
its rationale and confidence. Distinguish actual KPI measurement, desired target,
forecast, and stakeholder opinion. A plus sign does not quantify improvement.

## Construct and check an edge

1. Write the intended architecture fact as a sentence.
2. Resolve both identities and their types in the selected edition.
3. Select the relation meaning, direction, and attributes separately.
4. Check the exact source-type/relation/target-type combination against a matching
   metamodel or documented validator. Otherwise mark admissibility unverified.
5. Record whether the claim is evidenced, formally derived, hypothesized, or part
   of a proposed target. Preserve its provenance.
6. Decide whether the edge belongs in this view. Omission from a view need not
   remove it from the repository.

The [Archi 3.2 relationship table](sources.md#archi-relationship-table) was inspected
for these example combinations. This is a small compatibility sample, not a
complete normative validator:

| Source type | Relation | Target type | Example intent |
|---|---|---|---|
| Business Actor | Assignment | Business Role | A team plays the operator role |
| Business Role | Assignment | Business Process | The role performs case review |
| Business Process | Realization | Business Service | Review supplies a review service |
| Application Component | Assignment | Application Function | A workspace executes result assembly |
| Application Function | Realization | Application Service | Assembly supplies result retrieval |
| Application Service | Serving | Business Process | Retrieval supports review |
| Application Function | Access | Data Object | Assembly writes a result record |
| Data Object | Realization | Business Object | The record represents a business result |
| Artifact | Realization | Application Component | A package implements a component |
| Node | Assignment | Artifact | A runtime node hosts a package |
| Technology Service | Serving | Application Component | Runtime functionality supports software |
| Work Package | Realization | Deliverable | Migration produces a stated result |

Do not rename this table into a v4 rule set. Select new generic types and recheck
their edges against the target rules.

## Derivation and impact analysis

| Operation | Meaning | Evidence required |
|---|---|---|
| Navigation | Follow recorded edges to locate related concepts | Resolved IDs and a stated traversal policy |
| Potential impact | Find candidates affected by a change | Relevant paths and assumptions about change/state |
| Formal derivation | Assert a relation licensed by language rules | Edition-specific rule, premises, direction, conditions |

Arbitrary graph reachability is not formal derivation. Do not assume transitivity
of Serving, Realization, Access, or Association because a graph database can
compute closure. Allowed, asserted, derivable, potentially derivable, and true
are different claims.

For impact analysis define the changed concept and failure/change mode first.
Trace selected dependencies; traverse in reverse when the question requires it,
but preserve stored direction in the explanation. Bound the traversal, record
visited IDs, and return the exact path behind each candidate impact. Association
edges are investigation leads rather than automatic propagation rules.

Confirm optionality, caching, redundancy, alternative providers, and architecture
state before elevating candidates into definite impacts. A missing fallback in
the model is not proof of no real fallback. A backup box is not proof of tested
operational failover.

## Notation, nesting, and junctions

Read types from labels, icons, metadata, or the declared legend. Color is
customizable. Confirm which endpoint owns a diamond or arrowhead.

Treat containment as presentation until the model or viewpoint convention names
its semantic relation. A nested application may be a constituent, a consumer
placed within its supported process, or a layout group. Declare custom nesting
and retain the true relations for analysis and exchange.

Archi's junction hint describes AND/OR connectors between relationships of the
same kind. Verify further restrictions for the selected edition. Do not silently
apply BPMN gateway execution semantics or mix relation kinds through a junction.

For v4 multiplicity, record the intended bound in prose until endpoint meaning,
notation, and serialization are verified. Do not invent XML attributes or assume
UML defaults.

## Repair workflow

Preserve the original assertion and IDs. Explain the conflict, then propose the
smallest semantic correction: change direction, choose a more fitting type, add
an intermediate abstraction, split a conflated concept, or document an extension.
Compare affected queries and views. Do not replace every rejected edge with
Association or delete it just to obtain a clean validation report.
