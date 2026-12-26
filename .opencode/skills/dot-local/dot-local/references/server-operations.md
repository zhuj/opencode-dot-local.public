# Server operations and recovery

## Contents

- [Discover the effective host](#discover-the-effective-host)
- [Select and compare tool catalogs](#select-and-compare-tool-catalogs)
- [Run the inspected checkout](#run-the-inspected-checkout)
- [Open the visual editor](#open-the-visual-editor)
- [Validate and materialize](#validate-and-materialize)
- [Diagnose before repairing](#diagnose-before-repairing)
- [Plan and apply source repair](#plan-and-apply-source-repair)
- [Recover without the main runtime](#recover-without-the-main-runtime)
- [Maintain the implementation contract](#maintain-the-implementation-contract)

## Discover the effective host

Use [capability discovery](access-and-effects.md#use-the-implemented-surface)
to inspect the effective host. Prefer `dot_local_capabilities` to the deprecated
`structree_capabilities` alias when both are advertised.

Inspect `fileBackends.memory` and `fileBackends.progress` for actual enablement,
source/cache locations, lifecycle values, source mutation, indexed-search and
cache-creation availability. These fields describe the configured file surfaces;
they do not merge them into the structured registry. Strict-profile file writers
and indexed search are absent from the advertised inventory.

The registry's sources, separate memory/progress file roots, SQLite caches,
generated graph and operation journal have different ownership. Do not treat a
cache rebuild as a source repair or assume `objects_*` validates PG/PM files.

The CLI composition enables validation, diagnosis and, outside strict-read-only,
materialization and source-repair tools. A custom host using the reusable library
may expose only generic object tools. A disabled/failed optional writer or index
does not turn a source-backed read into evidence that writes/indexed search work.

`optionalRuntime` describes the native writer/index, not every backend. Mounted
model services can support prepared presentation changes, view source rules and
authored domain writes without a ready native writer. A mixed `structree_*`,
`diagram_*_source` or planning tool may be available for an authored operation
while its native path remains blocked. Native planning decisions, conversions
that write native records and native index rebuilds still need that runtime.
Check the actual operation, source owner and guards; per-file-backend readiness
and restrictions are independent.

## Select and compare tool catalogs

`--tool-catalog` on stdio `serve` and the editor's `--mcp` endpoint selects
server tool exposure at startup, not the editor's internal agent catalog.
`full` is the unchanged compatibility default. `core` is the unchanged
60-name exact allowlist; it does not include `objects_get_many` or the object
lifecycle tools. The six opt-in allowlists also use explicit names, not prefixes:

| Catalog | Focus |
| --- | --- |
| `minimal` | Read-only discovery, context, generic reads and lookup |
| `knowledge` | Structured and file memory, knowledge graph and semantic queries |
| `development` | Structree, project intent, tasks, progress and verification |
| `modeling` | Diagram and ArchiMate reads and writes, prepared changes, layout and export |
| `management` | SAFe, work readiness, diagram planning and estimation |
| `maintenance` | Validation, diagnostics, repair, object history and index maintenance |

Pass a single comma-separated value such as `development,knowledge` for the
union. Names are case-sensitive; surrounding whitespace, order and duplicates
do not affect selection. The string is limited to 256 characters and 16
entries. Empty and unknown entries are invalid; do not combine `full` with
another catalog. A different selection requires a host restart. Each compact
allowlist includes `dot_local_capabilities`. Catalogs filter tools only; they
do not mount backends, initialize the runtime, filter resources or grant
permissions. Verify exact tools and schemas in the connected inventory.

For an authorized offline comparison, use
`bun scripts/compare-tool-catalogs.ts BEFORE.json AFTER.json [COUNTS.json]`
from the repository root. Export complete MCP `tools/list` result objects, not
JSON-RPC envelopes. Use matching client scope and protocol version; follow each
`nextCursor` until it is absent, then save one `{ "tools": [...] }` per export.
Restart interrupted or inconsistent exports. The script rejects any top-level
`nextCursor`; stripping it cannot make a partial export complete. Review for
sensitive data. Optional counts must be approved aggregates, not raw logs,
arguments or results.

The comparison reads only those files, reports tool counts, serialized
tool-array bytes and schema, description and annotation changes, and does not
contact a host or change a catalog. Missing counts are not observed zeroes.
Differences do not determine compatibility, deprecation or token cost.

## Run the inspected checkout

Use these commands only in this repository or an installation exposing its
entry points. The package declares Bun >=1.4.3; inspect the pinned manifest and
lockfiles for the actual dependency/toolchain contract.

```bash
bun src/cli.ts serve --config examples/fulltext.config.json --profile ordinary-capture
bun src/cli.ts serve --config examples/fulltext.config.json --profile planning
bun src/cli.ts serve --config examples/fulltext.config.json --profile strict-read-only
bun src/cli.ts status --config examples/fulltext.config.json --profile strict-read-only
```

The fulltext example disables embeddings and enables both file adapters.
The root `object-mcp.config.json` enables ONNX embeddings and both file adapters.
`bun run start:stdio` selects that root config for stdio; `bun run start` runs
the editor entry point. For stdio without `--config`, the built-in defaults
apply, plus an existing working-directory `.local/.config.yaml`.
MCP file tools are disabled when their family section is absent. Do not assume
an unqualified MCP launch uses the fulltext example.

Capture/planning profiles enforce structured checksum guards for the session;
they do not alter config files or authorize work. Strict read-only serves
existing sources without persistent source/index/model-cache writes and refuses
`sync`. File search needs a cache and is unavailable in that profile; file
list/read/context remain source-backed. Ordinary `status` initializes/reconciles
the runtime and is not the strict status operation.

`serve` uses stdio. Keep protocol stdout free of logs. Relative file-adapter
roots use the application project working directory. The framework's configured
object/cache paths resolve through its config loader, so inspect effective
locations rather than inferring all paths from one relative string.

## Open the visual editor

The editor is an additional executable; it does not replace the stdio MCP server.
Build its browser assets and launch it from this checkout:

```bash
bun run build:editor
bun dist/editor-cli.js --project /path/to/project --config object-mcp.config.json
```

Open the printed URL. The frontend, HTTP API and GLSP WebSocket share a port.
Use `--port` to select it; keep the generated `dist/editor/` assets next to the
executable. Use MCP `--profile strict-read-only` for source-only inspection.

The editor uses guarded native writes and a separate derived Studio index.
It does not grant claims or change the ownership of file-backed progress or
memory. See the [visual editor reference](visual-editor.md) for current
configuration, storage and recovery instructions.

## Validate and materialize

| Operation | Behavior |
| --- | --- |
| `objects_validate({})` | Validate structured sources without writes; return a compact summary and bounded diagnostics |
| `objects_materialize({ check: true })` | Compare generated output without publishing; return bounded drift and a manifest summary |
| `objects_materialize({})` | Publish data-only artifacts into the host-selected output directory; return a bounded report |
| `bun src/cli.ts validate --config FILE` | Source validation without starting the MCP/index runtime |
| `bun src/cli.ts materialize --config FILE --check` | CLI drift check; optional `--out DIR` chooses the inspected output |
| `bun src/cli.ts materialize --config FILE` | Publish generated output |
| `bun run gate:materialization` | Strict validation plus a non-writing drift check; partial objects do not pass |
| `bun run watch:materialization` | Long-running development watcher that writes generated output |

Use the MCP report's `valid`, `counts`, `observation`, and page metadata before
making completeness claims. `counts.complete` counts fully decoded objects;
`observation.sourceComplete` reports vault discovery/read coverage. A fully read
but invalid/partial document can leave source coverage complete while validation
fails. Observations are non-transactional and do not assess test execution.

Both MCP tools accept these report options:

| Argument | Contract |
| --- | --- |
| `inventory` | Default false; true returns a combined complete-object then partial-object page |
| `includeBody` | Default false; requires `inventory: true` to request Markdown bodies |
| `offset`, `limit` | Inventory offset defaults to 0; limit defaults to 20, range 1..100 |
| `diagnosticOffset`, `diagnosticLimit` | Diagnostic offset defaults to 0; limit defaults to 20, range 0..100 |
| `maxBytes` | Default 32,768; range 4,096..262,144 UTF-8 bytes of serialized `CallToolResult`, including both text/structured copies and excluding outer JSON-RPC framing |
| `expectedRevision` | Prior `observation.revision`; required for any nonzero page offset |

`objects_materialize` additionally accepts `driftOffset` (default 0) and
`driftLimit` (default 20, range 0..100). Use `check: true` for its pagination or
`expectedRevision`; requests that could republish during continuation are rejected
before materialization. Publishing-mode receipts, including failed publication
attempts, report `pagination.continuationAllowed: false` and set every section's
`nextOffset` to null. Their `hasMore` and omission counts still describe the
returned content. Follow `pagination.restart` by starting a new `check: true`
observation with all offsets at 0 and no prior `expectedRevision`; then continue
using the check report's revision. Validation and check reports advertise
`pagination.continuationAllowed: true`.

Start with `objects_validate({ inventory: true, limit: 20 })` only when an
inventory is needed. Continue with its `inventory.nextOffset` and
`observation.revision` as `offset` and `expectedRevision`, preserving the intended
options. Use `diagnosticsPage.nextOffset` with `diagnosticOffset`, or
`driftPage.nextOffset` with `driftOffset`. A changed observation returns
`SOURCE_CHANGED`; restart at offset 0 rather than combining different revisions.
Each call freshly validates the whole collection. Output pagination does not
reduce source scanning or narrow duplicate/relationship checks.

Inspect each page's `returned`, `total`, `hasMore`, `omittedItems`,
`omittedDetails`, and `complete`, plus `output.truncated` and `output.byteLimited`.
A later terminal page is not a complete collection report. Oversized entries
carry `detailsOmitted`, `reason`, and, for inventory, `omittedFields`; their
identity/source may also be omitted at a small budget. Raise the budget or use a
known-object read for full details. Do not treat omitted detail as absent data.
`output.returnedBytes` measures the stated tool-result boundary.
Malformed report arguments produce a fixed bounded schema diagnostic without
echoing caller-supplied field names or values.

The MCP manifest is a summary: `sources`, `outputs`, and `ownedOutputs` are
counts, with `detail: "summary"`. Full materialized artifacts and the programmatic
validation/materialization APIs retain their complete data. `clean: false`
remains an MCP error result even when drift details are paginated or omitted.

The default generated directory is `.local/.materialized` under the working
directory, independent of the structured source root `.local/objects`.
Materialization does not execute generated modules. Graph CLI reads import
`graph.ts`, so inspect/trust a snapshot before using
[materialized graph operations](../SKILL.md#load-only-the-reference-needed).

The strict server disables the materialization operation, including its check
argument, because the registered operation is a writer. Use its validation tool
for source diagnosis; a separately authorized CLI check is a separate execution.
Do not interpret an unavailable server operation as a permission to bypass its
restriction.

Source validity, generated-output freshness, graph coverage, executed tests and
owner acceptance are independent. Keep diagnostics, partial counts and command
exit status with any result claim. Use the matching file doctor for PG/PM trees.

## Diagnose before repairing

`objects_status({})` is the runtime/index snapshot; `objects_doctor` runs
bounded read-only probes against host-owned paths. Probe names are
`root`, `inventory`, `config`, `source-validation`, `cache` and
`materialization`. Defaults are root/inventory. Optional limits are
`budgetMs` (1..30,000), `maxEntries` (1..1,000) and
`maxDirectories` (1..100).

A doctor probe reports status and coverage separately. `ok` with limited
coverage is not an exhaustive clean bill of health; blocked, failed and
not-checked remain explicit. Probes never apply their suggested actions.

The application CLI discovers the current project without a root argument:

```bash
bun run doctor
bun run doctor --check
```

Bare `doctor` diagnoses existing sources and repairs provably stale diagram
placements, including the All view, with exact original backups. It can complete
an interrupted diagram transaction before examining missing placements. Use
`--check` for source diagnosis without repair. Archived native sources remain
protected; incomplete source evidence, malformed records, duplicate identities
and conflicting journals block automatic cleanup. Neither mode initializes
absent storage or opens an editor/index runtime. Read `diagram.repairs`, backup
paths, remaining findings and the overall exit code separately: a completed
diagram repair can coexist with unrelated source-validation findings.

Explicit trusted roots retain the earlier source-only diagnostic mode unless
`--repair` is supplied:

```bash
bun src/cli.ts doctor --root /path/to/project/.local/objects --checks root,inventory
```

Use `--config`, `--cache` and `--out` only to identify the intended files for
matching optional probes. These are diagnostic locations, not configuration
changes. Inspect actual issues before choosing bounded source repair, cache
recovery or an ordinary authorized refresh.

## Plan and apply source repair

Use raw repair only for an explicitly scoped recovery need. Normal work and
memory updates belong to their validated lifecycle APIs.

| Tool | Contract |
| --- | --- |
| `objects_repair_plan` | Inspect a confined source path and return a bounded checksummed plan for `replace`, `patch`, `draft` or `salvage`; does not modify source bytes |
| `objects_repair_apply({ plan, approved: true })` | Apply the exact reviewed plan under its source/backup checks |
| `objects_repair_rollback({ plan, approved: true })` | Roll back a supported replacement plan only while its checked preconditions still hold |

Replacement uses `sourcePath`, `payloadBase64` and optional
`expectedChecksum`. Patch uses byte-offset edits with `deleteBytes` and
`insertBase64`; offsets are not character indexes. Draft creates a new path;
salvage copies to `destinationPath`. Draft/salvage identity assurance remains
unverified. Inspect the returned exact before/after checksums, size, action ID,
payload and backup path before application.

`approved: true` represents actual authority for that plan; it is not an
approval request or a way to manufacture permission. Existing authorization
for the same repair scope can satisfy it. Changing the plan requires reviewing
the new concrete scope.

The repair receipt reports source commitment and `indexState: "not-updated"`.
Validate the repaired source separately and refresh the derived view only when
appropriate. Preserve operation journals/backups and reconcile active writers;
raw administrative repair is outside workflow claim fencing and rejects the
internal operation-journal namespace. Repair failure need not expose detailed
source bytes, so retain the plan and diagnostic context for investigation.

The equivalent CLI accepts JSON on stdin:

```bash
bun src/repair-cli.ts plan --root /path/to/source-root < repair-request.json
bun src/repair-cli.ts apply --root /path/to/source-root --approve < reviewed-plan.json
bun src/repair-cli.ts rollback --root /path/to/source-root --approve < reviewed-plan.json
```

Use existing inspected files, not placeholder requests. Application and rollback
are source mutations; they are never startup or read-only investigation steps.

## Recover without the main runtime

When config, registry, native cache or optional runtime initialization fails,
`src/recovery-cli.ts` provides bounded raw list/read access with an explicit
existing root. It does not need the main registry/model/index runtime:

```bash
bun src/recovery-cli.ts list --root /path/to/source-root --limit 100
bun src/recovery-cli.ts read --root /path/to/source-root --path objects/work-items/known-id.md --text utf8-fatal
```

List/read support `--offset`, `--limit` and `--expected-revision`.
Read text decoding is optional; UTF-8 fatal decoding preserves invalid-byte
diagnostics instead of silently accepting corruption. Inspect completeness,
revision and error details. Raw readability does not establish schema validity
or a trustworthy identity.

The package also exposes reusable `/recovery`, `/source-repair` and
`/cache-recovery` modules. Their public APIs are application integration points,
not automatically advertised MCP tools. Inspect those modules before writing a
consumer; do not invent a cache-recovery command or run the private worker as a
user-facing CLI.

## Maintain the implementation contract

When extending dot-local, update the relevant application registration/schema,
focused behavior test and this skill's matching reference together.
Use the effective runtime inventory to verify dynamically generated per-type
tools. Keep `src/lib` generic; application file adapters, domain schemas and
workflow rules belong outside that boundary.

Prefer one source-derived tool/config inventory and a CI consistency check over
hand-maintained duplicate lists. Preserve compatibility identifiers intentionally;
a branding change alone is not a storage migration. Report unsupported adapters,
optional features and validation gaps instead of making a skill claim exceed
the executable contract.
