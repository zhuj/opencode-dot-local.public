# MCP tool catalogs

Choose a catalog when starting a dot-local MCP host. Omit `--tool-catalog` to
keep `full`, which exposes all tools supported by that host and workflow profile.
The original 60-name `core` allowlist is unchanged.

| Catalog | Choose it for |
| --- | --- |
| `minimal` | Read-only tool discovery, project/work context, object get/get-many/list/search, reference resolution, and semantic lookup. |
| `knowledge` | Structured memory, Markdown memory, knowledge graph reads, and semantic queries and validation. |
| `development` | Structree sources, project intent, task queues, progress and verification, and plan/change decisions. |
| `modeling` | Diagram and ArchiMate discovery, model and view editing, prepared changes and receipts, layout, and export. |
| `management` | SAFe planning and outcome history, work readiness, diagram-based estimation and planning. |
| `maintenance` | Source validation, diagnostics, repair and rollback, object history, and diagram index maintenance. |

All smaller catalogs include `dot_local_capabilities`. The six task catalogs use
explicit tool names, not prefixes. They do not automatically expose newly
registered tools or every operation in a subsystem. Use `full` if you need the
complete typed CRUD or host-extension surface.

## Combine catalogs

Pass one comma-separated value to expose the **union** of the selected catalogs.
Order and duplicate names do not change the selection. Names are case-sensitive;
whitespace around a name is ignored. The value accepts at most 16 entries and
256 characters. Empty entries, unknown names, and mixing `full` with any other
name are configuration errors.

```bash
# Search memory and work with project intent and tasks over stdio.
bun src/cli.ts serve --tool-catalog development,knowledge

# Inspect existing sources without starting a writable runtime.
bun src/cli.ts serve --profile strict-read-only --tool-catalog minimal,knowledge

# Work on models and planning in the same editor MCP endpoint.
bun run start --project /path/to/project --mcp --tool-catalog modeling,management
```

## Availability and permissions

The catalog is fixed when the server is composed. Change it by restarting the
host with a different selection. The editor's option applies to its `--mcp`
endpoint; it does not change the editor's internal agent catalog.

Catalogs filter tools, not permissions, resources or runtime initialization. A
selected tool is only available if the host registers it and the workflow profile
permits it. For example, the strict-read-only profile still suppresses mutating
tools, diagram tools require a model service, and Markdown memory tools require
the file memory adapter. SAFe observations remain append-only. Use
`dot_local_capabilities` and the client's tool list to see what is available on
the running host.
