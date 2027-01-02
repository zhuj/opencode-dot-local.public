# Storage doctor and unavailable view placements

Run the application doctor from the project directory, with no flags:

```sh
bun run doctor
```

It discovers the nearest project, diagnoses existing native sources and diagram
storage, backs up and repairs provably stale view placements, and checks the
result. It also completes recoverable interrupted diagram transactions before
deciding which objects are missing. It does not open the editor, a provider,
a watcher or a SQLite index. A writable first visit to an empty `.local` or a
new `--project` initializes the standard layout as described below.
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
| `bun run doctor preview-placement --project /path/to/project` | Review a v3 placement problem offline. No writes, recovery, or migration. |
| `bun run doctor migrate --project /path/to/project` | Run pending layout migrations in order. Stop all project writers before an offline upgrade. |
| `bun run doctor --root /path/to/storage --repair` | Repair one explicitly selected existing diagram storage. |
| `bun run doctor --root /path/to/sources --checks root,inventory` | Existing source-only diagnostic mode; no diagram repair. |
| `bun run doctor --help` | Display all options. |

Discovery works from subdirectories and stops at the nearest nested repository
boundary. It honors the editor's configured native source root and local config
override. Normal project storage is `.local/models/<model-id>/model.yaml`.
Doctor discovers the unbound primary model and checks its admitted siblings.
Project-scoped models share graph records in `.local/objects/graph/`. Use
`--project` for the project and `--root` with `--check` or `--repair` for
explicit standalone diagram storage.
Malformed configuration is reported instead of guessing a writable target.

For one project model, run from its owning project or add `--project <project>`.
Select `--root <project>/.local/models/<id>` with `--check` or `--repair`.
If `.local` is relocated, Doctor accepts the physical model path only when it
matches the owning project's authorized `.local` route, even when the physical
directory is also named `.local`. An ambiguous path is not treated as standalone.
Repair rechecks the selected state, model directory, primary and source binding.
An ordinary revision update does not change admission.

Before any project repair, Doctor applies the same storage-layout checks as
writable startup. It refuses layouts that need migration or manual inspection,
including when a project model was selected explicitly with `--root`. Doctor
repair never upgrades an existing layout or stamps existing source data.
`--check`, explicit standalone storage, and explicit recovery never bootstrap.

Explicit `--root` or `--checks` invocations retain diagnostic-only behavior
unless `--repair` is supplied. `--check` and `--repair` are mutually exclusive.
The existing `--budget-ms` bounds source diagnostics; it does not interrupt a
source transaction after publication has started. Use `recover doctor --root
<directory>` through the same CLI for minimal root and inventory diagnosis.

## Startup maintenance

On first writable access, MCP and the project editor create the registered
source directories under `.local/objects` and the configured source roots of
enabled file adapters. Doctor also does this for a fresh state directory (empty
or containing only `.config.yaml` and/or `.gitignore`), or a missing one with
explicit `--project`. It writes initial v3 metadata, not a migration history
entry. An unbound working directory, a custom object root, `--root` or a
read-only check is not an invitation to initialize. No record, file routing
index, cache or model is required for this step. Normal writable startup can
still open derived caches, and the editor prepares its own model. File adapters
remain independent: absent or disabled adapters are not enabled by bootstrap.

On the admitted legacy project route, writable `serve` (MCP), `sync`,
`status`, and the project editor run storage maintenance before opening the
runtime. They stamp clearly v3 storage that predates version tracking without
recording a migration that did not run. A missing migration mirror can be
rebuilt from the other file if `.local.old` is absent. When a backup exists,
both mirrors must already agree and record the
installed v2-to-v3 publication. Otherwise stop writers and inspect the live
and backup layouts. Conflicting metadata, linked metadata files, and mixed
layouts also require manual inspection.
Startup maintenance runs guarded diagram repairs and reports unresolved
findings on stderr. This pass neither recovers interrupted diagram
transactions nor converts legacy native dependencies. Manual Doctor can
recover admitted model-local journals and convert diagnosed legacy native
dependencies. Shared graph journals require explicit
`diagram-recover --storage` against their exact state directory.
Strict read-only runtime profiles and `doctor --check` make no such changes.
The explicit editor `--storage` mode is not a project layout migration target.

### Storage admission and public routing

A vault with a verified owner record uses that record’s writer coordinator.
Public writable stdio `serve` and ordinary project editor startup refuse
owner-bound vaults rather than falling back to the legacy writer. The
owner-bound editor composition is internal, not an alternate CLI mode.
Normal writable startup for an unmarked vault does not enroll it.

`status` and `sync` can open an admitted owner-bound vault without running
legacy startup maintenance. For a marked vault, explicit `repair apply` and
`repair rollback` use the recorded coordinator, not a legacy lock. Plan review
and approval are still required.

Doctor diagnosis does not require a writable route. Automatic diagram repair
on an owner-bound vault is limited to a directly selected primary model under
the project’s canonical `.local/models/`, with the matching `.local/objects`
vault. A conflicting or unverifiable owner, standalone target, or wider
storage selection can block repair. Inspect the report; do not bypass
admission by selecting a different lock or switching to legacy startup.

## Review misplaced records offline

A complete list describes one collection. It does not prove that all files under
the configured root are in registered directories. For example, if that root is
`.local/objects`, a validation path of `objects/projects/alpha.md` means the file
is physically at `.local/objects/objects/projects/alpha.md`. Copying an enclosing
`objects` directory into the configured root rather than mapping its contents
would produce this shape. The installed `261217-v2-to-v3` step maps known legacy
collections directly to `objects/<collection>`, not through that extra prefix.
An already-v3 marker does not trigger the step or certify file placement. Neither
an empty migration history nor a historical path identifies who created a tree.

**Operator procedure for the reported 50-record case:**

1. Confirm the intended checkout, effective configuration and source root. In
   a read-only session check `dot_local_capabilities({detail:"summary"})`. Its
   `sourceVisibility` checks only names below the redundant prefix, considers up
   to 512 entries and reports up to 12 locations. The revision covers this probe,
   not contents. An incomplete probe gives lower bounds. A negative probe does
   not certify the vault. Do not bootstrap objects or change roots to match files.
2. Request `objects_validate({invalidAsData:true,diagnosticLimit:100,maxBytes:100000})`.
   Inspect both `valid` and `observation.sourceComplete`. If `diagnosticsPage.hasMore`,
   pass its `nextOffset` as `diagnosticOffset` and the current `observation.revision`
   as `expectedRevision`. Restart on drift. Inventory `limit` is independent.
   The legacy error response still carries the report as structured content
   and JSON text; only decode a thrown JSON message if its schema is exactly
   `object-validation-report/v1`. Preserve all other errors.
3. Stop all writers. Use the matching dot-local build and a canonical physical
   project path on Linux with procfs. Run the following from this repository,
   adding `--config <file>` if needed to reproduce the actual configuration:

   ```sh
   bun src/cli.ts doctor preview-placement --project /absolute/project
   ```

   This inspects two observations of the default unlinked v3 layout. It needs
   both matching metadata files. No model, cache, staging tree or backup is
   created. A successful preview exits 0. Incomplete reports exit 3. Example
   excerpts (paths relative to the object root, digest abbreviated):

   ```json
   {"schema":"object-placement-preview/v1","complete":true,"candidateCount":1,
    "candidates":[{"source":"objects/projects/alpha.md","destination":"projects/alpha.md",
      "type":"project","id":"alpha","checksum":"<sha256>","status":"placement-only"}],
    "safety":{"executionSupported":false,"exclusiveWriterVerified":false}}
   ```

4. Reconcile all 50 expected identities individually against source checksums,
   destinations, normalized IDs and resulting references. Compare counts with
   returned rows and inspect every blocker. Limits include 128 candidates, 128
   diagnostics, 512 Markdown files, 16 MiB total and at most 512 KiB per source.
   Stop on missing rows, links, stale observations, pending transactions,
   noncanonical paths, ambiguous IDs or schema failures. A blocked graph cannot
   establish other candidates' safety. Preserve the historical README citation
   even if its target is absent. Check file bindings separately. An ADR without
   an authored decision is not an accepted decision; never synthesize status
   from tags. Review any schema conversion separately from placement.
5. **Stop before moving files.** This release has no relocation executor. Two
   reads and checks for known writer markers cannot exclude arbitrary writers.
   Neither resync nor `salvage` is a substitute. A separately authorized recovery
   needs approval of the exact mapping, exclusive coordination, verified backups,
   unchanged preimages, no-overwrite publication, per-item receipts, interrupted
   operation recovery and verified rollback. On interruption preserve originals,
   staging and journals; establish which effects occurred before any retry.
6. After independently authorized recovery, rerun preview (zero candidates),
   validate all pages and compare the expected IDs and byte checksums using
   `objects_list({type:"project",includeBody:false})` and
   `objects_get({type:"project",id:"alpha"})` for each affected type and ID.
   Check source traces and both relation directions where available. Verify
   search separately after an explicitly authorized refresh. A source-only
   profile does not advertise the optional relation engine.

The [v2 upgrade](../documentation/storage-and-maintenance.md#upgrade-a-v2-project-to-storage-layout-v3) still
requires `doctor migrate` with earlier writers stopped. Migration implementations
are separate from Doctor and are only executed when a version step is needed.
Each script must publish matching version and history in both metadata files
before returning success. Steps are offline by default. Only a script reviewed
as safe with other running hosts and recoverable after interruption may use
the `YYMMDD-vN-to-vM.online.mjs` name for startup. The history ID omits the
extension and the `.online` suffix.

The v2 converter checks destination names on the staging filesystem before
copying file contents. If names alias there, it stops before publishing the
stage or moving the original. Publishing a completed stage by rename is a
logical cutover, not a power-loss durability guarantee.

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
silently rebuilds indexes. A stale plan is blocked. See the
[storage admission rules](#storage-admission-and-public-routing) and run
`repair --help` for options and exit codes.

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
.local/models/<model-id>/.doctor-backups/<repair-id>/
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

A repair that depends on native source absence takes the native writer lock
inside the diagram leases, before its decisive rescan and through backup and
commit. If the native lock cannot be acquired, Doctor defers that repair
without changing the view or writing a backup. Check mode and repairs that
do not depend on native absence do not take the native lock. Explicit native
conversion reacquires the applicable diagram leases without replaying journals
and holds them through backup and publication.

Doctor does not replay shared graph journals, even in manual repair mode. A
pending shared journal blocks that model’s Doctor repair before backups or
view changes. Stop the storage writers and use
`bun src/cli.ts diagram-recover --storage <exact-project-state-directory>`
against the state directory that owns the journal (`<project>/.local` for a
direct layout, or the physical state directory if relocated), not the model
directory. Then rerun Doctor. Use the matching `--config`
if the writer used a custom native configuration. With a clean shared graph,
manual Doctor can still recover an admitted model’s own journal; startup does
not replay either kind.

When the native vault is a sibling of model state, joint writes can instead
leave a journal at `<project>/.transactions/prepared.json`. Doctor leaves that
journal and its sources untouched. Stop project writers and use
`diagram-recover --storage <project>/.local/models/<id>` for the owning model,
with the writer’s matching `--config` if it used one. Then rerun Doctor.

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
