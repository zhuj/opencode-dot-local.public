# dot-local for OpenCode

Dot-local gives a project a place to keep its notes, plans, tasks, and diagrams.
You can work with them in a local browser editor or let OpenCode and other MCP
clients read and update them. The records live in files under `.local/` by default.

## What you can do

- **Pick up where you left off.** Search project notes, record decisions, and
  keep a work log that you or an assistant can come back to.
- **Plan and track work.** Organize tasks into queues, add dependencies and
  completion criteria, and use estimation trees or a Gantt view to plan the work.
- **Model and explain a system.** Draw architecture, processes, and data flows.
  Reuse objects across views, link requirements to tests, and share views as SVG
  or Mermaid.

## Get started

From this checkout, install the dependencies with **Bun 1.5.0 or newer**:

```sh
bun install --frozen-lockfile
```

**Open the editor** on Linux. Replace the path with the project you want to edit:

```sh
bun run build:editor
bun run start --project /path/to/project
```

Open <http://127.0.0.1:3210>. Start with **Sources & index** to browse saved
records, or choose **New view** to draw a diagram.

**Use dot-local in OpenCode.** Run `bun run build:server`, then open this checkout
in OpenCode. The included configuration connects to this checkout's data with
embeddings disabled in the example config. Try calling `dot_local_capabilities`
with `{}` to see which tools and sources are available. The
[setup guide](documentation/getting-started.md) shows how to connect a different
project or an MCP client over HTTP.

## Documentation

Start with the [documentation index](documentation/README.md) for walkthroughs,
feature guides, and technical references.

<a id="upgrade-a-v2-project-to-storage-layout-v3"></a>
<a id="validation-and-maintenance"></a>

For an existing vault, see [storage and maintenance](documentation/storage-and-maintenance.md),
including [how to upgrade from v2](documentation/storage-and-maintenance.md#upgrade-a-v2-project-to-storage-layout-v3).
