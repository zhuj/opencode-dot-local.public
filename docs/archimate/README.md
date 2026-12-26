# Dot-local: subsystems, processes and data

[Overview](dl-architecture.svg) · [Object and process index](inventory.md) · [Model document](model.json)

Start with the component and its role, then follow the process to the data it uses or the service it provides. Assignment shows responsibility, not execution order or user permissions. A read arrow points toward the reader.

![Six core subsystems and two supporting components](dl-architecture.svg)

## Explore the hierarchy

| Main view | Subviews |
| --- | --- |
| [01 Structree: goals and requirements](dl-intent.svg) | [Design decisions and contracts](dl-design.svg) · [Test specifications](dl-tests.svg) |
| [02 Progress: work and queues](dl-work.svg) | [Planning and gates](dl-planning.svg) · [Progress files](dl-pg.svg) · [Queued task lifecycle](dl-tasks.svg) · [Work-item services](dl-wi-items.svg) · [Work-item map](#work-item-map) |
| [03 Workflows: claims, plans and evidence](dl-flow.svg) | [Discovery, promotion and change control](dl-discovery.svg) |
| [04 SAFe: scope and teams](dl-safe.svg) | [PI assignments, objectives and observations](dl-pi.svg) |
| [05 Memory and session handoff](dl-memory.svg) | [Memory file lifecycle](dl-pm.svg) |
| [06 Knowledge Graph and semantic statements](dl-kg.svg) | Source annotations and statement projection |
| [07 Object storage and search](dl-store.svg) | [Schema publication and extension checks](dl-catalog.svg) |
| [08 Diagram changes and exports](dl-model.svg) | [Architecture and process notation](dl-notation.svg) · [Software and data notation](dl-software.svg) · [Delivery and scheduling notation](dl-delivery.svg) · [Estimation](dl-est-authoring.svg) |

## Work-item map

Start with [02.5 Work item](dl-wi-center.svg). The center is the same `work_item` in every view. Dashed lines show processes reading or changing data. A filled diamond marks the record that contains a field. A solid arrow points from the record holding a reference to its target.

[![Work item surrounded by processes, a SAFe assignment and embedded data](dl-wi-center.svg)](dl-wi-center.svg)

| Question | Subview |
| --- | --- |
| Which processes use the whole record? | [02.5.1 Writers and readers](dl-wi-access.svg): eight processes can write on the left, nine only read on the right. |
| What is stored on a work item? | [02.5.2 Record structure](dl-wi-structure.svg) and the [field guide](inventory.md#work-item-fields) distinguish execution state, criteria, verification and optional extensions. |
| What changes the embedded data? | [02.5.3 Records and writers](dl-wi-history.svg) connects each history or contract to a process that writes it. |
| How does work point to other records? | [02.5.4 Parent, prerequisites and task links](dl-wi-links.svg) separates `relations` on the left from the optional `task` contract on the right. |
| What points back to this work item? | [02.5.5 Incoming references](dl-wi-inbound.svg) shows SAFe references, planning dependencies, readiness inputs and estimate links. |
| Which intent links are allowed? | [02.5.6 Roles by target](dl-wi-trace.svg) lists alternative `intentRefs` roles. The model graph row covers non-view nodes and edges. Saved views have their own rule. |

For example, if B depends on A, **B stores A’s ID** in `relations.dependencies[]`. A parent is not automatically a prerequisite. Repeated Work item boxes in 02.5.4 show different uses of the same record type, not a dependency on itself. These diagrams show supported links, not live assignments.

## Work items and estimates

| Parent view | Details |
| --- | --- |
| [02.3 Queued tasks](dl-tasks.svg) | [Task services and outcomes](dl-wi-queue.svg) |
| [02.4 Work items](dl-wi-items.svg) | [Readiness and claims](dl-wi-leases.svg) · [Acceptance and evidence](dl-wi-verification.svg) · [Embedded data and readers](dl-wi-record.svg) |
| [08.4 Estimation](dl-est-authoring.svg) | [Inputs and cross-links](dl-est-inputs.svg) · [Calculation, validation and export](dl-est-analysis.svg) · [Work-item scope and allocation](dl-est-allocation.svg) |

In the service views, the upper branch from a process shows the service it realizes. The lower branch shows data access. An event describes a successful change, not a published message. A link labeled `returns` produces response data without saving another record. See the [service and event index](inventory.md#services-and-events) for entry points.

**Sizing is not task execution.** An estimation task groups sizing work. An optional `integration:estimates` link identifies what it sizes. Only an explicit `integration:allocated-to` share assigns a fraction of a contribution to a target. For example, an 8-point estimate with a 25% share shows 2 allocated points. The estimate still contributes 8 points once to its tree, and the target work item retains its status.

## Three useful traces

- **Where is a task saved?** Progress creates a `work_item` with a `task` contract referencing a `task_queue`. Completion checks required stages, child work, prerequisites and recorded evidence. A PG file is a separate record.
- **Does a linked test prove delivery?** Structree traces test definitions to entities, interfaces and acceptance criteria. Workflows assesses recorded evidence separately. Neither process executes the test.
- **What records an outcome?** A SAFe observation captures a dated measurement and the objective's target at the reviewed revision. It does not replace that objective or create a duplicate work item.

## Snapshot scope

The original map reflects `19597d05`. The work-item and estimation details reflect `a484d413`. Both describe the implementation, not runtime telemetry. The [subsystem registry](../../src/subsystems/index.ts) identifies the six core subsystems. The [application host](../../src/mcp.ts) also registers adapters, file backends and supporting services.

`model.json` is a scoped dot-local [model document](../../src/diagrams/domain.ts) with the `dl-architecture` view and its descendants, their geometry, and the entities and relationships they reference. Child views use `parentViewId`. The model uses the mounted `archimate4@4.0.0` application preset. Counts in the notation views describe schema types, not record instances.

The model and inventory cover 37 views at revision 58. The 21 original SVGs retain their revision 52 export metadata, the nine service and estimation SVGs retain revision 56, and the seven work-item map SVGs use revision 58. Each checksum covers the source workspace at export time, not this extract.
