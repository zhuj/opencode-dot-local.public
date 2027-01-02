---
status: proposed
date: "2026-12-03"
decision-makers: []
consulted: ["Assistant backend specialist", "Assistant implementation reviewer"]
informed: []
supersedes: []
superseded-by: []
---

# 0006. Make historical editor evidence an explicit per-request choice

## Decision summary

Keep each host-created diagram capture immutable. A new prompt normally requires
its attached excerpts to match their relevant current source. The user can
instead acknowledge a particular capture digest as historical evidence for that
prompt. Store this choice on the accepted run, without changing the capture or
the freshness and write guards of the prompt's current working context.

This record refines [ADR 0005](0005-editor-prompt-context-and-diagram-attachments.md),
which deliberately left historical baselines as future work. Its per-prompt
context ownership and source-linked attachment decisions remain applicable.
The implementation follows the six enhancements marked **Next** in the
[editor-driven scenarios](../proposals/editor-agent-harness/editor-driven-scenarios.md).
Implementation does not establish an architecture approval; the decision remains
proposed for project review.

## Context and drivers

Comparing an earlier subsystem design with its replacement requires keeping an
old excerpt even after its source objects or view disappear. The initial policy
required refresh or removal before admission. Refresh destroys the comparison's
meaning; silently accepting stale captures makes evidence appear current.

A capture can also be attached to multiple unsent drafts and accepted runs. A
global mutable "historical" flag would change the interpretation of other
requests. Replacing its bytes would make history and retries unreliable.

The chosen contract must preserve user intent, explicit provenance, bounded
payloads, independent browser drafts, admission idempotency, and native source
guards. The model's knowledge of a historical object is not permission to write
that object or proof that it still exists.

## Considered options

| Option | Benefits | Costs |
| --- | --- | --- |
| Continue requiring refresh or removal | Small API; all newly attached evidence has passed a current-source check. | Prevents deliberate before/after comparisons and loses useful deleted-source evidence. |
| Make a capture globally historical | Simple toggle and one stored policy. | One draft changes another draft's interpretation; accepted history and retries depend on later edits. |
| Bind an explicit historical acknowledgement to each request | Reproducible evidence; preserves default freshness checks and independent drafts. | Adds reference validation, policy labels, and separate handling for explicit current-source reads. |

Choose the third option.

## Proposed outcome and implementation

An attachment reference is either its existing ID string, meaning current-source
policy, or `{id, policy, expectedDigest}`. The latter policy is `current` or
`historical`; the expected digest must match the stored capture. For historical
use, the host copies the acknowledgement into the accepted run's attachment
metadata. It skips only that excerpt's relevant-source freshness check. An exact
prompt context still rejects changed source, and prepared changes still require
their native revision/checksum guards and receipt protocol.

The composer offers **Keep captured version** after a source-change warning, or
**Use as historical baseline** before one. It shows the choice on the card and
in run history. **Require current source** removes the acknowledgement; **Refresh
excerpt** creates another immutable capture and clears the old choice. Runtime
prompt text and the run-scoped attachment catalog identify historical evidence.

An explicit current-source read is a separate observation. For historical
attachments, it clears obsolete selected occurrence IDs and filtered occurrence
IDs before resolving the current view, and explains this change. It does not
substitute live content into the captured evidence. A deleted view can still
make a current-source read unavailable.

Visible-region capture extends the same evidence contract with saved world
bounds, zoom, and optional visible-filter occurrence IDs copied before any save
await. The host resolves saved nodes and stored routes, including required edge
endpoints. The result is a bounded semantic excerpt with camera/filter
provenance, not a claim of pixel-exact renderer clipping. Canvases without this
coordinate contract do not offer visible-region capture.

The context inspector uses the admission capture algorithm to show an observation
of the next context and its excerpt policies. It returns exact UTF-8 snapshot
sizes, included/total graph counts, limits, and omissions without creating a
capture, session, run, or journal event. Send captures again; inspection is not
a reservation of source state.

Proposal overlays likewise retain evidence separately from current observations:
they derive bounded before/after geometry from complete trusted prepared
operations and verified `ModelService.preview()` output. Source state, native
receipts, and projection status remain separate. Opening the overlay does not
write the canvas or rebase the prepared change.

## Retention and consequences

The main cost is additional policy metadata and retained evidence. Existing
snapshot budgets still apply to historical captures. Overlay retention has its
own disclosed bounds and can be unavailable when exact preview reconstruction
cannot be established.

Removed unsent excerpts become candidates for explicit cleanup. The browser
checks current drafts, pending admissions, persisted drafts, and per-tab
reservations before requesting deletion. Other-tab reservations survive a
last-writer change to the shared draft envelope. Coordination uncertainty blocks
cleanup; abandoned crash reservations can conservatively retain data.

The host makes the final reference check and deletion in a journal transaction.
Any accepted run reference prevents deletion. Successful deletion retains both
capture admission tombstones and a stable deletion receipt, so a lost response
can be reconciled and a capture admission cannot recreate retired data. Archived
session deletion preserves source receipt identities while removing retained
overlay geometry and marking it unavailable, preventing lazy reconstruction.

This choice does not enforce review-only runtime behavior, add visual model
input, or turn a selection into a write boundary. Those require separate runtime
capabilities and decisions.

## Confirmation

Tests must distinguish stale default references from explicitly acknowledged
historical references, reject a mismatched digest, and preserve fresh prompt
guards. Verify historical use after source deletion, explicit current-source
reads, per-run grants, and journal restart behavior.

Browser checks must cover viewport capture before an asynchronous save,
navigation and camera changes after the action begins, inspector budgets without
journal growth, and visible historical labels. Cleanup checks must cover
accepted-run refusal, lost-response reconciliation, corrupt local metadata, and
another tab retaining a reference after the shared draft envelope changes.
Overlay checks must establish exact prepared provenance, retained geometry after
source changes, inert labels, and suppression of underlying edit actions.

Executed evidence is recorded in
[enhancement validation](../proposals/editor-agent-harness/next-enhancements-validation.md).
