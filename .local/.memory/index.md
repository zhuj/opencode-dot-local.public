---
project_memory_schema: 1
last_groomed: null
---

# Project Memory

> Durable project-specific knowledge for humans and multiple agents. Read this
> routing map, then open only relevant folder indexes and entries. This is not
> a task log or a substitute for canonical source documentation.

Entry files remain discoverable without indexes. Only valid active entries are
current guidance; invalid entries remain visible for inspection. Each folder
index owns immediate entries and child folders, not all descendants. Refresh
repairs routing while preserving authored text outside generated blocks.

## Category Map

This is conceptual knowledge flow, not additional relationship metadata fields.
Stored edges use `builds_on`, `supersedes`, `contradicts`, `related_to`,
`implements`, `constrains`, `motivated_by`, and `validated_by`. Traversal follows
stored outgoing edges only; lifecycle changes and inverse links require writers.

```mermaid
flowchart LR
  INV[Investigations] -->|resolved into| LES[Lessons]
  INV -->|choice made| DEC[Decisions]
  LES -->|generalized into| APP[Approaches]
  LES -->|hard invariant| RUL[Rules]
  DEC -->|establishes| RUL
  DEC -->|changes| ARC[Architecture]
  DEC -->|changes| INT[Interfaces]
  DOM[Domain] -->|shapes| ARC
  ARC -->|defines boundaries for| INT
  ENV[Environment] -->|constrains| APP
  ENV -->|constrains| OPS[Operations]
  SEC[Security] -->|constrains| ARC
  SEC -->|constrains| INT
  SEC -->|constrains| RUL
  TST[Testing] -->|validates| RUL
  TST -->|validates| INT
  APP -->|implemented as| OPS
```

## Read Routing

| Task signal | Read first |
|---|---|
| Any code/config change | Rules, relevant Architecture, relevant Lessons |
| Design or restructure | Domain, Decisions, Architecture, Interfaces, Security |
| Debugging or build failure | Lessons, Environment, Approaches, Testing |
| API/protocol/schema work | Interfaces, Architecture, Decisions, Security |
| Deployment/recovery/release | Operations, Environment, Security, Lessons |
| Reusable implementation method | Approaches, Lessons, Decisions, Rules |
| Expected behavior change | Domain, Rules, Interfaces, Testing, Decisions |
| Open uncertainty | Investigations, then related evidence categories |

## Category Indexes

| Category | Stores | Index |
|---|---|---|
| Lessons | Observed non-obvious learnings | [lessons](lessons/index.md) |
| Approaches | Reusable methods and patterns | [approaches](approaches/index.md) |
| Rules | Active obligations and prohibitions | [rules](rules/index.md) |
| Architecture | Current components, boundaries, and flows | [architecture](architecture/index.md) |
| Decisions | Rationale, alternatives, and consequences | [decisions](decisions/index.md) |
| Interfaces | Exact boundary contracts | [interfaces](interfaces/index.md) |
| Domain | Project concepts, terminology, and invariants | [domain](domain/index.md) |
| Environment | Runtime, toolchain, platform, and version facts | [environment](environment/index.md) |
| Operations | Run, deploy, diagnose, recover, and maintain | [operations](operations/index.md) |
| Testing | Test strategy, fixtures, commands, and gaps | [testing](testing/index.md) |
| Security | Assets, trust boundaries, threats, and controls | [security](security/index.md) |
| Investigations | Time-bounded uncertainty and evidence | [investigations](investigations/index.md) |

## Folder Navigation

Permanent child-folder routing belongs here, independent of the recent list.

<!-- project-memory:entries:start -->
## Entries

### Subtopics

- [Approaches](approaches/index.md)
- [Architecture](architecture/index.md)
- [Decisions](decisions/index.md)
- [Domain](domain/index.md)
- [Environment](environment/index.md)
- [Interfaces](interfaces/index.md)
- [Investigations](investigations/index.md)
- [Lessons](lessons/index.md)
- [Operations](operations/index.md)
- [Rules](rules/index.md)
- [Security](security/index.md)
- [Testing](testing/index.md)

_No entries yet._
<!-- project-memory:entries:end -->

## Recent Changes

<!-- project-memory:recent:start -->
- [Configuration layering and default storage paths in v3](decisions/configuration-layering-v3.md) — The CLI applies built-in defaults, then --config JSON (relative to its file), then optional .local/.config.yaml (relative to the project); v3 defaults to .local/objects for authoritative objects and .local/.cache/index.sqlite for the derived SQLite index. | `decisions` | `active` | `true` | 2026-12-18T21:06:43.481Z | `configuration` `precedence` `layout` `local-override`
- [Storage layout v3 separates canonical objects from model views](decisions/20261218-1909-storage-layout-v3.md) — Since commit 6c2f2e9 (2026-12-17), the default object root is .local/objects with direct object and per-model directories and no generated links; v2 projects require the offline migration script before starting the v3 runtime. | `decisions` | `active` | `true` | 2026-12-18T19:09:57.558Z | `storage-layout` `v3` `migration` `breaking-change`
- [Distinguish TMPDIR-sensitive fixtures from standalone packaging failures](testing/20261117-full-suite-environmental-failures.md) — Use a test-only HOME and canonical temporary paths when testing project/home confinement. A failure that reproduces on main is not necessarily environmental: independently test the bundled repair planner with no checkout dependencies and the coverage fixture with its own config. | `testing` | `active` | `true` | 2026-11-22T13:48:00Z | `testing` `environment` `bun` `symlink` `baseline`
- [Storage directory controls access to colocated derived caches](decisions/20261023-103635-storage-directory-access-boundary.md) — User decision: a database cache beside its source files shares the storage directory access boundary; do not add cache-specific chmod/chown restrictions. | `decisions` | `active` | `true` | 2026-10-23T10:39:26.138309+00:00 | `sqlite` `cache` `permissions` `storage-boundary`
- [An observed client path can hide a strict server boundary](lessons/20261020-183200-observed-path-can-hide-strict-server-boundary.md) — The MCP call path used by an agent client discarded keys the server never saw, so an unknown field appeared accepted and dropped even though the server's own boundary rejects excess properties; observed behavior must be isolated from server behavior before a defect is attributed. | `lessons` | `active` | `true` | 2026-10-20T18:32:00.000Z | `mcp` `transport` `attribution` `tooling`
- [Activate the structree MCP server in an OpenCode V2 session](operations/opencode-mcp-activation.md) — Project-local OpenCode V2 config registers structree from the built dist/cli.js bundle with the model-free full-text config; live attachment and a full create/read/update/search/delete round trip were verified on 2026-10-20. | `operations` | `active` | `true` | 2026-10-20T14:18:00.000Z | `opencode` `mcp` `structree` `activation` `operations`
- [A registered schema must provide the base fields the index binds](lessons/20261019-194601-decoded-values-need-finiteness.md) — A registered schema must provide every base field the index binds; the registry refuses such a registration by name, and a decoded value must be finite at any depth. | `lessons` | `active` | `true` | 2026-10-20T06:45:00.000Z | `registry` `validation` `data-integrity` `reconciliation`
- [Revision identity must match source identity equivalence](lessons/20261020-064501-revision-identity-must-match-source-identity.md) — Revision identity must match source identity equivalence; the revision table uses the source key collation, so every spelling that resolves to the same row shares one revision. | `lessons` | `active` | `true` | 2026-10-20T06:45:00.000Z | `sqlite` `concurrency` `optimistic-concurrency` `data-integrity`
- [Ownership and compatibility checks must not rely on LIKE wildcards](lessons/20261020-064500-ownership-check-wildcards.md) — Ownership and compatibility checks must not rely on LIKE wildcards or on metadata that cannot express the property they verify; the cache claims only the literal internal prefix and refuses an unsupported conflict policy. | `lessons` | `active` | `true` | 2026-10-20T06:45:00.000Z | `sqlite` `migration` `data-loss` `compatibility`
- [Diagnostics that quote source text can carry its values to a client](lessons/20261020-064502-diagnostics-may-quote-source-text.md) — Diagnostics that quote source text carry its values to a client; the vault codec parses YAML without the pretty error mode, so a parse failure reports a position and a reason only. | `lessons` | `active` | `true` | 2026-10-20T06:45:00.000Z | `security` `privacy` `diagnostics` `yaml`
- [Unique-constraint comparison must cover conflict policy, not just shape](lessons/20261019-194602-unique-constraint-semantics.md) — A unique-constraint comparison must cover the conflict policy, not only the shape; the migration reads a comment-stripped declaration and refuses an unsupported policy instead of accepting it. | `lessons` | `active` | `true` | 2026-10-19T19:50:00.000Z | `sqlite` `migration` `data-loss` `compatibility`
- [Flat result namespaces let search metadata shadow source columns](lessons/20261019-194600-flat-search-namespace.md) — Search metadata lives in its own namespace and the ranking alias cannot bind to a source column, so a colliding column name can neither corrupt a value nor change the returned document. | `lessons` | `active` | `true` | 2026-10-19T19:50:00.000Z | `search` `sqlite` `namespace` `ranking`
<!-- project-memory:recent:end -->

## Cross-category Notes

- Add only high-value navigation notes that do not belong to one entry.
- Resolve contradictory active entries rather than documenting permanent
  ambiguity here.
- Entry metadata is the source of truth for relationships; diagrams are a fast
  visual map.

## Maintenance

- Last groomed: never
- All manual and helper writes cooperate on `.locks/refresh.lock`. Never remove
  a lock automatically by age or PID; verify abandonment before manual recovery.
- Release a manual lock before running helper mutators. If creation saved an
  entry but refresh failed, retain its path/ID and run refresh/check, not new.
- Groom when a category exceeds roughly 20 active entries, duplicate topics
  appear, review dates are overdue, or active guidance conflicts with evidence.
