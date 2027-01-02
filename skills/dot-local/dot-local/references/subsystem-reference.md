# Dot-local subsystem reference

Historical **MCP** input and structured-object field reference for the compatibility profile at `64a5d0e`. It does not inventory the current server or standalone CLI commands.

Choose the matching subsystem in the [MCP subsystem catalog](owner-index.md#mcp-subsystem-catalog).

For the current built-in reference, find the exact tool in the [schema index](tool-schemas.md).
Read its signature and description first. Follow the input link for constraints and the
output link only for result fields. A missing output schema does not mean no result.
Registration does not establish availability on a running host.

The historical host reported 176 tools and 16 registered object types. Current
families and bounds vary by catalog, profile and optional runtimes. Use live
`tools/list`, `structree_schema`, `objects_definitions` and `dot_local_capabilities`
for the current contract. In a repository checkout, `docs/glsp-mcp.md` describes
`diagram_*`; do not resolve that repository path against an installed skill base.

## Reading the catalog

- An argument or nested member marked `?` may be omitted. `null` is a value, not omission. `Array<T>` and `Record<string, T>` describe JSON arrays and maps. Stored timestamps are strings on the wire.
- Schemas describe input shape. Tool descriptions and workflow guides explain runtime conditions, including checksums, claims and lifecycle gates.
- Source: MCP `tools/list` and `objects_definitions({})` from checkout `64a5d0e`, with both file adapters enabled in a disposable compatibility-profile project. Other profiles and custom hosts can omit tools or change configured bounds. Check `dot_local_capabilities({})` and the actual MCP schemas when invoking tools.

See [Object model](object-model.md), [File adapters](file-adapters.md), and for task operations load skill `dot-local:dot-local-tasks`.
