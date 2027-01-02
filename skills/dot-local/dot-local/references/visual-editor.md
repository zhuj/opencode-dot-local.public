# Visual editor

Use the Eclipse GLSP editor to inspect project models, native sources, views,
and derived tables. The editor serves its browser application, JSON API, and
GLSP WebSocket on one port. The separate dot-local MCP connection uses stdio.

## Start the intended project

From the dot-local checkout:

```bash
bun run build:editor
bun dist/editor-cli.js --project /path/to/project --config object-mcp.config.json
```

Open the URL printed by the executable. It binds to `127.0.0.1:3210` by default;
use `--port 0` for a free port. `--config` is optional and resolves relative to
the selected project. Keep `dist/editor-cli.js` and its adjacent `dist/editor/`
assets together. Non-loopback binds expose a writable editor without
authentication; prefer loopback and an SSH tunnel for remote access.

The old editor's `--open`, browser `--read-only`, and dedicated PI board are not
part of GLSP. For source-only access use MCP `--profile strict-read-only`, which
does not expose diagram tools. Use `safe_pi_board` and the native SAFe tools for
PI planning and observations; a modeled SAFe node is not an authoritative
planning record or outcome measurement.

## Edit the right source

- **Sources & index** opens schema-backed Markdown records and derived Studio
  tables. Save a native record with its source checksum. Use domain workflow
  tools when an edit requires claims, lifecycle transitions, or SAFe observations.
- Canvas moves, routes, and filters change a model's presentation, not the
  referenced Markdown. Diagram edits use the model revision and checksum.
- New managed models share the project's native records by default, with
  distinct views and caches. An isolated model has its own native sources.
- File-backed project memory and progress are separate from native diagram
  nodes. Use `memory_files_*` and `progress_files_*` for their records.

In a repository checkout, `docs/visual-editor.md` documents mount options and
recovery; `docs/glsp-mcp.md` documents `diagram_*` inputs and effects. These are
repository paths, not paths relative to an installed skill. On a connected host, use the live MCP
tool schemas to check actual availability and argument bounds.
