# Maintain a model repository

## Contents

- Identity and views
- Lightweight information contract
- Architecture states and change
- Evidence and ownership
- Scalable navigation
- Maintenance and handoff

These are project conventions recommended by this skill. They are not an official
ArchiMate file format, a replacement metamodel, or mandatory TOGAF deliverables.
Use the selected tool's native model and the actual exchange schema for serialization.

## Identity and views

Keep one semantic identity for one modeled concept within an agreed scope. Give
each diagram occurrence its own view identity. The same application can appear
in a business-support view, a dependency view, and a deployment discussion without
becoming three unrelated applications. Renaming the concept should not change its
ID; moving a shape should not change the architecture.

Store relationships independently of their displayed connections. An edge can
appear in several views or remain hidden in all currently published diagrams.
Do not use the name alone as a key: different concepts can share a name, and one
concept can have labels in several languages.

On import, compare identity, namespace, source repository, and intended scope
before merging. Keep external reference-model IDs in provenance. A local
specialization or realization of a reference concept is not necessarily the
same identity as that reference concept.

## Lightweight information contract

Agree the smallest record set needed to maintain the decisions. The following
fields are local suggestions; names are not official XML attributes.

| Record | Suggested fields |
|---|---|
| Model brief | Purpose, boundary, audience, language, rule source, tool/schema, state/date, owner |
| Element | Stable ID, type, name, definition, lifecycle, scope, evidence, confidence, owner |
| Relationship | Stable ID, source ID, kind, target ID, attributes, assertion status, evidence |
| View | View ID, viewpoint, stakeholder concerns, state, membership/filter, layout, legend |
| Decision | Question, options, chosen option, rationale, consequences, approver, review trigger |
| External evidence | Source ID/URI, revision/date, access class, relevant location, freshness |
| Migration mapping | Old/new IDs and types, transformation, preservation/loss, review status |

Distinguish three meanings of “status”: the factual confidence of an assertion,
the approval state of a decision, and the lifecycle of the thing modeled.
“Approved” does not mean deployed; “observed” does not mean desirable.

Use explicit missing/unknown values. A missing relationship can mean unresearched,
out of scope, unsupported by the tool, or truly absent. Declare any closed-world
assumption before running completeness or impact queries that interpret absence
as false.

## Architecture states and change

Define baseline, target, and each transition by scope and effective period. Keep
design alternatives separate from accepted states. A target state is a set of
architecture assertions; a date label alone does not make it coherent.

Choose a state strategy appropriate to the repository:

| Strategy | Useful when | Main control |
|---|---|---|
| Branch/snapshot per state | Tool supports simple versioned baselines | Preserve lineage and compare semantics, not XML ordering |
| Shared identities with state membership | Cross-state analysis is frequent | Ensure relationships and properties are state-aware too |
| Separate models with explicit correspondence | Boundaries, ownership, or tool limitations demand it | Maintain an ID mapping and prevent accidental identity collisions |

None is automatically required by ArchiMate. Document the chosen convention.
Preserve stable IDs for unchanged concepts. When splitting or merging concepts,
record lineage instead of pretending every output is unchanged.

Diff IDs, types, endpoints, meaningful properties, and definitions separately
from layout/style. Summarize additions, retirements, replacements, changed
responsibility, and changed dependencies. A count comparison alone can miss a
reversed Serving relation or a lost requirement.

## Evidence and ownership

Record which claims come from code, configuration, inventory, interviews, policy,
or architectural proposal. Keep the date and relevant revision. Resolve conflicts
by source authority and task context; do not silently pick the newest statement.
A newer proposal does not overwrite an observed baseline until implemented.

Name who maintains an element's meaning and who approves changes when relevant.
Use a real agreed owner or mark unknown. Do not invent organizational ownership
from a folder name. Keep highly sensitive operational details out of broad views
while preserving references through the user's authorized access mechanisms.

When extracting from code, model discovered technical facts first. Business
capabilities, roles, goals, and constraints usually need further evidence.
Record code-to-model correspondences with revision and extraction method so that
a later implementation change can identify affected model assertions.

## Scalable navigation

Avoid rendering a large repository as one undifferentiated diagram. Start with
the selected concern and traverse a bounded subgraph with a declared relation
policy. Use indexes by stable ID, type, owner, lifecycle, domain, and evidence
source. Keep view definitions as filters/queries when the tool supports them;
record the revision when exporting a static picture.

Use different representations for different questions:

| Question | Useful representation |
|---|---|
| Which systems support each capability? | Capability-to-system matrix plus exceptions |
| What is affected by replacing this provider? | Bounded dependency trace with path evidence |
| Which decisions lack evidence? | Traceability table with unresolved entries |
| What changes in each transition? | State comparison and work-package/transition map |
| How does one service work? | Focused behavior/structure view |
| Who owns and maintains these concepts? | Catalogue filtered by owner and freshness |

Preserve semantic edge direction even when a traversal follows edges backward.
Separate expansion controls from meaning. Layout algorithms and clusters organize
presentation; they do not create valid Composition or Aggregation relations.

For very large inputs, inspect statistics and a relevant slice before loading all
documentation. Avoid speculative performance claims. Measure the chosen tool and
query on the actual repository before promising it handles a particular scale.

## Maintenance and handoff

After a material change, refresh affected views, evidence links, decisions, and
queries. Retire stale claims explicitly rather than deleting their history without
trace. Run structural, schema, language, and scenario checks at their actual
coverage levels. Include unresolved losses from import/export.

Deliver an editable model when requested, selected readable views, a short
purpose/version note, material decisions, and validation evidence. Keep detailed
API/schema/process implementation contracts linked to the architecture rather
than duplicating them manually. The handoff is successful when the next maintainer
can answer why an element exists, what it depends on, and how its claims are known.
