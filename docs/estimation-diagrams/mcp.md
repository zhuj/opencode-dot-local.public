# Estimation MCP tools

The estimation subsystem adds eleven `diagram_estimation_*` tools to the default
**full** catalog. They use the existing model service, entities, relationships,
source storage, validation, and concurrency guards. The **core** catalog retains
its existing compact generic graph tools; omit `--tool-catalog core` when using
the focused estimation tools.

Start stdio with the project's normal configuration, for example:

```bash
bun src/cli.ts serve --config examples/fulltext.config.json --profile ordinary-capture
```

Or serve the editor and MCP together:

```bash
bun run start --project /path/to/project --mcp
```

The HTTP MCP endpoint is `http://127.0.0.1:3210/mcp` with the default listener.
These are the application's runtime tools; there is no new MCP process or
separate estimation database to configure.

## Tool map

| Tool | Mode | Purpose |
| --- | --- | --- |
| `diagram_estimation_create` | Write | Atomically create a root entity and an Estimation tree view inside an existing model. |
| `diagram_estimation_get` | Read | Read the estimation forest or a subtree, hierarchy, cross-links, external endpoints, and rollups. |
| `diagram_estimation_add_node` | Write | Create a typed node and optional parent relationship, with optional sibling insertion and view inclusion. |
| `diagram_estimation_update_node` | Write | Change a title or semantic properties; set `branchSide` with `viewId` for presentation only. |
| `diagram_estimation_set_estimate` | Write | Set all three SP inputs together, or clear the triple with `points: null`. |
| `diagram_estimation_reparent` | Write | Move a subtree while retaining node IDs, its existing parent-edge ID, and cross-links. |
| `diagram_estimation_reorder` | Write | Set a parent's complete child order without changing its membership. |
| `diagram_estimation_link` | Write | Add `depends-on`, `requires`, or `relates` between existing estimation nodes. |
| `diagram_estimation_calculate` | Read | Read componentwise O/M/P totals, weighted SP, known subtotals, and missing-work counts. |
| `diagram_estimation_validate` | Read | Report structural/numeric validity separately from estimation completeness. |
| `diagram_estimation_export` | Read | Return a complete versioned JSON or YAML document for an external converter. |

The standard application's `strict-read-only` host does not initialize or expose
any diagram tools, including estimation reads. This preserves the existing host
boundary. A host that explicitly composes an already supplied diagram service
still filters mutating tools under a read-only workflow profile. Tool annotations
follow the table above; calculation and export themselves never initiate a model
write or layout update.

## Guarded workflow

First discover the model with `diagram_list_models` or create it using
`diagram_create_model`. For an existing project model, use its actual ID instead
of assuming the folder name equals the model ID. All notations coexist in the
model, so the model need not have started with the estimation profile.

Get the current revision and checksum using `diagram_get_model` or an estimation
read. Every estimation mutation requires both `expectedRevision` and
`expectedChecksum`. Use the values from the immediately preceding successful
response, and reread/review after a conflict.

Create the estimation scope in one change:

```json
{
  "modelId": "project-model",
  "expectedRevision": 12,
  "expectedChecksum": "<current checksum>",
  "rootId": "release-estimate",
  "label": "Release estimate",
  "viewId": "release-estimation",
  "viewName": "Release · estimation tree"
}
```

Call `diagram_estimation_create` with that object. Revision `12` and the checksum
placeholder illustrate the fields; obtain real values from the chosen model.
The root and view IDs are explicit and stable. An uncertain response is resolved
by rereading those IDs before a retry, rather than blindly creating another root.

Next call `diagram_estimation_add_node`, supplying the returned version guards:

```json
{
  "modelId": "project-model",
  "expectedRevision": 13,
  "expectedChecksum": "<checksum returned by create>",
  "id": "implementation",
  "kind": "task",
  "label": "Implement the editor",
  "parentId": "release-estimate",
  "relationshipId": "release-implementation",
  "viewId": "release-estimation"
}
```

Allowed node kinds are `root`, `section`, `task`, `category`, `role`, `estimate`,
and `note`. A child needs a `relationshipId`. Add a `role` under the task when
separate analysis/coding/testing allocations are useful; put an `estimate`
beneath each role. A simple task can have an estimate directly. Grouping nodes
have no independent numeric contribution.

An estimate can be created with
`properties: {"optimistic": 2, "mostLikely": 3, "pessimistic": 5}` or with no
point fields. Later, call `diagram_estimation_set_estimate`:

```json
{
  "modelId": "project-model",
  "expectedRevision": 16,
  "expectedChecksum": "<current checksum>",
  "nodeId": "implementation-coding-estimate",
  "points": {"optimistic": 2, "mostLikely": 3, "pessimistic": 5}
}
```

`points: null` clears all three inputs. `0/0/0` is an explicitly estimated zero,
not a missing value. Setting a triple on a task or role is rejected.

`diagram_estimation_add_node` and `diagram_estimation_update_node` also accept
`branchSide: "auto" | "left" | "right"` together with `viewId`. This changes
the selected view's layout hints without changing the canonical node or any
other view. An update requires the node to be included in that view; an add
includes it in the same batch. Legacy `properties.side` input is accepted only
with `viewId` and is redirected to the same view hint. Reading/exporting the
semantic estimation forest does not apply an arbitrary view's branch preference.

## Structure, ordering, and relations

`diagram_estimation_add_node` accepts either `beforeId` or `afterId` to insert
beside an existing child of `parentId`. It updates affected sibling orders in
the same batch as node and edge creation. Appending and reordering use stable
identifiers, never label matching.

`diagram_estimation_reorder` accepts `parentId` and `childIds` naming every
current child exactly once. A partial order, duplicate, or foreign child is
rejected. `diagram_estimation_reparent` accepts `nodeId` and `parentId`; it appends
the subtree under its new parent. The existing parent edge is reused. For an
unparented node supply a new `relationshipId`.

Roots cannot acquire parents, notes are leaves, and estimates may own notes
only. Parent cycles and duplicate ownership fail atomically. Reordering and
reparenting never recalculate the entered values or replace object identity.

`diagram_estimation_link` takes an explicit edge `id`, `kind`, `sourceId`, and
`targetId`, with optional `label` and `viewId`. `depends-on` points from a dependent
to its prerequisite; `requires` points from requiring to required; `relates` is
presented as nondirectional. These links have no aggregation effect. Cross-system
links use the existing generic tools and an allowed composed relationship type;
estimation reads and exports preserve those links and external endpoints too.

Generic `diagram_*` operations remain valid for estimation nodes. They pass the
same numerical and graph rules. Generic removal tools can remove an entity or
relationship with the host's existing cascade and guard semantics.

## Read/export scope and budgets

Read tools accept `modelId` and optional `rootId`. The latter can name a whole
diagram or a subtree. Omission reads the estimation forest, whose `roots` list
also provides root discovery. `valid` and `complete` answer different questions:
an unestimated task can be structurally valid while its total is incomplete.

For `diagram_estimation_export`, additionally set `format` to `json` or `yaml`.
The response includes revision, checksum, media type, filename, byte length, and
serialized `content`. It does not create a file on disk or return a truncated
interchange document.

The default export content limit is 262,144 bytes; `maxBytes` accepts 1,024 through
8,388,608 bytes. If the complete document exceeds the selected budget, the call
fails explicitly. Select a smaller root, increase the budget within the limit,
or use the editor's HTTP download. For the payload schema and converter mapping,
see [export.md](export.md).
