---
id: "PM-OPERATIONS-01571a4a-4c58-46b6-a19b-96905435ff3d"
title: "Activate the structree MCP server in an OpenCode V2 session"
category: "operations"
status: "active"
created: "2026-10-20T14:10:27.167Z"
updated: "2026-10-20T14:18:00.000Z"
summary: "Project-local OpenCode V2 config registers structree from the built dist/cli.js bundle with the model-free full-text config; live attachment and a full create/read/update/search/delete round trip were verified on 2026-10-20."
scope:
  - ".opencode/opencode.json"
  - "package.json"
  - "examples/fulltext.config.json"
  - "scripts/smoke-stdio.py"
tags:
  - "opencode"
  - "mcp"
  - "structree"
  - "activation"
  - "operations"
confidence: "verified"
review_after: "2027-01-18"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Activate the structree MCP server in an OpenCode V2 session

## Goal and Safety Scope

Make this repository's object registry reachable as an MCP server inside an OpenCode V2
session, without touching global OpenCode configuration and without downloading an
embedding model.

Safe because the change is confined to the project working tree. Two consequences of the
server's design matter for anyone running these steps:

- MCP write tools create and modify **authoritative** Markdown under
  `.local/.structree/objects/`, not disposable cache data. Test writes leave real source
  files behind.
- `.local/.structree/.cache/` holds derived state only (SQLite metadata, FTS index,
  embeddings, model snapshots). It can be deleted and rebuilt;
  `.local/.structree/objects/` cannot.

## Preconditions

- Bun 1.4.3 or later on `PATH`, and installed project dependencies
  (`ONNXRUNTIME_NODE_INSTALL=skip bun install --frozen-lockfile`).
- A built bundle, because the registered command runs `dist/cli.js`, not the source entry
  point.
- Python 3 on `PATH` only if the local smoke suite is run.

## Procedure

1. Build the bundle from the repository root: `bun run build`.
2. Open or reload this repository in OpenCode V2.
3. Run `/mcps` and confirm `structree` is connected.
4. Optional: edit `.local/.structree/config.yaml` to override configuration values. The CLI
   reads that file automatically when it exists and applies it last, over the built-in
   defaults and over any `--config` file. Its path values resolve against the project root,
   which is the directory the command runs in.

No OpenCode CLI command is required, and no host restart is needed beyond reloading the
project. The layout moved to `.local/.structree/` on 2026-10-20; a server started before
that change keeps the old paths until it is reconnected after a rebuild.

## Verification

1. Confirm the running process matches the registered command:
   `ps -eo pid,args | grep 'dist/cli.js serve --config examples/fulltext.config.json'`.
2. Call the read-only tool `objects_status`. Expect `root` pointing at this repository's
   `.local/.structree/objects`, `path` at `.local/.structree/.cache/index.sqlite`, and
   `issues` empty. `embeddings.provider` is `onnx` while the local override names it and
   `disabled` when the local override does not; semantic search additionally needs a
   prepared model snapshot, and without one the first embedding call fails with
   `MODEL_NOT_CACHED` while full-text search keeps working.
3. Call `objects_definitions` and confirm the twelve registered object types are listed.
4. Optional write rehearsal: create a uniquely named object, read it back, update it,
   find it with `objects_search`, then delete it with the returned checksum. Confirm
   `objects_status` returns `objects: 0` again and that no file remains under
   `.local/.structree/objects/`.

The build-time equivalent, which needs no OpenCode session, is `bun run smoke:build`. It
builds and runs the same protocol suite against the bundle in an isolated temporary vault.

## Rollback or Recovery

- To detach: disconnect `structree` in `/mcps`. The server process exits with the session.
- To undo the configuration: delete `.opencode/opencode.json` and the `/dist/` ignore
  entry in `.gitignore`.
- To rebuild derived state: delete `.local/.structree/.cache/` and let the next server start
  re-synchronize from `.local/.structree/objects/`.
- A test write that was not deleted is ordinary source data. Remove it with the matching
  `*_delete` tool using the latest checksum, or delete the Markdown file and re-run a
  synchronization.

## Failure Modes

- **`structree` missing from `/mcps`**: the project was not opened from this directory, or
  the config was not discovered. Confirm `.opencode/opencode.json` parses and that the
  `mcp.servers.structree` shape is used. OpenCode V2 nests servers under `mcp.servers`;
  the V1 flat `mcp.<name>` shape is silently ignored.
- **Server exits immediately with a module error**: `dist/cli.js` was not rebuilt, or
  `node_modules` is missing. Run `bun run build` and reinstall dependencies.
- **`objects_status` reports embeddings as configured rather than `disabled`**: the
  registered command is not using `examples/fulltext.config.json`.
- **Search returns nothing while files exist**: the index is stale or empty. Call
  `objects_resync` and inspect the reported `issues`.
- **Write tool fails with a checksum conflict**: another revision was written since the
  checksum was read. Re-read the object and retry with the newer checksum.

## Ownership and Review

Owned by the project maintainers. Last rehearsed 2026-10-20 on Linux x64 with Bun 1.4.3.
Revalidate after a change to the CLI entry point, the MCP config shape, the bundle
command, or the OpenCode V2 configuration schema.

### Claim: A live OpenCode V2 session can attach this repository's structree MCP server and use it for full object CRUD.

- **Evidence:** `.opencode/opencode.json` registers `mcp.servers.structree` with
  `command: ["bun", "dist/cli.js", "serve", "--config", "examples/fulltext.config.json"]`
  and `cwd: "."`. In a live session the tool namespace `structree` exposed all 64 tools.
  `objects_status` returned the repository root and `embeddings.provider: disabled`.
  A round trip created a project object, read it back by id, updated it to a new
  checksum, found it through `objects_search` in full-text mode, listed it, and deleted
  it with the checksum. After deletion `objects_status` reported `objects: 0`,
  `lastError: null`, and an empty issue list, and the Markdown file was absent from disk.
  `ps` showed the server running as `bun dist/cli.js serve --config examples/fulltext.config.json`.
- **Basis:** Direct observation of a live MCP connection and its tool results, plus
  filesystem and process inspection.
- **Scope:** The `structree` server as configured by this repository's project config,
  full-text mode with embeddings disabled, Linux x64, Bun 1.4.3. Native ONNX inference and
  semantic or hybrid search were not exercised.
- **Producer:** The OpenCode agent session that configured the server, acting on the
  user's request to verify the imported MCP server.
- **Verification state:** Independently observed in the session; the protocol behavior was
  also previously covered by `bun run smoke:build` against the bundle in an isolated
  temporary vault.
- **Freshness limits:** Confirmed on 2026-10-20 against commit `96a3f93b54d9f03daddebcd080c92d81309b38e5`
  plus the uncommitted build and MCP setup files. A change to the CLI entry point, the
  bundle command, or the OpenCode V2 config schema invalidates this.
