# Getting started

These instructions use a source checkout and **Bun 1.5.0 or newer**. Run
`bun install --frozen-lockfile` from the checkout first. For a copy that runs
without a checkout, use the [portable build guide](../docs/portable-build.md).

## Open the browser editor

On Linux with `/proc/self/fd` available, run the following from the checkout.
Choose an existing directory for the project. The editor can create dot-local's
storage there if it is a new project.

```sh
bun run build:editor
bun run start --project /path/to/project
```

Open `http://127.0.0.1:3210`, or the URL printed by the CLI. Leaving out
`--project` opens the current directory. `bun run editor` is an alias for
`bun run start`. `bun run build:editor` also produces `dist/editor-cli.js`.
Keep the writable editor on loopback. Use `--port 0` to pick an available port.

Open **Sources & index** to browse your records. Choose **New view** and a view
type to start a diagram. If you already have suitable objects, **Fill with
existing objects** lets you preview and reuse them. The
[visual editor guide](../docs/visual-editor.md) covers the workspace and editing
controls.

## Connect an MCP client

### Use the checkout in OpenCode

Run `bun run build:server`, then open the checkout in OpenCode. The included
[OpenCode configuration](../.opencode/opencode.json) launches `dist/cli.js` over
stdio. The [full-text example](../examples/fulltext.config.json) selects this
checkout's object files and index, supplies the file progress and memory
sections, and disables embeddings unless local settings override it. Rebuild
the server after source changes if you use this entry point.

### Use your own project over stdio

Build the server with `bun run build:server` from the checkout. In your MCP
client, set the command to `bun`, arguments to the absolute path to
`dist/cli.js` followed by `serve --profile ordinary-capture`, and the working
directory to the project you want to use. For OpenCode V2, merge an entry like
this into the project's configuration and replace both paths:

```json
{
  "mcp": {
    "servers": {
      "dot-local": {
        "type": "local",
        "command": ["bun", "/path/to/dot-local/dist/cli.js", "serve", "--profile", "ordinary-capture"],
        "cwd": "/path/to/project"
      }
    }
  }
}
```

To use full-text search without loading a model, set `embeddings.provider` to
`disabled` in that project's `.local/.config.yaml`. See
[configuration and file stores](storage-and-maintenance.md#configure-a-project)
for a complete example. The checkout's example JSON points back into the
checkout, so use project-specific settings for another project's sources.

You can also let a stdio client launch the source entry point. From the checkout,
the following command uses the same example data in inspection-only mode. A
stdio MCP process speaks to the client over stdin and stdout; it does not open
a browser or provide an interactive terminal prompt.

```sh
bun src/cli.ts serve --config examples/fulltext.config.json --profile strict-read-only
```

`bun run start:stdio` uses [`object-mcp.config.json`](../object-mcp.config.json),
which selects local ONNX embeddings instead.

### Connect to the editor over HTTP

With editor assets built, run:

```sh
bun run start --project /path/to/project --mcp --tool-catalog core
```

Connect a Streamable HTTP MCP client to `http://127.0.0.1:3210/mcp`. The
endpoint shares the editor's host and port. It is off by default and requires a
project host; legacy editor `--storage` mode does not expose it. The `core`
catalog does not include the file-progress or task tools used below. Omit
`--tool-catalog core` to use the default `full` catalog, and enable the file
adapters you need in the project configuration.

## Choose a profile and tool catalog

| Standalone CLI profile | When to use it |
| --- | --- |
| `ordinary-capture` | Keep project records with checksum guards. |
| `planning` | Keep guarded discovery and plan records. The profile does not authorize implementation. |
| `strict-read-only` | Inspect existing sources without writing sources or caches. Source-backed file reads remain available when configured; indexed file search and diagram tools are unavailable. |

An explicit capture or planning profile enforces checksums. For integrations
that omit the profile, inspect the live concurrency policy before assuming
the same guards apply. With no `detail` or routing input,
`dot_local_capabilities` defaults to a summary. When exposed, its deprecated
`structree_capabilities` alias defaults to full detail only on the `full`
catalog and to a summary on other catalogs.

The profile controls allowed operations; the catalog filters which tools the
client sees. `full` is the default catalog, `core` is a smaller general-purpose
set, and `minimal` focuses on discovery and reads. You can combine catalogs,
for example `--tool-catalog development,knowledge`. See the
[catalog guide](../docs/tool-catalog.md),
[agent interface](../docs/agent-interface.md), and generated
[tool schemas](../skills/dot-local/dot-local/references/tool-schemas.md).

## Try a first MCP session

1. Call `dot_local_capabilities` with `{}`. Check the host profile, available
   tools, and source visibility before interpreting an empty result.
2. For existing Markdown progress, call
   `progress_files_list({"mode":"source","limit":20})`. This reads the sources
   without relying on a ready index. For structured work, use `tasks_get` if
   you know a task ID, or `tasks_query` with a project or queue filter.
3. To start a Markdown work log on a writable host with file progress enabled,
   send this tool call from a client that exposes `progress_files_create`:

   ```json
   {
     "name": "progress_files_create",
     "arguments": { "title": "Investigate a flaky local test", "routing": "source" }
   }
   ```

   Save the returned `PG-*` ID. Use `progress_files_read` to reopen the record
   and keep notes and evidence in that same file. To change its status, call
   `progress_files_transition` with `id`, the current state as `from`, the
   desired state as `to`, and a `note` explaining the change. Use
   `routing: "source"` to update only the standalone record.

The [file adapter reference](../skills/dot-local/dot-local/references/file-adapters.md)
explains file reads, refresh, search, and lifecycle rules. See
[workflows](workflows.md) for structured tasks, project memory, and diagrams.
