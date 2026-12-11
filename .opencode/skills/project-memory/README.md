# Project Memory

Durable project-specific knowledge for humans and agents, served by dot-local's
`memory_files_*` MCP tools. The configured `memoryFiles.root` defaults to
`.local/.memory` relative to the server's trusted project directory. Source
Markdown is authoritative; the search cache is derived.

Existing storage directories and records may be symlinked elsewhere inside the
current user's home. Logical category paths remain unchanged; linked updates
preserve the alias. See the storage layout contract.
Load skill `dot-local`, then read `references/storage-layout.md` from its returned base.

Read [SKILL.md](SKILL.md) for operation selection, metadata and lifecycle rules,
[operations](references/operations.md) for recovery, and
[concurrency](references/concurrency.md) before direct edits.

A valid entry has a nonempty summary, exactly one category path segment and
matching metadata. Only valid `active` entries are current guidance; drafts,
invalid entries and untriaged notes remain inspectable. Missing folder indexes
produce routing diagnostics instead of hiding entries.

## Retrieval and writes

Use `memory_files_context` for bounded context, `memory_files_list` for filtering,
`memory_files_read` for exact source reads, and `memory_files_search` for indexed
retrieval. Normal indexed reads may create cache state. Strict-read-only hosts
provide source reads without cache writes; search is unavailable there.

Use `memory_files_create` for new entries and checksum-guarded
`memory_files_set_status` for lifecycle changes. Relations are authored in the
create call or by coordinated source edits; they are not immutable. There is no
file-memory relation-traversal or repair-apply tool. See the
[relationship contract](references/relationships.md) for the eight link types.

`memory_files_refresh` regenerates marked routing/recent blocks and reconciles
the derived cache. Preserve authored prose outside those blocks; avoid editing
inside blocks that refresh owns. `memory_files_doctor` diagnoses without source
mutation. A multi-file failure can retain an entry even when its index update
failed: inspect and recover the saved record instead of creating it again.

The standalone Node helper is retired. MCP calls are tool calls, not shell
commands. Direct source access uses the same ownership, authorization and format.

## License

MIT. See `LICENSE`.
