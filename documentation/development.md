# Development and verification

Use Bun 1.5.0 or newer and run `bun install --frozen-lockfile` from the checkout.

| Command | What it checks or builds |
| --- | --- |
| `bun run check:skills` | Skill metadata, local references, unique IDs, and cross-skill dependencies |
| `bun run check:schemas` | Whether committed domain schemas, MCP tool schemas, and workflow routes match the source |
| `bun run check` | Skills, schemas, Biome, TypeScript, the test suite, and stdio MCP smoke |
| `bun run build` | Regenerates MCP references and builds the server, model library, and editor |
| `bun run smoke:build` | Builds the checkout and exercises the compiled stdio server |
| `bun run smoke:editor` | Builds and exercises the compiled editor, then runs selected HTTP, GLSP, and estimation tests without driving a browser |
| `bun run check:model` | Checks freshness of the built model library |
| `bun run smoke:portable` | Builds and exercises the portable CLI and editor |

The [GLSP editor workflow](../.github/workflows/editor-smoke.yml) runs a selected
set of integrity, storage, MCP, and editor checks. To check interactions in
Chromium, set `CHROMIUM_PATH` and run `bun run smoke:browser`. Editor-agent
browser checks are separate: `bun run smoke:editor-agent` runs both the UI
fixture checks and the compiled host smoke with a local ACP fixture. Neither
verifies interoperability with a live OpenCode runtime or a model provider.
These browser checks are separate from `check`. See the [package scripts](../package.json)
for the exact suite membership and [skill evaluations](../skills/evaluations.md)
for behavioral skill checks.

## Find the code behind a feature

- [`src/lib`](../src/lib/AGENTS.md) is the reusable storage, search, embeddings,
  graph, and MCP layer.
- [`src/subsystems`](../src/subsystems/) owns domain schemas and workflows;
  [`src/subsystems/base`](../src/subsystems/base/) owns shared graph vocabulary.
- [`src/diagrams`](../src/diagrams/) contains the editor, HTTP, GLSP, and diagram
  tools. [`src/app`](../src/app/) connects those services to project sources.

When changing a public tool, update its registration and schema, relevant
behavior tests, and the matching skill reference. See the
[diagram architecture guide](../docs/diagram-architecture.md) for boundaries and
compatibility rules. The [performance reports](../docs/performance/README.md)
cover editor measurements; the [large-graph benchmark](../docs/large-graph-benchmark.md)
reports source scan and traversal costs separately. For historical context, see
the [implementation review](../docs/review-2026-11-10.md) and
[tool exercise review](../docs/tool-exercise-review-2026-11-11.md).
