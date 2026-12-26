# Concurrent Memory Updates

Entries are the discovery source; indexes are derived routing maps. Coordinate
all writers, including agents making manual Markdown edits. The configured
`memoryFiles.root` owns one cooperative lock directory:

```text
<configured-memory-root>/.locks/memory-refresh.lock/
  owner.json
```

The default root is `.local/.memory`. Current `owner.json` contains a process
`pid` and unique `token`; it does not record a hostname, operation or start time.
The service acquires the directory exclusively, waits for bounded contention,
and reports `BUSY` if another writer still owns it. It never steals a lock based
on age or PID alone. The token identifies an acquisition, not just a reusable PID.

## Manual Write Workflow

Prefer the supported MCP mutator when it covers the change. Body, relation and
other content edits without a mutation tool may use the same source files:

1. Prepare the proposed content outside the memory tree. Do not hold the lock
   while researching, editing unrelated source or composing a long entry.
2. Coordinate writer ownership and atomically acquire the same lock directory.
   Write a fresh `owner.json` using the current `{ "pid": number, "token": string }`
   contract. Do not create a category-specific lock or remove an occupied lock.
3. Capture the acquired instance and reread the latest entries and indexes.
   Merge against that content; reject unresolved semantic conflicts.
4. Preserve existing IDs, timestamps, unrelated fields and evidence. Use exclusive
   creation for new files; timestamps alone do not prevent filename collisions.
5. Write replacements through same-directory temporary files and atomic rename.
   Preserve authored index text outside generated blocks. A folder’s generated
   block lists immediate entries; child-folder links are authored navigation.
6. On success or failure, clean only owned temporary files and release only the
   matching lock instance/token. If ownership cannot be verified, report it.
7. Release the manual lock before invoking `memory_files_refresh`. Inspect its
   source-routing and cache results independently, then use `memory_files_doctor`
   and verify the current source. The lock is nonreentrant; never invoke an MCP
   mutator while holding it.

`memory_files_start` writes scaffold files without taking the record mutation
lock. `memory_files_create` runs that setup before taking the lock to publish
the record and reconcile routing. Coordinate initialization separately; a lock
is not permission to invoke either tool concurrently.

If manual tooling cannot implement ownership-safe acquisition and cleanup,
coordinate exclusive offline access or use a capable writer. Ordinary source
reads require neither initialization nor a writer lock. A denied mutation remains
denied when expressed as a direct file edit.

## Partial Creation and Recovery

Atomic replacement applies per file; entry and index writes are not a transaction.
A failed create or transition can leave an entry already saved. Inspect the
intended path/ID before retrying, retain any successful identity, and refresh
the index from source instead of recreating or deleting the entry.

After resolving the cause and releasing any manual lock, use these MCP calls:

```json
{ "name": "memory_files_refresh", "arguments": {} }
{ "name": "memory_files_doctor", "arguments": {} }
```

Refresh reports missing or malformed routes and regenerates only the maintained
blocks in existing indexes. Add missing indexes or repair markers explicitly
under the coordinated protocol before rerunning refresh. Missing indexes do not
hide entries from source discovery; invalid or ambiguous sources are not guidance.

## Abandoned Lock Recovery

Stop cooperating writers and prevent new writes before deliberate recovery.
Inspect the owner record and lock instance. Establish abandonment through process
identity and the relevant operator; a missing PID or old timestamp alone is
insufficient. Recheck the same abandoned instance immediately before removing
only that lock. If ownership remains uncertain, preserve the lock and report the
blocker. Resume one writer, refresh, diagnose, and inspect interrupted writes.

## Semantic Conflicts and Version Control

Locks do not coordinate branch merges. Preserve both histories and use the
evidence to determine which claims apply; keep unresolved conflicts explicit.
Regenerate derived index blocks and keep stable IDs across moves. If a route
targets a missing record, investigate moves before repairing it. Commit under the task's existing authorization.

Before reporting completion, inspect actual records and routing, retained source
identity, the mutation result and remaining diagnostics. Report incomplete
recovery explicitly; a successful file write alone does not prove the whole
entry/index operation completed.
