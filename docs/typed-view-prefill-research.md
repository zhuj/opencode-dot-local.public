# Typed view prefill: research and interaction design

Research date: 29 November 2026.

## Implemented scope

The implementation adds twelve separate TypeScript query descriptors. The shared
dialog renders their parameter definitions and the compiler produces an
executable jq query with explicit parameters for the existing query runtime.

| Recipe ID | Descriptor | Starting object / purpose |
| --- | --- | --- |
| `safe.team-delivery` | [team-delivery.ts](../src/diagrams/view-prefill/safe/team-delivery.ts) | Team, its backlog/work, objectives, and optional context |
| `safe.art-delivery` | [art-delivery.ts](../src/diagrams/view-prefill/safe/art-delivery.ts) | ART, member teams, delivery, and objectives |
| `safe.pi-objectives` | [pi-objectives.ts](../src/diagrams/view-prefill/safe/pi-objectives.ts) | Planning interval, objectives, iterations, and planned work |
| `safe.epic-traceability` | [epic-traceability.ts](../src/diagrams/view-prefill/safe/epic-traceability.ts) | Explicit epic decomposition and delivery context |
| `archimate.organization` | [organization.ts](../src/diagrams/view-prefill/archimate/organization.ts) | Organizational structure and optional performed behavior |
| `archimate.event-process` | [event-process.ts](../src/diagrams/view-prefill/archimate/event-process.ts) | Event/process flow with bounded explanatory context |
| `archimate.service-realization` | [service-realization.ts](../src/diagrams/view-prefill/archimate/service-realization.ts) | Realizing behavior, roles, performers, and service consumers |
| `archimate.application-usage` | [application-usage.ts](../src/diagrams/view-prefill/archimate/application-usage.ts) | Application support for a selected process/function |
| `archimate.application-cooperation` | [application-cooperation.ts](../src/diagrams/view-prefill/archimate/application-cooperation.ts) | Cooperation around an application component |
| `archimate.technology-deployment` | [technology-deployment.ts](../src/diagrams/view-prefill/archimate/technology-deployment.ts) | Application/artifact/runtime implementation context |
| `archimate.capability-realization` | [capability-realization.ts](../src/diagrams/view-prefill/archimate/capability-realization.ts) | Capability decomposition, realization, and supporting resources |
| `generic.type-inventory` | [type-inventory.ts](../src/diagrams/view-prefill/type-inventory.ts) | Existing objects of selected compatible types; no anchor |

Eight focused ArchiMate view types complement the six unchanged domain presets:
`organization`, `process`, `service-realization`, `application-usage`,
`application-cooperation`, `technology-usage`, `deployment`, and
`capability-realization`. They use explicit lists of relevant nodes and
relationships, intersected with the actual profile's endpoint declarations.

The implemented experience provides an optional recipe selector during view
creation, the same fill action for an existing view, searchable existing-object
parameters, node/relationship **type** toggles, query and parameter inspection,
preview counts and result lists, and a default additive fill. These controls
select types; they do not provide individual result-row exclusion checkboxes.
Selecting no relationship types supports a nodes-only result. Finite node and
relationship budgets fail with a clear error instead of silently truncating a
diagram.

Reuse has three implemented forms:

- **Reuse last settings** restores recent recipe ID/version, parameters, and
  type choices for that model and view type. It is browser-local and bounded to
  twelve entries; a recipe version mismatch does not silently replay settings.
- **Copy query** produces a standalone executable query with its parameters
  embedded, suitable for the existing View sources query editor.
- **Keep this query as a dynamic source** is opt-in and stores a frozen executable
  query using the existing view-source contract. It can be edited in the source
  editor, but does not automatically track later changes to the TypeScript
  recipe.

Dedicated development-value-stream and AI outcome/evidence recipes, named/shared
parameter presets, server-side recipe provenance, per-object pins/exclusions,
and before/after refresh diffs remain proposed extensions. The catalog and UI
sections below preserve the broader design rationale; recommendations outside
this implementation summary are not claims of shipped behavior.

## Purpose and evidence boundary

The feature answers a practical question: **given an existing model and a question,
which existing objects and relationships should appear in this view?** It creates
view membership, not new business, architecture, or planning facts. The recipes
below are application design recommendations based on public primary sources;
they are not a prescribed SAFe diagram catalog or a claim of formal ArchiMate
viewpoint conformance.

Preserve the repository's declared metamodel and type identifiers. ArchiMate 4 is
an adopted standard that supersedes 3.2, but its vocabulary differs from the
older per-layer behavior vocabulary. The public publication record establishes
that change; it does not provide a complete normative relationship matrix.
The Archi documentation and source cited here describe its 3.x implementation
and are useful interaction precedents, not a v4 endpoint-validation authority.
Never silently migrate an existing model as part of filling a view. [A1, A2, A4]

Likewise, Core SAFe planning and AI-Native outcome planning are different models.
Queries should select the actual typed objects already present, using their
declared semantics. An ART is a coordination structure; it is not inherently a
deployment unit or software component. [S1, S9]

## Research findings that shape the feature

**Choose a question before a collection of types.** The publisher-hosted
ArchiMate community guide describes viewpoints in terms of stakeholders,
concerns, purpose, abstraction, and representation. A view can be a diagram,
catalog, or matrix. A type filter alone cannot determine a useful composition.
The recipe name and description should therefore state the question it answers.
[A3]

**Start from model identities.** Archi's own view-generation interaction starts
from selected elements, filters target viewpoints by compatibility, and omits
related elements disallowed by the chosen viewpoint. Its connection option
distinguishes links directly related to the anchors from all existing links among
the selected elements. That is a close precedent for an anchor picker,
type-aware query catalog, and explicit edge-inclusion policy. [A2]

**Keep delivery work locally valid.** A team backlog contains stories and
enablers originating both from ART features and from the team's own context.
SAFe's backlog guidance explicitly allows work without an ancestor in a higher
backlog. A team query must not require an epic-to-capability-to-feature path
before including assigned work. [S3, S8]

**Use ART and PI boundaries deliberately.** ARTs coordinate multiple teams
around a shared mission. PI Planning makes objectives and delivery dependencies
visible. Features are sized for an ART within a PI, while capabilities may span
ARTs. These are useful anchors and filters, but a graph should only show the
membership, assignment, and planning relationships actually recorded. [S1, S2,
S4]

**Keep objectives distinct from backlog decomposition.** PI objectives express
business and technical goals and can be committed or uncommitted. Their value
comes partly from communicating contributions and coordination dependencies.
A view should follow explicit links between objectives and work rather than
pretending that objectives are simply another containment level. [S5]

## Recommended recipe catalog

The relationship descriptions in this table are semantic requirements for the
query, not proposed new stored relation types. Each implementation should map
them to the existing schema's identifiers. For ArchiMate 3.x, “process”, “event”,
“function”, and “service” below mean the applicable layer-specific types; for a
v4 profile, use its existing generic behavior types and declared domain context.

| Recipe / question | Anchor | Selection and expansion | Useful parameters | Basis |
| --- | --- | --- | --- | --- |
| **SAFe team delivery** — What is this team working on, and what does it support? | One existing team | Assigned stories and enablers; explicit parent features; linked objectives; optional owning ART context. Do not traverse from a shared feature into every other team's stories. | Team; PI if modeled; include objectives; include parent features; one-hop dependency context; node cap | S1, S3, S5 |
| **SAFe ART delivery** — Which teams and work need coordination within this train? | One existing ART | Member teams; ART-assigned features/enablers; those teams' work; objectives; optional external dependency endpoints. External ARTs remain boundary context. | ART; PI; include team detail; include objectives; include external dependency endpoints; depth | S1, S2, S4 |
| **SAFe PI objectives and dependencies** — What is planned for this interval, and what might block it? | Existing PI, optionally constrained to team or ART | Explicitly scheduled work and objectives; connected risks/dependencies where modeled. Keep an external provider even if its work is outside the selected PI when it is necessary to explain a dependency. | PI; team/ART; objectives; risks; external boundary nodes; relationship families | S2, S5 |
| **SAFe epic delivery trace** — How does this initiative connect to delivery work? | One existing epic | Follow explicit downward decomposition through capabilities/features to stories, bounded by depth; add assignment and objective context only for selected work. Include locally modeled bypasses instead of requiring all four hierarchy levels. | Epic; depth; include stories; include teams/ARTs; include enablers/dependencies | S4, S8 |
| **SAFe development value stream** — Which trains and solutions support this development flow? | Existing development value stream | Its explicit ART and solution/product links; member teams as an optional second level. Do not equate a development value stream with an operational value stream. | Value stream; include ARTs; include teams; include solutions; include strategic context | S6, S7 |
| **ArchiMate business organization/context** — Who belongs here, and who performs the work? | Existing actor or collaboration; role where permitted | Outgoing composition/aggregation for organization structure; assignment for roles/behavior. Behavior and service context are optional and must fit the target view profile. | Organization anchor; hierarchy depth; roles; assigned behavior; locations/context | A3, A4 |
| **ArchiMate process from an event** — What follows this event, and what supports that process? | Existing event or process | Main spine follows outgoing Triggering; Flow is a separately labeled option. Add performers, accessed objects, realized services, and supporting services as bounded side context. | Event/process; downstream/upstream direction where useful; depth; include performers; include information; include supporting applications | A3, A4 |
| **ArchiMate service realization** — What supplies this service? | Existing service | Navigate incoming Realization to implementing behavior and incoming Assignment to performers/components; optional outgoing Serving to consumers; optional Access from implementing behavior. | Service; realization depth; performers; consumers; information; allowed domains | A3, A4 |
| **ArchiMate application usage** — Which applications support this business behavior? | Existing process or function | Incoming Serving to application services; incoming Realization to application behavior; incoming Assignment to components. Include only explicit direct shortcuts that exist in the model. | Business behavior; support depth; application internals; information; interfaces | A3, A4 |
| **ArchiMate application cooperation** — With which applications does this application cooperate? | Existing application component | Follow selected Flow/Serving/Triggering links between eligible application concepts. Optional behavior/service/interface realization gives explanatory detail; do not treat every relation as equivalent dependency. | Application; incoming/outgoing/both; depth; services/interfaces; information; selected relationship kinds | A3, A4 |
| **ArchiMate technology support/deployment** — What hosts or supports this application? | Existing application component, artifact, or runtime node | Incoming artifact Realization and runtime Assignment where recorded; incoming Serving from technology support; limited runtime composition and connectivity as optional context. | Anchor; support/deployment depth; artifacts; runtime structure; networks; technology services | A3, A4 |
| **ArchiMate capability realization** — What makes this capability possible? | Existing capability | Capability decomposition; explicit realization/support links to the model's eligible behavior and resources; optional outcome context. Capability is an ability, not a process step or a team. | Capability; decomposition depth; realizers; resources; outcomes; domains | A3, A4 |

The first releases can implement a smaller catalog with faithful traversal and
clear boundaries. Additional recipes should have their own descriptors and
scenario fixtures rather than accumulating special cases in one UI component.

## Mapping to this repository

Source inspection confirms an `archimate4` profile with version `4.0.0` in
`src/subsystems/archimate/vocabulary.ts`, and a unified `safe` profile in
`src/subsystems/safe/vocabulary/unified.ts`. The editor renders those vocabularies;
it should not define an independent competing catalog for prefill.

### SAFe paths

The following arrows are the actual stored source-to-target direction in
`legacy-edges.ts` and `detail-edges.ts`. A query may navigate backwards to discover
context, but the displayed relationships retain this direction.

| Concern | Existing IDs and paths | Boundary to preserve |
| --- | --- | --- |
| Team's direct work | `agileTeam —delivers→ feature / story / enabler` | A feature may also involve another team; do not use it to expand sibling work automatically. |
| Team backlog | `agileTeam —managesBacklog→ teamBacklog —tracks→ story / enabler / experiment / aiPrototype / defect / improvementAction` | Keep locally created work even without an ancestor feature. Some extra work types come from unified detail/AI vocabulary. |
| Team context | `art —organizes→ agileTeam`; `agileTeam —plans→ piObjective / iterationGoal`; `agileTeam —setsOutcome→ teamOutcome` | Add the parent ART without expanding all its other teams. |
| ART structure and backlog | `art —organizes→ agileTeam`; `art —managesBacklog→ artBacklog —tracks→ feature / enabler / experiment / aiPrototype` | Organization membership, backlog membership, and delivery are separate explicit relationships. |
| ART direction | `art —plans→ piObjective`; `art —setsOutcome→ artOutcome / piOutcome`; `art —delivers→ product / solution / solutionComponent / release` | Optional product/solution context must not reopen the entire shared delivery graph. |
| PI scope | `art / solutionTrain —schedules→ pi`; `pi —plans→ capability / feature / enabler / piObjective / piOutcome / teamOutcome`; `pi —schedules→ iteration —plans→ story / enabler / iterationGoal` | A selected PI is a positive scope filter. Unscheduled objects should not be silently treated as scheduled. |
| Work hierarchy | `epic —decomposesInto→ capability / feature`; `capability —decomposesInto→ feature`; `feature —decomposesInto→ story` | No requirement that every intermediate level exists; the repository explicitly supports epic-to-feature. |
| Dependencies and risks | `work / milestone —dependsOn→ prerequisite`; `risk / aiRisk —threatens→ affected object` | Dependency navigation is outgoing for prerequisites and incoming for dependents. Risk enrichment is incoming. |
| Delivery contribution | `capability / feature / story / enabler —contributesTo→ piObjective`; eligible outputs also contribute to modeled outcomes | Contributions do not imply containment or ownership. |
| Development value stream | `developmentValueStream —organizes→ art / solutionTrain / developmentValueStream`; `developmentValueStream —delivers→ solution`; `developmentValueStream —organizedAround→ product / solution`; `developmentValueStream —supports→ operationalValueStream` | Distinguish nested development streams from their operational beneficiaries. |
| Roles | `safeRole —takesRoleOn→ art / agileTeam / other organization`; `safeRole —owns→ supported artifact` | Reverse navigation discovers the role; stored relationship orientation stays intact. |
| Outcomes and evidence | Organization/timebox `—setsOutcome→` outcome; `portfolioOutcome —refinesOutcome→ artOutcome —refinesOutcome→ piOutcome —refinesOutcome→ teamOutcome`; eligible work `—contributesTo→` outcome; outcome `—measuredBy→ keyResult / metric`; evidence `—informs→` outcome | This supports an additional outcome/evidence recipe without relabeling Core PI objectives as AI-Native outcomes. |

The unified profile aliases `aiNativeArt` to `art`, `aiNativeTeam` to `agileTeam`,
and `outcomeRoadmap` to `roadmap`. Use the canonical vocabulary in new
descriptors, and let the existing normalization path handle historical IDs.
The `operatingModel` property on train/team distinguishes `Core` and `AI-Native`
where that distinction is recorded.

### Native SAFe source objects are separate identities

Native sources are not alternate spellings for modeled vocabulary entities.
`src/subsystems/safe/registry.ts` defines their reference paths;
`src/app/source-catalog.ts` produces relation types such as
`rel-safe_assignment-team`. A composed profile may qualify those identifiers.
Resolve the catalog's type origin and reference fields rather than guessing a
global prefix or converting a native object into a modeled one.

| Native path | Query use |
| --- | --- |
| `safe_team.art → safe_art` | Discover teams through incoming `art` references when the anchor is a train. The stored orientation is child to parent. |
| `safe_team.queues → task_queue` | Queue context is available as an explicit reference; current prefill follows `safe_assignment` references for delivery work. Do not infer queue-to-work edges absent from the model. |
| `safe_pi.art → safe_art`; `safe_iteration.pi → safe_pi` | Discover timeboxes through incoming references. |
| `safe_assignment.team / pi / iteration → scope object` | Select planning placements for the chosen scope, then follow their target references. |
| `safe_assignment.feature / workItem → canonical work`; `safe_assignment.objectives → safe_objective` | Preserve the assignment node and existing relations; do not invent a direct team-to-work edge. Each assignment targets exactly one feature or work item. |
| `safe_objective.pi / team / art / portfolio → scope object` | Find objectives in the selected scope. `kind` distinguishes `pi-objective`, `outcome`, and `key-result`. |
| `safe_objective.parent → safe_objective` | Discover refinements via incoming parent references; the actual stored direction points to the parent. |
| `safe_objective.features / workItems → canonical work` | Expand recorded supporting work without requiring a separate synthetic contribution relation. |
| `safe_risk.pi / team → scope object` | Add scoped risks and their recorded decisions/mitigation work. This does not assert that every scoped risk threatens every work item. |
| `safe_art.valueStream → safe_value_stream`; `safe_value_stream.portfolio → safe_portfolio` | Discover organization context while retaining development/operational stream `kind`. |
| `safe_capability.features → feature`; `safe_capability.valueStream → safe_value_stream` | Select capability feature membership and stream context. There is no native `safe_epic` type. |

The existing `safeModeledType`, `safeModeledEdge`, and `safeModeledDirection`
properties are presentation hints. They never change identity, write authority,
or stored endpoints. In particular, the displayed reverse “organizes” convention
for a team's ART reference must not reverse the relation stored in a view.

### ArchiMate types and view boundaries

The actual generic behavior IDs are `process`, `function`, `event`, and `service`;
the other Common types are `role`, `collaboration`, `path`, `grouping`, and
`location`. Business types include `businessActor`, `businessInterface`,
`businessObject`, and `product`. Application types include
`applicationComponent`, `applicationInterface`, and `dataObject`. Junction IDs
are `andJunction` and `orJunction`.

Use the existing `composition`, `aggregation`, `assignment`, `realization`,
`serving`, `access`, `triggering`, `flow`, `influence`, `specialization`, and
`association` relation definitions and their `connections` constraints. The
existing endpoint matrix is in `src/subsystems/archimate/direct-targets.ts`.
No additional relations are required to implement selection over existing
objects.

Two endpoint differences materially affect queries in this v4 profile:

- Application allocation follows `applicationComponent —assignment→ role
  —assignment→ process/function/event`. A service-realization query needs both
  incoming assignment steps to reach its implementing application. The profile
  does not admit the older direct component-to-function assignment shortcut.
- An implementation chain can use `systemSoftware/device —assignment→ artifact
  —realization→ applicationComponent`. A `node` does not directly assign an
  artifact in this matrix; include the actual runtime constituents and their
  recorded relationships instead of assuming the older shortcut.

The six original `archimateViewTypes` presets in
`src/diagrams/packs/view-types.ts` still contain one selected domain plus Common
and Junctions. Consequently, a `business` view can include generic process/event
objects and business performers, but cannot include application components or
data objects merely because a process query found them. An application-usage or
cross-domain service-realization recipe needs a declared compatible view type
covering both domains, or a broader existing view. The added `application-usage`
and `service-realization` view types provide those explicit cross-domain
boundaries. The focused `process` preset keeps business context; supporting
application objects require a view type that actually permits them.

Common behavior nodes have no independent Business/Application/Technology
category in the vocabulary. An unconnected generic `process` should not be
classified into a domain solely from its name. Root selection and recorded
relationships provide the context; any domain inference should be explained
and should not change the underlying object.

## Traversal and membership principles

### Separate the main traversal from explanatory context

A query has an **anchor**, a **main traversal**, and optional **context additions**.
For example, a process query follows event/process Triggering edges. It then
adds directly assigned performers and accessed data. The query does not resume
process traversal from that data or performer: a shared customer record or a
large department would otherwise drag unrelated processes into the view.

Preserve stored relationship directions even when navigation runs in reverse.
In conventional ArchiMate reading, Serving goes from provider to consumer,
Realization from concrete realizer to abstraction, Assignment from performer to
behavior, and Triggering from predecessor to subsequent behavior. Do not infer
invocation direction from Serving, control flow from Access, or a causal chain
from an unqualified Association. The community guide specifically distinguishes
Serving, Triggering, and Flow and warns that their directions need not coincide.
[A3]

### Intersect three independent constraints

An object is eligible only when it satisfies the recipe's selection, the
destination typed view's permitted elements, and the user's enabled node types.
A relationship must satisfy its recipe edge policy, the view's relationship
policy, the user's enabled relationship types, and endpoint membership.

Anchor selection should expose only compatible existing objects and should show
both their names and stable identities, because names can collide. Missing or
deleted saved anchors produce a readable error; they never cause a fallback to
the entire model. Explicitly empty selections should stay empty instead of
silently expanding to “all”.

### Make the query finite and explainable

Use visited sets, deterministic ordering, bounded traversal depth, and a node
limit. Show truncation explicitly; never present a truncated result as complete.
Explain why an object was included through its anchor or traversed relationship.
Keep disconnected objects out unless the recipe explicitly selects a typed
catalog or the user requests them.

Arbitrary reachability is navigation, not formal relationship derivation. Prefill
should only include existing edges and should not invent shortcuts, infer
ownership from names, or create placeholders for missing data.

### Keep edge policy visible

Offer two clearly named modes when the execution model supports them:

- **Query links:** include only relationships used by the recipe and its context
  expansion.
- **All allowed links among selected objects:** also include existing compatible
  links whose two endpoints are selected.

The second mode helps reveal relationships hidden by a narrow traversal. The
first helps keep a focused explanation readable. This distinction follows the
Archi generation interaction precedent. [A2]

## UI and reuse design

### Create a typed view

1. Choose the view type and enter its name.
2. Optionally choose **Fill from existing objects**; leave **Empty view** available.
3. Choose a compatible recipe. Present its question, anchor kinds, and short
   selection summary.
4. Show an autogenerated form from that recipe's TypeScript descriptor. Search
   pickers resolve existing objects; booleans control optional context; numeric
   inputs expose supported bounds; enums constrain traversal policy.
5. Show enabled node and relationship types using the chosen view's actual
   permitted vocabulary. Mark unavailable choices with a reason.
6. Show the executable query or structured traversal plan alongside parameter
   values. A prose description can accompany it, but should not masquerade as
   the query that will run.
7. Preview counts, selected objects, and any exclusions or limits. Apply the
   membership change as one undoable action.

The modal should preserve typed values when users inspect the query or preview.
Changing recipe should reset only fields that no longer belong to that recipe.
Use explicit validation near the relevant field, a clear empty result state,
keyboard focus containment, and a cancel path that performs no mutation.

### Fill an existing view

Expose the same action from an open typed view. Default to additive membership:
existing positions, manual additions, and view metadata remain intact. Repeating
the same fill should be idempotent. A refresh action should restore the saved
recipe and parameters, then preview against the current model before applying.

If later adding “replace generated membership”, record which members came from
the recipe so manual additions survive. Removal from a view must never delete
the underlying model object.

### Keep each recipe independently maintainable

One TypeScript file should own one recipe's stable ID and version, display name,
question, compatible view profiles, anchor constraints, parameter schema,
defaults, help text, selection/query construction, and source links. A shared
renderer consumes those descriptors. A registry composes them without embedding
subsystem-specific fields in the generic dialog.

For future named presets or full recipe provenance on a view, persist a
validated recipe ID/version and serializable parameters. Preserve model object
references by ID. Do not persist an executable TypeScript function or a duplicate
object collection. Keep saved query definitions separate from current execution
results. The current implementation uses browser-local recent settings and
frozen jq view sources as described above.

### Example user journeys

| Scenario | Interaction | Useful reuse |
| --- | --- | --- |
| Team refinement | Choose team delivery and a team; include objectives and preview direct prerequisites | Reuse settings for the next review or choose another team; use the separate PI recipe for interval-specific work |
| ART planning | Choose ART delivery and a train; include planning-interval context and direct prerequisites; begin without team detail | Enable teams and their work for a follow-up discussion; use the PI recipe for one interval |
| Process investigation | Select the triggering event; follow downstream behavior; enable performers and data | Open a second application-usage view from one selected process |
| Service change review | Select service realization and include consumers | Rerun after model updates to identify newly recorded consumers |
| Architecture overview | Select an organization or capability and shallow depth | Create detailed views using the same anchor identities |
| Existing diagram cleanup | Preview a recipe against the current view and add missing members | Preserve manual layout while updating its content |

Team/ART interval filters and combined team-plus-PI presets are future
extensions; current PI-centered review uses the separate PI recipe.

## Suggested expansion

Prioritize named/shared parameter presets, **Generate view for selected object** context
actions, and an inclusion explanation panel. Together they shorten repeated work
and make the result inspectable. A next stage can add comparison of the current
view against a fresh query result, per-object exclusions/pins, and batch
generation for all teams in one ART with a preview of every proposed view.

Further options include relationship matrices for dense many-to-many mappings,
recipe-specific layout hints, a “next view” journey between overview and detail,
and shared versioned recipe packs. These should build on a stable descriptor
contract rather than expanding the generic dialog with subsystem-specific code.

Automatic live synchronization is opt-in: it can otherwise disrupt a
carefully composed explanation when the model changes. Snapshot prefill with an
explicit rerun is predictable and preserves the user's control of view content.

## Source register

Sources were checked through public web retrieval on 29 November 2026. The
following notes describe the evidence actually available.

| ID | Primary source | Evidence and access |
| --- | --- | --- |
| A1 | [The Open Group — ArchiMate 4 Specification, C260](https://publications.opengroup.org/c260) | Public catalog and change summary; adopted, published 27 April 2026, supersedes 3.2. Full normative matrix was not accessed. |
| A2 | [Archi User Guide](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf), version 5.12.0, “Generate a View from Elements”, p. 98 | Public primary tool documentation. Anchor-based generation, allowed viewpoint filtering, and all-connections option. |
| A3 | [ArchiMate User Community — ArchiMate 101](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/) | Publisher-hosted community primary teaching material. Publicly readable; explicitly non-normative. |
| A4 | [Archi — viewpoint definitions](https://github.com/archimatetool/archi/blob/master/com.archimatetool.model/model/viewpoints.xml) | Primary implementation source. Type sets for organization, process cooperation, application usage, realization, deployment, and capability viewpoints; 3.x vocabulary. |
| S1 | [Scaled Agile — Agile Release Train](https://framework.scaledagile.com/agile-release-train/) | Public definition and summary; remainder behind sign-in. Supports ART/team coordination scope. |
| S2 | [Scaled Agile — PI Planning](https://framework.scaledagile.com/pi-planning) | Public definition, purpose, and takeaways. Supports objectives and dependency-oriented planning views. |
| S3 | [Scaled Agile — Team Backlog](https://framework.scaledagile.com/team-backlog/) | Public definition and summary. Supports team-local stories and enablers as well as feature-derived work. |
| S4 | [Scaled Agile — Features and Capabilities](https://framework.scaledagile.com/features-and-capabilities) | Public definition and introduction; remainder behind sign-in. Supports ART/PI feature scope and cross-ART capabilities. |
| S5 | [Scaled Agile — PI Objectives](https://framework.scaledagile.com/pi-objectives) | Public definition and benefits; details behind sign-in. Supports explicit goals and coordination context. |
| S6 | [Scaled Agile — Development Value Streams](https://framework.scaledagile.com/development-value-streams/) | Public definition and introduction. Distinguishes development and operational streams and connects DVS to ARTs. |
| S7 | [Scaled Agile — Strategic Themes](https://framework.scaledagile.com/strategic-themes) | Public guidance connecting enterprise strategy, portfolio intent, and measurable outcomes. |
| S8 | [Scaled Agile — Enterprise Backlog Structure and Management](https://framework.scaledagile.com/enterprise-backlog-structure-and-management/) | Public extended guidance; hierarchy is contextual and higher-level ancestry is not obligatory. |
| S9 | [Scaled Agile — AI-Native SAFe Session 4](https://framework.scaledagile.com/blog/ai-native-safe-session-4-reimagining-pi-planning-and-safe-events-for-the-age-of-ai) | Public publisher announcement describing PI Outcome Planning and its outcome/milestone focus. Use only for explicitly modeled AI-Native concepts. |

The legacy ArchiMate HTML specification appendix redirected to an inaccessible
SSO endpoint during research. No content was inferred from that access failure.
