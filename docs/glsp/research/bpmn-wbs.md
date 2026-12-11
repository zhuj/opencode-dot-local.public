# BPMN and Work Breakdown Structure

## Sources

| Source | Use in the editor |
| --- | --- |
| [OMG BPMN 2.0.2](https://www.omg.org/spec/BPMN/2.0.2/PDF) | §7.6 for connection rules, §§8.4.1 and 8.4.13 for associations and sequence flows, §§9.3–9.4 for pools and message flows, and §§10.3–10.8 for activities, data, events, gateways and lanes. |
| [PMI Practice Standard for Work Breakdown Structures](https://www.pmi.org/standards/work-breakdown-structures-third-edition) | WBS organizes the total project scope across different project life cycles. |
| [PMI guidance on WBS and the project lifecycle](https://www.pmi.org/learning/library/applying-work-breakdown-structure-project-lifecycle-6979) | Decomposition by deliverable or phase and the 100% rule for coverage at each level. |
| [NASA Work Breakdown Structure Handbook](https://ntrs.nasa.gov/citations/20250006071) and [NASA PP&C glossary](https://www.nasa.gov/ocfo/ppc-corner/ppc-glossary/) | Product-oriented scope, the WBS dictionary, responsible ownership and work package planning. |
| [U.S. Department of Defense earned value management definitions](https://www.acq.osd.mil/asda/dpc/api/ipm/evm-definitions.html) | Control accounts and the placement of work packages and planning packages within them. |

## BPMN process and collaboration

The `bpmn` pack includes processes, pools, lanes, five event positions, tasks, embedded sub-processes, call activities, five gateways, data objects and stores, messages, text annotations and groups. Task and event properties select the work or trigger type, such as a User Task, a Message Start Event, an interrupting Error Boundary Event or a Terminate End Event. The **Process flow**, **Collaboration**, and **Data and information** presets filter that vocabulary for different views of the same model.

| Relationship | Where it connects |
| --- | --- |
| Sequence Flow | Activities, gateways and events inside a process scope. Start and Boundary Events have no incoming sequence flow. End Events have no outgoing sequence flow. Sequence flow can cross lanes and form loops. |
| Message Flow | From a participant, sending event or activity to a participant, receiving event or activity in another pool. Gateways, lanes, data and artifacts are excluded. A Message or Multiple event kind is needed at an event endpoint. |
| Association | From a Text Annotation to the BPMN element it explains. The connector has no arrowhead. |
| Data Input Association | From a Data Object or Data Store to an activity or a throwing event carrying a payload. |
| Data Output Association | From an activity or a catching event that produces a payload to a Data Object or Data Store. |

To model a purchase order, create two Participant / Pool entities for the buyer and supplier, an order message, a Send Task in the buyer pool and a Message Start Event in the supplier pool. Use the participant entity IDs in the flow elements’ `participantId` fields, then connect the task to the receiving event with a Message Flow. Set the Message Flow’s `messageId` to the ID of the order message.

The editor checks references by entity ID. A Participant may identify a top-level Process using `processId`. A flow element may identify its immediate Process or Sub-Process, its Participant, and its Lane. A Boundary Event uses `activityId` to identify its attached activity and can inherit its scope. A Call Activity can identify a reusable Process with `calledProcessId`. If one Participant references a Process, the editor can infer the Participant for that Process’s elements. Unassigned elements can represent an implicit internal participant. Two unassigned endpoints cannot exchange a Message Flow with one another.

Start, End, and Boundary Events can be placed while a diagram is being drafted. An unattached Boundary Event receives a warning. Populated references must identify compatible BPMN entities. When removing a referenced entity, update or clear the associated fields in the same change, or before deletion.

The connector checks cover declared scope, endpoint direction, event and task kinds, Event-Based Gateway branches, and sequence flow conditions and defaults. Data Objects can be used in their own scope and nested scopes. Data Stores represent persistent storage. The BPMN notation is a modeling subset for process and collaboration diagrams. Conditions and payload descriptions are model data. Full execution, token analysis, BPMN XML interchange, and choreography are outside this implementation.

## Work Breakdown Structure

The `wbs` pack supports scope planning from a Project down through phases and deliverables to work packages. A Control Account can hold work packages and future planning packages where earned value concepts are useful. Every element can record its WBS code, scope, and accountable owner. Applicable elements can also record planned windows, completion criteria, effort or budget.

| Parent | Allowed children |
| --- | --- |
| Project | Phase, Deliverable, Control Account, Work Package |
| Phase | Phase, Deliverable, Control Account, Work Package |
| Deliverable | Deliverable, Control Account, Work Package |
| Control Account | Work Package, Planning Package |
| Work Package or Planning Package | Leaf |

Create each Decomposes relationship from parent to child. The editor checks the allowed pairs, rejects cycles and allows at most one parent per child. Multiple projects or draft subtrees can coexist. Work packages can attach directly to scope elements when control accounts are unnecessary. Enforce the 100% rule by reviewing the scope statements and confirming that the child elements collectively cover the parent’s work. The editor validates the hierarchy structure and field types. Scope coverage, code assignment, budget rollups and earned value baselines remain project management decisions.

**Scope breakdown** shows the entire WBS vocabulary. **Control accounts and packages** shows the account and package portion of the hierarchy. Use the shared **General** view to combine a WBS element with a BPMN process, an ArchiMate concept or any other system.
