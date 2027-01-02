# Storage and maintenance

## Where project data lives

| Default source | What belongs there | MCP tools |
| --- | --- | --- |
| `.local/.progress/` | Markdown work logs and checkpoints | `progress_files_*` |
| `.local/.memory/` | Markdown notes and findings for future work | `memory_files_*` |
| `.local/objects/` | Native records such as requirements, decisions, tasks, and structured memory | Typed CRUD, `objects_*`, and the owning subsystem's tools |
| `.local/objects/graph/<owner>/` | Shared graph objects and relationships | Subsystem source tools and `diagram_*` |
| `.local/models/<model-id>/` | Model settings and saved views | `diagram_*` |

The file adapters and the native registry are separate. A Markdown work log
does not appear in `progress_resume`, and a file memory entry does not appear
in `memory_recall`. Use the tools for the record you already have. The default
native search index is `.local/.cache/index.sqlite`. Rebuild indexes and
materialized output from the sources; do not use them as source backups.

## Configure a project

Without `--config`, the CLI and editor read the built-in defaults and the
project's optional `.local/.config.yaml`. Standalone MCP uses its working
directory as the project directory; the editor takes `--project`. With explicit
`--config`, relative object and SQLite paths in the JSON resolve from the file's
directory. Local YAML paths resolve from the project directory, and the YAML
overrides the JSON. The editor resolves a relative `--config` filename against
the selected project.

Use the following in a project's `.local/.config.yaml` for full-text search
and both Markdown file adapters:

```yaml
embeddings:
  provider: disabled
progressFiles:
  enabled: true
memoryFiles:
  enabled: true
```

Without explicit JSON, the application enables file progress by default.
File memory must be enabled in configuration. If you pass `--config`, include
the adapter sections you need in the JSON or the local YAML. A source directory
alone does not enable its MCP tools. Relative file adapter paths resolve
against the project directory.
Built-in embedding defaults select local ONNX. Run the application only with
project configuration you trust: it can select native SQLite extensions,
embedding providers and endpoints.

The `.local` directory and file adapter roots can be linked to existing permitted
directories within the project or your home. Managed native collections and model
directories use direct paths. Startup does not create routing symlinks. Keep using
the logical project paths and restart running sessions after relocating roots.
See the [storage layout reference](../skills/dot-local/dot-local/references/storage-layout.md)
for link setup and constraints.

## Refresh and inspect indexes

If cached results miss a newly edited file, read it by ID or path first. For
progress, `progress_files_list({"mode":"source","limit":20})` can read without
opening a cache. Check `sourcePresent`, `scanComplete`, `scanTruncated`, and
`scanIssueCount` before interpreting a count. To use cached discovery, check
`progress_files_index_status` or `memory_files_index_status` for lexical readiness,
then refresh the relevant store if needed. Use `embeddings: false` on the refresh
call to skip embedding backfill. Memory refresh also regenerates routing blocks
in its source `index.md` files.

Semantic and hybrid search need a configured provider and indexed embeddings.
The [search and embeddings reference](../skills/dot-local/dot-local/references/search-and-embeddings.md)
covers readiness, backfill limits and optional reranking. The
[validation and pagination reference](../docs/tool-improvements.md) explains
`objects_validate` reports, continuation tokens, and how to distinguish a
complete scan from a partial result.

## Local journals and Git

Ordinary writable `serve` creates `.local/.gitignore` or updates a recognized older
generated copy. The generated rules exclude caches, SQLite sidecars, request and
transaction journals, and other runtime files. They leave custom rules and
already-tracked files alone.

The defaults for completed request receipts are:

```yaml
journalRetention:
  enabled: true
  maxCount: 1000
  maxAgeDays: 30
```

Each journal retains up to `maxCount` completed receipts, younger than
`maxAgeDays` from `recordedAt`. Use positive integer limits, or set `enabled: false`
to keep completed receipts indefinitely. Pending writes and recovery backups
are outside this policy. An exact request is replayable while its receipt is
retained. After expiry, check the source before retrying; the same request ID
may be treated as new.

Native object soft-deletes have separate retention. A writable `serve` process
collects them after seven days by default. Set `garbageCollection.retentionDays`
to change that interval, or `garbageCollection.enabled: false` to turn it off.
Archives do not expire under that policy. Find archived and soft-deleted records
in `objects_list_hidden`, and use their current checksum with `objects_unarchive`
or `objects_undelete`. File progress and file memory are outside this policy.
See [object lifecycle and retries](../docs/object-lifecycle-retries.md).

## Diagnose storage problems

From a built checkout, start with a read-only check:

```sh
bun dist/cli.js doctor --check --project /path/to/project
```

`doctor --repair` can back up and repair recoverable diagram storage. `doctor`
with no flags discovers the project and can also repair it; use `--check` when
you only want a diagnosis. For suspected misplaced v3 records, use the offline
`doctor preview-placement` command. See [Storage Doctor](../docs/storage-doctor.md)
for commands, backup locations, and limits.

Use `objects_validate` or `bun run validate` for structured source validation.
For file progress or memory, use the matching [file adapter diagnostics](../skills/dot-local/dot-local/references/file-adapters.md).
Use `recover` with an explicit existing `--root` for read-only inventory and
exact bytes even if the configuration is broken. `repair plan` reads a JSON
request from stdin. `repair apply` and `repair rollback` read the exact plan
from stdin and require `--approve`. See
[source repair and recovery examples](../docs/storage-doctor.md#explicit-source-repair-and-recovery)
and the [server operations reference](../skills/dot-local/dot-local/references/server-operations.md)
for validation, materialization, and recovery commands.

Ordinary writable stdio `serve` and the project editor refuse owner-bound
vaults. The staged owner-bound editor composition is not a public startup
option. Inspect the existing vault and recorded coordinator; do not remove
ownership metadata or redirect the lock to bypass the refusal.

## Upgrade a v2 project to storage layout v3

Stop every writer, including MCP servers, editors, and background sync tools.
Startup can detect v2, but it will not move an existing v2 vault. From a built
checkout, run:

```sh
bun dist/cli.js doctor migrate --project /path/to/project
bun dist/cli.js doctor --check --project /path/to/project
```

In an installed portable copy, use `bun cli.mjs` with the same arguments. From
the source checkout, you can preview the standalone migration without writing:

```sh
bun dist/migration/261217-v2-to-v3.mjs /path/to/project/.local
```

The upgrade stages `.local.v3`, renames the original directory to `.local.old`,
then activates the new store as `.local`. It refuses to start if either sibling
already exists. It carries regular files outside the managed layout forward at
their original relative paths, ignores empty `.placeholder` files, and records
matching version and history in `.config.yaml` and `.migration.yaml`.

If `.local.v3` remains or `.local.old` exists without a live `.local`, stop
writers and inspect both copies before restarting. Startup also refuses a
backup next to a live store if the two live metadata files do not confirm
the v2-to-v3 publication. This layout upgrade does not enroll the vault
for owner-bound writes.

Keep `.local.old` until you have checked the records and views. To roll back
before writing to v3, stop all writers, move the new `.local` aside, restore
`.local.old` as `.local`, and use the previous release. Keep the stores separate.
