# Choose elements by meaning

## Contents

- Establish the modeling question
- Start a v4 model with common behavior
- Meaning guide for recurring concepts
- Resolve frequently confused choices
- Specialization and local extensions
- Naming and modeling evidence

## Establish the modeling question

Select an element for what it means in the model, not for the noun in a product
name. “Service” in a vendor catalogue can refer to an organization, software
product, API, hosted capability, or externally available behavior.

Read [language versions](language-versions.md) before choosing type names.
The compact meanings below are original selection mnemonics supported by the
individual [Archi 3.2 hints](sources.md#archi-language-hints); they are neither
verbatim definitions nor a complete v4 metamodel. The version reference owns
the verified changes. Record the governing edition in every reusable example.

## Start a v4 model with common behavior

When the user requests v4, describe the behavior before committing to a manual,
software, or technical execution allocation. Use the verified common vocabulary
for Process, Function, Service, Event, Role, and Collaboration. Choose retained
structure concepts for the actual people, applications, and technology, and
record context explicitly. Validate each proposed typed relation against a
v4 rule source before calling it conformant.

Use this decision sequence:

1. Identify the consumer and useful result. Name the Service if the relevant
   behavior is offered outside its provider's internal boundary.
2. Describe how the result is produced. Choose Process when sequencing toward a
   result matters, or Function when grouping related behavior matters.
3. Identify meaningful occurrences or state changes as Events where relevant.
4. Allocate responsibility through Role and actual performers. Add Collaboration
   when joint participation matters to the decision.
5. Identify information, resources, interfaces, deployment, and constraints only
   at the depth needed to answer the question.
6. Keep allocation alternatives explicit until selected. A human/software split
   can be a design choice rather than a premise baked into the first sketch.

This is a proposed design procedure, not a normative sequence. A machine being
assigned a modeled role does not settle legal accountability, approval policy,
or the human duty to oversee an outcome. Record those decisions separately.

For a 3.2 model, retain its layer-specific behavior and Business Role vocabulary.
Do not insert generic v4 type names into a legacy file and expect the importer
to infer a migration.

## Meaning guide for recurring concepts

### Motivation and strategy

| Question | Concept to consider | Meaning aid and modeling test |
|---|---|---|
| Whose concern matters? | Stakeholder | An interested party in the architectural outcome; state its concern |
| Why change? | Driver | A motivating condition; distinguish it from the proposed solution |
| What did analysis find? | Assessment | A judgment about the situation; retain evidence and uncertainty |
| What do we intend? | Goal | Desired direction/end state; avoid implementation detail too early |
| What result follows? | Outcome | A result or effect; distinguish observed from expected outcomes |
| What general rule guides us? | Principle | Guidance across applicable designs; state scope and rationale |
| What must this design satisfy? | Requirement | A specific need/property; preserve actor, condition, obligation, and evidence |
| What is worth achieving? | Value | Worth to a stated party; avoid assuming every party values the same thing |
| What does this signify here? | Meaning | Interpretation in context; useful for ambiguous business vocabulary |
| What ability do we need? | Capability | What the enterprise can do; separate it from the current executor |
| What assets support the ability? | Resource | An owned/controlled asset; distinguish it from behavior |
| How is stakeholder value created? | Value Stream | Value-producing progression; retain beneficiary and stages |
| Which strategic approach? | Course of Action | A chosen way to arrange capabilities/resources to pursue a goal |

A capability assessment can be a dated property/record linked to Capability.
Do not invent measured maturity or financial value from a color on a heatmap.
Different assessment dimensions need different scales and evidence.

### Behavior and structure

| Concept | Meaning aid | Distinguish from |
|---|---|---|
| Process | Behavior organized toward a result through progression | Function grouping; detailed executable workflow |
| Function | Behavior grouped by a meaningful criterion | Department or component performing it |
| Service | Behavior made available to a consumer | Interface through which it is reached |
| Event | A relevant occurrence/state change | Data object carrying a message about the occurrence |
| Role | Responsibility/part played in behavior | The concrete performer; exact edition scope |
| Collaboration | Participants performing collective behavior | Grouping for a shared label or presentation |
| Business Actor | Person/team/organization capable of behavior | Stakeholder interest or responsibility role |
| Application Component | A replaceable software unit at the selected architecture granularity | Its behavior, API, build artifact, or deployed instance |
| Interface | A point through which functionality is available | The service itself or an arbitrary connection line |
| Node | A computational or physical hosting/interaction resource | Purely logical application functionality |
| Device | Physical computing equipment | Virtual runtime or logical software component |
| System Software | An environment supporting software/data execution or use | Business-specific application functionality |
| Facility | A physical environment/structure | Its location label or equipment operating within it |
| Equipment | Physical machinery/tools that act on material | Digital application or passive material |
| Communication Network | Structures supporting transmission of data | A logical service dependency |
| Distribution Network | Physical transport of material/energy | Information flow or application integration |

The generic behavior rows refer to v4 terminology. For 3.2, select the appropriate
Business/Application/Technology type rather than dropping the qualifier. Interface
is a conceptual family here, not permission to invent a generic XML element type:
choose the actual edition's Business, Application, or Technology Interface.
Path changed in v4; consult the version reference before assigning its domain or
reusing a 3.2 structural relation.

### Information, change, and grouping

| Question | Concept | Distinction to preserve |
|---|---|---|
| What information means something to the business? | Business Object | Business concept versus its data encoding |
| What data is processed by software? | Data Object | Logical/structured information versus a running DBMS |
| What concrete software/data item is deployed or produced? | Artifact | Build/file/package versus the logical application/data |
| What tangible matter/energy is involved? | Material | Physical carrier versus its informational meaning |
| What undertaking changes the architecture? | Work Package | Work versus its result or stable state |
| What result does that undertaking produce? | Deliverable | Named outcome of work, with acceptance evidence |
| What state exists during a period? | Plateau | Architecture state versus project activity |
| What belongs together under one criterion? | Grouping | A collection versus collective execution |
| Where is it situated or performed? | Location | Place versus equipment/facility at that place |

Product is useful for an offered bundle. Check the selected edition's complete
definition and composition rules, especially where older examples use Contract.
Do not reproduce removed element types from a legacy reference in a v4 model.

## Resolve frequently confused choices

### Service versus interface versus component

Model “retrieve an approved report” as behavior offered to a consumer. Model the
report API as its access point if interface ownership/versioning is relevant.
Model the reporting application as the software unit. One component may offer
several services through several interfaces. An HTTP route does not automatically
deserve a separate architecture element; link the API contract for route details.

### Capability versus process versus organization

“Case resolution” as an enterprise ability can outlast the current support
department and workflow. Keep the ability separate from current implementation
when assessing investment or organizational change. For a local operational
question, a process plus its responsible structure may be enough; do not add a
capability solely to complete a diagram pattern.

### Business Object versus Data Object versus Artifact

A customer agreement's business meaning, a structured agreement record, and a
serialized document/package are related abstractions. Model the levels that
matter. Record explicit realization links only where the chosen metamodel allows
them and the semantics are intended. Do not call every document an Artifact or
every database a Data Object; a database discussion can concern information,
DBMS software, deployed files, or a hosting node.

### Logical component versus instance

An application component can appear in several deployment environments. Avoid
duplicating the logical identity merely because three replicas exist. Model
instances and placement using the tool/profile appropriate to the question, with
explicit correspondence to the logical component. A Docker image, running
container, platform, and software system are not interchangeable terms.

### Event versus message

“Report approved” is a meaningful occurrence. A notification document about it is
information. A queue carrying notifications is integration infrastructure.
Keep these distinct when diagnosing lost events, duplicate processing, or
ownership; the architecture view need not reproduce every protocol detail.

### Constraint in requirements versus Constraint as an old element type

Continue to model limitations and prohibitions in v4 requirements. The absence
of a dedicated type does not remove the engineering obligation. Preserve scope,
numeric bounds, exceptions, and the original strength of the requirement.

## Specialization and local extensions

Start with the standard vocabulary. Add a property when it supplies a classification
or attribute without changing concept meaning. Consider specialization only when
the additional distinction is repeatable, meaningful, and compatible with the
base concept. Document name, base type, definition, allowed properties, relation
constraints, notation, and export behavior. Validate against the selected edition.

Keep vendor-only relations and profiles visibly separate. For example, the ADOIT
portfolio pattern documents its Responsible and Informed relations as product
extensions; they are not portable core relation names. See [source notes](sources.md#vendor-patterns).

Do not make a stereotype into a new standard type or equate tool acceptance with
conformance. If a target tool drops the extension, report the lost meaning.

## Naming and modeling evidence

Use business vocabulary and a short definition for ambiguous names. Prefer
verb-object names for behavior and stable nouns for structure/information, but
treat this as a naming convention, not a grammar rule. Record owner, provenance,
effective date, and status where relevant. Distinguish observed baseline facts,
stakeholder assertions, hypotheses, proposed targets, and accepted decisions.
The source may justify a label without justifying a type: keep both decisions
reviewable.
