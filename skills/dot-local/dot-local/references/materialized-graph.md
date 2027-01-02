# Materialized graph and local CLI

Use source-backed MCP reads for current relationships. A materialized graph is
a disposable snapshot for local lookup, diagrams, coverage and diffs. It does
not replace Markdown sources or establish execution evidence.
For current semantic purpose and test-definition paths, use `objects_trace`
when advertised; see [semantic traceability](owner-index.md#reference-directory). That query reads
sources directly and does not require materialization. The snapshot coverage
command below remains a separate structural report.

The commands below follow the repository’s graph CLI implementation.
Use them only in an inspected dot-local checkout or a project that actually
exposes these scripts. An arbitrary consumer repository does not necessarily
contain `src/cli.ts`. Discover the installed executable/project scripts first.

## Read an existing trusted snapshot

The supplied CLI read commands load `<out>/graph.ts`, normally
`.local/.materialized`, without initializing the framework. Loading
that generated TypeScript module executes an import: use trusted output only.

```bash
bun src/cli.ts lookup --file src/service.ts --root project --strict
bun src/cli.ts impact --of adr:adr-example --depth 3 --include-retired=false
bun src/cli.ts coverage --origin scenario_acceptance_criteria --evidence acceptance_test --kind justifies
bun src/cli.ts diagram --of adr:adr-example --kinds depends,justifies
bun src/cli.ts diff --base snapshots/before --compare snapshots/after
```

Replace sample IDs and paths with observed values. `lookup` requires an explicit
binding root. The first four commands accept `--out`; `impact` accepts
`--kinds`; `coverage` accepts `--require-active=true`; `diagram` accepts
`--types` and `--title`. Inspect the installed CLI help before depending on them.

The supplied `diff` convention is exit 0 equal, 2 different, 1 error. Other
listed read commands use 0 success and 1 error. Reusable package exports are `@local/object-mcp/graph-tools` (`lookupByFile`,
`impactReport`, `traceability`, `renderMermaid`) and
`@local/object-mcp/graph-diff` (`diffGraphs`); confirm actual availability.

## Assess freshness

Use `objects_validate({})` for a compact source-validation summary, or
`objects_materialize({ check: true })` for a bounded drift report when the host
exposes that operation. Inspect `observation.sourceComplete`, `valid`, partial
counts, and output/page completeness separately. The MCP manifest contains
counts, not the full artifact inventory. These bounded MCP projections do not
change the programmatic APIs or generated graph contents.

Request inventory explicitly with `inventory: true`; bodies require
`includeBody: true`. The default report budget is 32,768 UTF-8 bytes for the
entire serialized tool result, including text and structured copies. Use the
prior `observation.revision` as `expectedRevision` for nonzero inventory,
diagnostic, or drift offsets. Continuation freshly revalidates the collection
and rejects changed observations. Materialization pagination requires
`check: true` and never repeats publication. Publishing-mode receipts, including
failed publication attempts, set `pagination.continuationAllowed: false` and all
`nextOffset` values to null while retaining honest omission counts. Follow
`pagination.restart` to begin a new check observation at offset 0 without the
publication revision, then continue with the new check revision. Inspect explicit
detail omissions before interpreting an item. See
[report arguments and bounds](tools-administration.md#objects_validate-and-objects_materialize).

When the inspected checkout supplies it, `bun run gate:materialization` performs
strict validation and a non-writing drift check. Optional `--config` and `--out`
select the intended vault/output. The documented exit values are 0 clean,
2 invalid/partial/drift, and 1 invocation/configuration/runtime error.

A pass applies to the checked state only. On failure, qualify snapshot answers
or use authoritative reads. Regenerate only within actual write authorization.
`bun run materialize` and `watch:materialization` write output; the watcher is a
development process, not an MCP tool or a CI assertion. Do not start it as an
automatic prerequisite for answering a question.

Structural coverage and a clean drift gate do not establish that behavior was
implemented, tests ran, or an owner accepted the result.
