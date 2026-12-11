# Storage doctor and unavailable view placements

Run the application doctor from the project directory, with no flags:

```sh
bun run doctor
```

It discovers the nearest project, diagnoses existing native sources and diagram
storage, backs up and repairs provably stale view placements, and checks the
result. It also completes recoverable interrupted diagram transactions before
deciding which objects are missing. It never creates a missing project or source
collection and does not open the editor, a provider, a watcher or a SQLite index.
In repair mode it also converts legacy native `relations.dependsOn` string-array
records to typed dependencies, per diagram storage: selection comes from a fresh
engine preview restricted to diagnosed records, originals are backed up
(hash-verified) in the diagram storage tree, and writes go through confined
checksum-guarded files under the shared cross-process coordination lock with the
workflow claim fence enforced — actively claimed records are refused and
reported, never overwritten. The conversion reads sources through a read-only
file-backed scan (no framework runtime: no database, embeddings, sync or
mutation recovery is constructed); `--check` performs no conversion and writes
nothing. The diagram doctor phase detects legacy diagram artifacts but does not
convert them; use the [explicit diagram conversion](planning/mcp.md#explicit-legacy-conversion).
For unavailable manifest system pins (`RETIRED_SYSTEM_PIN`), `--repair` unpins
only unused, explicitly retired secondary systems, using the same guarded,
backed-up manifest commit as placement repairs. It never unpins a primary pin,
a still-referenced pin or an unknown operator profile. Retired primary pins and
still-referenced retired systems need explicit conversion, not automatic unpinning.

For an installed/built checkout, the equivalent invocation from the project is:

```sh
bun /path/to/opencode-dot-local/dist/cli.js doctor
```

Maintenance is part of the main CLI. After running `bun install` inside the
[portable distribution](portable-build.md), use the same commands from the
project directory:

```sh
bun /path/to/portable/cli.mjs doctor --check
bun /path/to/portable/cli.mjs repair --help
bun /path/to/portable/cli.mjs recover --help
```

`doctor-cli.ts`, `repair-cli.ts`, and `recovery-cli.ts` are internal command handlers;
they do not need to be distributed or invoked as separate executables. The
`bun run doctor`, `bun run repair`, and `bun run recover` scripts all use `src/cli.ts`.

## Selecting diagnosis or repair

| Invocation | Behavior |
| --- | --- |
| `bun run doctor` | Discover the current project and repair recoverable diagram storage. |
| `bun run doctor --check` | Diagnose the same project without changing source files or writing backups. |
| `bun run doctor --project /path/to/project` | Diagnose and repair the selected project. |
| `bun run doctor --root /path/to/storage --repair` | Repair one explicitly selected existing diagram storage. |
| `bun run doctor --root /path/to/sources --checks root,inventory` | Existing source-only diagnostic mode; no diagram repair. |
| `bun run doctor --help` | Display all options. |

Discovery works from subdirectories and stops at the nearest nested repository
boundary. It honors the editor's configured native source root and local config
override. Normal project storage is `.local/.diagram`, including admitted child
models below `.local/.diagram/.models`. Legacy `.local/.local.yaml` storage is
recognized. If both layouts exist, select the intended existing storage
explicitly. Malformed configuration is reported instead of guessing a writable
target. An explicit primary `.local/.diagram` selection retains its owning
project's native source configuration.

Explicit `--root` or `--checks` invocations retain diagnostic-only behavior
unless `--repair` is supplied. `--check` and `--repair` are mutually exclusive.
The existing `--budget-ms` bounds source diagnostics; it does not interrupt a
source transaction after publication has started. Use `recover doctor --root
<directory>` through the same CLI for minimal root and inventory diagnosis.

## Explicit source repair and recovery

Diagram doctor handles recoverable view placements. Source repair takes an
explicit byte-level request, emits a plan for review, and requires approval before
applying that plan:

```sh
bun /path/to/portable/cli.mjs repair plan --root /path/to/sources < request.json > plan.json
bun /path/to/portable/cli.mjs repair apply --root /path/to/sources --approve < plan.json
bun /path/to/portable/cli.mjs repair rollback --root /path/to/sources --approve < plan.json
```

Requests support `replace`, `draft`, `patch`, and `salvage`; replacement data and
patch inserts are base64 encoded. Planning leaves sources untouched. Applying
checks the exact plan, approval, source checksums, and writer coordination before
committing. Rollback restores a replaced source from its backup; neither path
silently rebuilds indexes. A stale plan is blocked. Run `repair --help` for the
options and exit codes.

Read-only recovery bypasses application configuration and indexing, including
when configuration or source metadata is malformed:

```sh
bun /path/to/portable/cli.mjs recover list --root /path/to/sources
bun /path/to/portable/cli.mjs recover read --root /path/to/sources --path broken.md --limit 4096
bun /path/to/portable/cli.mjs recover doctor --root /path/to/sources
```

Reads return exact bytes as base64 and optionally decoded text. These commands
never initialize missing roots or modify source files.

## Why `VIEW_HAS_HIDDEN_SOURCES` occurs

The editor reads authoritative node, relationship and view files, then omits
placements whose objects are unavailable from its visible projection. It retains
their original stored geometry. A regular view save rejects a rewrite that would
discard those retained entries.

The same protection applies to the All view. Its source file is normally
`views/%40all.yaml` under the diagram storage. Even when the missing nodes are
not visible, their saved geometry can prevent another All-view placement from
being changed. Rebuilding an index recreates the projection from those same
source files and does not remove the stale placement.

The doctor distinguishes these cases:

| Stored data | Automatic action |
| --- | --- |
| Placement for a provably absent diagram entity | Back up and remove the placement. |
| Edge placement with an absent relationship, unavailable endpoint, or missing raw occurrence | Remove its unusable presentation when absence is proven. |
| Hint or generated membership for a missing occurrence | Remove the stale hint/membership. |
| All-view geometry for a missing entity or relationship | Repair the All layout as well as saved views. |
| Archived/deleted native object or a relation hidden by lifecycle state | Retain its placement and report that the source must be restored/unarchived. |
| Unobserved native identity with an incomplete source scan | Retain it and report incomplete evidence. |
| Malformed diagram source, duplicate identity, unsafe route or conflicting journal | Block automatic cleanup and report the problem. |

Known native identities use the same identity calculation as the editor. Raw
source observations retain lifecycle-hidden records. Missing native directories,
partial records, conflicting identities and graph errors cannot establish that
a native object or relation has disappeared. A missing pure diagram identity
can be established independently from its complete diagram inventory.

Canonical object and relationship sources are retained. Repair operates on view
presentation. In particular, an orphan relationship source can be restored later
even when its unusable view geometry has been cleaned up.

## Backups and consistency

For every changed view, the JSON report includes its `path`, `backupPath`, and
the removed node, edge, hint and membership IDs. Exact original view bytes and
the original model manifest are saved under:

```text
.local/.diagram/.doctor-backups/<repair-id>/
```

The backup directory also contains `manifest.json`, recording the model revision,
original paths, backup paths and before/after checksums. Unaffected YAML values,
comments and formatting are retained where the YAML editor supports them; the
backup always retains the exact original bytes.

The repair takes the existing diagram writer lease, reads and validates the
source inventory, writes durable exclusive backups, then repeats the source
observation. Changed files or native evidence invalidate the plan. Source
changes and one model revision increment are committed through the existing
checksum-guarded, durable transaction journal. Backup writes are completed before
the source transaction and are kept outside its journal so ordinary editor
recovery continues to understand an interrupted repair.

A backup failure leaves the source files unchanged. A conflicting source write
is not overwritten. Interrupted source publication keeps the normal recovery
journal. Symlink redirection and changed discovered-child routes block repair;
an outside hardlink alias is not rewritten in place. The doctor rechecks the
result, and a second successful run makes no additional changes or backups.

After repair, reload the editor so it adopts the new revision. The saved backups
are available for deliberate recovery while the editor is stopped; replacing an
entire view with an old backup after further edits would also replace those later
edits.

## Report and exit status

The existing source-diagnostic report is retained. Application mode adds `mode`
and a `diagram` section:

- `diagram.status`: `ok`, `repaired`, `findings`, `blocked`, or `not-applicable`.
- `diagram.repairs`: completed view repair receipts and exact backup locations.
- `diagram.findings`: problems that remain or repairs proposed by `--check`.
- `diagram.recoveredTransactions`: previously pending source transactions completed.
- `diagram.storageCount`: model storages inspected.

Exit codes are 0 for a completed diagnosis without unresolved errors, 1 for an
invalid request, 2 for unresolved source errors or diagram findings, and 3 for an
incomplete/blocked diagnosis. A completed diagram repair can coexist with a
nonzero result from another probe. Inspect the sections rather than assuming
that every source was repaired because one view was fixed.

For example, a `.local`-only archive may contain file bindings to project
documents outside the archive. Missing bound files remain source-validation
findings; they do not justify fabricating documents or deleting valid native
objects.

## Verified reproduction

The supplied November 28 storage contained 216 diagram entities, 263 diagram
relationships, 726 complete native records and 29 saved views. Its All layout
retained 18 geometries for diagram entities that no longer existed.

The no-argument doctor changed only `views/%40all.yaml` and the storage manifest,
advanced revision 47 to 48, and saved byte-exact originals. A repeat run returned
`diagram.status: "ok"`, with no findings or additional repairs. All other existing
files and routing symlinks remained unchanged.

Separate disposable copies of the actual model were opened using the production
repository and model service. The original rejected both an existing All-view
placement edit and General node creation with placement using
`VIEW_HAS_HIDDEN_SOURCES`. The repaired copy committed both operations. Closing
and reopening retained the new node and both geometry changes. The deliverable
archive contains only the repair, not those verification edits.

The source-only path also has focused regressions for damaged derived SQLite
bytes, archived relations, incomplete native observations, malformed/duplicate
sources, stale memberships, exact backups, legacy manifests, source conflicts,
path redirection, interrupted transaction recovery and ordinary editing after
reopening. Private model data and the supplied archive are not repository files.
