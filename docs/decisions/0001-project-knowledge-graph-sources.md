---
status: proposed
date: "2026-11-25"
decision-makers: []
consulted: []
informed: []
supersedes: []
superseded-by: []
---

# 0001. Store project knowledge in authoritative Markdown sources

## Decision summary

Expose a project-wide MCP knowledge graph backed by registered structured
Markdown records. Project declared domain relationships into the graph and
persist authored observations and relationships on the records that own them.
Use the existing memory category for standalone entities. This keeps edits,
recovery, and source history within the existing storage model. It requires
explicit compatibility limits for typed records and multi-record mutations.

## Context and problem statement

The reference MCP memory server offers a compact interface for discovering and
recording knowledge. Its graph has loose types and a single authoritative JSONL
file. Dot-local uses registered domain schemas and Markdown files as its sources
of truth. The graph needs to span those schemas without creating a second
authority for facts, identities, and lifecycle.

Scope includes structured records across application subsystems and the nine MCP
memory tools. Optional file-memory and progress adapters, editor views, import,
and upstream deployment transports can be considered independently.

## Decision drivers

### Hard constraints

- Preserve source authority, schema validation, revision checks, and workflow
  guards for canonical records.
- Use the local project store without a required external server or dependency.
- Keep existing domain tools responsible for deletion and field edits on the
  records they own.

### Evaluation criteria

- Give agents one way to connect and discover work across subsystems.
- Keep source files readable and recoverable through existing tooling.
- Match the reference wire behavior where it fits typed sources. Report
  ambiguity, incomplete reads, and partial writes explicitly.
- Limit the cost of graph discovery and preserve room for future data sources.

## Considered options

1. **Source-backed graph.** Use each record's declared references and an
   authored graph field. Create a standalone entity as a memory category.
2. **Separate upstream JSONL store.** Run or embed the upstream memory server
   as a separate graph. Import references to structured records when needed.
3. **Separate local overlay.** Store authored facts by canonical source key in
   a local graph-specific store and join the two sources on read.

## Decision outcome

Choose the **source-backed graph** for review on the feature branch. Existing
records already supply canonical identity, relationship descriptions, and source
mutation controls. Attaching authored facts to the record that owns them makes
that relationship visible in its Markdown history. Use type-qualified source
handles, keep declared relationships read-only from graph tools, and allow
retirement through `delete_entities` for graph-owned entities.

### Consequences

#### Positive

- A project, SAFe record, decision, or task is the same record through its
  subsystem tools and the project graph.
- Authors can review graph facts with the source and use the same filesystem
  recovery, checksum, and workflow controls for changes.

#### Negative

- Generic tools cannot infer required domain fields or safely rewrite declared
  relationship fields. The compatibility guide must describe those boundaries.
- Updates can contend with other edits to a record. A call that spans records
  uses several per-source journals, so a late failure can leave a partial result.
- Bounded discovery can require multiple pages. Identity conflicts and source
  failures can make a graph observation incomplete.

#### Risks and mitigations

| Risk | Impact | Mitigation | Owner |
| --- | --- | --- | --- |
| Ambiguous names or corrupt source files | A fact attaches to the wrong record | Use exact handles, reject ambiguous aliases, and report incomplete coverage | Project maintainers |
| Retired standalone name is reused | A former relation appears to point at a new entity | Bind each authored target to its incarnation | Project maintainers |
| Conflict after earlier batch writes | Some requested changes persist | Preflight the batch, apply through the source journal, and return applied receipts if a later step fails | Project maintainers |

### Confirmation

Review the feature branch against the [project knowledge graph guide](../project-knowledge-graph.md).
Confirm wire contracts, typed identity and edge protection, preflight, partial
failure disclosure, retirement and recreation, and unchanged behavior of domain
tools. Record the integration test results in the implementation review.
Acceptance is pending while this record is proposed. The feature branch includes
service and MCP tests for these behaviors, and the branch review reports the
executed checks separately from decision approval.

Revisit this decision if file adapters acquire durable typed identities, if
measured discovery cost makes graph reads impractical, or if a real workflow
requires cross-source transaction semantics.

## Option analysis

### Source-backed graph

Keeps facts with source history and lets the existing registry and mutation
pipeline govern changes. It adds optional metadata to the shared schema and
requires conservative behavior for partial sources and typed relationships. The
projection can be rebuilt. Migrating later would require moving the authored
metadata while retaining canonical handles and incarnation checks.

### Separate upstream JSONL store

Provides the reference server's exact graph behavior and simple standalone
deployment. The upstream implementation has a single-file lock and atomic
replacement. Source references and lifecycle would need synchronization or
would remain a separate view. The isolated graph is easy to remove, but facts
referencing renamed or retired source records may need reconciliation before
migration. [Upstream memory server](https://github.com/modelcontextprotocol/servers/tree/main/src/memory)

### Separate local overlay

Avoids expanding domain schemas and can store arbitrary graph edges without
rewriting domain files. It requires a second source with backup and recovery
rules, a read-time join, and explicit handling of missing and reused identities.
Migration would be possible using stable object keys, but ambiguous or orphaned
entries could require manual review.

## Links

- [Project knowledge graph contract](../project-knowledge-graph.md)
- [Common object schema](../../src/base-schema.ts) and [authored graph schema](../../src/knowledge-graph-schema.ts)
- [Authoritative graph projection](../../src/lib/source-graph.ts) and [source mutation journal](../../src/lib/mutations.ts)
- [SAFe subsystem](../safe-subsystem.md) and [task subsystem](../tasks-subsystem.md)
- [Upstream release history](https://github.com/modelcontextprotocol/servers/blob/main/src/memory/CHANGELOG.md)
