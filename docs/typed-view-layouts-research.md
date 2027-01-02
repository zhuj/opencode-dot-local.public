# Typed view layouts: research and design decisions

Research date: 29 November 2026.

## Purpose and implementation boundary

Typed prefill chooses which existing objects belong in a view. A typed layout
answers a different question: **how should those occurrences be arranged so a
reader can follow this view's main relationships?** Layout is a presentation
operation. It does not establish ownership, schedule work, allocate behavior,
create relationships, or add missing objects.

The integration extends the existing **Auto layout** dialog with optional
SAFe and ArchiMate choices compatible with the selected view type. It uses the
existing preview/apply workflow, direction, spacing, scope, and geometry
protections. Generic layout remains available. A change in prefill parameters
does not silently select or execute a specialized layout.

Each algorithm belongs to a separate TypeScript file in its subsystem's
`layouts` directory. The common contract is
[`TypedViewLayout`](../src/diagrams/typed-layout/contracts.ts). Descriptors supply
identity, version, compatible view types, explanation, source links, and an
arrangement function. The function returns logical cells and diagnostic warnings;
the common planner handles measured geometry and applies the layout through the
existing view operations.

## Implemented catalog and interaction

The [catalog](../src/diagrams/typed-layout/catalog.ts) registers thirteen version-2
algorithms and four explicit version-1 alternatives. Availability uses the selected view type’s declared subsystem
origin and local identifier. The generic General and computed All model views
retain the generic layout choices. Each descriptor lists its supported typed
views; similar names in another subsystem do not enable an algorithm.

Version 2 adds component tracks, aligned continuation slots, explicit ownership
and allocation handling across repeated occurrences, and bounded ordering sweeps
inside the subsystem modules. The common planner then improves and verifies
placement and routing under one five-second budget. These are editor heuristics,
not additional SAFe or ArchiMate semantics. See
[successive approximation and route quality](typed-view-layouts.md#successive-approximation-and-route-quality)
for the acceptance criteria, stop conditions, and UI behavior. Coverage includes
all 50 published SAFe typed views and all 14 ArchiMate typed views, through 94
compatible algorithm/view combinations.

| Algorithm ID | Separate implementation | Arrangement delivered |
| --- | --- | --- |
| `safe.delivery-lanes` | [delivery-lanes.ts](../src/diagrams/packs/safe/layouts/delivery-lanes.ts) | Explicit team lanes and organization/backlog/work/outcome columns, with shared and unassigned lanes |
| `safe.pi-board` | [pi-board.ts](../src/diagrams/packs/safe/layouts/pi-board.ts) | Recorded PI/iteration columns and team lanes; ambiguous and absent planning assignments remain separate |
| `safe.work-breakdown` | [work-breakdown.ts](../src/diagrams/packs/safe/layouts/work-breakdown.ts) | Recorded backlog/decomposition hierarchy; dependencies remain cross-links |
| `safe.outcome-evidence` | [outcome-evidence.ts](../src/diagrams/packs/safe/layouts/outcome-evidence.ts) | Intent and outcome refinements separated from hypotheses, learning work, and evidence |
| `safe.governance` | [governance.ts](../src/diagrams/packs/safe/layouts/governance.ts) | Direction/policy, governed work, review/evidence, risks, and supporting context in categorical bands |
| `archimate.process-spine` | [process-spine.ts](../src/diagrams/packs/archimate/layouts/process-spine.ts) | Explicit Triggering spine, branches, cycles, and nearby performer/information/service context |
| `archimate.organization` | [organization.ts](../src/diagrams/packs/archimate/layouts/organization.ts) | Recorded organizational hierarchy and assigned responsibilities |
| `archimate.realization-layers` | [realization-layers.ts](../src/diagrams/packs/archimate/layouts/realization-layers.ts) | Structure, roles, behavior, services, and information aligned by recorded allocation; Common/shared allocation remains separate |
| `archimate.application-cooperation` | [application-cooperation.ts](../src/diagrams/packs/archimate/layouts/application-cooperation.ts) | Provider/consumer orientation using allocation, realization, and service links; cyclic cooperation stays grouped |
| `archimate.deployment` | [deployment.ts](../src/diagrams/packs/archimate/layouts/deployment.ts) | Application, artifact, hosting, and runtime-context tiers |
| `archimate.capability-map` | [capability-map.ts](../src/diagrams/packs/archimate/layouts/capability-map.ts) | Capability decomposition with strategy, resources, and realizing behavior in distinct bands |
| `archimate.motivation` | [motivation.ts](../src/diagrams/packs/archimate/layouts/motivation.ts) | Stakeholders/drivers, assessments, intended results, and requirements, preserving explicit same-type decomposition |
| `archimate.implementation` | [implementation.ts](../src/diagrams/packs/archimate/layouts/implementation.ts) | Explicit work-package/event/plateau Triggering and adjacent deliverables; no inferred dates |
| `archimate.consumer-stack` | [reading-patterns.ts](../src/diagrams/packs/archimate/layouts/reading-patterns.ts) | Supported consumers above providers, accessed information to the side |
| `archimate.traceability` | [reading-patterns.ts](../src/diagrams/packs/archimate/layouts/reading-patterns.ts) | Separate columns for serving and realization threads |
| `archimate.information-hierarchy` | [reading-patterns.ts](../src/diagrams/packs/archimate/layouts/reading-patterns.ts) | Wholes and general concepts above parts and specializations |
| `archimate.motivation-up` | [reading-patterns.ts](../src/diagrams/packs/archimate/layouts/reading-patterns.ts) | Upward influence and realization toward results |

In **Auto layout → Algorithm**, compatible choices appear under **Specialized for
this view type**. Selecting one shows its explanation and source links, suggests
the saved ArchiMate direction or its natural direction, and uses the existing preview. Users can change direction,
spacing, and scope. The allowed spacing is 24–400 diagram units.

**Route connections** defaults on. Typed ArchiMate actions also enable **Respect
pinned nodes**, **Preserve manual routes** and **Preserve groups and swimlanes**
by default. Preserving a manual route also fixes both of its
endpoints. Routing uses the shared orthogonal router after the subsystem has
arranged its cells. Turning off Route connections gives a position-only
arrangement; obsolete saved bends and label positions attached to moved endpoints
are cleared, while preserved manual routes keep their protection. The planner
uses node/port envelopes and preserves occurrence sizes.

The existing Auto layout interaction permits Apply before preview finishes. Apply
owns a fresh guarded layout task and can reuse a completed preview only for
identical versioned inputs. A changed diagram cancels the old preview; applying
then calculates against the current view. A change during that calculation
discards the proposed write. This differs from prefill's required-result-preview
workflow.

Applying records the chosen algorithm ID/version, direction, and spacing beside
the view's existing presentation settings. Opening Auto layout suggests that
compatible algorithm again. Selection scope and the three protection/routing
checkboxes are per-run controls, not saved settings. The recorded version
identifies what was last applied; it does not freeze an older algorithm's code.
Reopening previews the currently installed descriptor. No layout is automatically
rerun when view sources refresh or model objects change.

The sections below explain research and design rationale. Explicit lane-heading
overlays, interactive per-object grouping decisions, shared named layout presets,
comparative previews, and an arrange-new-members-only mode remain proposed
extensions. Categorical bands and whitespace are presentation, not newly created
containers or assertions about every object within them.

## Evidence and version discipline

The public sources establish useful distinctions, not a mandatory coordinate
system or an optimal drawing algorithm:

- **Planning and delivery have different questions.** The current PI Planning
  page describes the ART planning board as an output that communicates feature
  delivery dates and dependencies. Team backlog guidance also includes work
  from the team's local context and explains that backlog membership alone is
  not a dated commitment. The resulting product decision is to offer both a
  team/work arrangement and a separate, evidence-based planning board. [S1, S2]
- **Decomposition and outcomes are different relationships.** Features can
  originate locally or through epic/capability decomposition. PI objectives
  express intended business or technical goals and expose contributions and
  dependencies. A useful drawing should not turn every objective into a parent
  work item or force missing hierarchy levels into the model. [S3, S4]
- **Dense dependencies remain evidence.** A publisher-hosted 2021 practitioner
  article uses dependency-board patterns to identify coordination problems.
  Reducing crossings should make those links easier to inspect; it should not
  hide difficult dependencies to produce a cleaner picture. This is attributed
  practice guidance using historical terminology. [S5]
- **Use the repository's ArchiMate 4 vocabulary.** The official publication
  record identifies a shared set of Process, Function, Event, Service, Role,
  and Collaboration concepts and the Common Domain. It also records that v4
  supersedes v3.2. The repository's endpoint matrix remains the implementation
  authority; no layout silently substitutes older layer-specific types. The
  full licensed normative text was not inspected. [A1]
- **Readability is a presentation choice.** The contributor-authored ArchiMate
  community guide recommends a limited concern, legible labels, a consistent
  grid, whitespace, and fewer crossings. Its layout advice is non-normative.
  It also distinguishes Serving, Triggering, and Flow: their arrows need not
  point in the same physical direction. [A2]
- **A directed layout is a useful technique, not semantic validation.** ELK's
  primary algorithm documentation describes layering, reordering to reduce
  crossings, separate components, and multiple routing styles. That supports
  using a directed backbone and local ordering heuristics. It does not imply
  that every relation in a typed view should influence the same hierarchy, or
  require a new layout dependency. [T1]

These findings inform the original product recommendations below. No standard
diagram artwork is reproduced, and none of these arrangements is represented as
a prescribed SAFe diagram or formally conformant ArchiMate viewpoint.

## Layout catalog and semantic limits

### SAFe

| Concern | Useful arrangement | Relationship evidence | Important boundary |
| --- | --- | --- | --- |
| Team delivery | Keep the team as an orienting object, its backlog and direct work together, objectives in an adjacent band, and dependencies/risks outside the main work column | Explicit `delivers`, `managesBacklog`, `tracks`, planning assignments, and objective links | A parent ART supplies context; it does not make every other team's work part of this team |
| ART coordination | Rows or compact groups for explicitly recorded teams; common ART context outside individual team rows; shared work in its own area | `organizes`, team delivery/backlog paths, or native team-to-ART and assignment references | A feature shared by multiple teams must not acquire one guessed owner merely to fit the drawing |
| PI planning board | Team rows and recorded iteration columns, with work or assignment occurrences at their evidenced intersection | Explicit team and iteration assignments, iteration/PI links, and recorded date fields | No inferred schedule from dependency order, a feature name, card position, or backlog membership; missing and conflicting placement stays visible |
| Delivery decomposition | Stable ranks for the recorded epic/capability/feature/story decomposition, with separate goal, outcome, and constraint context | `decomposesInto`; related `contributesTo`, `alignsTo`, `plans`, or recorded native refinement links | A bypass edge is valid input. Do not create an absent capability, force local work under an epic, or use contribution as containment |
| Outcome traceability | Put explicitly related goals/outcomes together and show contributing work/evidence next to the affected result | Actual outcome/refinement/contribution/evidence relations | Core PI objectives and AI-Native outcomes keep their own identities and types; position is not proof of achieved value |

All of these are arrangements of existing occurrences. Whitespace can distinguish
areas without creating synthetic team, lane, milestone, or grouping entities.
When a separate area has no existing label object, the layout explanation or
warning should identify the convention rather than fabricate a model label.

#### A planning board must use positive scheduling evidence

The repository offers two distinct forms of planning data:

| Representation | Existing evidence | Layout use |
| --- | --- | --- |
| Modeled SAFe | `pi —schedules→ iteration`; `iteration —plans→ story/enabler/iterationGoal`; `team —delivers→ work` | Combine recorded paths to identify a team and an iteration. Keep unsupported or ambiguous combinations outside a definite cell |
| Modeled dates | PI and iteration properties `startDate` and `endDate` | Order valid recorded intervals. These fields are optional strings in the diagram vocabulary; validate their contents before treating them as dates |
| Native SAFe | `safe_assignment` references `pi`, optional `team`, optional `iteration`, and exactly one `feature` or `workItem` | An assignment is an explicit placement object; retain its identity and its relation to the canonical work |
| Native intervals | `safe_iteration.pi`; required `startsOn` and `endsOn` on `safe_iteration` and `safe_pi` | Preserve child-to-parent reference direction; use recorded dates to order the columns |
| Native scope | `safe_team.art`, `safe_pi.art` | Distinguish a train's scope from other teams and intervals |

The relevant schemas and references are in
[`safe/schemas.ts`](../src/subsystems/safe/schemas.ts),
[`safe/registry.ts`](../src/subsystems/safe/registry.ts), and
[`safe/vocabulary/legacy-nodes.ts`](../src/subsystems/safe/vocabulary/legacy-nodes.ts).
Qualified diagram IDs should be resolved through declared type origins, as in
prefill, rather than recognized by a string suffix alone.

Recommended handling of incomplete data is deliberately conservative:

- A known team with no iteration is unscheduled work for that team, not work in
  the first iteration.
- A known iteration with no team is unassigned within that interval, not owned
  by the nearest team on the screen.
- A work object with multiple placements can be shown through its existing
  assignment occurrences. If the view contains only one work occurrence, keep
  the ambiguity visible instead of duplicating it or selecting one placement.
- Date-free iteration objects can still form explicitly named columns, but
  stable identifier ordering must not be described as chronological order.
- Dates or iteration links from different PIs do not establish a single coherent
  planning horizon. Group separate contexts or explain the mixed scope.
- Dependency edges retain their source and target. Even when a prerequisite is
  drawn to the left of dependent work, the stored `dependsOn` arrow still points
  from the dependent object to the prerequisite.

This board is an inspection of the recorded plan. It is not an automatic
scheduler, capacity forecast, critical-path calculation, or commitment report.

### ArchiMate 4

| Concern | Useful arrangement | Ordering backbone | Context and limits |
| --- | --- | --- | --- |
| Event/process investigation | A consistent execution spine, with role/performer and information bands | Explicit `triggering` between behavior and junctions | Keep `flow`, `access`, `serving`, and assignment as their own relations; they do not automatically establish temporal precedence |
| Service realization | Service, realizing behavior, allocated roles/performers, and consumers in distinct adjacent tiers | `realization`, `assignment`, and `serving`, each with its own display role | A single combined all-edge hierarchy can fight itself because abstraction, allocation, and consumption use different directions |
| Application usage | Supported behavior adjacent to its serving services, realizing behavior, and application allocation chain | Explicit service/support and role-allocation paths | Generic `process` or `service` is not intrinsically a Business or Application element. Shared/unknown allocation remains explicit |
| Application cooperation | Keep related application components and their directly connected behavior/services near one another, with consistent provider/consumer orientation | Recorded service and interface relationships; explicit Flow or Triggering if included | Serving is provision of functionality, not request direction or proof of a runtime call; reciprocal relations and cycles remain visible |
| Organization | Hierarchy ranks for the recorded actor/collaboration structure, with roles and responsibilities alongside it | `composition`/`aggregation` for the structure; `assignment` for responsibilities | A role shared by multiple actors is not an organizational child of a guessed actor |
| Capability realization | Capability decomposition first; realizing behavior/resources and outcomes in adjacent bands | Capability `composition`/`aggregation`, then explicit realization and allocation | A capability is not a process step. A connected process does not establish organizational ownership |
| Deployment | Runtime structure, deployed artifacts, and realized application/data abstractions in distinct tiers | Runtime structure plus recorded `assignment`/`realization` | Do not use visual nesting or adjacency as an assertion that an application is deployed on a particular host |
| Domain overview | Consistent bands for declared domain-specific types and a separate Common area | Type declarations from the profile | The Common area is meaningful in v4. Do not force all behavior into three historical Business/Application/Technology layers |

The exact endpoint checks come from
[`archimate/direct-targets.ts`](../src/subsystems/archimate/direct-targets.ts).
Useful paths in this repository include:

- `applicationComponent —assignment→ role —assignment→ function/process`
- `function/process —realization→ service —serving→ consumer`
- `device/systemSoftware —assignment→ artifact —realization→ applicationComponent`
- `businessActor —assignment→ role`

A layout may rank or group these nodes in a different reading order, but must
retain the relationships' stored direction, identity, notation, and endpoints.
It should never create an implied shortcut between the start and end of a path.

## Geometry and interaction recommendations

### Prefer predictable placement

Use stable identity ordering as the last tie-breaker so equivalent model data
produces the same arrangement. Derive hierarchy from the relevant relation
families, and condense cycles for ordering rather than reversing or dropping a
relationship. Keep disconnected nodes in a separate, deterministic region; a
layout must not make them disappear because they were not reached from a root.

Compute spacing from actual node and port envelopes. Respect user-authored node
sizes. Do not shrink labels, normalize sizes, or make larger rectangles imply
greater importance merely to fill a grid. User direction can rotate or reflect
the overall reading order; it cannot redefine edge semantics.

Where context is shared, preserving one occurrence and several explicit edges
is more honest than giving it an arbitrary owner. A useful fallback is a shared
band with a warning that explains why ownership or placement was unresolved.
Those bands are presentation conventions, not new semantic containers.

### Preview the actual consequence

The algorithm selector should show only compatible choices and explain the
question each one helps answer. Keep the generic choices available for unusual
or mixed views. Selecting a typed algorithm should use its natural direction
as a suggestion while keeping direction and spacing inspectable.

Use the preview to inspect which occurrences move and report meaningful limits:
missing scheduling evidence, cycles, mixed contexts, ambiguous ownership, or a
layout constrained by pinned objects. Pinned objects, hidden occurrences, and
manual edge routes need the same protections as existing layout modes. Keeping
a route and its endpoints fixed can constrain the surrounding arrangement;
protection does not imply that every route becomes aesthetically optimal.

Apply only geometry operations through the established guarded edit path. A
model change while calculating or reviewing a plan should invalidate that
proposal. Cancellation should leave the view and shared objects unchanged.
Layouts should not be silently rerun when a dynamic prefill source refreshes;
the author's accepted arrangement is part of the view's explanation.

### Make reuse explicit

A practical workflow is to fill a typed view, preview its content, then choose
the matching layout in Auto layout. Later, refill or refresh membership and
deliberately rerun the same layout when its changes suit the discussion. Reuse
the same anchor identities in a process view, service view, and deployment view
to make moving between them easier.

Future additions can include shared named layout presets that retain all
per-run controls, an “arrange only newly added objects” mode, explicit lane
headings/legends, saved semantic grouping decisions, and a before/after
comparison. These expand the already implemented per-view algorithm/direction/
spacing preference.

## Verification criteria

The research suggests a small set of consequential checks for the implementation:

1. Every included occurrence receives at most one finite, bounded position;
   disconnected and repeated occurrences survive.
2. The model entities, relationships, source references, view membership, and
   relationship endpoints are unchanged.
3. Equivalent inputs yield deterministic output independently of object-file
   insertion order.
4. Cycle handling does not hang, delete nodes, or rewrite arrow direction.
5. Team/iteration evidence, multiple owners, missing dates, and source-qualified
   IDs behave as the algorithm explanation claims.
6. Measured node envelopes do not overlap in unconstrained layout; pinned
   geometry and unselected scope remain protected.
7. The existing preview, cancellation, stale-plan, undo, and route-protection
   behavior continues to work through the same UI and worker paths.

These are proposed verification targets. Test results belong in the delivered
implementation report and should be stated only after execution.

## Source register

All links below were retrieved publicly on the research date. Brief summaries
identify the evidence used and its limits.

| ID | Primary source | Use and access boundary |
| --- | --- | --- |
| S1 | [Scaled Agile — PI Planning](https://framework.scaledagile.com/pi-planning) | Public summary and takeaways establish ART alignment, planning, objectives, delivery-date and dependency communication. Detailed content may require sign-in |
| S2 | [Scaled Agile — Team Backlog](https://framework.scaledagile.com/team-backlog/) | Public introduction distinguishes local/ART-origin work and backlog content from dated commitments |
| S3 | [Scaled Agile — Features and Capabilities](https://framework.scaledagile.com/features-and-capabilities) | Public definitions and introduction explain levels of delivery work and local/decomposed origins |
| S4 | [Scaled Agile — PI Objectives](https://framework.scaledagile.com/pi-objectives) | Public definition and benefits establish goals, intended value, team contributions, and dependencies; the detailed article is behind sign-in |
| S5 | [Scaled Agile — Program Dependency Board Retrospective](https://scaledagile.com/blog/safe-program-dependency-board-retrospective/) | Publisher-hosted practitioner article, dated June 2021; supports inspecting dependency patterns. Historical terminology and advisory interpretation are retained as such |
| A1 | [The Open Group — ArchiMate 4, C260](https://publications.opengroup.org/c260) | Public publication record and change list, adopted 27 April 2026. It is not a substitute for the complete licensed endpoint rules |
| A2 | [ArchiMate User Community — ArchiMate 101](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/) | Contributor-authored practical introduction hosted by The Open Group. Viewpoint, readability, and relationship explanations are non-normative; some examples use older layer-specific vocabulary |
| T1 | [Eclipse Layout Kernel — ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) | Project documentation for layered placement, crossing minimization, routing, and graph components; technical precedent rather than a claim about this implementation's dependency choice |
