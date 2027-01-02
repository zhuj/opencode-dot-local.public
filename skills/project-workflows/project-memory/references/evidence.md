# Evidence and Provenance

Use this guidance when a durable entry contains material claims whose source,
scope, or verification status matters to later decisions. It adapts useful OKF
ideas to the existing Markdown body without adopting an external schema.

## Procedural Boundary

This is procedural authoring guidance. It does not change the project-memory
parser, CLI, frontmatter schema, lifecycle values, confidence values, stable ID
rules, typed relations, discovery behavior, locks, or generated indexes.
Provenance records are optional body content. They are not a runtime permission
boundary and do not imply host or plugin enforcement.

## Material Claim Contract

For each claim that could materially affect implementation, operations, safety,
or a durable decision, record the following near the claim when the information
is not already unambiguous from its section:

- **Evidence:** Exact source paths, commands, test names, retained artifacts, or
  authoritative references that support or challenge the claim.
- **Basis:** Direct observation, measurement, accepted specification, source
  interpretation, or inference. Keep observation separate from inference.
- **Scope:** Components, paths, versions, environments, and exclusions to which
  the claim applies.
- **Producer:** The person, agent, tool, or process that produced the claim.
- **Verification state:** Unverified, partially checked, independently verified,
  contradicted, or uncertain, with the verifier and check when applicable.
- **Freshness limits:** The observed revision/date and the changes, elapsed time,
  or external events that require revalidation.

This is claim-level provenance, not a demand to annotate every sentence. A
material claim is not a task update, raw transcript, unsupported opinion, or
copy of source content.

## Producer and Verifier

The producer owns a clear proposal or finding and its evidence package. A
verifier must inspect the relevant evidence independently rather than inherit
the producer's conclusion. The same actor may perform both roles only when an
independent verifier is not required by the task and that limitation is stated;
do not label such a result independently verified.

Verification applies to a specific claim and content revision. Confidence may
summarize current support, but it does not replace the evidence or verifier.

## Freshness and Invalidation

Record enough baseline identity to know what was checked: for example a file
revision, worktree state, version, test input, or observation date. Verification
cannot be inherited by a changed content revision. If the claim, cited source,
accepted scope, or checked artifact changes materially, mark the prior verdict
stale for that changed scope and verify again.

Baseline drift between a proposal and an authorized write is a stop condition:
do not perform blind replacement. Re-read the changed baseline, preserve
unrelated edits, and re-plan, re-verify, or seek renewed approval as required.

## Contradictions and No-op Outcomes

When reports conflict, preserve each source and its scope. Resolve the conflict
against current authoritative evidence, a reproducible observation, or explicit
owner authority. Resolution is not newest-wins. If evidence cannot resolve the
conflict, keep the claim uncertain or in an investigation; do not promote it to
current guidance.

Use explicit terminal no-op results:

- **No new evidence:** The bounded search found nothing that changes the current
  evidence set.
- **No durable finding:** Work completed, but no reusable project knowledge met
  the write threshold.

Either outcome leaves project memory unchanged. Report the reason rather than
creating an entry merely to demonstrate activity.

## Bounded Enrichment

Before enriching a claim, set its question, scope, evidence classes, resource or
time bound, and stop condition. Enrichment ends when the contract is satisfied,
the stop condition occurs, or remaining uncertainty requires escalation. Do not
expand into adjacent research, implementation, or broad cataloging without new
authorization. Prefer links and concise evidence over copied payloads.

## Promote a reusable conclusion

A Progress Log or Report's Lessons Learned are candidates, not an automatic
memory write. For an authorized promotion:

1. Establish a supported reusable conclusion, its applicability and freshness
   limits. An unverified cause or temporary hypothesis stays with the work owner.
2. Search the selected memory store for the same question/scope and read its
   owner. Prefer updating that source with the supported finding to creating a
   duplicate.
3. Distill the conclusion and basis rather than copying activity or raw output.
   Cite the exact work path/ID, source/check and relevant revision. Preserve
   contradictory evidence and limits; a later timestamp is not resolution.
4. Follow this skill's write/concurrency/recovery procedure. Creation or task
   completion does not activate the entry. Only valid active memory is current
   guidance, and lifecycle/confidence do not independently prove truth.
5. Inspect the saved owner and outcome. If no reusable delta changed, make no
   write. If support, applicability or write scope is missing, retain the task
   notes with uncertainty explicit.
