# Compare two MCP tool catalogs offline

From the repository root, run:

```bash
bun scripts/compare-tool-catalogs.ts BEFORE.json AFTER.json [COUNTS.json]
```

`BEFORE.json` and `AFTER.json` are complete MCP `tools/list` result objects, not JSON-RPC envelopes. Each must have a `tools` array. The optional `COUNTS.json` is a flat map from tool name to a caller-provided aggregate call count, not a log or a list of calls. The script only reads the supplied inputs. It does not contact a server, call tools, collect or store usage, or change any catalog.

## Prepare a complete pair

1. For each baseline, use the intended host client's tool listing for the server and scope you want to compare. Record the host, server version, negotiated MCP protocol version, visibility scope and any active filters separately from the fixtures. For a like-for-like comparison, hold those factors constant except for the change being evaluated.
2. Start a `tools/list` request without a cursor. Append each page's `tools` to one array. If the result has `nextCursor`, pass that opaque value as the next request's `cursor`. Stop only when a successful page omits `nextCursor`. If a request fails, a cursor repeats, or the catalog changes while you are paging, restart the export rather than comparing a partial result.
3. Save one `{ "tools": [...] }` object per baseline after completing pagination. Do not include cursors, credentials, private data, tool call arguments or tool results. Review the definitions and names for sensitive data. If your host cannot export all pages, do not use a partial list or strip its cursor to bypass validation.

Completeness is a property of the export, not something the script can prove when a cursor is missing. Different hosts or visibility scopes can expose different catalogs. A missing entry is not by itself evidence that the server removed a tool.

## Example

`BEFORE.json`:

```json
{"tools":[{"name":"old_lookup","inputSchema":{"type":"object"}},{"name":"lookup","inputSchema":{"type":"object"}}]}
```

`AFTER.json`:

```json
{"tools":[{"name":"lookup","inputSchema":{"type":"object","properties":{"id":{"type":"string"}},"required":["id"]}},{"name":"status","inputSchema":{"type":"object"}}]}
```

`COUNTS.json`:

```json
{"old_lookup":12,"lookup":0}
```

The report shows two tools in each listing (105 and 157 serialized bytes), `status` added, `old_lookup` removed, and `lookup` changed under `inputSchema`. It reports 12 supplied calls, flags the removal of `old_lookup` despite observed usage, and distinguishes the explicit zero for `lookup` from no supplied count for `status`.

## Read the report

- `before` and `after` show the tool count and UTF-8 size of the compactly reserialized `tools` array, including all its fields. This is an estimate of listing size, not the size of the original files, wire messages, or a host's model context in tokens.
- `added`, `removed`, and `changed` are ordered by case-sensitive tool name. Changes classify `inputSchema`, `outputSchema`, `description`, and `annotations` separately. Object key order is ignored at all levels; array order and field presence are preserved. Other fields are not compared. Schemas are compared as parsed JSON, not checked for validity, normalized for semantic equivalence, or judged for compatibility. Text suggesting deprecation is not authoritative and is not interpreted by the script.
- `usage` is present only when counts are supplied. `providedTools` and `totalCalls` include every provided entry, including `unknownTools` (names absent from both snapshots, not printed). `observedZero` and `unreported` are disjoint lists from the union of snapshot names; `usedRemoved` lists removed tools with a supplied positive count. Zero is evidence only about the observed population and period. Missing data is not evidence of zero usage. Supply comparable aggregates if you have them; the script does not establish coverage or verify their origin.

These are review signals, not a compatibility or release verdict. No tool is deprecated, consolidated, or removed automatically.

## Validation and exit codes

Each input is limited to 4 MiB of UTF-8 JSON and 64 nested object/array levels. Catalog entries must have unique names of 1–128 ASCII letters, digits, underscores, hyphens, or dots. `inputSchema` must be an object with root `type: "object"`. Optional `outputSchema` must be a JSON object with a string `$schema` if present; it may describe an object, an array, a primitive, or use no root `type` (for example, `anyOf`). Legacy protocol versions may expose a wrapped object schema for the same output, so a protocol-version change can appear as schema drift.

Descriptions must be strings and annotations must be objects with correctly typed standard hints if present. Any top-level `nextCursor` (even `null`) is rejected. JSON object keys may not repeat. Counts must be nonnegative safe integers, and their sum must also fit within the safe integer range (up to `9007199254740991`).

Exit `0` writes one JSON report to stdout, even when differences are found. Exit `1` writes a JSON error to stderr for unreadable, incomplete, malformed, or oversized input. Exit `2` reports invalid CLI usage. Error output includes a code and, when applicable, an input role (`before`, `after`, or `counts`) and field category, not file paths, cursor values, or input contents. Successful reports print tool identifiers, field categories, and aggregate figures, not definitions or per-tool count values.
