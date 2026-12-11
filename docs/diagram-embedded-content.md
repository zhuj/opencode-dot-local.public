# Embedded node content

Graph nodes can show a read-only preview of their authored Markdown, useful
subsystem fields, and related members inside their existing shape. This extends
the memory preview and the occurrence-level card/embed interaction to the
accepted Very high, High, and Medium priority node types. The original node color, shape,
icon or native notation marks remain visible; the title moves to the upper side
and the content uses the space below it.

## Use the preview

1. In a graph canvas, select or right-click one supported node and choose
   **View embedded content** from the **View** actions.
2. Move or resize the outer node as usual. A larger frame reveals more content.
   Memory and view-reference content uses a rounded inner panel matching the
   working-area background. The original node fill stays visible around it.
   Other subsystem details render directly on the node's fill.
3. Use **Edit source** to inspect or edit the complete source. Embedded text,
   links, and task boxes belong to the outer node and do not become independent
   editing or keyboard targets.
4. Choose **Show reference as card** to return that occurrence to its card
   presentation. Container frames retain their dimensions for visible children.

The display choice and dimensions belong to the occurrence in its saved view.
Other occurrences of the same source keep their own presentation. Toggling or
resizing does not copy the content into the view, change source fields, create
members, assign dates, or record a workflow decision. The node retains its
ordinary selection, movement, and connection behavior.

View references continue to show a separate referenced diagram through
**Embed read-only view** and retain their existing navigation behavior. They are
not included in the content-template counts below. See
[the modeling workspace](modeling-workspace.md) for view-reference navigation and
[Markdown object content](markdown-object-content.md) for source editing.

## Scope and implementation batches

The scope is the accepted candidates rated **above Low**: Very high, High, and Medium.
These are implementation batches, not numerical probability estimates. Counts
refer to supported source/type identities; profile aliases do not add types.

| Batch | Content families | Supported types |
| --- | --- | ---: |
| 1 — Core content | Native Markdown records and universal annotation/relationship objects | 29 native + 2 universal |
| 2 — Modeling detail | Class, data type, ER, use case, DFD, BPMN, sequence | 36 |
| 3 — Delivery and architecture | Planning, WBS, estimation, modeled SAFe, ArchiMate | 119 |
| Total | Content templates across the three batches | 186 |

The following tables list actual templates and selected fields. An empty field
does not produce a placeholder row. A declared schema default may appear in a
modeled preview; an authored `0` or `false` remains visible. A template can still
be empty when its source has no relevant content.

### Read authored, linked, and calculated sections

| Section origin | Meaning |
| --- | --- |
| Authored | Source Markdown and selected stored properties, including recorded states, decisions, measurements, and dates. |
| Linked | Values reached through canonical relationships or references, such as a property's type, class members, a called process, or work dependencies. Section headings carry a **Linked** label. |
| Calculated | A result from the existing subsystem calculation, such as a schedule rollup, estimate subtotal, readiness evaluation, or available queue count. Section headings carry a **Calculated** label. |

Selected narrative fields use the same sanitized Markdown renderer as object
details. Structured facts and table cells use literal text. Class defaults,
data-type patterns, sequence operand guards, and BPMN branch/activation conditions
therefore remain literal values in their modeling templates. Invalid or
unresolved references produce unavailable/ambiguous states rather than a guessed
target. A recorded test result or a relationship to evidence is not a new test
execution.

## Batch 1: native and universal content

### Native records — 29 types

Native templates read the owning source's description and Markdown body. They
also show available registered source relationships, file/symbol bindings,
evidence records, and recorded reviews. Description and body are not duplicated
when they contain the same text. These common sections are in addition to the
type-specific fields below.

| Subsystem | Native type | Useful fields and sections |
| --- | --- | --- |
| Memory | `memory` | Body; category, status, confidence, scope, labels, review-after date; assertions with subject, predicate, value, review state, and evidence. |
| Progress | `work_item` | Work kind, status, owner, next action, blockers, outcome; planned schedule links; intended start, deadline, actual start/completion; stages; acceptance and recorded verification; latest checkpoint; execution context; queue, requirements, intent, child work, and schedule constraints. |
| Tasks | `task_queue` | Status and body; available task counts by state, overdue count, active work, and ordered deadlines. Counts are calculated from available non-partial task records. |
| Structree | `project` | Body, saved view links, related goals, requirements, and features. |
| Structree | `project_goal` | Body and supporting requirement/feature records. |
| Structree | `prr` | Requirement status, acceptance date, scope narrative, agreement source, and body. |
| Structree | `feature` | Body, related scenarios, and related work items. |
| Structree | `scenario` | Body and linked acceptance criteria. |
| Structree | `scenario_acceptance_criteria` | Body and linked acceptance tests. |
| Structree | `adr` | Decision status, decision date, decision source, and body. |
| Structree | `contract`, `interface`, `entity` | Authored description/body, registered references, files/symbols, evidence, and reviews. |
| Structree | `experiment` | Setup, ordered protocol, acceptance criteria, body, and available runs ordered newest first with recorded date and verdict. |
| Structree | `experiment_run` | Recorded verdict/date, report, criterion results joined to the run's own procedure snapshot, run setup/protocol, and body. |
| Structree | `unit_test`, `scenario_test`, `acceptance_test` | Authored description/body, registered references, files/symbols, evidence, and reviews. |
| Native SAFe | `safe_objective` | Kind, commitment, planned/actual business value; recorded metric target/actual/baseline/unit/direction; assessor, observation time, assessment note, and body. |
| Native SAFe | `safe_observation` | Measured value, observation time, author, target value/unit/direction at observation time, note, and body. |
| Native SAFe | `safe_risk` | ROAM state, owner, decision, mitigation, and body. |
| Native SAFe | `safe_pi`, `safe_iteration` | Recorded interval start/finish and mode, body, and references. |
| Native SAFe | `safe_assignment` | Estimate value/unit; WSJF cohort, business value, time criticality, risk reduction/opportunity enablement, and job size; calculated WSJF when all inputs are finite and job size is positive. |
| Native SAFe | `safe_value_stream` | Value-stream kind, body, and references. |
| Native SAFe | `safe_capability`, `safe_team`, `safe_art`, `safe_portfolio` | Authored description/body, registered references, files/symbols, evidence, and reviews. |

Work-item workflow sections also expose the current discovery summary and
entries, latest publication and its plan tasks/required criteria, recorded change
proposals, and promotions. Their displayed findings, review outcomes, and
publication states remain the recorded workflow facts.

**Dates stay distinct.** A planning relationship's planned start/finish,
`task.scheduledAt` intended start, `task.deadline`, `task.startedAt`, and
`task.completedAt` have separate labels. A process-definition task in BPMN does
not acquire these delivery dates merely because it appears beside a work item.

**Verification is conservative.** The preview uses the existing verification
policy to compare observations with current work acceptance revisions. It does
not inspect evidence files or linked criterion bodies, so their freshness remains
unknown. Unknown freshness does not establish current passing support. Invalid
observations and partial sources are disclosed; recorded verification state,
checkpoints, evidence, and test-result text remain separately readable.

**Available records define coverage.** Queue counts, deadlines, child-work lists,
and other native joins cover records projected into the current model, including
records that have no occurrence in the displayed view. They are not a full-vault
inventory. Overdue calculations use the time of the preview read.

### Universal objects — 2 types

| Type | Content |
| --- | --- |
| `annotation` | Its authored `text` rendered as Markdown inside the original folded note. |
| `relation` | The referenced relationship's source, type, target, label, declared useful properties and selected narrative fields; assertion review state, origin, and reason. Missing backing relationships are disclosed. |

## Batch 2: modeling detail — 36 types

Member tables follow canonical relationships across the current model. A member
does not need to be drawn in the current view. Ordered members use their authored
ordinal with a stable identity tie-break; grouping or visual position does not
create ownership. Type slots and object-reference fields resolve through the
composed subsystem vocabulary.

Embedded container details use the space beneath visually overlapping members.
Members drawn elsewhere still appear in the canonical member list without
consuming space inside the container. Expanding a container reserves additional
room for its details while keeping child occurrences visible.

### Class, data type, and ER

| Subsystem | Type | Useful fields and sections |
| --- | --- | --- |
| Class | `classifier` | Kind, namespace, abstract flag, description; declared properties with visibility/type/multiplicity/flags/default; operation signatures and flags; base classifiers and realized interfaces. |
| Class | `operation` | Signature, visibility, static/abstract/query flags, description; ordered parameters and return with direction/type/multiplicity/nullability/default. |
| Class | `property` | Resolved type, visibility, multiplicity, nullable/read-only/static flags, literal default expression, and description. |
| Data type | `record` | Namespace, contract version, openness, description; ordered fields with wire name, resolved type, required, nullable, and read-only flags. |
| Data type | `enum` | Literal domain, description; ordered value names, literals, and literal kinds. |
| Data type | `union` | Union kind, discriminator, description; ordered variant names, tags, and resolved types. |
| Data type | `scalar` | Scalar kind, unit, format hint, minimum/maximum, length bounds, literal pattern, and description. |
| Data type | `collection` | Collection kind, item bounds, description; item type or separate map key/value types. |
| Data type | `alias` | Resolved target type, opaque flag, and description. |
| ER | `entity` | Namespace, model level, storage family, description; attributes, keys, and foreign keys with target, explicit mapping, and update/delete actions. |
| ER | `foreign-key` | Owner, referenced entity/key, ordered source-to-target attribute mappings, delete/update actions, and description. |
| ER | `key` | Key kind, ordered attributes, and description. |
| ER | `attribute` | Logical type, storage hint, nullability, literal default, calculated key participation, and description. |

Class previews list declared members; inherited classifiers are references rather
than duplicated inherited rows. Return values come from parameters whose
direction is `return`. ER foreign-key rows follow each mapping's actual target
key member, preserving composite-key correspondence instead of pairing columns
by position.

### Use case and data flow

| Subsystem | Type | Useful fields and sections |
| --- | --- | --- |
| Use case | `use-case` | Goal, level, precondition, success condition, description; actors by participation role; included behavior; extension direction, condition, and location. |
| Use case | `system-boundary` | Scope statement, resolved subject reference, contained use cases and goals, description. |
| Use case | `actor` | Role kind, description, participating use cases, and participation roles. |
| DFD | `process` | Reference, purpose, incoming/outgoing data exchanges with endpoint, data, format, and description. |
| DFD | `data-store` | Reference, contents, incoming/outgoing data exchanges. |
| DFD | `external-entity` | Reference, role, incoming/outgoing data exchanges. |

DFD direction describes data exchange. It does not imply execution order or
delivery scheduling.

### BPMN and sequence

| Subsystem | Type | Useful fields and sections |
| --- | --- | --- |
| BPMN | `process` | Purpose and members resolved from BPMN scope. |
| BPMN | `task` | Task kind, loop kind, resolved process/participant/lane, lane responsibility, data inputs/outputs. |
| BPMN | `call-activity` | Called process and its purpose, loop kind, scope, lane responsibility, data inputs/outputs. |
| BPMN | `sub-process` | Loop kind, canonical members, scope, lane responsibility, data inputs/outputs. |
| BPMN | `text-annotation` | Authored annotation text as Markdown inside the original bracket notation. |
| BPMN | `message` | Payload narrative and message flows using that message. |
| BPMN | `data-object` | State, collection flag, resolved scope, and activities reading/writing it. |
| BPMN | `data-store` | Reference and activities reading/writing it. |
| BPMN | `lane` | Responsibility, members, and resolved process/participant scope. |
| BPMN | `participant` | Referenced process, process purpose, and resolved members. |
| BPMN | `exclusive-gateway`, `inclusive-gateway`, `complex-gateway` | Outgoing target/condition/default branches and scope; complex-gateway activation condition where authored. |
| Sequence | `interaction` | Scenario scope, completeness, description; lifelines with role, represented object, and classifier. |
| Sequence | `fragment` | Operator, description, ordered operands and literal guards; loop bounds for `loop`; referenced interaction for `ref`. |
| Sequence | `lifeline` | Role, represented object, classifier, and description. |
| Sequence | `execution` | Linked operation, lifeline, start event, finish event, and description. |

BPMN membership uses the existing semantic scope resolver, including inherited
lane/participant/process scope. An ambiguous participant remains ambiguous.
Geometry does not assign members. Sequence execution boundaries are canonical
events, not clock times.

Low-priority member/notation types stay compact as standalone nodes: class
parameters, data fields/enum values/variants, ER key/FK members, BPMN events and
simple gateways, and sequence operands/events. Their useful details appear in
the supported parent previews above.

## Batch 3: delivery and architecture — 119 types

### Planning — 4 types

| Type | Authored fields | Linked or calculated sections |
| --- | --- | --- |
| `scope` | Horizon start/finish, status date, owner, description | Scheduled descendant start/finish, coverage, unscheduled count, task/milestone/syncpoint counts, child plan, diagnostics, date dependencies. |
| `phase` | Owner, description | Scheduled descendant bounds and coverage, child plan, diagnostics, date dependencies. |
| `milestone` | Date, state, owner, completion evidence, description | Predecessor/successor constraints and lag. |
| `syncpoint` | Date, policy, quorum, owner, description | Readiness state, required/threshold/accepted/rejected/unknown counts, input decisions/evidence, date dependencies. |

These previews reuse the planning subsystem's calculation. Unscheduled work is
shown as unscheduled and coverage is explicit. They do not infer missing dates
or change gate decisions.

### Work breakdown — 6 types

All six types also show canonical child scope, ordered by WBS code, with code,
element, owner, recorded status, and planned window.

| Type | Selected fields and narratives |
| --- | --- |
| `project` | WBS code, owner, objective, scope. |
| `phase` | WBS code, owner, planned window, scope. |
| `deliverable` | WBS code, owner, scope, completion criteria. |
| `control-account` | WBS code, owner, budget amount/currency, planned window, scope. |
| `work-package` | WBS code, status, owner, scope, completion criteria, planned window, effort hours, budget amount/currency. |
| `planning-package` | WBS code, owner, scope, planned window, budget amount/currency. |

### Estimation — 7 types

| Type | Useful fields and sections |
| --- | --- |
| `root`, `section`, `task`, `category`, `role` | Calculated coverage and state; complete total or known subtotal in story points; ordered child estimates; description, attached notes, and calculation diagnostics. |
| `estimate` | Authored optimistic/most-likely/pessimistic story points; weighted estimate when valid; coverage/state, description, notes, diagnostics. |
| `note` | Note kind and description. |

Calculations use the existing estimation tree and rollup functions. Missing or
invalid estimates remain unestimated/invalid. A partial known subtotal is labeled
as such and is not presented as a complete total; authored zero remains zero.

### Modeled SAFe — 80 types

These templates use only the selected fields declared by the resolved node
type. Narrative fields render as Markdown; identifiers, states, dates, numeric
inputs, and other facts stay literal. Every template also shows available
related objects with relationship, direction, object, and label. Native
`safe_*` records use the separate source-backed templates in batch 1.

| Node types | Selected fields and narratives |
| --- | --- |
| `feature`, `capability` | Status, work kind, benefit hypothesis, acceptance criteria, cost of delay, job duration. |
| `story` | Status, persona, need, benefit, acceptance criteria, points, work kind. |
| `epic` | Status, benefit hypothesis, MVP, leading indicators, forecast cost, work kind. |
| `specification` | Expected behavior, acceptance criteria, constraints, verification, version. |
| `nfr` | Attribute, threshold, verification. |
| `enabler` | Status, kind, scope, acceptance criteria. |
| `defect` | Severity, reproduction, status. |
| `testCase` | Scenario, expected, observed, version. |
| `definitionOfDone` | Completion criteria, scope, version. |
| `piObjective` | Goal, commitment, scope, planned/actual business value. |
| `portfolioOutcome`, `artOutcome`, `piOutcome`, `teamOutcome` | Intent, status, timeframe, category, ambition, confidence. |
| `keyResult` | Target, actual, baseline, unit. |
| `metric` | Actual, target, baseline, unit, source, cadence, kind. |
| `pi` | Start/end date, capacity. |
| `iteration` | Start/end date, capacity, kind. |
| `milestone` | Target date, status, exit criteria. |
| `release` | Release date, status, version, scope, audience. |
| `risk` | Disposition, impact, likelihood, response. |
| `aiRisk` | Impact, likelihood, response. |
| `aiEvaluation` | Result, criteria, threshold, method, dataset reference, evaluated version. |
| `humanReview` | Result, criteria, threshold, reviewer, date. |
| `aiDecision` | Decision, rationale, author, date. |
| `embeddedPolicy` | Rule, action, threshold, escalation, pillar. |
| `hypothesis` | Assumption, success criterion, status. |
| `experiment` | Method, timebox, finding, status. |
| `evidence` | Finding, source, observation date, version. |
| `insight` | Finding, recommendation. |
| `systemInterface` | Protocol, contract, version. |
| `solutionIntent` | Current/desired behavior, scope, version. |
| `complianceRequirement` | Obligation, authority, evidence needed, review date. |
| `context` | Domain facts, assumptions, environment, interfaces. |
| `intent` | Rationale, scope. |
| `leanBusinessCase` | Hypothesis, decision, estimated investment, leading indicators. |
| `minimumViableProduct` | Learning goal, success criterion, scope, status. |
| `roadmap` | Intent, horizon, review date, scope, approach. |
| `investmentStrategy` | Investment hypothesis, allocation, horizon, cost assumptions, review date. |
| `leanBudget` | Amount, currency, period, capacity allocation. |
| `budgetGuardrail` | Policy, review cadence. |
| `supplierDeliverable` | Expected date, status, acceptance criteria. |
| `supplierAgreement` | Scope, commercial terms, status, review cadence. |
| `integrationPlan` | Sequence, readiness criteria, status, owner. |
| `designAlternative` | Assumptions, tradeoffs, status. |
| `assessment` | Findings, scope, method, assessed-on date. |
| `improvementAction` | Problem, countermeasure, success criterion, status. |
| `customerFeedback` | Observation, action, channel, observation date. |
| `customerResearch` | Research question, method, observation date. |
| `customerJourney` | Goal, touchpoints, friction. |
| `aiWorkflow` | Purpose, oversight, owner, version. |
| `aiAgent` | Purpose, autonomy, oversight. |
| `aiModel` | Provider, family, version, approved flag, evaluated-on date. |
| `curatedData` | Provenance, classification, freshness, version. |
| `art` | Mission, cadence, capacity, operating model. |
| `agileTeam` | Mission, capacity, working method, operating model, topology, activities. |
| `solutionTrain` | Mission, cadence. |
| `portfolioBacklog`, `solutionTrainBacklog`, `artBacklog`, `teamBacklog` | Purpose, WIP limit. |
| `safeRole` | Kind, assignee, responsibilities. |
| `product` | Customer problem, value proposition. |
| `productVision` | Customer problem, desired future, horizon. |
| `productStrategy` | Market, differentiation, value proposition, horizon. |
| `developmentValueStream` | Trigger, value, lead time, pattern. |
| `operationalValueStream` | Trigger, customer result, lead time. |
| `safeEvent` | Date, summary, kind. |
| `piOutcomePlanning`, `senseAndRespond`, `customerDemo` | Date, summary. |
| `artPlanningBoard` | Focus, confidence. |
| `piOutcomePlanningBoard` | Focus, confidence, decisions. |
| `systemModel` | Viewpoint, model reference, version. |
| `solutionComponent` | Responsibility, maturity, version. |
| `sharedPlatform` | Service scope, owner. |
| `workAgreement` | Agreement, applies-to scope, review cadence. |
| `referenceArchitecture` | Domain, standards, version. |
| `changeInitiative` | Case for change, intended result, sponsor, status. |

### ArchiMate — 22 types

ArchiMate previews show **registered flex-card fields**, authored ports and tags,
and linked related objects. A flex card must have a matching model-scoped
definition, be allowed for the node type, and validate against that definition.
Only declared fields are displayed; an invalid, missing, or incompatible schema
produces a notice. There is no invented fixed set of ArchiMate business fields.

| Family | Supported node types |
| --- | --- |
| Motivation | `requirement`, `principle`, `assessment`, `goal`, `outcome` |
| Application and interfaces | `applicationComponent`, `service`, `applicationInterface`, `businessInterface`, `technologyInterface` |
| Information | `dataObject`, `businessObject`, `artifact` |
| Strategy | `capability`, `valueStream`, `courseOfAction` |
| Implementation and migration | `workPackage`, `deliverable`, `plateau` |
| Behavior | `process`, `function`, `event` |

Selected narrative fields within a valid card use Markdown. Scalar fields,
declared arrays, and supported nested objects use facts or bounded tables. Local
schema references and composed property declarations are resolved within the
registered schema; deeply nested or unsupported structured values remain
available in the source.

## Limits, refresh, and current surface

The rich node-content preview is implemented on the **interactive graph canvas**.
This does not add the same HTML content to SVG/Mermaid exports, nested view
snapshots, or specialized table/planning/estimation/sequence surfaces. Those
surfaces retain their own renderers. The existing embedded view-diagram feature
has its own preview and export contract.

Each section is bounded: up to 24 table/fact rows, 2,000 characters per structured
value, and 32,000 characters per Markdown section. The combined response has a
128 KiB budget and up to 40 content sections, with an additional notice when
shortened. Tables disclose omitted row counts; compact joined lists disclose
additional members. Resizing can reveal more of the delivered preview; **Edit
source** exposes content beyond its transport limits.

Source/model revisions invalidate content independently of geometry. Native
source identity and checksum are checked before body content is returned.
Changes to canonical members, relationships, and registered flex-card definitions
also invalidate joined previews. Moving or resizing an occurrence does not
recompute the semantic content version.

Repeated occurrences share reads within one canvas, with at most four requests
in flight. Reads are cancelled when their last occurrence disappears or the
canvas closes. Loading, empty, unavailable, partial, unresolved, and shortened
states are visible. Reopen an unavailable preview to retry after fixing or
refreshing its source.

## Developer boundaries

| Responsibility | Implementation |
| --- | --- |
| Eligibility, semantic type/source identity, batch catalog, content version | [embedded-content/catalog.ts](../src/diagrams/embedded-content/catalog.ts) |
| Native source fields and workflow summaries | [embedded-content/native.ts](../src/diagrams/embedded-content/native.ts) |
| Universal annotations and relationship objects | [embedded-content/universal.ts](../src/diagrams/embedded-content/universal.ts) |
| Modeling members, type resolution, BPMN scope | [embedded-content/modeling.ts](../src/diagrams/embedded-content/modeling.ts) |
| Planning, WBS, estimation, SAFe, registered ArchiMate detail | [embedded-content/delivery.ts](../src/diagrams/embedded-content/delivery.ts) |
| Structured content contract and bounds | [contracts.ts](../src/diagrams/embedded-content/contracts.ts), [helpers.ts](../src/diagrams/embedded-content/helpers.ts), [index.ts](../src/diagrams/embedded-content/index.ts) |
| Read-only HTTP endpoint and revision checks | [server/embedded-content-api.ts](../src/diagrams/server/embedded-content-api.ts) |
| Shared original appearance, header, content area, clipping | [embedded-node-appearance.ts](../src/diagrams/embedded-node-appearance.ts) |
| Canvas request lifecycle and safe section rendering | [client/embedded-memory.ts](../src/diagrams/client/embedded-memory.ts) |

The endpoint is
`GET /api/models/:modelId/embedded-content?entityId=:entityId&version=:contentVersion`.
Providers select read-only fields from the supplied model/source context and
return Markdown, facts, tables, or notices. Existing subsystem helpers remain
authoritative for planning, estimation, verification, reference resolution, and
BPMN scope. New templates should use qualified semantic identities, preserve
unknown values, disclose omissions, and avoid persisting derived preview data.

Focused coverage lives in the `embedded-native-content`,
`embedded-modeling-content`, `embedded-delivery-content`, and
`embedded-content-appearance` tests under `src/diagrams/__tests__`, alongside the
client/projection/API regressions. Provider tests cover canonical joins,
ordering, partial/unknown states, and source immutability; appearance tests cover
original notation, clipping, title/body separation, and invalid dimensions.
