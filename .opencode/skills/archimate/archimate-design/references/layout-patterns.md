# ArchiMate layout patterns

Checked: 2026-12-05. These are original, advisory drawing recipes. They do not
extend the ArchiMate metamodel or prescribe a universal diagram orientation.
For complex placement use [the layout workflow](layout-workflow.md); use
[the worked layout](layered-layout-example.md) for an explicit process/data/component
example and [corner cases](layout-corner-cases.md) when a recipe becomes crowded.
The [source register](layout-sources.md) records evidence and edition limits.

## Contents

- [Choose axes before positions](#choose-axes-before-positions)
- [Select a pattern](#select-a-pattern)
- [1. Process spine with data and component bands](#1-process-spine-with-data-and-component-bands)
- [2. Process, data, and component columns](#2-process-data-and-component-columns)
- [3. Layered business-to-technology support](#3-layered-business-to-technology-support)
- [4. Service realization slice](#4-service-realization-slice)
- [5. Application cooperation and integration](#5-application-cooperation-and-integration)
- [6. Information meaning and lineage](#6-information-meaning-and-lineage)
- [7. Access coverage and shared information](#7-access-coverage-and-shared-information)
- [8. Decomposition and compact boundaries](#8-decomposition-and-compact-boundaries)
- [9. Capability and value-stage coverage](#9-capability-and-value-stage-coverage)
- [10. Motivation and realization trace](#10-motivation-and-realization-trace)
- [11. Deployment and failure domains](#11-deployment-and-failure-domains)
- [12. States and migration](#12-states-and-migration)

## Choose axes before positions

Disambiguate two useful meanings of **left-to-right**:

| Arrangement | Horizontal axis means | Vertical axis means | What it does not assert |
|---|---|---|---|
| Process spine with horizontal data/component bands | A stated progression through behavior | Presentation categories or supporting roles | Every arrow points right; every adjacent step triggers the next |
| Process, data, component columns | Categories: behavior, information, performer | Related scenarios, domains, or rows of an inventory | A process passes through a data object and becomes a component |

In either arrangement, preserve stored source/target, type, and attributes.
Read-access arrowheads may point toward the accessor although the stored source
is the accessor. Let meaningful Triggering/Flow relations guide progression;
do not use Assignment, Access, Serving, or Realization as a universal time axis.
Distinguish a transfer story from an execution story: Flow alone does not
establish when the receiving behavior executes.

Keep edition and geometry independent. For 3.2 use the explicit tuples in
[modeling patterns](patterns.md) and check additional pairs against the matching
rules. Version 4 uses common behavior concepts and domains; a visual band may
still be useful, but is not a language layer or an abstraction hierarchy.
[Lankhorst's v4 explanation](https://bizzdesign.com/blog/archimate-4-changes)
documents that distinction. Do not relabel a 3.2 example as v4 without rechecking it.

## Select a pattern

| Reader's question | Start with | Switch or split when |
|---|---|---|
| What changed, which service wrote it, and who reads it? | [Event, service and data access](implementation-views.md#event-service-and-data-access) | Use an access matrix for dense many-to-many coverage |
| Which components own behavior or data? | [Implementation views](implementation-views.md#other-questions) | Separate provider responsibility from storage and projection concerns |
| What happens, using which data and performers? | 1 | Behavior is not ordered: use 2 or 7 |
| Which processes, information, and systems are related? | 2 | A single critical sequence matters: use 1 |
| What supports the business across domains? | 3 | One service needs explanation: use 4 |
| How is this exposed behavior supplied? | 4 | Internal steps obscure the overview: separate detail |
| Which applications exchange what? | 5 | Access coverage is the question: use 7 |
| What does information mean and how is it represented? | 6 | Detailed fields/keys are needed: link ERD/UML detail |
| Who reads or writes shared information? | 7 | Transformation order matters: combine with 6 |
| What are the parts and exposed boundaries? | 8 | Cross-boundary traffic dominates: use 5 |
| Where is capability coverage or investment missing? | 9 | Causal execution is needed: use 1 |
| Why is this change needed and what implements it? | 10 | Evidence is mostly tabular: use a trace matrix |
| Where does it run and what fails together? | 11 | Runtime chronology is needed: link operational detail |
| What changes, and which transition depends on which? | 12 | Scheduling detail dominates: link the delivery plan |

## 1. Process spine with data and component bands

**Use for:** an end-to-end behavior explanation with information and performers.

- **Axes and placement:** put the principal behavior across the top, left-to-right;
  place data near the steps that access it and performers in a separate band.
  Align support with the main step it explains; a shared performer may span steps.
- **Route:** keep the principal progression visually continuous. Route Assignment
  toward behavior and Access to its recorded endpoints; move data to an outer
  band if it blocks many assignments. Reserve an outer corridor for return paths.
- **Semantic trap:** in 3.2 distinguish Application Process from Business Process.
  For the business case, add useful service/behavior and business-object/data-object
  bridges only when their meaning is intended. Do not manufacture intermediates
  or assume a direct cross-domain pair is valid because the diagram looks natural.
- **Finish:** ensure the reader can follow one normal case and identify its data
  and performer without interpreting screen position as a new relationship.

## 2. Process, data, and component columns

**Use for:** a compact mapping whose requested column order is process → data → component.

- **Axes and placement:** put processes in the left column, data objects in the
  center, components on the right. Align rows by concern, not alleged chronology.
  A datum used in several rows belongs once or has explicit same-ID occurrences.
- **Route:** keep Access edges local. Route component-to-behavior Assignment across
  a reserved outer corridor so it does not run through the data column. Permit
  leftward arrows; independently route any real Triggering/Flow between processes.
- **Semantic trap:** the middle column is not a pipeline stage. Do not create
  Flow from process to data to component just to connect neighboring columns.
  State in the legend that x-position denotes category, not sequence.
- **Finish:** compare with pattern 1; retain the arrangement that best answers the
  question while preserving exactly the same asserted semantic relationships.

## 3. Layered business-to-technology support

**Use for:** a cross-domain dependency overview or impact-of-change discussion.

- **Axes and placement:** commonly place business above application above technology;
  align each relevant support chain vertically and place peer scenarios horizontally.
  Insert a service band when exposed behavior needs to be distinguished from its implementation.
- **Route:** keep support/realization links short; give cross-scenario links their
  own corridors. A left-to-right stack is also valid when that suits the page.
- **Semantic trap:** do not infer that each domain is an abstraction level, that
  every edge is upward, or that every element needs a neighbor in each band.
- **Evidence:** [Visual Paradigm's 3.0.1 layered example](https://s.visual-paradigm.com/support/documents/vpuserguide/4455/4456/86488_layeredviewp.html)
  explicitly treats the order and number of layers as non-prescriptive. Use the
  example's presentation idea, not its age-specific vocabulary as a current rule set.

## 4. Service realization slice

**Use for:** explaining one useful externally offered behavior and its implementation.

- **Axes and placement:** place the consumer and offered service at the top or left;
  place realizing behavior and assigned performers adjacent on the implementation side.
  Put only the information needed to explain the commitment beside that behavior.
- **Route:** distinguish the Serving trace from Realization and Assignment. Expose
  a meaningful interface near the provider boundary when the access point matters.
- **Semantic trap:** a caller initiating a request does not reverse Serving. Do
  not repeat the same business fact as service, function, component, and interface
  unless the distinctions help answer the question.
- **Finish:** retain a readable provider-to-consumer statement and a separate
  explanation of who performs the behavior; link request/response detail if needed.

## 5. Application cooperation and integration

**Use for:** API contracts, event exchange, provider boundaries, and integration changes.

- **Axes and placement:** arrange the principal exchange left-to-right; group
  components by a declared boundary. Place interfaces/services near those boundaries.
  Put a real broker where it participates; do not invent a bus to tidy the diagram.
- **Route:** label transfers with the actual payload or domain action. Separate
  request, response, notification, and error routes when they represent distinct facts.
- **Semantic trap:** Serving says functionality is supplied; Flow says transfer.
  A visual crossing is not a connection, and a shared corridor is not a Junction.
- **Finish:** expose source, destination, and exchanged meaning for the critical
  path. Move protocol sequences, retries, and timing guarantees to linked detail.

## 6. Information meaning and lineage

**Use for:** information interpretation, representations, transformation, or provenance.

- **Axes and placement:** for meaning, place business concepts above their data
  representations; for lineage, arrange transforming behavior left-to-right with
  consumed/produced objects nearby. Declare which axis the view uses.
- **Route:** distinguish realization of meaning from read/write access and actual
  transfer. Keep differing representations visible even when they share a name.
- **Semantic trap:** Access alone proves neither copying nor transformation nor
  storage ownership. A Data Object is not an executable transformation stage.
- **Finish:** connect the coarse view to evidence for transformations and revisions;
  use an information model or ledger where record-level provenance is required.

## 7. Access coverage and shared information

**Use for:** readers/writers, shared data, coverage gaps, or dense many-to-many mappings.

- **Axes and placement:** for a small slice, put data in a shared center and
  accessors around it; for density, use rows of accessors and columns of data.
  Label cells with read/write/read-write intent and retain relationship identifiers.
- **Route:** in a diagram, reserve distinct approaches to a busy object; in a
  matrix, explain blanks as absent assertions rather than proof of no real access.
- **Semantic trap:** Access does not establish ownership or authorization. Do not
  duplicate model objects to reduce the number of lines.
- **Evidence:** [Bizzdesign's Excel mapping example](https://help.bizzdesign.com/article/horizzon-help/structure-of-an-excel-connection/a/h2_950662872?cm=1&ds=1&gc=1)
  uses an application/data access matrix, providing a concrete non-diagram option.

## 8. Decomposition and compact boundaries

**Use for:** composition, responsibility, exposed interfaces, or a process landscape.

- **Axes and placement:** show a few useful levels, with children aligned inside
  their parent and headings clear of content. Place interfaces near the boundary.
- **Route:** hide only relations whose documented nesting convention expresses the
  same meaning; preserve them in the model. Keep cross-boundary paths identifiable.
- **Semantic trap:** a graphical group and a semantic whole are different. Confirm
  any automatic relationship creation before changing containment.
- **Evidence:** [Bright's expanded/compact interface examples](https://declanbright.com/archimate-diagram-layout-techniques/)
  show the space saving and ambiguity tradeoff. [Bizzdesign's process landscape](https://help.bizzdesign.com/article/horizzon-help/modeling-a-process-architecture-view?cm=1&ds=1&gc=1)
  distinguishes view arrangement from model-hierarchy-driven arrangement.

## 9. Capability and value-stage coverage

**Use for:** investment, ownership, maturity, rationalization, and uncovered abilities.

- **Axes and placement:** align capabilities by a declared decomposition or value
  stage; use a matrix for supporting applications/resources or coverage measures.
  Keep equivalent levels together and use consistent cell sizes unless size encodes data.
- **Route:** emphasize only the realization/support trace necessary to the decision.
  Show detailed dependencies in a separate focused view.
- **Semantic trap:** left-to-right value stages are not automatically Triggering
  relationships. A capability map is not an execution sequence or org chart.
- **Finish:** define the assessment scale and show unknown coverage explicitly;
  the existence of a supporting relationship does not prove adequate capability.

## 10. Motivation and realization trace

**Use for:** linking concerns, goals, requirements, alternatives, and architecture choices.

- **Axes and placement:** put the decision's reasons near its desired outcomes,
  then place the relevant requirements and realizing choices in a consistent direction.
  Keep competing options in separate comparable panels.
- **Route:** label specific influence or rationale where known; retain actual
  source/target direction rather than forcing a generic causal arrow chain.
- **Semantic trap:** influence is a modeled claim, not a measured causal effect.
  Spatial closeness does not establish satisfaction, approval, or traceability.
- **Finish:** pair the drawing with acceptance evidence and unresolved assumptions;
  prefer a requirements trace matrix when that is easier to audit.

## 11. Deployment and failure domains

**Use for:** runtime location, environments, availability boundaries, and operational change.

- **Axes and placement:** group by the boundary that matters: environment, region,
  site, zone, or runtime. Keep logical components distinguishable from deployment artifacts.
- **Route:** use explicit deployment/realization relationships supported by the
  edition and tool. Keep cross-boundary dependencies visible at the boundary.
- **Semantic trap:** containment does not prove hosting, isolation, redundancy,
  authorization, or working failover. Do not merge distinct instances just for symmetry.
- **Finish:** state planned versus observed placement and link operational evidence;
  inspect the failure path rather than treating redundant boxes as a resilience test.

## 12. States and migration

**Use for:** baseline/target comparison, transition plateaus, and change dependencies.

- **Axes and placement:** use comparable panels with stable positions for unchanged
  entities, or an explicitly labeled time/state axis. Identify the date and state of each panel.
- **Route:** separate architecture dependencies from work dependencies. Put shared
  anchors in consistent places and show actual transition order only when known.
- **Semantic trap:** moving right does not itself mean later, replaced, or improved.
  Do not combine old/new relations into an unlabeled apparently simultaneous state.
- **Finish:** mark added/changed/retired with text as well as color, record identity
  mappings, and link acceptance conditions. Apply edition-specific change concepts.
