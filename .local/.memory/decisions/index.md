# Decisions

> Historical rationale for meaningful choices among alternatives.

**Put here:** context, selected option, alternatives, consequences, authority, migration, and supersession.

**Do not put here:** routine implementation details, current structure alone, or unresolved exploration.

This index owns immediate entries and child-folder routes, not all descendants.
Missing indexes never hide files. Only valid active entries are current guidance;
invalid entries remain inspectable. Generated blocks are repairable routing maps.

## Relationship Map

<!-- project-memory:graph:start -->
```mermaid
flowchart LR
  N0["Configuration layering: defaults, --config file, and the local YAML override (decisions)"]
  N1["Activate the structree MCP server in an OpenCode V2 session (operations)"]
  N0 -->|relates to| N1
```
<!-- project-memory:graph:end -->

## Entries and Child Folders

<!-- project-memory:entries:start -->
## Entries

Active entries: 3

| Entry | Summary | Category | Status | Topics | Scope | Tags | Updated |
|---|---|---|---|---|---|---|---|
| [Configuration layering: defaults, --config file, and the local YAML override](20261020-144500-configuration-layering.md) | The standard CLI's optional .local/.config.yaml overrides built-in defaults and --config; the default object root is .local/.structree and the default SQLite index is .local/.cache/index.sqlite. The dated decision below preserves the earlier layout. | `decisions` | `superseded` | — | `src/lib/config.ts`<br>`src/cli.ts`<br>`.local/.config.yaml`<br>`object-mcp.config.json`<br>`examples/fulltext.config.json`<br>`README.md` | `configuration` `precedence` `layout` `local-override` | 2026-12-18 |
| [Configuration layering and default storage paths in v3](configuration-layering-v3.md) | The CLI applies built-in defaults, then --config JSON (relative to its file), then optional .local/.config.yaml (relative to the project); v3 defaults to .local/objects for authoritative objects and .local/.cache/index.sqlite for the derived SQLite index. | `decisions` | `active` | — | `src/lib/config.ts`<br>`src/lib/__tests__/config.test.ts`<br>`README.md`<br>`.local/.progress/2026-12-18-1907-review.md` | `configuration` `precedence` `layout` `local-override` | 2026-12-18 |
| [Storage layout v3 separates canonical objects from model views](20261218-1909-storage-layout-v3.md) | Since commit 6c2f2e9 (2026-12-17), the default object root is .local/objects with direct object and per-model directories and no generated links; v2 projects require the offline migration script before starting the v3 runtime. | `decisions` | `active` | — | `src/subsystems/layout.ts`<br>`src/lib/config.ts`<br>`dist/migration/261217-v2-to-v3.mjs`<br>`README.md` | `storage-layout` `v3` `migration` `breaking-change` | 2026-12-18 |
| [Storage directory controls access to colocated derived caches](20261023-103635-storage-directory-access-boundary.md) | User decision: a database cache beside its source files shares the storage directory access boundary; do not add cache-specific chmod/chown restrictions. | `decisions` | `active` | — | `src/lib/sqlite`<br>`src/lib/vault`<br>`.local/.progress/2026-10-22-2117-review.md` | `sqlite` `cache` `permissions` `storage-boundary` | 2026-10-23 |
<!-- project-memory:entries:end -->

## Grooming Notes

- Review after about 12 months or when a replacement choice is proposed.
- Preserve superseded and obsolete entries in the generated list.
- Add manual notes only when they improve routing or explain a migration.
