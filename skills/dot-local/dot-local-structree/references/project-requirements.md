# Project Requirements Records

Use the native `prr` only where Structree owns requirements. Follow the
[capture workflow](../SKILL.md#capture-as-work-happens) for authorization,
comparison and publication. Do not put native schemas into PG/PM files.

## Contents

- [Recover and select scope](#recover-and-select-scope)
- [Capture a record](#capture-a-record)
- [Maintain acceptance and history](#maintain-acceptance-and-history)
- [Brainstorm, plan and track](#brainstorm-plan-and-track)
- [Assess a change](#assess-a-change)
- [Keep claims within the model](#keep-claims-within-the-model)

Use a project-owned `prr` for the problem, intended users and outcomes,
requirements, constraints, assumptions and scope. Keep architecture choices in
ADRs, executable behavior in scenarios/criteria, execution in work items and
reusable learning in memory. Preserve an existing canonical specification unless
the user has selected a cutover; link it instead of creating competing owners.

## Recover and select scope

Inspect `dot_local_capabilities` and `objects_definitions({ type: "prr" })` when
the host is unfamiliar. Older hosts may not support PRRs. Use their existing
specification owner and report the missing capability; do not invent tools.

Read known records with `prr_get`. Discover unknown records through a narrow
`objects_search` with `types: ["prr"]`, then inspect source records. For complete
enumeration, paginate `prr_list` and check each `relations.project`, scope,
status, retirement and supersession links. Search limits do not prove absence.
Do not assume a project filter exists on list; inspect its actual schema.

A project may have several PRRs for distinct capabilities or releases. Select
the scope relevant to the work; never choose the newest record as the project's
whole truth. Report overlapping or contradictory accepted scopes and resolve
the material ambiguity. `partOf` and `supersedes` provide authored links, not
automatic scope precedence or uniqueness.

## Capture a record

Combine the [shared fields](fields.md) and explicit body with the following
object fragment. Use the selected guarded route, not an unguarded shortcut:

```json
{
  "requirements": {
    "scope": "Offline draft editing for signed-in users",
    "status": "proposed"
  },
  "relations": {
    "project": "project-example",
    "partOf": null,
    "dependsOn": [],
    "commitment": { "goals": [] }
  }
}
```

This is a fragment, not a complete create request. Discover the actual project
and other target IDs first. Scope is nonblank text of at most 2,000 characters.
The source directory is `prrs` under the configured object root.

Keep the narrative proportional to the work. Use this body structure where useful:

```markdown
## Problem and intended users

Observed need, stakeholders and sources; distinguish observations from hypotheses.

## Outcomes and success measures

Goal, measure, target, measurement method and time horizon when known.
Leave undecided targets as questions rather than inventing numbers.

## Scope and exclusions

Included behavior, excluded work and relevant constraints.

## Requirements

| ID | Requirement | Rationale / source | Criterion / scenario |
| --- | --- | --- | --- |
| REQ-001 | Exact obligation with its qualifiers | Actual source | Known type/id |

## Assumptions, risks and open questions

Stable local IDs, uncertainty, consequences and next resolution step.

## Acceptance and change history

Actual acceptance scope/source/time; what changed and why; predecessor/replacement links.
```

Keep local `REQ-001` identities stable through reordering. They are narrative
anchors, not independently validated objects or supported typed target IDs.
Preserve MUST/SHOULD/MAY strength separately from delivery priority. Link detailed
criteria and designs instead of duplicating their canonical text. Use common
`evidences` for actual project-relative citations, and body links for web research.

## Maintain acceptance and history

Use `proposed` while exploring or drafting. The other values are `accepted`,
`rejected`, `superseded`, `withdrawn`. These describe requirements agreement.
An accepted PRR requires both an actual `acceptedAt` timestamp and `source` with
`{ root: "project", path, locator? }`. Do not substitute creation time, invent
an approval or cite a nonexistent transcript. When authorized, preserve the
user's actual acceptance in the existing project/work record and cite its real
path. A citation's shape is validated; CRUD does not authenticate its contents.

Reuse existing authorization for the identified scope. Saving a proposed record
does not create approval. If acceptance evidence is unavailable, retain the
proposal and continue work that is already authorized; do not fabricate provenance.

Read the current object/body/checksum before an update. Where advertised,
`prr_update` replaces the full header and body; preserve unrelated fields, original
creation time, citations and history. Use `objects_write` for an advertised
durable guarded replacement. Inspect effective checksum enforcement on generic
CRUD hosts. `objects_fields_update` changes common evidence/review/binding fields;
it does not edit the PRR's `requirements` block.

Preserve the accepted source revision in Git or an explicit source artifact
before a substantive replacement. Keep material changes reviewable through the
existing change proposal workflow. For replaced scope, create a new record with
`relations.supersedes: ["previous-prr-id"]` and explicitly update the predecessor
when authorized. Preserve its acceptance provenance and explain the replacement.
One supersedes edge does not change the old record's status or other links.

## Brainstorm, plan and track

**Brainstorming:** recover relevant PRRs before asking questions. Keep provisional
answers and alternatives in the discovery work owner. Use `discovery_capture`
and `discovery_resume` where advertised. A distilled discovery result can become
a proposed PRR through `promotion_preview`, `promotion_propose`, then authorized
`promotion_apply`. Promotion cannot approve a PRR or rewrite an accepted baseline.

**Planning:** read the accepted record and exact checksum; preserve relevant
local requirement IDs in task bodies. Attach a typed work reference to the PRR
with that checksum. Link the canonical criterion separately where verification
needs criterion-level scope. A `verifies` role describes intended work; it is
not an executed result. Use the existing decomposition and `plan_preview` /
`plan_publish`; do not create another requirements checklist in a second owner.

**Traceability:** optional downstream relations point to the PRR:
`feature`, `scenario` and `adr` use `relations.commitment.requirements`;
`scenario_acceptance_criteria` uses `relations.requirements`. Work uses
`intentRefs.target: { type: "prr", id }`. These links are record-level. Read
actual requirement-to-criterion mappings before claiming complete coverage.
Use `objects_trace({ type: "prr", id, mode: "both" })` when advertised to inspect
its goal/purpose paths and downstream scenario/test links. Read
[semantic traceability](traceability.md) for bounds and the distinction between
linked definitions, supporting test associations, and executed verification.

**Progress and handoff:** report agreement, execution and verification separately.
Use `progress_traceability`, `intent_work_items` and a bounded `context_bundle`
with explicit PRR references. Follow omission diagnostics for required content.
For Markdown status lists use `checklist-conventions` when available. An accepted
requirement cannot justify `[x]` on its implementation task. Preserve a concrete
next action and exact baseline.

**Memory:** save reusable findings about the problem or implementation in memory
with their scope/provenance. Keep the current obligation in the PRR. Memory's
relations target memories; do not put PRR IDs in a memory relation array.

## Assess a change

Read the PRR and changed obligations. For native graph impact use
`objects_relations({ type: "prr", id, mode: "impact" })` without `direction`.
For exact proposed replacements with a work owner, use the advertised
`change_preview({ ownerId, id, rationale, changes })` for bounded declared impact.
Inspect affected scenarios, criteria, ADRs, work and evidence review candidates.
Preserve bounded-scan and missing-link diagnostics. Use `change_propose` and
authorized `change_apply` to save exact replacements with durable receipts.

Reconcile the affected decomposition and criteria explicitly. A PRR edit makes
pinned PRR references differ; it does not itself prove that every historical
check is invalid. `progress_verification` compares declared criterion/input
revisions and artifacts, not the meaning of prose requirements. Review impacted
evidence and rerun the necessary checks after the relevant contracts change.

## Keep claims within the model

PRRs do not enforce immutable accepted snapshots, authority identity, approval
transitions, scope uniqueness, cross-project consistency or item-level coverage.
Generic relation writes validate identifiers but not target existence. The body
template is guidance, not a parsed schema. A structurally valid accepted record
does not demonstrate stakeholder agreement, implemented behavior or business
success. Preserve these limits in reports and use actual sources and results.
