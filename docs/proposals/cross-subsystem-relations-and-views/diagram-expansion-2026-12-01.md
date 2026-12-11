# Diagram subsystem expansion: semantics, imported sources, and sequence authoring

Status: proposal for review; no runtime behavior is implemented by these documents. Research date: 2026-12-01. Inspected branch: `proposal/cross-subsystem-relations-and-views`, baseline commit `8c8b30520c3439849133c322247243aa35e3df92`.

## Recommendation

Extend the shared semantic repository rather than creating ten independent editors and ten copies of the same model. Add explicit behavior, lifecycle, requirement, event, agent, and Mermaid-source capabilities; expand the existing five modeling subsystems; make Swimlanes a reusable projection. Agentflow should reuse the same procedural definition and step identities as a flow view. A Mermaid source object preserves an authored diagram; extraction can later propose canonical objects and relationships through MCP.

The recommended source owners are `flow`, `state`, `requirement`, `event`, `agent`, and `mermaid`. Requirements also need adapters for existing requirement-bearing sources; a new owner is not a reason to duplicate an existing requirement. Proposed qualified names in this document are application design choices, not claims about an OMG or Mermaid metamodel.

Companion documents:

- [Complete Mermaid capability inventory](mermaid-feature-coverage.md): the ten requested notations, including presentation features and renderer restrictions.
- [Mermaid diagram objects and extraction](mermaid-source-objects.md): source schema, import, MCP, provenance, review, and re-extraction.
- [Sequence editor UX](sequence-view-ux.md): application research, concrete interaction scenarios, layout, and implementation boundaries.

## 1. Existing implementation to preserve

The [current workspace guide](../../modeling-workspace.md) and source vocabularies establish a useful foundation:

| Area | Already implemented | Expansion focus |
| --- | --- | --- |
| Source model | Canonical qualified nodes and edges; strict owner schemas; shared source routes; relationship attributes; derived relationship pointers | Typed endpoint capabilities, source artifacts, provenance and new owners |
| Views | Occurrences, saved membership, geometry, bounded read-only embeddings, Ctrl/Cmd-click navigation | New renderers and reusable view recipes over the same IDs |
| Integration | Work intent, design context, evidence, correspondence, estimation, planning, groups and matrices | Compose new endpoint kinds without weakening semantic rules |
| Use case | Actor, use case, system boundary; participation, scope, include, extend, generalization | Addressable extension points and scenario realization |
| Data type | Scalars, records/fields, enums/values, aliases, collections, unions/variants | Structured generics and contract bindings |
| Class | Classifiers, properties, operations and parameters; ownership, type slots and association ends | Dependencies, reusable generic signatures, package projections |
| Sequence | Interaction, lifeline, event, execution, fragment, operand; message edges; explicit causal order and references | Direct authoring, better layout, lifecycle messages, covered lifelines and contract bindings |
| ER | Entities, attributes, ordered keys/key members and FK mappings | Logical/physical mapping, provider profiles and change impact |
| Swimlanes | Integration and BPMN projections, explicit contextual membership, native pool membership | Configurable partition rules and deliberate multiple-assignment handling |
| Mermaid export | Nine target families, bounded scope, companion identity map, separate structural/syntax/render checks | Add independent import/extraction capabilities and remaining targets |

Evidence: [domain contracts](../../../src/subsystems/domain-objects/contracts.ts), [modeling profiles](../../../src/diagrams/packs/modeling.ts), [integration composition](../../../src/diagrams/packs/integration.ts), and [export contracts](../../../src/diagrams/export/contracts.ts). The source contracts place edge endpoints on canonical objects, not view occurrences. The existing derived `universal:relation` pointer is the route for targeting a relationship as an object; it does not create another editable edge source.

The current integration `design` family is a fixed list of owners. The current broad `requirement` family also includes goals and features. Both need deliberate extension: an object being relevant to requirements does not make it a strict requirement endpoint.

## 2. Common semantic rules

### Identity and scope

Keep these concepts distinct:

1. A reusable definition, such as a service, task definition, operation or domain-event contract.
2. A scoped role or use, such as a lifeline, workflow step or event-model frame.
3. A view occurrence displaying a canonical object.
4. An authored source artifact, such as an imported Mermaid diagram.
5. A recorded observation or execution attempt, when a future evidence adapter supplies one.

A planned work item remains the existing governed native object. It can implement or investigate a step; it is not the step definition or a record that the step executed. W3C PROV distinguishes plans, activities and agents; this application's finer decomposition is a design recommendation, not a PROV requirement. [PROV-O](https://www.w3.org/TR/prov-o/)

All reusable objects retain stable canonical IDs and their source owner. Ownership, scenario membership, contextual grouping, responsibility and visual containment have different meanings. Coordinates do not establish any of them. A local occurrence can hide, resize or collapse a source without deleting or retyping it.

### Semantic relationships versus displayed edges

An edge occurrence is a rendering of an authored relation or a declared read projection. Store the relation meaning, endpoint identities, owning source, scope, relevant conditions and assertion provenance. A projected native field remains edited through its native owner.

Use the existing relationship-pointer mechanism when a requirement, work item or source extraction needs to target a message, transition, association or data mapping. Dereference the pointer during endpoint validation. Never create an independent node copy with a second version of the relationship's meaning.

Do not make generic arrow styling determine whether an edge means ordering, a data transfer, a dependency, an assignment or a verification claim. Imported ambiguous arrows remain source evidence or unresolved candidates.

### Endpoint capability registry

Add owner-declared, versioned semantic capabilities to the composed catalog. Suggested capability roles include behavior definition, behavior use, actor role, callable contract, data definition, data member, domain signal, requirement statement, verification specification, evidence observation and source artifact.

A capability provides a qualified selector, schema/reference reader, source owner and any additional endpoint predicate. It does not change the object's type or grant permission to mutate it. Explicit source/target pair rules and validators still apply. Relationships are admitted only when the owning capabilities and dependencies are available; absent readers produce unresolved diagnostics.

This replaces repeated owner-name lists while preserving finite semantics. A generic goal does not gain `requirement:derives-from` merely because it appears in a motivation view. An agent icon does not make a class an agent. Existing registered schemas remain authoritative.

## 3. Proposed source families

### 3.1 Flow: reusable procedures and scoped uses

Purpose: describe what can happen, in which scope, and which responsibility or contract belongs to each step. A flowchart can also remain a general rendering of an existing graph; drawing an architecture map as a flowchart does not create procedural semantics.

| Proposed object | Meaning |
| --- | --- |
| `flow:process` | Reusable procedural definition, with declared semantic/validation profile |
| `flow:scope` | A nested semantic scope within that definition |
| `flow:task-definition` | Reusable activity/instruction and contract independent of a particular use |
| `flow:step` | One scoped use of a definition, operation or subprocess; has its own identity and bindings |
| `flow:gateway` | Explicit decision, fork or join kind under the selected behavioral profile |
| `flow:terminal` | Explicit start, successful end or exceptional end kind |

Core relations: owns-scope/owns-step, uses-definition, calls-process, next, branch, failure-path, assigned-to, typed input/output binding. A branch stores its label and optional guard language/expression separately. A failure path describes authored behavior; it does not report an observed failure. A control edge never grants tool access.

Reuse existing BPMN process/task definitions when they already express the behavior. A flow view can project BPMN sources, or a separately authored informal procedure can explicitly refine a BPMN process. Do not copy BPMN execution fields into new flow objects or claim BPMN execution semantics from a gateway glyph.

A shared task definition can occur twice in one process. Its two step objects have separate scope, bindings, ordering and responsibilities. A mere process-to-definition relation cannot express this distinction. Shapes, icons, line styles, rank hints, animation and collapsed state belong to appearance/export settings.

Views: procedural flowchart; responsibility Swimlanes; step catalog; contract/data bindings; nested procedure overview; dependency and failure-path review.

### 3.2 State: lifecycle specification

Add `state:machine`, `state:region`, `state:state` and `state:pseudostate`. Keep a transition as an addressable `state:transition` relationship. A machine describes the lifecycle of a referenced class, ER entity, service, domain concept or agent definition.

State/region ownership is explicit and acyclic. A transition carries trigger references, guard expression or constraint reference, effect references and its declared transition kind. Display text is not an executable expression. Entry, exit and ongoing behavior can reference shared behavior definitions instead of copying instruction text.

Initial, final, choice, fork and join support should be explicit. History, completion, internal/local/external transitions and richer timing belong to named capability profiles, with validation implemented before claiming support. The [SCXML specification](https://www.w3.org/TR/scxml/) is a useful reference for an optional richer profile; its rules must not silently be treated as UML rules or Mermaid behavior.

Views: hierarchical statechart with regions; transition table; state/event response matrix; transition-to-requirement/test coverage; observed trace overlay only when an actual evidence source exists.

Task status, observed runtime state and a lifecycle definition remain separate. An explicit mapping can relate a task status to a state; changing diagram geometry never performs that transition.

### 3.3 Requirement: statements, criteria and traceability

Introduce a requirement capability with strict adapters for existing requirement-bearing owners. Reuse an existing `archimate4:requirement` or native `scenario_acceptance_criteria` when it is the actual statement. Add standalone `requirement:requirement` and owned `requirement:criterion` only when there is no existing canonical owner for that exact concept.

Fields include external identifier, statement, category, rationale, risk, verification methods and measurable acceptance target where appropriate. Separate criteria need addressable identities when different tests or claims refer to them. Owner-approved structured fields are preferable to hiding a new metamodel in unvalidated metadata. Shared typed extensions would require a schema lifecycle beyond today's model-scoped flex definitions.

Relations distinguish requirement containment, derivation, copy-of-master, refinement, satisfaction claim and verification specification. A copied requirement has its own identity plus a master revision; it is not an alias. An imported `element.docref` is a document locator until explicitly resolved to a canonical object.

Reuse native `unit_test`, `scenario_test`, `acceptance_test`, acceptance criteria and guarded verification. An optional `requirement:verification-spec` can describe an analysis, inspection or demonstration procedure and refer to an existing test where relevant; it must not duplicate that test. Future observed test-run adapters need tested source revision, observation time, environment, verdict and artifact references.

Views: requirement hierarchy/register; satisfaction matrix; planned verification matrix; evidence coverage; requirement change impact. Distinguish no recorded mapping, incomplete coverage, declared specification, observed result and stale evidence. A task's `verifies` intent or completed status is not a passed acceptance check.

### 3.4 Event: information evolution and scenario slices

Add reusable `event:command`, `event:event`, `event:read-model` and `event:processor` definitions where an existing owner does not supply the exact concept. Add an `event:blueprint`, owned `event:frame` occurrences and addressable `event:slice` groupings. Bind the blueprint to an existing native scenario when appropriate; do not make a second copy of its narrative or acceptance criteria. Interfaces/screens can reuse native interface objects.

A frame references a reusable definition and an optional example payload. It has a stable ID and authored scenario order. Frame ID, definition ID, payload-example ID and view occurrence ID are different identities. Example data are not inferred schemas. Payload contracts reference shared `data-type` definitions; field mappings can target their addressable members.

Typed relations express issuing a command, declaring possible outcome events, projecting event information into a read model, supplying a UI/processor, and translating external information. Frame-level causality has its own scenario scope. A command can reject; a declared outcome does not prove an event happened.

Mermaid's reset/inference behavior is a source syntax rule. Preserve whether an imported relation was explicit or inferred by that parser; review its business interpretation before adding a stronger canonical assertion. Event Modeling itself can describe ordinary information systems and does not require adopting event sourcing. [Method](https://eventmodeling.org/posts/what-is-event-modeling/)

Views: event blueprint; command/event/read-model catalog; payload and field provenance; Given/When/Then specification; slice-to-work/estimate/planning matrix. Alternative scenarios remain separate stories or explicit variations, rather than automatically turning every storyboard into a branching workflow.

### 3.5 Agent: configuration and capabilities over shared flow

Use the same `flow:process`, `flow:scope`, `flow:step` and gateway identities for an agent workflow. Do not add a competing `agent:workflow` copy. A step is already the invocation/use object: its definition, arguments, overrides, relations and responsibility identify one use.

Agent-owned objects can include agent definition, connector, tool/capability, trigger, model configuration, policy and intended effect contract. Reusable neutral task definitions remain flow-owned; agent configuration adds instructions/model choices where appropriate. A flow/scope has explicit configuration bindings. In the Mermaid Flow compatibility profile, shared settings inherit only to direct children, as documented; generic application inheritance must be separately named. [Flow semantics](https://mermaid.ai/open-source/agentflow/shapes/flow.html)

Keep control order, branch selection, data binding, tool invocation, connector access, consultation of reference material, intended effect and observed effect as separate relationships. Link tool signatures to class operations and input/output schemas to data types. Existing plans/work items can implement or verify these definitions without becoming workflow steps or runs.

Provide descriptive, Mermaid drawing and Mermaid Flow semantic compatibility profiles. Successful rendering is a separate result from workflow validation. The executable profile has narrower shapes, metadata and link rules than the drawing language. It does not support every failure or reference notation that can be drawn. [Overview](https://mermaid.ai/open-source/agentflow/) · [Diagnostics](https://mermaid.ai/open-source/agentflow/diagnostics.html)

Views: Agentflow designer; task-definition catalog; tool/contract view; effects and policy matrix; responsibility lanes; future execution trace. A trace adapter should record pinned definition revisions and per-step attempts; the authored graph should not acquire fictitious running/successful states. Modeled connector URLs, schedules and instructions are data until a separate execution capability is explicitly invoked.

### 3.6 Mermaid: imported typed diagrams

Add `mermaid:diagram` with a declared diagram family and original Mermaid/Markdown content. One object represents one diagram. It is an addressable source artifact, with its own owner, revisions and checksum; it is not a saved app view or the extracted canonical model.

For Markdown containing several Mermaid fences, preserve the complete original upload and create a reviewable batch of diagram objects, each linked to its original block. Do not silently choose the first block, concatenate diagrams or assign one `mixed` diagram type. A source may be retained with unknown/invalid syntax and diagnostics.

MCP clients can inspect source and parser facts, submit LLM interpretations, review mappings to existing objects and prepare source-owner operations. Extraction provenance identifies exact source revision and spans. Re-extraction compares the previous imported baseline, current canonical values and new candidates; it preserves user edits and does not delete shared objects when a source statement disappears.

The [source-object design](mermaid-source-objects.md) defines the schema, stages, proposed MCP operations and reconciliation rules.

## 4. Expand the existing modeling subsystems

| Subsystem | Concrete additive changes | Useful views and cross-links |
| --- | --- | --- |
| Use case | Addressable extension points; preserve existing narrative location hints until reviewed; subject binding for actor roles; realization references to native scenarios, BPMN and sequence interactions | Actor-goal coverage, scenario details, realization/acceptance matrix |
| Data type | Structured formal parameters, type applications and actual argument bindings; keep existing list/map/set/union definitions | Schema/contract explorer, generic bindings, payload change impact |
| Class | Typed dependencies; selectable members with backlinks; namespace projections; shared interface appearances; typed generic signatures | Class/interface view, package/dependency view, operation-to-sequence overlay |
| ER | Keep ordered composite keys/FKs; optional physical profiles for provider-specific constraints, indexes and actions; explicit field transformations | Logical/physical mapping, key-reference view, member lineage and change impact |
| Sequence | Add break/lifeline create-destroy behavior, covered-lifeline rules, richer interaction-use bindings and optional message argument/result bindings | Direct authoring, synchronized outline/ledger, causal overlay, contract/evidence context |

An association with aggregation/composition fields remains one relation. A message remains one relation with canonical send/receive events. A classifier, entity, schema and runtime record may describe related concepts while having different identities and owners. Use reviewed correspondence/refinement mappings; never infer equivalence from matching names.

## 5. Cross-subsystem relation catalog

The table gives proposed additions or explicit reuse. Directions are stored source → target. Newly proposed names require registration and validators; they are not current APIs.

| Relation | Endpoints | Meaning / owner |
| --- | --- | --- |
| Existing `integration:implements/investigates/verifies/constrains` | Native work → canonical object or relationship pointer | Native `intentRefs`; no new editable edge owner |
| Existing `integration:addresses-requirement` | Eligible design → requirement-bearing source | Design response; separate from evidence |
| Existing `integration:corresponds-to` | Reviewed concept ↔ reviewed concept | Symmetric, nontransitive; does not merge identities |
| Existing `integration:refines` | Detailed design → broader design | Explicit refinement, not automatic synchronization |
| `flow:uses-definition` | Scoped step → task definition/callable | One use of reusable behavior |
| `flow:assigned-to` | Step → actor/team/system/agent | Responsibility; does not become native task assignment |
| `flow:data-binding` | Typed output endpoint → typed input endpoint | Data movement; no implied execution order |
| `state:lifecycle-of` | Machine → subject definition | Lifecycle applicability |
| `state:triggered-by` | Transition pointer → domain-event definition | Declared transition trigger, not observed event |
| `state:effect` | Transition pointer → callable/behavior | Intended effect |
| `requirement:derived-from` | Derived requirement → source requirement | Requirement derivation with rationale |
| `requirement:satisfies` | Eligible design → requirement | Authored satisfaction claim with revision/evidence context |
| `requirement:verification-spec-for` | Native test/verification specification → requirement or criterion | Intended verification coverage; no observed result |
| `event:issues` | Interface/processor/behavior → command | Command invocation capability |
| `event:may-emit` | Command/behavior → event definition | Possible outcome contract |
| `event:projects-from` | Read model → event definition | Information dependency; does not claim delivery guarantees |
| `event:payload-type` | Command/event/read model → shared data type | Contract reuse |
| Existing sequence references | Lifeline → subject; message → operation/payload/reply | Expose existing reference slots as queryable projections, not duplicate editable links |
| `agent:uses-connector` | Step → connector | Intended access binding; no permission grant |
| `agent:declares-effect` | Step/tool → effect contract | Intended consequence; observed effects have a distinct evidence source |
| `integration:derived-from-source` | Canonical object/relationship pointer → Mermaid source | Accepted extraction provenance with source revision and mapping record |
| `integration:documented-in` | Canonical object → source artifact | Source documentation context; do not silently broaden existing view-only `documented-by` |
| Existing estimate/planning/view links | Estimate/schedule/work/view → source | Preserve current allocation, native scheduling and bounded view binding contracts |

Typed relationship references can be implemented with existing reference slots and read projections where an owner already stores the fact. Choose one writer for each semantic slot. Do not materialize the same fact as both a mutable property and a mutable edge.

### Example: an order change across subsystems

The use case **Place order** is realized by a native scenario and sequence interaction. A lifeline represents **Order service**; its message references **createOrder** and the shared **OrderRequest** data type. An event-model command references that payload and declares **OrderPlaced** as a possible outcome. The order lifecycle transition is triggered by that event definition. A read model projects its fields; an ER mapping identifies persisted representations. A requirement constrains the response time and an existing acceptance test specifies verification. A work item implements the changed message or transition; its estimate and schedule use the existing owners. An imported Mermaid diagram can support any of these mappings without becoming their owner.

None of these links proves that an order was placed, a test passed, a task finished or a release gate was accepted. An observed trace or native evidence record supplies that separate fact.

## 6. Specialized views as contracts

Every view type should declare its question, scope/root, eligible objects, semantic relation set, grouping/order policy, edit authority, completeness policy and export capability. A useful rendering answers a concern, rather than selecting all neighboring edges. ISO 42010 distinguishes architecture descriptions, viewpoints and model kinds without prescribing a notation or tool; this proposal uses that separation as guidance, not a conformance claim. [ISO 42010:2022](https://www.iso.org/standard/74393.html)

For Swimlanes, define one primary partition dimension: BPMN pool/lane, responsible actor/team/system, phase/status, or a named contextual relation. Show unassigned objects. For multiple responsibility, explicitly choose primary owner, joint lane or repeated occurrences; never silently use first-lane-wins. Lane drag either changes appearance or invokes a named owner-specific assignment operation, with a visible distinction.

Cross-subsystem views worth adding include:

- Requirement → scenario → interaction/operation → test/evidence coverage.
- Command/event/read-model field lineage through shared types, class members and ER attributes.
- Agent tool/effect/policy responsibility matrix.
- Lifecycle transition → event contract → producer/consumer impact.
- Imported source → extraction mappings → affected canonical objects and views.
- A design-change slice retaining work, estimate, schedule and evidence context.

Use bounded traversal and report why each candidate is included. Reachability is potential review context, not a formally derived relation or proof of impact. Keep incomplete sources distinguishable from an empty result. Existing read-only embedded views and group/pool UX remain the navigation model; inner contents stay owned and edited in their original views.

## 7. Backend and validation design

Add vocabularies and pure validators under `src/subsystems/<owner>/`; compose styles/view types under `src/diagrams/packs/`; extend source routing and exported schemas through existing owner registration. Preserve existing source IDs and current paths. Additive fields need read compatibility and explicit migration where old data cannot express the new meaning.

Build user actions as validated operations through `modeling-operations.ts` or owner-specific equivalents. Reuse the current revision guards, source writers and undo mechanism. A new cross-owner operation is atomic only if the existing transaction boundary actually supports all participating sources; otherwise block a combined apply or expose reviewed batches. Cross-model observation and application are not silently upgraded to a global transaction.

Extend `modeling-scene.ts` and the specialized client adapter for state, event and sequence presentation. Define one shared sequence layout result for live display, SVG previews and export snapshots. Source fields remain independent of renderer geometry.

Maintain a capability matrix keyed by notation, grammar/runtime/build and subsystem profile. Track capture, detect, parse, render, extract, validate-domain, export and execute independently. Add state/requirement/event/agent exporters only with their serializers and runtime fixtures; widening `MERMAID_TARGETS` alone does not implement a target. Preserve original content and companion mappings when export is partial. A round trip is only claimed for an explicitly tested subset.

Validation layers are distinct: source envelope; reference/ownership integrity; domain constraints; parser syntax; rendering; compatibility profile; and evidence-backed verification. Incomplete drafts may remain editable with diagnostics. Contradictions such as cycles in precedence or ambiguous source ownership block the relevant operation without discarding the draft.

## 8. Priorities and acceptance scenarios

First establish source diagram objects, explicit capability discovery and revision-bound extraction. In parallel, improve the existing sequence editor's layout and direct authoring because its semantic foundation is already present. Next add state/requirement/event owners and cross-links. Build Agentflow from shared flow semantics and agent configuration after these identity and contract boundaries are stable. Rich runtime adapters, full language conformance and database migration execution remain separate projects.

Acceptance scenarios for implementation review:

| Scenario | Expected result |
| --- | --- |
| One service appears in sequence, class context and a lane view | Its canonical identity is retained; lifeline/step roles remain separately scoped |
| A user moves or collapses a frame | Presentation changes; semantic ownership/order is preserved |
| A task verifies a transition | The native intent targets the backing relationship; no passing result is fabricated |
| Two frames reuse one event contract | Distinct scenario frames reference one definition; no production event is invented |
| A class property changes | Reviewed type/ER/message mappings expose candidates for impact; no automatic equivalence or migration |
| An agentflow renders but violates its selected execution profile | Both outcomes are displayed separately; no workflow runs |
| A Markdown import has three diagrams | Original upload is preserved; three typed sources and block provenance are reviewable |
| An LLM finds a likely existing component | Reuse is a candidate with evidence; label equality does not merge sources |
| A diagram is edited after preparing extraction | The plan becomes stale and requires recomputation |
| Re-extraction meets a user's manual field edit | Three-way conflict review preserves the edit |
| A source statement disappears | Its support is retracted/stale; a shared canonical object is retained |
| A selected export cannot express nested semantics | Explicit fidelity diagnostics and source identity mapping accompany the result |

This proposal is grounded in the inspected code and documented product behavior. It does not claim an executed implementation, complete UML/SysML validation, an available workflow engine or measured UX performance.
