# Durable workflow writes and worker coordination

Markdown sources remain authoritative. New workflow mutations also retain an
authoritative operation journal under `<source-root>/.object-mcp-operations/`.
This directory is **not a cache**: retain it with source backups. Rebuilding or
deleting the SQLite search index does not erase request identity.

## Contracts and compatibility

`objects_write`, `objects_history`, identified progress updates and the new
workflow operations use the durable writer protocol. Each caller supplies a
nonblank request ID, unique across the source root. The protocol fingerprints
the target, expected revision and logical payload. Replaying that request
returns its original result and receipt, including the original timestamps and
checksum. Different content under the same request ID returns
`IDEMPOTENCY_CONFLICT`. Read the source separately for its current state.

Full replacement and deletion require the latest source checksum. A create
expects the identity to be absent. Atomic history transforms may omit a source
checksum: they read the current source while holding the process writer lock,
apply one entry operation and preserve unrelated history. They do not perform
an unlocked read followed by blind replacement.

The `ordinary-capture` and `planning` profiles enforce legacy CRUD checksums
for the running session. Existing unselected hosts retain their configured
`writes.checksumGuard` compatibility policy, including the old default of
`false`; `structree_capabilities` reports that mode explicitly. New durable
replacement operations enforce their revision contract independently of that
legacy setting. Existing progress calls remain compatible; add `requestId` to
opt into retry-safe progress creation/update. Identified updates assign stable
checkpoint IDs; legacy checkpoints without IDs remain readable.

The guarantee covers participating framework writers using the shared source
process lock. Arbitrary filesystem editors do not participate. One source-file
replacement is atomic; a plan or change touching several files is a resumable
operation group with explicit partial success.

## Publication and recovery

Before changing a source, the writer validates the complete candidate, saves a
prepared JSON record under `requests/`, and saves its target pointer under
`pending/`. Request and target filenames are SHA-256 digests, never caller paths.
The prepared record contains the prior checksum, validated replacement bytes
(or deletion), target and original result receipt. Source publication uses the
existing confined, checksum-checked atomic writer. The writer then commits the
receipt and removes the pending pointer.

An interrupted request can fail before publication, after publication, or after
receipt commitment. The next supported writer for that target, or writable
framework startup or reconciliation, settles pending publication before proceeding.
Reconciliation does this before scanning or source-maintenance renames. If the live file matches the prepared
baseline, recovery publishes the validated replacement. If it already matches
the result, recovery records success without repeating the mutation. If it
matches neither, `RECOVERY_CONFLICT` preserves the source and journal for
explicit reconciliation. Missing or invalid journals produce
`RECOVERY_REQUIRED`. Strict read-only startup never performs recovery writes.

Pending pointers are small Markdown text files; request records are JSON. The
hidden journal subtree is outside registered object directories and is never
indexed as project knowledge. A candidate plus its receipt must fit
`sync.maxFileBytes`; this can make the maximum durable replacement smaller
than the maximum standalone source file. There is no automatic journal
garbage collection because discarding a committed receipt discards its replay
guarantee. Back up or deliberately archive the journal with that tradeoff in
mind.

Request payload hashing uses recursively sorted object keys (UTF-16 string
ordering), JSON primitives/arrays and ISO strings for dates. Object-valued
undefined properties are omitted; non-finite numbers, unsupported values and
cycles are rejected. Claim credentials are excluded from logical workflow
intent so a replacement worker can reconcile a prior successful operation.
Fresh mutations still validate the current claim; a replay only reads its
historical receipt. Fresh committed source changes preserve the framework's
`object_created`, `object_updated` and `object_deleted` events. Committed replays
and same-bytes receipt bindings do not emit another change event. Restart
recovery is reported through the existing reconciliation events. Events remain
best-effort live notifications; the durable receipt is the recovery contract.
A process crash after receipt commitment can prevent event delivery.

## Tools

| Tool | Input and effect |
| --- | --- |
| `objects_write` | `requestId`, operation `create`/`replace`/`delete`, type and id; replacements/deletions require `expectedChecksum`; writes require the complete object and explicit body |
| `objects_history` | Append or update one `checkpoints`, `evidences` or `reviews` entry by stable ID; entry edits require `expectedEntryChecksum` |
| `progress_plan` | Optional `requestId` makes creation retry-safe; generated IDs are deterministic for that request |
| `progress_update` | Optional `requestId` makes the checkpoint/update retry-safe; `claimToken` is required when work is claimed |
| `progress_ready` | Explain one item or a bounded source page as ready, blocked or indeterminate |
| `progress_claim` | Atomically claim ready work, returning a unique token and monotonically increasing fence |
| `progress_claim_renew` | Extend the current unexpired lease without changing progress or evidence |
| `progress_claim_release` | Release the exact current token while retaining the fence counter |

```json
{
  "requestId": "import-contract-checkpoint-1",
  "type": "work_item",
  "id": "import-contract",
  "field": "checkpoints",
  "operation": "append",
  "entry": {
    "id": "schema-read",
    "note": "Inspected the accepted contract; implementation has not started.",
    "recordedAt": "2026-11-06T12:00:00.000Z",
    "verificationState": "pending"
  }
}
```

An entry checksum is `mutationFingerprint(entry)`, exported by the library.
The history operation validates the field's canonical entry schema. Appending
an existing entry ID with a different request fails; editing that entry requires
its own checksum. Entries elsewhere in the list survive concurrent supported
appends and targeted edits. Editing history is explicit, never silent pruning.

## Readiness and leases

Only current, nonretired `planned` or `active` work can be dispatched. Explicit
blockers, waits, deferrals and clarification holds prevent readiness. Paused work
requires an explicit resume. Only `dependsOn` edges block execution; parent
links organize reports. Missing, partial, changing or unreadable dependencies,
inspection limits and stale/unknown evidence remain visible. A completed
prerequisite requires current passing criterion-scoped support; an old unscoped
`verification.state: passed` does not establish that support.

Dependency traversal is bounded to 200 sources and readiness pages to 100
sources (20 by default). Filtering does not refill a page or establish absence
outside its continuation. Source revisions are rechecked, but independently
authored file edits cannot be turned into a cross-source transaction.

Claims use server UTC wall time. `expiresAt` is exclusive; lease duration is
1–3600 seconds, defaulting to 300. Clock changes can shorten or extend a lease.
Expired work is reclaimable, and each replacement increments the durable fence.
Progress writes require the exact current, unexpired token. Generic application
`work_item_update`, `work_item_delete`, object-field writes and other workflow
mutations cannot bypass the claim; use the token-aware workflow operations.
Claim fields cannot be forged through normal application creation/replacement.

Claims are coordination, not authentication or permission. A claim does not
activate work, complete a task, refresh evidence or authorize implementation.
The generic reusable library deliberately has no Structree claim semantics;
hosts exposing work items must use the application composition/guard adapter
to participate in this protocol. Filesystem editing and independent generic
library writers remain outside application fencing guarantees. Explicitly approved
raw source repair is also an administrative recovery operation outside the
workflow claim and receipt protocol. Coordinate repair with active workers and
reconcile any pending source publication before resuming workflow writes. Repair
tools reject the internal `.object-mcp-operations` namespace so they cannot edit
or overwrite operation journals as ordinary project sources.

## Validation

`test/workflow-mutations.test.ts` covers conflicting replacements, 100 replays,
concurrent appends, stable-entry edits, invalid candidates, publication failure
boundaries, restart/index rebuild and later-writer recovery. Claim tests cover
competing owners, expiry/reassignment, token fencing across old endpoints,
renewal/release invariants and replay across worker handoff. Existing progress,
source-safety and library-boundary tests remain part of the regression gates.
