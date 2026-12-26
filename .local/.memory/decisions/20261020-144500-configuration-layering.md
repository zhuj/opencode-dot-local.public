---
id: "PM-DECISIONS-55b9b372-34e7-4a9e-ab94-ed976c721fea"
title: "Configuration layering: defaults, --config file, and the local YAML override"
category: "decisions"
status: "superseded"
created: "2026-10-20T14:45:00.000Z"
updated: "2026-12-18T21:06:58.073Z"
summary: "The standard CLI's optional .local/.config.yaml overrides built-in defaults and --config; the default object root is .local/.structree and the default SQLite index is .local/.cache/index.sqlite. The dated decision below preserves the earlier layout."
scope:
  - "src/lib/config.ts"
  - "src/cli.ts"
  - ".local/.config.yaml"
  - "object-mcp.config.json"
  - "examples/fulltext.config.json"
  - "README.md"
tags:
  - "configuration"
  - "precedence"
  - "layout"
  - "local-override"
confidence: "verified"
review_after: "2027-01-18"
builds_on: []
supersedes: []
contradicts: []
related_to:
  - "PM-OPERATIONS-01571a4a-4c58-46b6-a19b-96905435ff3d"
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Configuration layering: defaults, --config file, and the local YAML override

## Current implementation (2026-11-20)

At `5c282bb`, the standard CLI looks for `.local/.config.yaml` relative to the
working directory. Built-in defaults put source objects in `.local/.structree`
and the SQLite index in `.local/.cache/index.sqlite`. The local YAML remains the
last configuration layer. The paths in the original Decision and evidence below
describe the earlier layout, not a currently supported alias or a migration.

Evidence: `LOCAL_CONFIG_RELATIVE_PATH`, `defaultConfig`, and `loadConfig` in
`src/lib/config.ts`; `README.md`; [review RV-03](../../.progress/2026-11-20-2216-review.md).

## Decision State

Accepted on 2026-10-20 by the project owner, who chose both open options explicitly:
the local YAML file wins over everything, and the new paths became the library's built-in
defaults rather than only this repository's configuration files.

## Context

The project owned its data in `objects/` at the repository root, which was deliberately
not git-ignored, so every object file appeared as untracked work. The derived index and
the model cache lived in a separate `.object-mcp/` directory with a different name and a
different lifecycle. The owner asked for a single local state area, a configurable
embedding model, and no migration of the data that already existed.

A second, separate need drove the YAML file: a per-working-copy override for values such
as the embedding model and its dimensions, editable without touching tracked files.

## Decision

1. **Layout.** The built-in defaults are `root` = `.local/.structree/objects`,
   `sqlite.path` = `.local/.structree/.cache/index.sqlite`, and ONNX `cacheDir` =
   `.local/.structree/.cache/models`. The shipped JSON configurations select the same
   paths explicitly. `.local/` is already git-ignored, so object data and derived state
   stop appearing in `git status`.
2. **Layering.** The CLI resolves configuration in this order, later layers overriding
   earlier ones: built-in defaults, then the `--config` JSON file, then
   `.local/.structree/config.yaml` when it exists. The YAML file is optional and is never
   selected by a flag.
3. **Resolution bases.** Relative values from a `--config` JSON file resolve against that
   file's own directory. Relative values from the YAML file resolve against the project
   root, which is the working directory of the command. Built-in defaults resolve against
   the project root for the CLI and against `baseDirectory` for programmatic use.
4. **Embeddings union.** Naming a provider in the YAML file selects that provider's
   defaults and takes ownership of the whole `embeddings` section. A section without
   `provider` keeps the provider of the layer below it. A `disabled` provider owns no
   provider-specific fields, so model and dimension values from another layer are dropped
   rather than failing schema validation.
5. **No migration.** Changing the configuration never moves existing objects. The legacy
   `objects/` directory and its sample objects stay where they are and are not part of the
   new source root.

## Alternatives Considered

| Alternative | Benefits | Costs / reason not selected |
|---|---|---|
| Let the YAML file override only the built-in defaults | An explicit `--config` file would keep full control | The file would be inert for the MCP server, which passes `--config`, so the owner's model and dimension overrides would never apply. |
| Change only this repository's configuration files and keep the library defaults | Smaller blast radius on library semantics | Two sources of truth: the defaults and the shipped files would disagree, and a bare run would still use the old layout. The package is private, so there were no external consumers to protect. |
| Migrate the existing objects into the new source root | The sample data would stay reachable | The owner explicitly asked for no migration. Moving authoritative source data is a separate, explicit operation, not a side effect of a configuration change. |
| Fail when a YAML model is combined with a disabled provider | No silent no-op | It would break the MCP server for any working copy whose local file names a model, because that server intentionally disables embeddings. |

## Consequences

Object data and derived state now live under one ignored directory, and the working tree
stays clean. The local override file is effective for every command run from that
directory, including the MCP server, which is what makes a per-copy model selection
possible. A YAML `embeddings` section that names only a model against a disabled provider
is ignored; the documentation states this and the example names the provider explicitly.
The legacy `objects/` and `.object-mcp/` directories remain on disk as leftovers until
someone decides to delete them. A server process started before the layout change keeps
its old paths until it is restarted.

## Implementation and Rollback

`src/lib/config.ts` holds the layering: `loadConfig` reads the JSON file, reads the
optional YAML file, resolves each layer's path values against that layer's own base, and
merges the layers before `defineConfig` validates the result once. `defineConfig` is
unchanged, so programmatic callers keep their existing behavior apart from the new
default paths. Tests in `test/config.test.ts` cover the precedence, the resolution bases,
the error cases, and the disabled-provider rule. The CLI subprocess tests and the stdio
smoke script run in a temporary working directory so the repository's own
`config.yaml` cannot reach them. Reverting the decision means restoring the previous
default paths and removing the YAML layer; no data restoration is involved.

## Resulting Memory Updates

- `operations/opencode-mcp-activation.md` now describes the `.local/.structree` layout,
  the optional local override file, and the reconnect requirement.

### Claim: The local YAML override wins over the built-in defaults and over any --config file, and the new paths are the built-in defaults.

- **Evidence:** `src/lib/config.ts` (`loadConfig`, `mergeLayers`, `mergeEmbeddings`,
  `resolveLayerPaths`) and `src/lib/index.ts` exports `LOCAL_STATE_RELATIVE_DIRECTORY`,
  `LOCAL_CONFIG_RELATIVE_PATH`, and `LoadConfigOptions`. A scratch project containing a
  base JSON configuration with `embeddings.provider: disabled` and a local
  `config.yaml` with `provider: onnx`, `model: ./local-model`, `dimensions: 512`
  resolved to provider `onnx`, that model path resolved against the project root,
  dimensions `512`, while the JSON layer's `root`, `sqlite.path`, and `search` section
  survived. `bun run check` passed with 320 tests, 2 skips, 0 failures.
- **Basis:** Direct runtime observation of the merged configuration, plus source
  inspection of the merge implementation.
- **Scope:** The CLI configuration path in this repository. Programmatic `defineConfig`
  callers are unaffected apart from the new default paths. Native ONNX inference and
  semantic search were not exercised.
- **Producer:** The parent session, which specified the layering and reconciled the
  implementing lanes.
- **Verification state:** Verified by the parent against a scratch project and by the
  repository's own test suite.
- **Freshness limits:** Confirmed on 2026-10-20 against the working tree that includes
  commit `96a3f93b54d9f03daddebcd080c92d81309b38e5` plus the uncommitted layout change.
  A change to `loadConfig`, the merge rules, or the default paths invalidates this.
