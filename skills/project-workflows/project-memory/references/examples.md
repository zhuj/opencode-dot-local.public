# Worked Examples

These examples demonstrate category routing and cross-linking. They are not
prescriptive project facts.

IDs shown below are unique illustrative legacy-style identifiers, not an ID
generation algorithm. Preserve existing IDs and relations; new file-memory entries
receive `PM-<CATEGORY>-<UUID>` once and retain it across moves. Don't assume leaf
filenames are unique. Diagrams use conceptual labels; metadata supports only
the eight fields in [relationships](relationships.md).

## MCP Calls and Recovery

Use these tool calls only in the configured project where memory writes are
permitted. Each `memory_files_create` supplies one memory-relative path; event
timestamps are explicit and topic nesting does not change the category.

```json
{ "name": "memory_files_create", "arguments": { "path": "lessons/20260905-120000-cache-key.md", "title": "Build cache key includes generated schema", "summary": "Schema changes require invalidating the generated-code cache.", "tags": ["build", "cache", "schema"], "scope": ["src/schema/**"] } }
{ "name": "memory_files_create", "arguments": { "path": "architecture/runtime.md", "title": "Runtime ownership", "summary": "The coordinator owns shared runtime state." } }
{ "name": "memory_files_create", "arguments": { "path": "backend/cache/lessons/20260905-120001-isolation.md", "title": "Cache isolation", "summary": "Each worker needs an isolated cache scope." } }
{ "name": "memory_files_read", "arguments": { "path": "lessons/20260905-120000-cache-key.md" } }
{ "name": "memory_files_refresh", "arguments": {} }
{ "name": "memory_files_doctor", "arguments": {} }
```

These create drafts, not verified project facts. Re-read each receipt’s path/ID;
add evidence through the coordinated body-edit procedure before promoting. If
publication or index work fails, inspect the intended path before any retry.
Retain any saved ID. Repair missing routing scaffolds or markers if authorized,
then refresh and diagnose. Refresh preserves authored root navigation and
reports routing separately from the derived cache.

Under no-write instructions, use an authorized strict-read-only host or exact
source reads. Normal indexed readers may create cache state. Use exact paths
for missing or duplicate IDs; ID lookup rejects duplicates.
`memory_files_search` defaults to literal token-AND fulltext ranking on a normal
host. For current guidance set `recordsOnly: true` and `status: ["active"]`;
a list filter uses the same keys while context takes `statuses` and can return
notes. Use `allowLexicalFallback: true` only when degraded results are acceptable
for semantic or hybrid search. Inspect `effectiveMode`, `degradedReason` when
present, and `staleDropped`; a bounded search cannot prove absence.

Record writes and routing reconciliation use `.locks/memory-refresh.lock`;
coordinate scaffold setup separately. Release a manual lock before any MCP
mutator and never remove it based only on age or local PID absence. See
[concurrency](concurrency.md).

## Example 1: One Debugging Event Produces a Lesson and an Environment Update

### Situation

A build succeeds locally but CI uses stale generated types. Investigation shows
that the project’s Bun cache key includes generated files differently on the CI
image version.

### Memory writes

1. **Lesson**: timestamped account of the non-obvious failure, failed attempts,
   exact CI image, evidence, and recommendation to verify generated outputs.
2. **Environment**: current compatibility note listing the affected Bun/CI
   versions and the supported cache invalidation behavior.
3. **Testing**: update the existing build-validation entry if CI should now
   assert that generated files are clean.

### Why not one file?

The lesson preserves what happened and why it was hard. The environment entry
owns current version truth. The testing entry owns durable proof. They should
link, not duplicate one another.

Example relationships:

```yaml
# environment entry
motivated_by:
  - "PM-LESSONS-20260801-150122-ci-generated-cache"
validated_by:
  - "PM-TESTING-GENERATED-FILES-CLEAN"
```

---

## Example 2: Selecting a Singleton Server Architecture

### Situation

Several MCP stdio clients need a shared server. Starting and stopping must be
race-safe, existing processes should be reused, and idle shutdown must occur
only after all leases expire.

### Memory writes

1. **Decision**: why a per-project singleton process with lease-based clients
   was selected over one process per MCP and a global daemon.
2. **Architecture**: current process topology, lifecycle ownership, persistent
   state, lock boundaries, and communication path.
3. **Interface**: handshake, lease generation, heartbeat, error and shutdown
   protocol.
4. **Rule**: clients must not infer server death from a missing PID alone;
   liveness must be verified through the control endpoint and process identity.
5. **Testing**: race, crash-recovery, stale-lock, and idle-shutdown scenarios.
6. **Security**: socket path permissions and peer identity assumptions.

### Relationship flow

```mermaid
flowchart LR
  D[Decision: per-project singleton] -->|changes| A[Architecture]
  D -->|changes| I[Lifecycle interface]
  R[Lifecycle rule] -->|motivated by| D
  S[Socket security] -->|constrains| A
  S -->|constrains| I
  I -->|validated by| T[Lifecycle tests]
  R -->|validated by| T
```

The decision is historical rationale. Architecture and interface files must be
updated as implementation changes; do not force agents to reconstruct current
state from the decision alone.

---

## Example 3: Repeated Lessons Become an Approach, Not Automatically a Rule

### Situation

Three migrations failed because callers were switched before compatibility
support existed. Each lesson recommends overlapping rollout ordering.

### Grooming result

Create `approaches/compatibility-first-migrations.md`:

- use when producers and consumers cannot deploy atomically,
- add backward-compatible support first,
- verify mixed-version behavior,
- migrate callers,
- remove old compatibility only in a later change,
- document exceptions for truly atomic deployments.

The approach builds on the three lessons. Do **not** create a rule yet unless
the project intentionally makes this rollout mandatory and defines enforcement
or an exception process.

Later, a security-sensitive protocol may justify a scoped rule:

> Authentication protocol changes MUST use compatibility overlap across at
> least one release boundary.

That rule should link the accepted decision or authority, not merely claim that
three past failures make every migration universally identical.

---

## Example 4: Open Research Stays an Investigation

### Situation

An agent suspects that raising model temperature after repeated identical tool
calls can break loops, but provider behavior may differ.

### Correct route

Create an investigation containing:

- supported models/providers,
- definition of a loop,
- hypotheses for absolute vs percentage adjustment,
- controlled prompts and seeds,
- success and regression measures,
- safety limits and rollback,
- exit criteria.

Do not place “increase temperature by 20%” in `approaches` or `rules` until the
results identify where it helps, where it harms, and what state can actually be
controlled by the host.

On resolution:

- promote reproducible provider/version facts to `environment`,
- promote a conditional method to `approaches`,
- create a decision if the project chooses a default policy,
- update `rules` only for hard safety bounds,
- mark the investigation superseded and link all outcomes.

---

## Example 5: Domain Invariant vs Interface Contract

### Domain entry

> A task is complete only when the harness records completion. A provider’s
> final-looking assistant message is a result candidate, not task completion.

This defines project meaning and lifecycle.

### Interface entry

The task-control protocol then specifies:

- `result_available` event payload,
- `complete_task` command,
- idempotency key,
- legal state transitions,
- behavior after provider session closure.

### Rule entry

> Provider adapters MUST NOT emit `task_completed` merely because a chat UI
> stops generating.

### Testing entry

State-machine tests validate that session closure produces a result candidate
but cannot skip harness-controlled completion.

One concept creates several category-specific statements because each answers a
different question. Their summaries should not copy the same paragraph.

---

## Example 6: Read-Only Investigation Ends Without Writes

### Situation

A coordinator asks two scoped read-only investigators to determine whether a
documented build restriction has changed. Each worker receives a bounded scope,
source requirements, a stop condition, and its own selector route. Neither
worker may edit memory, progress, or implementation files.

### Result

One investigator confirms the current restriction from the accepted
specification. The other finds no newer authoritative source and reports **No
new evidence**. The coordinator reports the confirmed restriction and notes that
the second investigation found no newer authoritative source.
There is no durable finding, so project memory remains unchanged. No analyst or
implementer is dispatched merely to continue the workflow.

This is a successful no-op, not incomplete work. Read-only authority is a
negative definition: collect and report evidence, but do not mutate shared state
or infer implementation permission.

---

## Example 7: Contradiction, Drift, and No-op

### Situation

An investigator reports that a fixture should be replaced, while another cites
a current test showing the fixture remains required. The coordinator preserves
both sources and asks an analyst/planner for a bounded proposal. The user
approves only the fixture documentation scope.

Before the authorized writer acts, the target changed. That baseline drift stops
blind replacement. The coordinator re-reads the target and finds the new content
already resolves the contradiction without violating the accepted contract.

### Result

The proposal, writer receipt, and verifier result remain separate. Because no
write is needed, the writer returns **No durable finding** and memory stays
unchanged. If the proposed scope had expanded, the coordinator would have
stopped for renewed user approval. If a write had occurred, an independent
verifier would have checked that exact content revision; the earlier verdict
could not be inherited.
