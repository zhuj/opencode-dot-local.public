# Storage layout and symlinks

## Logical paths remain the source contract

Use configured logical paths, not names inferred from a tool prefix. In a
managed v3 project these are the defaults below `.local/`:

| Source | Location and ownership |
| --- | --- |
| Native records | `objects/<collection>/<id>.md`, e.g. `work-items`, `task-queues`, `memories` and `safe-*` collections |
| Authored graph | `objects/graph/<owner>/nodes/` and `edges/`; e.g. the `archimate4` profile uses `archimate`, not a folder named after its pin |
| Cross-domain graph | `objects/graph/shared/` contains `nodes/`, `edges/`, `annotations/` and `edge-attributes/` |
| Model | `models/<model-id>/model.yaml` holds identity, settings, pins and scope |
| View | `models/<model-id>/views/<encoded-view-id>.yaml` holds presentation, not another copy of the semantic source. Use the logical view ID with MCP. `@all` is virtual, even when its layout is saved. |
| Independent file adapters | `.progress/` holds timestamped PG records; `.memory/` holds category-based PM records. Check that each is enabled. |

Project-scoped models share sources, not layouts. Confirm the model and storage
IDs and scope before following a source: isolated models and custom vaults can
use different roots. Do not append another `objects/` to an object root.
Cache data, transaction journals and generated output are not source records.

V3 needs no generated symlink routes. Do not reconstruct them, work out of a
backup or try to migrate on startup. If an older layout is detected, report
the mismatch. A version-matched offline migration requires separate authority.

## Existing user-managed links

Where supported, existing links can relocate `.local`, configured stores,
file-adapter topic/category directories or individual records. Do not assume
the same rules for managed collection, graph or model directories. Resolve the
complete link chain: the target must remain inside the selected project or the
current process user's home directory. A path that merely starts with the same
text as home is not inside it. A link under home that resolves outside both
authorized roots is rejected. Relative symlinks work under the same rule.

File-adapter configuration and record arguments remain logically confined to the
project/store. Home access is available through the configured storage route;
tool calls do not accept an arbitrary home path or another project root. The
application does not create aliases, move existing records, or migrate storage
automatically. The target directory/file must exist before linking; dangling
links are not creation instructions.

## Reads, discovery and editing

MCP tools and the editor read the same linked sources. Automatic editor discovery
recognizes relocated memory and progress stores, including in read-only mode,
without creating absent sources or caches. Classification follows the logical
path: linking `lessons/` to a directory named differently under home still gives
its records the `lessons` category.

Scans retain logical paths and their existing budgets. Directory cycles, unsafe
targets and unreadable sources remain diagnostics; they do not become a complete
empty result. Multiple aliases to one record can still expose a duplicate
identity, which must be resolved instead of arbitrarily selecting an alias.

Checksum-guarded updates to a linked regular source file replace the target bytes
atomically while preserving the symlink. Staging occurs on the target filesystem,
so home and project may be on different filesystems. Deleting or renaming a linked
record changes its logical link entry and leaves the shared target file intact.
Directory links do not cause deletion to remove an entire external directory.
Do not replace a link with a new file accidentally during manual editing.

Configured source roots, cache paths and coordination routes are bound for their
active session. A changed root target or replaced coordination file invalidates
that binding instead of silently switching stores or acquiring a different lock.
Directory/file routes are also rechecked during guarded reads and publication.
Reopen the server/editor after intentionally relocating a configured root or its
cache/lock route. Existing checksum, approval, claim, repair and
read-only requirements still apply; a supported path is not write authorization.

## Configuration, caches and generated output

An authorized `.local/.config.yaml` can reside behind a link. Its relative paths
continue to resolve against the project, not the physical configuration directory.
Project storage gets the fixed project/home policy automatically. An authored
`allowedSymlinkRoots` setting cannot widen that application boundary.

SQLite caches and locks can reside under authorized relocated directories.
Database sidecars stay beside the resolved database. Source and cache placement
must still satisfy the existing separation rules. Initialization rejects a
database, lock or SQLite sidecar that aliases an authored Markdown file, including
through a hardlink, before SQLite can modify it. A cache path or lock route
retargeted during a session requires reopening it.

Standalone repair keeps its recovery files and coordinator in the store's parent
directory. When the selected store is the project root itself, it keeps them in
that project instead of placing them outside the authorized project boundary.

Validation and materialization follow authorized source links and preserve logical
source provenance. A generated output directory such as `.local/.materialized`
can be relocated, but its generated entries remain subject to strict ownership
and no-descendant-symlink checks. Physical aliases must not place generated output
over source directories, individual source files or bound project files. Check
mode remains non-writing; publication remains atomic per file, with the manifest
last, rather than a whole-directory transaction.

## Reusable library boundary

The application supplies home/project authorization. Generic library callers
retain strict descendant behavior unless their trusted host supplies
`allowedSymlinkRoots` to `ConfinedFilesystem` or the corresponding service options.
`FrameworkConfig.sync.allowedSymlinkRoots` carries the same generic policy into
structured storage. No home-directory knowledge is embedded in `src/lib`.

`resolveAllowedPath` and `resolveAllowedPathSync` resolve authorized paths,
including a missing tail when explicitly requested. They do not pin a descriptor;
use the confined filesystem for guarded reads and mutations. Setting
`followSymlinks: false` with authorized roots permits the configured root route
while retaining strict descendant entries, as generated output requires.

An explicitly configured external vault in a custom generic host retains that
host's policy. Never infer that a different or older host implements the
application's home relocation rule merely because it uses the same tool names.
