# Project Memory

## Session controls

Use the [session workflow](references/session-curation.md) for either an existing
file-backed or structured memory owner. Never switch between them to work around
missing access. The file operations below apply only to the former. `/pm`
commands are host workflow conventions, not dot-local MCP tools.

| Command | Result |
| --- | --- |
| `/pm/on [inline or background]`, `/pm/off`, `/pm/status` | Resume prospectively, pause, or inspect this session. Independent of `/st/`. |
| `/pm/context <topic>`, `/pm/check <claim>` | Retrieve guidance or compare it with current evidence. |
| `/pm/diff <scope>`, `/pm/capture <scope>` | Preview eligible findings from this session or compare them with existing records and save authorized changes. |
| `/pm/audit <scope>`, `/pm/impact <id>` | Inspect freshness, conflicts and dependencies without repair. |
| `/pm/import <selection>`, `/pm/apply <batch> <items>` | Preview selected history, then apply only reviewed and approved items. |

For example, use `/pm/diff build cache` to check for an existing finding before
selecting a proposed change. No preview writes a draft. A [background curator](references/delegation.md)
may save assigned routine drafts only; the controller verifies them and handles
lifecycle decisions. `/learn` and `/groom-memory` keep their own approval gates.

## File-backed memory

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

Author entries with a nonempty summary, exactly one category path segment and
matching metadata. The parser’s `valid` flag is narrower than that convention.
Only valid, active, unambiguous records (not notes) are eligible as guidance.
Missing folder indexes produce routing diagnostics instead of hiding files from
source discovery.

## Retrieval and writes

Use `memory_files_context` for bounded context, `memory_files_list` for filtering,
`memory_files_read` for exact source reads, and `memory_files_search` for indexed
retrieval. Normal indexed reads or index-status inspection may create cache state.
Exact source reads do not; strict-read-only hosts also list from source without
cache writes and do not advertise indexed search or mutators.

Use `memory_files_create` for new entries and checksum-guarded
`memory_files_set_status` for lifecycle changes. Both reconcile source routing,
not the search cache. Author relations in the create call or by coordinated
source edits; they are not immutable. There is no
file-memory relation-traversal or repair-apply tool. See the
[relationship contract](references/relationships.md) for the eight link types.

`memory_files_refresh({})` regenerates marked blocks in existing source indexes
(root recent, folder entries), then attempts to reconcile the lexical cache.
Use `embeddings: true` only when authorized and configured. Inspect routing and
cache receipts separately; missing indexes or invalid marker pairs require
coordinated repair. `memory_files_doctor` diagnoses without source mutation. A
multi-file failure can retain an entry even when index work failed: verify the
saved record and repair only what remains instead of creating it again.

The standalone Node helper is retired. MCP calls are tool calls, not shell
commands. Direct source access uses the same ownership, authorization and format.

## License

MIT. See `LICENSE`.
