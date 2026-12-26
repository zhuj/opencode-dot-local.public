# Project Requirements Records

A **Project Requirements Record (PRR)** records what a project is trying to
achieve, for whom, within which boundaries, and which requirements have been
agreed. Its canonical object type is `prr`; the built-in source directory is
`prrs` beneath the configured Structree source root.

An accepted PRR records agreement about requirements. It does not establish
implementation, passing verification, release, or achievement of a product
outcome. Those conclusions need their own work and evidence.

The design adapts Product Requirements Document practices to Structree's existing
Markdown object model. Research, alternatives, and implementation boundaries are
documented in the [PRR proposal](implementation/project-requirements-proposal.md).
The executable contract is the [PRR schema](../src/structree/schemas/prr.ts) and
[registry](../src/structree/registry.ts).

## Responsibility and scope

| Owner | Responsibility |
| --- | --- |
| `project` and `project_goal` | Project identity and its goals |
| `prr` | Problem, audience, intended outcomes, scope, requirements, and agreement provenance |
| `adr` | Architectural choice, alternatives, rationale, and consequences |
| `scenario` and `scenario_acceptance_criteria` | Concrete behavior and assessable acceptance conditions |
| `work_item` | Discovery, a selected plan, execution, blockers, and next actions |
| Verification observations and their artifacts | What was actually checked, for which criteria and revisions, with what result |
| `memory` | Reusable findings and lessons, with their applicability and uncertainty |

Keep the requirement in its canonical owner. A plan links it and explains the
work needed; an ADR explains a design choice; a memory may explain a lesson that
informed it. None of these needs another authoritative copy of the requirement.
An external requirements document can remain canonical when that is the project's
existing arrangement; creating a PRR is not a compulsory migration.

### Several records can belong to one project

Every PRR has one explicit `relations.project`. A project may have no PRRs, one
project-wide PRR, or several records for bounded capabilities or releases.
`requirements.scope` describes each record's boundary. Its value is not a unique
key, and Structree does not select one current baseline per project or scope.

Use `partOf` when one PRR belongs under another; use `dependsOn` for a real
requirements dependency. Use `supersedes` to identify records replaced by the
new record. A historical supersession link is not a dependency and does not
automatically update the previous record's status.

When records overlap, review their scope and provenance before choosing the
applicable requirements. Do not assume the newest timestamp identifies the
governing record. Project consistency, overlap, and agreement between related
requirements remain authoring and review responsibilities.

## Small structured header, readable requirements body

PRRs inherit the ordinary object fields: identity, name, title, description,
creation/update times, retirement, tags, and metadata. They also support the
common `fileBindings`, `evidences`, and `reviews` fields. The existing ADR-specific
`decision` profile remains specific to ADRs.

### PRR-specific fields

| Field | Contract |
| --- | --- |
| `requirements.scope` | Required nonblank text, at most 2,000 characters |
| `requirements.status` | Required: `proposed`, `accepted`, `rejected`, `superseded`, or `withdrawn` |
| `requirements.acceptedAt` | Optional RFC3339 timestamp with timezone; required when status is `accepted` |
| `requirements.source` | Optional `EvidenceSource`; required when status is `accepted` |
| `relations.project` | Required project ID |
| `relations.partOf` | Required field containing a parent PRR ID or `null` |
| `relations.dependsOn` | Required array of PRR IDs; may be empty |
| `relations.supersedes` | Optional array of prior PRR IDs |
| `relations.commitment.goals` | Optional commitment object containing an array of project-goal IDs |

An `EvidenceSource` has `root: "project"`, a portable project-relative `path`, and
an optional `locator`. The acceptance source should identify an actual saved
record of the user's or project's agreement and the scope that agreement covers.
A URL belongs in the narrative or cited document; it is not a project-relative
path. See the [shared field schemas](../src/object-fields/schemas.ts).

Shape validation does not open or authenticate acceptance evidence. It does not
verify that a referenced project or other relation target exists. Inspect the
actual source and use available relation diagnostics; do not treat schema
acceptance as proof of authority or referential integrity.

`objects_fields_get` and `objects_fields_update` retain their common-field/ADR-field
contracts. They do not become PRR lifecycle operations. Use the registered PRR
object operations or a scoped change with a complete valid target snapshot to
edit `requirements`.

### Narrative convention

The following sections are recommended authoring conventions, not additional
required schema fields:

| Section | What it should answer |
| --- | --- |
| Problem and evidence | What needs to improve, and what supports that claim? |
| Stakeholders and use | Who experiences the problem, and in which situations? |
| Outcomes and success measures | What observable change would count as success, and how will it be measured? |
| Scope | Which capabilities are included and deliberately excluded? |
| Requirements | What is required, why, from which source, and how can it be assessed? |
| Constraints and dependencies | Which bounds and external conditions shape the work? |
| Assumptions, risks, and questions | Which statements remain uncertain or undecided? |
| Related decisions and evidence | Where are the relevant ADRs, criteria, research, and acceptance records? |
| Change notes | What changed, why, and which baseline or related artifacts need review? |

Assign stable local IDs such as `REQ-001` to requirements in the body. Preserve
the IDs when reordering or refining the document. A reference should identify
both the PRR and the local requirement, such as `offline-notes / REQ-001`.
Structree does not parse these IDs into independently addressable entities,
enforce their uniqueness, or compute requirement-level semantic revisions.
Typed relations currently identify the whole PRR.

Write assessable obligations without silently strengthening user wording.
Priority and normative force are separate: a release priority is not a substitute
for `MUST`, `SHOULD`, their conditions, or their exceptions. Apply
`rfc2119-wording` when relevant. Unknown targets or measurements belong under open
questions until resolved; do not invent data to fill a template.

### Illustrative source

This specimen is a proposed record, not an actual project requirement or evidence
of acceptance. Its project and linked criterion IDs must be replaced with real
ones before use. The dates are illustrative bookkeeping values.

```markdown
---
id: offline-notes
name: offline-notes
title: Offline field notes
description: Requirements for creating and reopening field notes without a network.
createdAt: "2026-11-09T09:00:00.000Z"
updatedAt: "2026-11-09T09:00:00.000Z"
retiredAt: null
tags: {}
metadata: {}
requirements:
  scope: Create and reopen plain-text notes on the same device while offline.
  status: proposed
relations:
  project: field-notes
  partOf: null
  dependsOn: []
---

## Problem and evidence

Field workers need to capture notes in places with unreliable connectivity.
This is a candidate problem statement; user research is still required.

## Stakeholders and use

Field workers creating text notes on one device during a site visit.

## Outcomes and proposed success measures

| Outcome | Candidate measure | Evidence needed |
| --- | --- | --- |
| Preserve locally saved notes | Every saved note reopens unchanged in the agreed offline restart scenarios | Executed scenario results; the scenario set remains to be agreed |

## Scope

Included: create and reopen plain-text notes on the same device.
Excluded: cross-device synchronization, attachments, and concurrent editing.

## Requirements

| ID | Proposed obligation | Source and assessment |
| --- | --- | --- |
| REQ-001 | A user can save a plain-text note without network connectivity. | Agent proposal; refine into a concrete scenario with the project owner. |
| REQ-002 | A locally saved note remains available after restarting the application. | Agent proposal; criterion candidate: `reopen-offline-note`. |

## Constraints, assumptions, and questions

- Assumption: the device has available local storage.
- Question: how should the application report a local write failure?
- Question: which operating systems and restart conditions are in scope?

## Related decisions and evidence

No architecture decision or acceptance has been recorded for this specimen.

## Change notes

Initial proposal. Acceptance and implementation remain separate future outcomes.
```

Keep lengthy interviews and discarded options in their owning work item. Promote
the distilled requirement and useful provenance, rather than copying a transcript
into the PRR.

## Agreement lifecycle and change discipline

| State | Intended meaning |
| --- | --- |
| `proposed` | Candidate requirements, including incomplete drafts under discussion |
| `accepted` | Agreement about this record's stated requirements and scope, with an actual time and source |
| `rejected` | A proposal that was not adopted |
| `superseded` | A record replaced by identified successor requirements |
| `withdrawn` | Requirements removed from current use without necessarily having a replacement |

There is no separate `draft` state. Use `proposed` while discovery is incomplete.
The schema requires an acceptance timestamp and source for `accepted`; it does
not implement a transition state machine, an authorization service, or immutable
accepted revisions. Preserve historical acceptance provenance when superseding
or withdrawing a previously accepted record.

Use the existing user and host authorization. Recording agreement does not
require a new approval round when that agreement has already been supplied.
Conversely, a request to explore an idea does not authorize an agent to describe
its own preferred requirements as accepted. Capture the actual agreement and
its bounds.

### Revising accepted requirements

For a substantive change, capture the current source and checksum, the proposed
text, the reason, and affected links. Use the existing `change_preview`,
`change_propose`, and `change_apply` workflow to make the intended revision
reviewable and apply it within existing authorization. A new PRR with
`relations.supersedes` is useful when preserving the former record as a distinct
baseline matters. Update the old record's status explicitly if it is superseded.

These are deliberate authoring choices. Generic PRR updates can still replace an
accepted record; the runtime does not enforce universal immutability or require
every update to use a proposal. Full-object updates replace supplied contents.
Preserve identity, history, unrelated fields, evidence, and creation time.

The returned checksum identifies an observed source revision. It is not a
semantic requirement version or an archived copy of the previous content.
Record exact PRR IDs and checksums in plan baselines and relevant work references
when revision sensitivity matters. Retain history in the project's chosen
version-control or record-preservation process.

Inspect `structree_capabilities` for the effective write and checksum policy.
Mutable workflow profiles enforce guards; compatibility/custom hosts can differ.
A checksum argument alone is not proof of enforcement. Multi-object changes are
not one transaction: inspect receipts and reconcile partial success. See
[workflow profiles](workflow-profiles.md) and
[scoped changes](discovery-planning-changes.md#scoped-changes-and-freshness-review).

## Traceability and evidence

The built-in relation declarations add these links:

| Source field | Target | Graph kind |
| --- | --- | --- |
| `prr.relations.project` | `project` | `owns` |
| `prr.relations.partOf` | `prr` | `contains` |
| `prr.relations.dependsOn` | `prr` | `depends` |
| `prr.relations.supersedes` | `prr` | `relates` |
| `prr.relations.commitment.goals` | `project_goal` | `justifies` |
| `feature`, `scenario`, or `adr`: `relations.commitment.requirements` | `prr` | `justifies` |
| `scenario_acceptance_criteria.relations.requirements` | `prr` | `justifies` |

An edge is a declaration, not proof that the target is satisfied. The field
directions above follow the registry; inspect incoming edges when asking which
features, scenarios, decisions, or criteria refer to a PRR.

Work items may target `prr` through any existing intent role: `implements`,
`investigates`, `verifies`, or `constrains`. For example:

```json
{
  "id": "implements-offline-notes",
  "role": "implements",
  "target": { "type": "prr", "id": "offline-notes" }
}
```

The optional `expectedChecksum` pins the observed target revision; supply the
actual value returned by a read. The work body can identify which local `REQ-*`
items it covers. Use `progress_intent_refs` for guarded reference replacement,
`progress_traceability` to inspect references, and `intent_work_items` for a
bounded reverse lookup. Their coverage limitations still apply.

Verification observations retain their existing supported criterion types:
`work_acceptance` and `scenario_acceptance_criteria`. Adding `prr` as an intent
target does not add PRR-wide verification criteria or a completion roll-up.
Refine requirements into assessable canonical criteria or stable work acceptance
items, then record the actual observations. A `verifies` intent link, common
`evidences` entry, or green work status does not establish that the whole PRR is
satisfied. See [revision-scoped verification](traceability-verification.md).

Changing a PRR does not automatically parse its prose, revise downstream
criteria, invalidate every old result, or decide which evidence is still useful.
Use scoped impact and change-review tools to surface candidates, then reassess
the affected criteria and inputs. Their own revision checks continue to apply.

## Scenario: brainstorming through delivery and memory

### 1. Resume discovery with the existing scope

Find the current work owner, inspect its discovery entries and relevant PRRs,
and recall applicable memory. Use `discovery_resume` before continuing an
interrupted interview. A bounded `context_bundle` can include explicitly linked
PRR context; inspect omissions and read the complete PRR before deciding what
was accepted. Neither a search result nor a partial context bundle establishes
the complete requirements set.

Suppose the user says field workers must save notes while offline. Preserve that
as a sourced user requirement. Keep the agent's proposed storage technology as
an option, and the unknown restart behavior as a question. These are different
kinds of information even when captured in the same conversation.

### 2. Distill a proposed PRR

Group coherent answers into the PRR body and assign stable local requirement
IDs. Keep unresolved questions visible. Create through generic PRR CRUD, or use
`promotion_preview`, `promotion_propose`, and `promotion_apply` with explicit
discovery revision IDs and a complete target snapshot.

Discovery promotion may create a `proposed` PRR or refine an existing proposed
one. It cannot create acceptance, change acceptance attribution, or rewrite an
accepted, rejected, superseded, or withdrawn PRR. It preserves the selected
discovery provenance and the existing target history. Use a scoped change for
baseline or lifecycle changes. See [discovery and promotion](discovery-planning-changes.md).

### 3. Record actual agreement and publish one plan

Once the requirements are agreed within the existing authorization, record the
acceptance source and time. Link scenarios and criteria to the PRR; create an
ADR only for a decision that merits one. Use the selected planning skill for one
decomposition. `writing-plans` renders that decomposition rather than creating
a second owner for it.

The plan's textual `baseline` should identify the applicable PRR, checksum, local
requirement IDs, and relevant decisions. Tasks can include `intentRefs` to the
PRR and criteria. `plan_preview` and `plan_publish` preserve the accepted task
contract; they do not accept the PRR, execute tests, or prove every body
requirement is covered. Use actual canonical criteria in `requiredCriteria`.

### 4. Track execution independently

Checkpoint each work item's actual state, blockers, next action, and scoped
verification. Use `progress_projection` when a dated checklist view is useful.
Apply `checklist-conventions`; the singular `checklist-convention` is its alias.

An illustrative view of completed implementation awaiting verification is:

```markdown
- [r] Reopen offline notes — Implementation complete; scenario verification pending.

<!-- Status legend: [r] Needs review or verification -->
```

Use `[x]` only when that item's work and applicable verification/review are
complete. Accepted requirements, completed tasks, passing criteria, and measured
user outcomes remain separate statements. Child tasks do not close an independent
parent acceptance gate.

### 5. Propose a scope change and preserve useful learning

If testing exposes a requirement gap, record the observation and propose the
specific PRR/criterion changes. Inspect bounded impact on related ADRs, tasks,
and evidence. Preserve successful receipts if a multi-object apply is partial;
do not retry it as a different operation with duplicate records.

Store a reusable lesson in `memory` with scope, provenance, and uncertainty.
Keep the current obligation in the PRR. Saving a memory does not activate it,
and completing the work does not automatically promote its task log into memory.
Leave the work owner with the actual outcome and next action for a later session.

## Operational limits

Use only operations advertised by the connected host. The extension provides
generic PRR CRUD/list/search and integration with existing relation, intent,
context, plan, change, and promotion workflows. It does not add a dedicated PRR
acceptance API, a requirements completeness score, automatic stakeholder
approval, immutable baselines, scope uniqueness, or item-level requirement
parsing. A host can omit relation capabilities or disallow writes.

Existing records remain valid without the optional PRR links. The expanded
registry changes the schema fingerprint; regenerate derived materialized
snapshots through the usual materialization workflow when upgrading. Rebuild
the server bundle and reconnect the client to load the new tools and schemas.

Schema validity, recorded links, agreement, verification, and project success
answer different questions. State which one the available evidence supports.

The repository's code and documentation use the [MIT license](../LICENSE).
External research sources are linked and paraphrased; they retain their own
terms and are not relicensed by this document.
