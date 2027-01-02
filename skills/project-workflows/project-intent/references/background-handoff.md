# Background curator handoff

Keep decision-critical lookup and conflict resolution in the parent. For material
background capture, including one small change, choose an eligible worker with
host-enforced restrictions on nested delegation, shell and direct file edits.
Keep the assigned MCP effects within the curator's write scope. Follow the host's
normal delegation and model selection. Tell the assigned worker:

Load skill `dot-local:structree-curator`.

Use the exact advertised ID if this dot-local server is configured under a
different name. Loading the skill supplies instructions, not permissions. Execute
in the parent only in explicit `inline` mode and within existing authority. If
the skill or a suitably restricted worker is unavailable, keep capture pending
and report the blocker. Do not use an independent session, shell process, implicit
transcript access or broader permissions to bypass this boundary.

## Parent to curator

Send a short, self-contained packet. Do not assume the child can see the conversation. Match the project and configured storage before acting. The packet and its item keys are host handoff data, not a dot-local work item, intent request or durable queue.

| Field | Required content |
| --- | --- |
| Scope | Trusted project, storage identity, relevant capability, canonical owners and permitted reads |
| Batch | Stable batch and item keys, last confirmed checkpoint, superseded or still pending items |
| Material | Distilled claims, actor/source, scope and exceptions, observed evidence, exact agreement or uncertainty; no raw history, credentials or unrelated private data |
| Baseline | Relevant IDs and revisions, applicable constraints and known gaps |
| Authority | `preview` or `routine-write`, allowed types/IDs or bounded new identities, excluded changes and restrictions. Default to preview. |
| Return | Per-item disposition, compared sources, affected links, receipt/revision and verification, conflicts, unsaved items and next step |

Keep a single writer for overlapping owners, including relation updates. Coalesce subsequent deltas until that writer finishes. No child may launch another curator. Shared progress and memory are outside this packet. Return eligible findings to the controller for separate handling under the current memory mode. Do not send stateless, no-capture or excluded material, even for background analysis.

## Curator to parent

[Compare proposed changes with current records and flag conflicts](compare-and-publish.md), then [validate the results](validation.md). Preview by default. In `routine-write` mode use only assigned, guarded, non-conflicting native intent creates or refinements. Prefer the ownerless intent batch for eligible items; use a supported guarded object route only when appropriate for the owner. Return proposals for lifecycle, accepted-baseline, disputed authority, external-owner or work-item-owned changes; do not write progress or memory, approve plans or implement features.

After dispatch, acknowledge actual queue or start state and end the response. On the result notification, check each result against sources and receipts before acknowledging it. Hold dependent work until the affected result is accepted. Report unfinished jobs as pending, not saved. On failure, timeout, cancellation or `/st/off`, stop new automatic dispatch and request interruption of an outstanding automatic writer where supported. Check receipts and inspect current sources before reassigning; read-only reconciliation while off cannot replay a mutating call. Never assume cancellation undid a write. Keep the last confirmed checkpoint plus outstanding keys, restrictions and job references in authorized handoffs. No duplicate job on uncertain launch.
