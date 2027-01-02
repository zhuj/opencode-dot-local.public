# Mermaid diagram feature coverage and modeling decisions

Status: researched capability inventory supporting the [subsystem expansion proposal](diagram-expansion-2026-12-01.md). Checked 2026-12-01 against all ten requested official syntax pages and linked semantic references. The site advertises Mermaid 12.4.0; the inspected application also pins 12.4.0. Minimum syntax versions below are documented availability markers, not a claim that every external Mermaid installation supports them.

The inventories cover documented feature families, variants, presentation controls and material limitations. They are not an implementation-completeness or full UML/SysML-conformance claim. Detailed grammar examples and configuration parameter definitions remain linked to their authoritative pages. Application choices below the inventory are proposed separately.

## 1. Flowchart

Stable `flowchart`/`graph` syntax supports identifiers independent of labels; Unicode, escaped characters, Markdown wrapping; five directions; nested, named, directed and collapsible subgraphs; boundary-edge rerouting; node/edge styling and classes; icons/images; links, tooltips, callbacks; comments. Edges support labels, open/arrow/circle/cross ends, both directions, dotted/thick/invisible strokes, chaining, multiple endpoints, IDs, curves, animation and minimum rank length. Shapes include:

`bang`, `browser`, `bucket`, `notch-rect`, `cloud`, `hourglass`, `bolt`, `brace`, `brace-r`, `braces`, `console`, `lean-r`, `lean-l`, `datastore`, `cyl`, `diam`, `delay`, `h-cyl`, `lin-cyl`, `curv-trap`, `div-rect`, `doc`, `rounded`, `tri`, `folder`, `fork`, `win-pane`, `f-circ`, `lin-doc`, `lin-rect`, `notch-pent`, `flip-tri`, `sl-rect`, `trap-t`, `docs`, `st-rect`, `odd`, `flag`, `person`, `hex`, `trap-b`, `rect`, `circle`, `sm-circ`, `dbl-circ`, `fr-circ`, `bow-rect`, `fr-rect`, `cross-circ`, `tag-doc`, `tag-rect`, `stadium`, `text`; plus icon/image forms.

Expanded shapes: 11.3+; edge curves: 11.10+; collapse: 11.17+; step animation: 12.3+. Version 12 defaults: ELK/redux-color/neo. Outside connections can override subgraph direction. Strict security disables click callbacks; external CSS can lose to SVG styles.

[Official Flowchart syntax](https://mermaid.ai/open-source/syntax/flowchart.html)

## 2. Swimlanes

Swimlanes show process order and responsibility handoffs. Introduced in 11.16.0 and still beta, they require `swimlane-beta`; syntax can change incompatibly. Top-level subgraphs become lanes; nested subgraphs remain ordinary containers. Nodes and links inherit Flowchart syntax. Directions are TB/TD/BT/LR/RL, default TB. Stable lane IDs differ from display labels; accessible titles/descriptions, shape styling and labeled handoffs are supported. Version 12 defaults are redux-color/neo.

A source node belongs to one lane. If declared in several, the first lane wins. A lane emptied by losing its duplicate member can disappear unless targeted by an edge; an intentionally empty lane remains. Nested groups and duplicate membership produce warnings hidden by default fatal-only logging. Consistent lane meaning is recommended: teams, actors, systems, phases, or statuses should not be casually mixed. Decisions belong to their responsible lane. Split complex processes into views. Use Sequence for exchanges over time and State for lifecycle transitions.

[Official Swimlanes syntax](https://mermaid.ai/open-source/syntax/swimlanes.html)

## 3. Sequence

Purpose: explain participant interactions and ordering. Coverage: explicit/implicit participants, actor glyphs, boundary/control/entity/database/collections/queue stereotypes, aliases and precedence; participant declaration order; creation/destruction; participant boxes; solid/dotted, plain/headed, bidirectional, crossed, asynchronous and half arrows; central lifeline connections; self messages; explicit/inline and stacked activations; single/multiple-participant notes; line breaks; nested `loop`, `alt`/`opt`, `par`, `critical` with options, and `break`; background regions; comments/escaping; automatic numbering including start/increment; actor link menus; styling and spacing/mirrored-actor configuration. Creation/destruction is documented from 10.3, bidirectional arrows from 11.0, half arrows/central connections from 11.12.3, numbering start/increment from 11.15. The page labels v12 default appearance separately. `end` in labels needs care; box colors have syntax restrictions. These are rendering/language features, not an assertion that drawn behavior is executable or formally verified.

[Official Sequence syntax](https://mermaid.ai/open-source/syntax/sequenceDiagram.html)

## 4. Class

Purpose: describe static structure and contracts. Coverage: explicit/implicit classes, separate identifiers/labels, attributes, operations, returns, visibility, abstract/static members, nested generic types, inheritance, realization, composition, aggregation, association, dependency, solid/dashed links, relation labels, end multiplicities, reversible/combined arrowheads, lollipop interfaces, namespaces with labels/nesting and compact mode, annotations, notes, comments, direction, links/callbacks/tooltips, per-node/style classes/default styling, and hiding empty member compartments. v12 defaults use ELK/neo/redux-color, with previous appearance selectable; namespace labels/nesting date to 11.15. Limitations: comma-containing generics and distinct same-name generic variants are not supported; lollipop symbols are unique per attachment rather than reusable multi-edge interfaces; notes/namespaces lack individual styling; click callbacks require a permissive security setting. Drawing capabilities do not define semantic validity for every arrow combination.

[Official Class syntax](https://mermaid.ai/open-source/syntax/classDiagram.html)

## 5. State

Purpose: communicate a system's states and allowed changes. The page documents `stateDiagram-v2` plus the legacy renderer; implicit or explicitly named states, display descriptions, labelled directed transitions, initial/final markers, nested composite states, transitions between composites, choice, fork/join, concurrent regions, left/right notes, local/global direction, comments, accessible descriptions, and class-based styling. Layout/look/theme can be configured; v12 defaults differ from older output. Its documented limitations matter: no transition between internal states belonging to different composites; class definitions cannot style initial/final or composite contents. The syntax page does not specify complete executable state-machine semantics. Shape, layout and color settings belong to presentation, while state membership and transition meaning belong to the canonical model.

[Official State syntax](https://mermaid.ai/open-source/syntax/stateDiagram.html)

## 6. ER

Purpose: describe entity structure and relationships from conceptual through physical models. Coverage: standalone entities, aliases, Unicode/Markdown labels, crow's-foot zero/one/many cardinalities and textual aliases, identifying/non-identifying links, source-perspective relationship labels, typed attributes, optional types, PK/FK/UK markers (including combined markers), comments, four layout directions, nested subgraphs with IDs/titles, edges involving subgraphs, local subgraph direction, individual/shared/default styling, and ELK/Dagre/grid layout choices. Nullable type notation dates to 11.16; subgraphs to 11.17. Attribute type strings do not imply a built-in type system. The diagram does not encode all composite key, foreign-key mapping, database constraint, or schema migration semantics. Logical association does not inherently require a foreign-key column; diagram grouping is not itself a database schema ownership claim.

[Official ER syntax](https://mermaid.ai/open-source/syntax/entityRelationshipDiagram.html)

## 7. Requirement

Purpose: show requirements and their links to requirements or documented elements. It is a SysML-1.6-inspired subset; its six categories are not a complete normative SysML taxonomy. Requirement kinds are generic, functional, interface, performance, physical, and design constraint. Fields include name, external ID, statement, risk (low/medium/high), and verification method (analysis/inspection/test/demonstration). Lightweight external elements have type and document reference. Relationships cover contains, copies, derives, satisfies, verifies, refines, and traces, with either textual arrow direction. Quoted and Markdown-formatted text, four layout directions, theme/layout choices, direct styles, reusable/default classes and shorthand class assignment are supported. These constructs describe requirements and declarations; they do not supply test execution, acceptance decisions, measured results, or a full SysML 2 implementation.

[Official Requirement syntax](https://mermaid.ai/open-source/syntax/requirementDiagram.html)

## 8. Use case

Purpose: actor goals and system scope. Since v12, `usecase-beta` is explicitly unstable. Features include declared actors with normal/hollow/awesome/icon variants, ellipse/rectangle use cases, business markings, stereotypes, stable IDs, implicit use-case endpoints, plain/Markdown labels, comments, rectangular/package boundaries, labelled associations with point/circle/cross/no markers, include, extend, same-kind generalization, explicit edge IDs, styles, animation and length hints, attached notes, and strict JSON-object tables. Styling/classes, role/rotating colors, layout/font/spacing settings and semantic accessibility are available. Constraints: one-level boundaries and one boundary per element; explicit actor declaration; typed metadata; restricted business/icon combinations; include/extend only between use cases; restricted JSON endpoints; notes attach to one actor/use case. Include points to the reused case; extend points to its base; specialization points to the general actor/case. Marker variants and animated edges add no execution semantics.

[Official Use case syntax](https://mermaid.ai/open-source/syntax/usecase.html)

## 9. Event Modeling

Purpose: tell a concrete information-change story with user-visible examples. Documented since v11.15, it has UI, processor, command, read-model and event entities; three default lane families, namespaced lanes, and state-change, state-view, translation and automation patterns. Compact/relaxed syntax, ordered timeframes, reusable entity identifiers, inline or referenced data blocks, inference of consecutive relations, reset frames and explicit multiple links support incremental modeling. Frame numbers must be unique but do not determine their order. A reset suppresses the preceding inferred relation while permitting explicit links. Example-data formats include JSON, JS objects, Figma, Salt, URI, Markdown, HTML and text, but the renderer gives those tags no special handling. Data instances and repeated story frames therefore need identities distinct from their reusable definitions. Given/When/Then specification and implementation slices come from the wider method; this syntax page does not establish native support for them.

[Official Event Modeling syntax](https://mermaid.ai/open-source/syntax/eventmodeling.html)

## 10. Agentflow

Agentflow drawing was introduced in 12.0; the `agentflow` keyword starts in 12.3 and `agentflow-beta` remains an alias. It supports five directions; task/tool/input/decision/refdoc/action aliases and canonical Mermaid shapes; sequence (`-->`), non-control reference (`-.-`) and failure (`--x`) edges; labels and chains; recursively nested flows; global declarations; collapsed flow summaries preserving boundary edges. YAML metadata attaches to nodes, edges and containers. Rendering keys include shape/label/view/algorithm/curve/animation; other keys are preserved except prototype-related keys. Connector declarations and opaque capability/URL references describe external dependencies.

Config covers independent spacing/padding, theme variables and registered layouts, including per-container ELK algorithms. Default appearance/layout is redux-color/neo/ELK. `getSemanticModel()` strips presentation controls; `getDiagnostics()` returns positioned warnings without blocking rendering. Metadata preservation and diagram rendering are broader than executable-workflow validation.

[Official Agentflow syntax](https://mermaid.ai/open-source/syntax/agentflow.html)

## 11. Agentflow semantic profile beyond drawing

The drawing notation, its semantic-model API and Mermaid Flow's executable workflow rules are separate contracts. A successful render does not establish a runnable workflow. [Official overview](https://mermaid.ai/open-source/agentflow/)

| Reference | Compatibility rules to model explicitly |
| --- | --- |
| [Flows](https://mermaid.ai/open-source/agentflow/shapes/flow.html) | Nested containers have explicit boundaries; shared model/instruction settings apply to direct children. External control addresses a flow boundary rather than a nested step. |
| [Tasks](https://mermaid.ai/open-source/agentflow/shapes/task.html) | Leaf steps belong inside a flow and require an instruction; task metadata is narrower than arbitrary drawing metadata. |
| [Decisions](https://mermaid.ai/open-source/agentflow/shapes/decision.html) | Branch labels and targets are validated. Cycles need an exit decision, including nested cycles. |
| [Inputs](https://mermaid.ai/open-source/agentflow/shapes/input.html) | Scheduled inputs are root-level, have no incoming control, and start flows. |
| [Connectors](https://mermaid.ai/open-source/agentflow/shapes/connector.html) | Root-level MCP connector definitions bind to tasks and do not participate in control flow. |
| [Arrows](https://mermaid.ai/open-source/agentflow/shapes/arrow.html) | Valid endpoint kinds, scope boundaries and redundant/shortcut paths have specific rules. |
| [Dotted links](https://mermaid.ai/open-source/agentflow/shapes/dotted-link.html) | Task–connector binding is undirected access context, not execution order. |
| [Triggers](https://mermaid.ai/open-source/agentflow/triggers.html) | Schedule settings distinguish repeating five-field cron from one-time local time; timezone is explicit when supplied. |
| [Diagnostics](https://mermaid.ai/open-source/agentflow/diagnostics.html) | Workflow errors and warnings are distinct. Executable compatibility admits fewer shapes/links than drawing, including no general failure-edge semantics. |

These rules can be implemented as a selected compatibility validator. They neither start a runtime nor prohibit richer descriptive cross-subsystem relations in the native model.

## 12. Where each feature belongs in the application

| Feature family | Canonical source | View/presentation | Target capability |
| --- | --- | --- | --- |
| Object and relationship IDs | Owner-defined semantic identities | Occurrences reference those identities | Export/import symbol map |
| Shape, theme, color, line style, curves, icons | Only a separate explicit domain property if it carries declared meaning | Appearance registry and optional export hints | Renderer-specific support; preserve original source |
| Group rectangle or subgraph | Explicit contextual group or domain container only when declared | Bounds, collapse state and boundary routing | Lane/group nesting limits |
| Role, step, frame or message event | Scoped canonical use/occurrence with owner | Position and navigation | Grammar-specific serialization |
| Invocation, branch, dependency, access, evidence | Different typed relations, never one overloaded arrow | Filterable relation overlays | Strict export profile and fidelity diagnostics |
| Labels, operation signatures and payloads | Resolved canonical references where authored; unresolved text otherwise | Compact labels/chips and detailed inspector | Escaping, supported types and syntax subset |
| Actor/database/queue glyphs | Reuse a known subject; do not infer a subject type from icon alone | Participant appearance | Stereotype rendering |
| Inline payload examples | Versioned example/source data, separate from a schema | Expandable example viewer | No media execution implied |
| Links, callbacks and connector URLs | Source text or declared locator/configuration | Safe explicit navigation where supported | No execution or permission inferred from importing/rendering |
| Animation and collapse | No proof of runtime execution or ownership | Local presentation controls | Version-specific feature gates |

## 13. Import and export policy

Capture original source before interpretation. Identify the declared/detected grammar and chosen parser/runtime build. Preserve unsupported syntax, unknown metadata and source positions even when a native view cannot reproduce them. An import can produce a useful source preview before any semantic extraction succeeds.

For deterministic extraction, distinguish an explicit grammar relation from one inferred by the parser, and both from an LLM's business interpretation. Review identity matching and ambiguous type choices. Keep all canonical data that exceeds a renderer's subset, with a precise export diagnostic and companion mapping. Do not silently flatten concurrency, drop extra scope memberships, merge same-name classes or infer physical keys from labels.

The current export enum includes flowchart, sequence, class, ER, Gantt, mindmap, Kanban, use case and swimlane. State, requirement, event modeling and agentflow require their own implemented serializers and runtime fixtures. Source capture, parse, render, extract, validate-domain, export and execute are independent flags in the proposed capability registry.

## 14. Additional conceptual sources

- [Eclipse UML2 Lifeline](https://download.eclipse.org/modeling/mdt/uml2/javadoc/5.5.0/org/eclipse/uml2/uml/Lifeline.html), [Message](https://download.eclipse.org/modeling/mdt/uml2/javadoc/5.5.0/org/eclipse/uml2/uml/Message.html), [GeneralOrdering](https://download.eclipse.org/modeling/mdt/uml2/javadoc/5.5.0/org/eclipse/uml2/uml/GeneralOrdering.html), [CombinedFragment](https://download.eclipse.org/modeling/mdt/uml2/javadoc/5.5.0/org/eclipse/uml2/uml/CombinedFragment.html), and [InteractionUse](https://download.eclipse.org/modeling/mdt/uml2/javadoc/5.5.0/org/eclipse/uml2/uml/InteractionUse.html): primary implementation references for distinct roles, event endpoints, partial order and interaction composition.
- [OMG UML 2.5.1 registry](https://www.omg.org/spec/UML/2.5.1/) and [SysML 1.6 registry](https://www.omg.org/spec/SysML/1.6/About-SysML): version/authority references; the large normative PDFs were not fully extracted.
- [W3C SCXML](https://www.w3.org/TR/scxml/): richer statechart semantics for an explicitly selected future profile.
- [Event Modeling method](https://eventmodeling.org/posts/what-is-event-modeling/): information evolution, scenario examples and contract slices.
- [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html): a concrete physical-schema reference, not universal constraints on every ER model.
- [W3C PROV-O](https://www.w3.org/TR/prov-o/): provenance distinctions between entities, intended plans, activities and agents.
- [ISO 42010:2022](https://www.iso.org/standard/74393.html): architecture-description, viewpoint and model-kind distinctions; no prescribed editor/notation.

[Back to the subsystem proposal](diagram-expansion-2026-12-01.md)
