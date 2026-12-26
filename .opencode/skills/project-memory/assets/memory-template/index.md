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
`implements`, `constrains`, `motivated_by`, and `validated_by`. Follow stored
outgoing IDs through source reads; the file adapter has no traversal tool.
Lifecycle changes and inverse links require deliberate writes.

| From | How it informs other categories |
|---|---|
| Investigations | Resolve into Lessons or lead to Decisions. |
| Lessons | Generalize into Approaches or establish invariants in Rules. |
| Decisions | Establish Rules or change Architecture and Interfaces. |
| Domain | Shapes Architecture. |
| Architecture | Defines the boundaries for Interfaces. |
| Environment | Constrains Approaches and Operations. |
| Security | Constrains Architecture, Interfaces, and Rules. |
| Testing | Validates Rules and Interfaces. |
| Approaches | Are put into practice in Operations. |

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
_No entries yet._
<!-- project-memory:entries:end -->

## Recent Changes

<!-- project-memory:recent:start -->
_No entries yet._
<!-- project-memory:recent:end -->

## Cross-category Notes

- Add only high-value navigation notes that do not belong to one entry.
- Resolve contradictory active entries rather than documenting permanent
  ambiguity here.
- Entry metadata is the source of truth for relationships; diagrams are a fast
  visual map.

## Maintenance

- Last groomed: never
- Record and routing writes cooperate on `.locks/memory-refresh.lock`; coordinate
  scaffold setup separately. Verify abandonment before manual recovery; never
  remove a lock by age or PID alone.
- Release a manual lock before running MCP mutators. If creation saved an
  entry but refresh failed, verify its path/ID, repair the reported route if
  authorized, then refresh and diagnose instead of creating it again.
- Groom when a category exceeds roughly 20 active entries, duplicate topics
  appear, review dates are overdue, or active guidance conflicts with evidence.
