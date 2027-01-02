# Host-Oriented Delegation

Use this workflow when a host can delegate project-memory investigation,
analysis, planning, writing, or verification. It coordinates existing host
contracts; it does not add runtime orchestration or a persistent task schema.

## Procedural Boundary

This guidance is procedural and is not a runtime permission boundary. It does
not grant or revoke tool access, alter agent definitions, or prove plugin
enforcement. State actual host restrictions in each delegation and do not claim
unverified plugin enforcement. The coordinator remains responsible for checking
that observed actions match the authorized scope.

## Roles and Write Ownership

- **Scoped read-only investigators:** Collect bounded evidence, preserve sources,
  state uncertainty, and return findings. They do not write memory or progress,
  dispatch implementation, or silently expand scope.
- **Coordinator:** Defines scopes, serializes progress updates, cross-checks
  worker reports against their evidence, checks approval and baseline freshness,
  and decides the next allowed handoff. Contradictions are resolved against evidence or remain uncertain.
- **Analyst/planner:** Converts cross-checked evidence into a proposal with explicit
  scope, dependencies, risks, verification, and stop conditions. A plan is not
  authorization to implement.
- **One authorized writer:** Assign the single memory writer role through the
  bounded [curator handoff](#memory-curator-handoff). Explicit inline work remains
  with the authorized owner. Use the cooperative lock for file memory and the
  advertised guards for structured records.
- **Independent verifier:** Reviews the authorized revision and evidence without
  inheriting the producer's verdict.

Keep worker access read-only by default. Shared memory writes and progress
updates are serialized, even when evidence collection runs in parallel.

Workers return reusable findings with a proposed category, evidence, scope and
limits in their reports. On receipt the coordinator checks the evidence, merges
overlapping candidates and routes qualifying findings through the authorized
owner. A worker report alone is not verification or authority to activate.

## Memory curator handoff

Keep necessary recall and decision checks in the parent. For bounded background
capture, even a single small change, choose an eligible worker with host-enforced
restrictions on nested delegation, shell and direct file edits. Keep the assigned
MCP effects within the curator's write scope. Follow the host's normal delegation
and model selection. Tell the assigned worker:

Load skill `dot-local:memory-curator`.

Use the exact advertised ID if this dot-local server is configured under a
different name. Loading the skill supplies instructions, not permissions. Parent
execution still requires explicit `inline` mode and existing authority; off mode
suspends automatic capture. If the skill or a suitably restricted worker is
unavailable, keep capture pending and report the blocker. Do not create an
independent session or bypass a denial. A [session request](session-requests.md) starts in the parent.

Send only a distilled packet, not a transcript or an invitation to mine other sessions:

- Trusted project, selected backend and root identity, permitted reads and effects,
  session mode, exclusions, and any narrower restrictions.
- Stable batch and item keys, last confirmed checkpoint, question, claim, category,
  scope, exceptions, evidence locators and revisions, confidence and freshness.
- Matching owners, current IDs/paths and revisions, conflicts and coverage limits.
- `preview` (default) or `routine-write`, exact allowed targets or bounded new
  identity, allowed operations and checks. Do not send excluded or sensitive material.

Follow [session curation](session-curation.md). Only after the controller verifies
the evidence and assigns a non-conflicting routine draft within existing write
authority may the curator write via advertised MCP operations:

- **File PM:** create a new draft at the assigned unused path in an existing
  tree only if the supported metadata and summary can carry the claim, scope,
   evidence and limits. Creation can initialize scaffolding and reconcile source
   routing; verify the existing root and allow only in-scope effects. Return
  body edits, existing entries or manual lock work to the parent for an owner
  decision, not automatic inline execution.
- **Structured memory:** create a draft or revise the explicitly assigned draft
   via `memory_revise`, using a fresh read and enforced current checksum
   (`writes.checksumGuard`). If the necessary guard is not enforced,
  return the proposal. Do not change assertion review state or lifecycle.

The curator never changes active guidance, activates, retires, supersedes,
deletes, repairs, refreshes independently, initializes or migrates. It cannot
write project intent or progress. Coalesce overlapping findings until it stops.
Return batch/item keys, comparisons, proposed differences, actual receipts,
source readback, lifecycle, coverage limits, unresolved effects and next action.

After dispatch, acknowledge actual queue or start state and end the response.
On the result notification, the parent checks receipts against current owners
and evidence. Hold dependent work until the result is accepted. On `/pm/off`,
cancellation or uncertain failure stop new automatic work, request interruption
of an outstanding automatic job where possible and inspect actual effects before
reassignment. Never assume a timeout or cancellation rolled back a write. Carry
job IDs, unresolved keys and exclusions into permitted handoffs. No blind replay.

## Approval and Baseline Gates

No implementer may be dispatched without explicit user scope approval. Approval
must identify the intended change boundary; an analyst recommendation, accepted
evidence, or project-memory entry is not approval. If work discovers expanded
scope, stop and obtain renewed approval before dispatch or modification.

Immediately before an authorized writer acts, compare the proposal's baseline
with current content. If baseline drift could overwrite, invalidate, or change
the proposal, do not replay the stale replacement. Identify where drift affects
the proposed edits, update the proposal and verification plan, and
renew approval when the accepted scope or effects change.

Read-only investigation terminates with sourced findings, **No new evidence**,
or **No durable finding**. It does not mutate memory or progress and does not
automatically dispatch an implementer.

## Proposal, Receipt, and Verification

Keep these artifacts separate:

1. **Proposal:** The analyst/planner's evidence-grounded recommendation, scope,
   expected changes, baseline, risks, and verification plan.
2. **Receipt:** The authorized writer's factual account of actual scope, changed
   revision, checks run, expected versus actual results, and limitations.
3. **Verifier result:** The independent verifier's inspected evidence, verdict
   for that exact revision, contradictions, and freshness limits.

A proposal is not a receipt, and a receipt is not a verifier result. Changed
content invalidates an earlier verifier result for the changed revision.

## Routing and Existing Contracts

Use the host's delegation selector routing record, when available, for every
child. Do not copy a permanent model matrix here. Route the exact child
using workload, consequence, ambiguity, verification, context breadth, tool
depth, state change, selected model and variant, fallback, eligibility, evidence
basis, and an observable escalation trigger. The selector and its current
matrices remain authoritative for exact routes.

Use the existing dot-local planning contract
for proposals, receipts, and handoffs rather than inventing parallel report
fields. Planning decomposes approved work; it does not waive scope approval or
turn investigation into automatic implementation.
Load skill `dot-local:dot-local`, then read `references/planning.md` from its returned base.

Use the existing progress interview contract
when a permitted workflow needs durable progress notes.
Load skill `dot-local:progress-tracking`, then read `references/template.md` from its returned base. Use the “14. Subagent Interview & Decisions” section.

## Progress Compatibility

Memory workers return findings to the coordinator and never write progress.
The coordinator may separately authorize a bounded PG tracker assignment only
under the progress owner’s restrictions. For that handoff:
Load skill `dot-local:progress-tracking`, then read `references/record-maintenance.md` from its returned base.
If unavailable, keep the assignment pending. A permitted file-backed PG interview
uses `progress_files_interview` through the progress workflow. The stored
format preserves `## 14. Subagent Interview & Decisions`, the start/end markers,
`INTERVIEW`/`DECISION` kinds and flat fields. Do not send those stored fields as
tool arguments; follow the adapter schema. Structured progress follows its own
owner workflow.
Do not nest provenance records into progress metadata or repurpose progress as
project memory. If progress writes are disallowed, report in-session only.
