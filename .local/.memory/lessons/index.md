# Lessons

> Observed, non-obvious project learnings from real work.

**Put here:** surprising behavior, non-trivial fixes, failed attempts, environment surprises, and task post-mortem insights with evidence.

**Do not put here:** generic advice, unresolved hypotheses, mandatory policies, or raw logs.

This index owns immediate entries and child-folder routes, not all descendants.
Missing indexes never hide files. Only valid active entries are current guidance;
invalid entries remain inspectable. Generated blocks are repairable routing maps.

## Relationship Map

<!-- project-memory:graph:start -->
```mermaid
flowchart LR
  N0["An observed client path can hide a strict server boundary (lessons)"]
  N1["Configuration layering: defaults, --config file, and the local YAML override (decisions)"]
  N0 -->|relates to| N1
```
<!-- project-memory:graph:end -->

## Entries and Child Folders

<!-- project-memory:entries:start -->
## Entries

### Active (8)

| Entry | Summary | Category | Topics | Scope | Tags | Updated |
|---|---|---|---|---|---|---|
| [Avoid no-op visibility resets during deferred diagram rendering](diagram-deferred-filter-clear.md) | A deferred panel render may run after a user starts connecting objects: skip clearing an already empty filter because canvas.setVisibility cancels active gestures (src/diagrams/client/canvas.ts:1659, main.ts:578, scripts/smoke-edge-label-connections.ts:220; confirmed in three concurrent Chrome runs at bf70706 with working-tree changes). | `lessons` | — | `src/diagrams/client/main.ts`<br>`src/diagrams/client/canvas.ts`<br>`src/diagrams/client/view-ui.ts` | `diagrams` `gestures` `filters` | 2026-12-24 |
| [Identify diagram tools by kind and type origin across models](diagram-type-identity.md) | Cross-model preferences need the node/edge kind, system ID and local type ID, not the composed ID that changes with the primary system; keep the current ID for activation and drag (src/diagrams/composition.ts:234, src/diagrams/profiles.ts:430, src/diagrams/__tests__/palette-shortcuts.test.ts:89, working tree at bf70706). | `lessons` | — | `src/diagrams/client`<br>`src/diagrams/composition.ts` | `diagrams` `palette` `type-origin` | 2026-12-24 |
| [An observed client path can hide a strict server boundary](20261020-183200-observed-path-can-hide-strict-server-boundary.md) | The MCP call path used by an agent client discarded keys the server never saw, so an unknown field appeared accepted and dropped even though the server's own boundary rejects excess properties; observed behavior must be isolated from server behavior before a defect is attributed. | `lessons` | — | `src/lib/mcp-input.ts`<br>`src/lib/registry.ts`<br>`src/lib/json-repair/name-mapper.ts`<br>`test/mcp.test.ts`<br>`docs/llm-ergonomics-proposal.md` | `mcp` `transport` `attribution` `tooling` | 2026-10-20 |
| [A registered schema must provide the base fields the index binds](20261019-194601-decoded-values-need-finiteness.md) | A registered schema must provide every base field the index binds; the registry refuses such a registration by name, and a decoded value must be finite at any depth. | `lessons` | — | `src/lib/registry.ts`<br>`src/lib/types.ts`<br>`src/lib/sqlite/index.ts`<br>`src/lib/sqlite/filter.ts`<br>`src/lib/framework.ts` | `registry` `validation` `data-integrity` `reconciliation` | 2026-10-20 |
| [Revision identity must match source identity equivalence](20261020-064501-revision-identity-must-match-source-identity.md) | Revision identity must match source identity equivalence; the revision table uses the source key collation, so every spelling that resolves to the same row shares one revision. | `lessons` | — | `src/lib/sqlite/prepared-mutation.ts`<br>`src/lib/sqlite/index-table.ts` | `sqlite` `concurrency` `optimistic-concurrency` `data-integrity` | 2026-10-20 |
| [Ownership and compatibility checks must not rely on LIKE wildcards](20261020-064500-ownership-check-wildcards.md) | Ownership and compatibility checks must not rely on LIKE wildcards or on metadata that cannot express the property they verify; the cache claims only the literal internal prefix and refuses an unsupported conflict policy. | `lessons` | — | `src/lib/sqlite/cache-database.ts`<br>`src/lib/sqlite/migrator.ts`<br>`src/lib/sqlite/fts-index.ts` | `sqlite` `migration` `data-loss` `compatibility` | 2026-10-20 |
| [Diagnostics that quote source text can carry its values to a client](20261020-064502-diagnostics-may-quote-source-text.md) | Diagnostics that quote source text carry its values to a client; the vault codec parses YAML without the pretty error mode, so a parse failure reports a position and a reason only. | `lessons` | — | `src/lib/vault/codec.ts`<br>`src/lib/filesystem.ts`<br>`src/lib/mcp.ts` | `security` `privacy` `diagnostics` `yaml` | 2026-10-20 |
| [Unique-constraint comparison must cover conflict policy, not just shape](20261019-194602-unique-constraint-semantics.md) | A unique-constraint comparison must cover the conflict policy, not only the shape; the migration reads a comment-stripped declaration and refuses an unsupported policy instead of accepting it. | `lessons` | — | `src/lib/sqlite/migrator.ts`<br>`src/lib/sqlite/table.ts` | `sqlite` `migration` `data-loss` `compatibility` | 2026-10-19 |
| [Flat result namespaces let search metadata shadow source columns](20261019-194600-flat-search-namespace.md) | Search metadata lives in its own namespace and the ranking alias cannot bind to a source column, so a colliding column name can neither corrupt a value nor change the returned document. | `lessons` | — | `src/lib/sqlite/fts-index.ts`<br>`src/lib/sqlite/vector-index.ts`<br>`src/lib/sqlite/table.ts` | `search` `sqlite` `namespace` `ranking` | 2026-10-19 |
| [Periodic recovery can starve behind trailing debounce](20261019-122811-periodic-rescan-debounce.md) | Periodic recovery must make progress independently of the debounce; the watch lifecycle no longer resets periodic work behind a longer debounce. | `lessons` | — | `src/lib/vault/watch-lifecycle.ts`<br>`test/vault-sync.test.ts` | `reconciliation` `debounce` `periodic-recovery` | 2026-10-19 |
<!-- project-memory:entries:end -->

## Grooming Notes

- Review when underlying behavior changes or after about 12 months.
- Preserve superseded and obsolete entries in the generated list.
- Add manual notes only when they improve routing or explain a migration.
