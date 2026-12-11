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
- **Coordinator:** Defines scopes, serializes progress updates, reconciles worker
  reports, checks approval and baseline freshness, and decides the next allowed
  handoff. Contradictions are resolved against evidence or remain uncertain.
- **Analyst/planner:** Converts reconciled evidence into a proposal with explicit
  scope, dependencies, risks, verification, and stop conditions. A plan is not
  authorization to implement.
- **One authorized writer:** Exactly one writer at a time may modify shared
  project memory after authorization. The existing cooperative lock still
  governs every memory mutation.
- **Independent verifier:** Reviews the authorized revision and evidence without
  inheriting the producer's verdict.

Keep worker access read-only by default. Shared memory writes and progress
updates are serialized, even when evidence collection runs in parallel.

## Approval and Baseline Gates

No implementer may be dispatched without explicit user scope approval. Approval
must identify the intended change boundary; an analyst recommendation, accepted
evidence, or project-memory entry is not approval. If work discovers expanded
scope, stop and obtain renewed approval before dispatch or modification.

Immediately before an authorized writer acts, compare the proposal's baseline
with current content. If baseline drift could overwrite, invalidate, or change
the proposal, stop blind replacement. Reconcile the drift, update the proposal
and verification plan, and renew approval when the accepted scope or effects
change.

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
Load skill `dot-local`, then read `references/planning.md` from its returned base.

Use the existing progress interview contract
when a permitted workflow needs durable progress notes.
Load skill `progress-tracking`, then read `references/template.md` from its returned base. Use the “14. Subagent Interview & Decisions” section.

## Progress Compatibility

Progress mutation is coordinator only. Workers return reports to the coordinator
instead of appending directly. Preserve the existing `## 14. Subagent Interview
& Decisions` heading, `progress-tracking:interview:start` and
`progress-tracking:interview:end` markers, `INTERVIEW` and `DECISION` kinds, and
flat fields (`kind`, `interviewer`, `at`, `text`, plus supported user fields).
Do not nest provenance records into progress metadata or repurpose progress as
project memory. If progress writes are disallowed, report in-session only.
