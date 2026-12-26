# Choose complementary methods and representations

## Contents

- Division of responsibilities
- Select a combination
- Keep mappings explicit
- Reuse external models

The division below combines the cited source scopes with original integration
recommendations. It does not claim automatic conversion or conformance between
standards. See [sources](sources.md#adjacent-standards-and-methods).

## Division of responsibilities

| Method or representation | Useful contribution | Connect it to ArchiMate through |
|---|---|---|
| TOGAF | Organize and govern architecture work; tailor the ADM to the decision | Stakeholder concerns, requirements, baseline/target evidence, roadmaps, decisions |
| ArchiMate | Typed architecture concepts and relationships across enterprise concerns | Shared identities and selected views |
| ISO/IEC/IEEE 42010 | Structure and evaluate architecture descriptions, viewpoints, and related concepts | Explicit audience/concern/viewpoint conventions; keep formal conformance separate |
| BPMN | Describe detailed process behavior and coordination | Correspondence between architectural behavior and process definitions |
| UML | Describe software/system structures and behavior at appropriate detail | Application components/interfaces, structural and behavioral specifications |
| C4 | Communicate software structure at context/container/component/code scales | Explicit mapping to application/technology concepts at chosen granularity |
| ER diagrams and data schemas | Specify data structures and implementation constraints | Business Object/Data Object/Artifact correspondences and schema version links |
| OpenAPI/AsyncAPI contracts | Specify concrete interfaces, messages, and operations | Interface/service IDs, protocol and contract references |
| ADRs/decision records | Preserve alternatives, rationale, and consequences | IDs of affected concepts, requirements, and views |
| Delivery plans and tests | Track implementation and verify outcomes | Work/results, acceptance evidence, requirement and model IDs |

The official TOGAF/ArchiMate overview distinguishes a method/governance framework
from a modeling language. Its older example vocabulary should not be copied into
v4 without checking the selected edition. ISO's public 42010:2022 scope concerns
architecture descriptions and does not prescribe a particular authoring tool or
method. C4's creator describes a hierarchy of software abstractions, independent
of notation and tooling. These scope distinctions justify combining artifacts
rather than expecting one diagram to perform every function.

## Select a combination

For a single component-level software question, begin with C4/UML and an ADR if
that directly answers it. Add ArchiMate when the decision crosses business
abilities, responsibilities, information, application dependencies, technology,
or change portfolios. Add a tailored TOGAF workflow when several stakeholders,
architecture states, investment options, and governance decisions must be managed.

For a process redesign, use ArchiMate to connect motivation, responsibility,
services, supporting applications, and transformation. Use BPMN or another
appropriate behavioral specification for operational exceptions, concurrency,
timing, and execution detail. Do not claim a lossless conversion from a sparse
architecture process box into an executable process.

For an integration design, decide whether the question is service provision,
consumer dependency, payload transfer, or protocol behavior. A service view,
dependency graph, explicit data-flow view, and sequence/API contract can all be
useful, but they make different assertions.

For capability investment, use capability/value-stream views and measured
assessment records to identify needs. Cost estimation, scheduling, and portfolio
optimization require additional data and analysis; ArchiMate connectivity alone
cannot select an economically optimal investment.

For risk/security work, connect assets, concerns, requirements, architecture
choices, and evidence. Use the relevant threat/risk method for adversarial or
quantitative analysis. A model can support assurance reasoning without being
evidence of compliance by itself.

## Keep mappings explicit

| Mapping record | Why it matters |
|---|---|
| Source and target IDs | Keep traceability independent of changing labels |
| Abstraction and scope | Avoid conflating a C4 container, a deployed container, and an application component |
| Mapping meaning | Same identity, realization, refinement, implementation, or loose correspondence |
| Direction and cardinality | One architecture process can correspond to several detailed behaviors |
| Versions and owner | Keep the link valid after one artifact changes |
| Lost or unrepresented information | Prevent a simplified view being mistaken for a complete contract |

Do not treat matching words as an isomorphism. BPMN participants and ArchiMate
actors, UML components and application components, or TOGAF building blocks and
ArchiMate elements need a scope-specific correspondence decision. Preserve the
question answered by each representation.

Mermaid is suitable for explanatory summaries when native rendering is unavailable.
Label it accordingly. A Mermaid arrow label can communicate a relationship's
intent without being standard ArchiMate notation or a semantically validated model.

## Reuse external models

Treat a reference model as a candidate vocabulary and structural starting point.
Compare its purpose, audience, assumptions, edition, scope, and license against
the current task. Preserve provenance and explicit correspondence; adapt only
the relevant slice. A complete national or industry model is not automatically
the right view for one project.

Open Group community models, patterns, ArchiSurance, and maintained sector models
such as GEMMA can provide useful examples. Distinguish an official teaching case,
a forum-reviewed pattern, a vendor convention, and an arbitrary repository.
Check each artifact's own edition; publication in 2026 does not make a model v4.
Use the tooling skill's source registry for accessible projects and formats.
