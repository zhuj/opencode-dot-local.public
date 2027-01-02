---
name: project-memory
description: >
  Maintains durable project knowledge under .local/.memory. Use at the start
  of project work to retrieve relevant context, during work to preserve verified
  discoveries and decisions, and at the end to update reusable guidance.
---

# Project Memory

Memory holds reusable project facts, constraints and reasoning, not task logs,
source copies or temporary TODOs. Entries are the discovery source. Indexes
route immediate entries and child folders; missing indexes are repairable and
never hide a record. Invalid or draft entries remain readable, but only valid
active entries are current guidance. An active investigation still describes
uncertainty, not a proven conclusion.

## Retrieval policy

At task start, consult this compact policy, memory routing summaries and relevant
task/progress context. Retrieve durable entry bodies on demand when their scope
is needed for the task, including at task start; read them before relying on
their claims. Durable storage doesn't mean always-loaded content. Select by
relevance, not recency-based pinning; only valid active entries are current
guidance.

These loading instructions are procedural guidance. Neither this skill nor
MCP/host integration guarantees automatic injection into OpenCode context.
Explicitly retrieve needed context rather than assuming it's already loaded.

## Choose the operation

Prefer the connected project-memory MCP tools for agent operations. Pass the
absolute project directory as `root` when the server's startup directory may
differ. `root` selects the target project and does not bypass helper
authorization. Use the standalone MJS helper for terminal or script workflows,
when MCP is unavailable, or when a CLI-only option or output format is needed.

| Need | Do this | Writes? |
| --- | --- | --- |
| Load context | `memory_context({ root })`; use `memory_search`, then `memory_read` for facts | MCP may initialize missing storage |
| Start explicitly | `memory_init({ root })` | Scaffold and detached full cache/model synchronization |
| Create one durable entry | `memory_create({ root, path, title, summary })` | Yes |
| Update generated routing | `memory_refresh({ root })`, then `memory_check({ root })` | Yes, then no |
| Check metadata or preview fixes | `memory_check({ root })`, `memory_repair_preview({ root })` | MCP may initialize missing storage; check/preview themselves do not write |
| Diagnose links and synchronize cache | `memory_doctor({ root })` | Waits for full sync, including config/cache writes, possible model download and local inference; Markdown repairs require `fix: true` |
| Apply selected fixes | `memory_repair_apply({ root, select })` | Yes |

MCP `memory_context` returns index-routing context, not a complete entry scan or
a health verdict. Follow it with focused search/read calls; do not interpret
missing entry bodies or unchecked health as proof of absence or validity. The
standalone CLI `context` has a different, entry-scanning payload.

Follow the retrieval policy at task start. MCP memory tools
other than `memory_init` initialize missing storage silently on first access,
including context and search calls. This bootstrap is scaffold-only and does not
schedule cache workers. If initialization is not authorized, do not
call any MCP memory tool: inspect existing indexes and enumerate nonsymlink
Markdown entries, including in indexless folders, or use the standalone helper's
read-only `context`, `read`, and default lexical `search` commands instead. If no
memory exists, say so without creating it. Explicit `memory_init` and CLI
`init`/`start` schedule detached background SQLite synchronization after successful
scaffolding and return without waiting for cache completion. Their results imply
neither cache readiness nor eventual success; use `doctor` for that completion
or failure boundary. Standalone `doctor` on an empty project creates only the
cache, not a scaffold; later `init`/`start` still scaffold a cache-only root.
`memory_structure` adds missing scaffold at a selected root or topic
without replacing existing content. For CLI syntax, see [README](README.md).

Search defaults to case-insensitive OR substring terms and a global limit,
preserving the lexical v1 result. For token/phrase full-text retrieval, opt in
with `mode: "fulltext"` on `memory_search`/`memory_search_indexes` or CLI
`--mode fulltext`; that returns one best chunk per matching file under a
versioned result. Full-text mode synchronizes the rebuildable SQLite cache before
querying and requires cache-write permission; lexical mode does not schedule
cache work. The limit counts matching lines in lexical mode and distinct
files in full-text mode. Exact AND MCP filters
`category`, `status` and `tag` target entries; CLI equivalents are `--category`,
`--status` and `--tag`. CLI `--scope indexes` and `--scope entries` choose files,
not body-only matches. Read the full entry for scope and tag list items. Exact
path reads work with missing or duplicate IDs;
ID lookup and relationship traversal reject duplicates. Opt-in JSON reads
explain selected-entry invalidity without making readable content current
guidance. Discovery may load the vault even for exact reads; don't assume a
path lookup isolates unrelated I/O. Compare claims with current user direction,
code, tests and accepted specifications. Never resolve conflicts by newest-wins.

Full sync persists local embeddings as rebuildable cache data, but there is no
semantic search route yet. Init/start and doctor may create the absent global
`~/.cache/project-memory/model.yaml` and acquire verified pinned model assets;
ordinary bootstrap and lexical/FTS retrieval never load the model. Optional project
`model.yaml` overrides are never created automatically and are configuration, not
Markdown entries. For approved acquisition, offline `download: never`, absolute
`PROJECT_MEMORY_MODEL_DIR`, config precedence and init/doctor completion, follow
[Local Embedding Model Setup](README.md#local-embedding-model-setup). YAML chunk
settings affect embeddings, not FTS. Do not infer download/inference permission
from permission to inspect memory or repair Markdown.

Before writing, search for the owner of the same question and scope. Prefer
updating that owner over creating a duplicate. Choose
one category using the [taxonomy](references/taxonomy.md), and use one
memory-relative path of the form `<topics...>/<category>/<topics...>/<stub>.md`.
Exactly one directory segment must be a known category; unlike progress paths,
it is mandatory. Topics are kebab-case. Timestamp event filenames yourself;
`new` doesn't supply a timestamp. It creates a draft, never overwrites, and
assigns a stable ID; preserve existing IDs and relations on moves. Use
[templates](references/templates.md) for required metadata and body shapes.
Nonempty YAML frontmatter lists use one item per line; empty `[]` is fine.

Record material claims with evidence, basis, scope and freshness limits, not
unsupported certainty. Don't store secrets, private payloads or raw logs. If
nothing durable was learned or writes aren't allowed, leave memory unchanged.
For a write, use the [write and recovery recipe](references/operations.md).
Helper and manual Markdown writes share one cooperative lock; a manual write
must use its ownership-safe protocol, not an ad hoc edit. Release any manual
lock before `refresh`. After permitted writes, refresh and check. On partial
creation or repair, preserve reported saved path, ID and outcomes; don't
recreate, roll back globally or retry blindly.

Task state, activity and checkpoints belong in progress records. Completion
alone doesn't promote notes to memory. Only when a conclusion is verified,
reusable and memory writes are authorized, distill it into the existing owner
or create an entry if none owns that scope. Reference the source progress
record's path/ID using the existing [evidence convention](references/evidence.md),
alongside the supporting evidence, basis, scope and freshness limits. Don't copy
Progress Log activity or raw output into memory. Unverified task hypotheses stay
explicitly uncertain in progress, not promoted as durable conclusions.

## Safety and deeper procedures

- [Operations](references/operations.md): approved writes, selected repair,
  partial outcomes, and read-only audits.
- [Concurrency](references/concurrency.md): single lock, manual write and
  abandoned-lock recovery; never steal based on age or PID alone.
- [Error codes](references/error-codes.md): observed conditions, finding levels
  and concrete actions for result, diagnostic and selected-repair codes.
- [Evidence](references/evidence.md), [relationships](references/relationships.md),
  [grooming](references/grooming.md), [examples](references/examples.md), and
  [host delegation](references/delegation.md): open only for that operation.
- [README](README.md): install, root restrictions and CLI output contracts.

Authorization follows the resolved target: a symlinked descendant whose target
lands inside the canonical store, the project root or a `MEMORY_ALLOWED_ROOTS`
root is read through, and one whose target lands outside every authorized root
is refused as `UNSAFE_PATH` with its content never read.

`memory_repair_preview` is read-only, including `target: ID_OR_PATH` when
selecting a narrow plan. Inspect candidate diffs and explicitly choose IDs for
`memory_repair_apply`; there is no apply-all. Apply verifies root authorization
and content preimages, then recomputes selected changes under the lock. Don't
use `memory_doctor` with `fix: true` or `memory_refresh` with `fixLinks: true`
without explicit approval.
Advisory `check` remains read-only. Default, `--fix`, and advisory `doctor` run
diagnosis and any approved repairs, then wait for cache synchronization in a
separate worker. Even without `--fix`, `doctor` writes the rebuildable cache and
requires permission for those writes, possible verified model acquisition and
local inference. `--fix` is only the separate Markdown repair authorization.
Cache synchronization failures add
sanitized `CACHE_SYNC_FAILED` diagnostics at `ERROR` level while preserving the
prior scan/repair result. Advisory forbids `--fix` and never repairs Markdown.
Advisory check/doctor may warn on repairable gaps with `complete:false`; unsafe
paths, invalid required metadata, ambiguous IDs, incomplete scans and lock/write
failures remain errors. Follow reported partial recovery before another write.

`check` and `doctor` exist to report findings. A read does not: `context`,
`read`, `search` and `related` return the data even when it is inconsistent, with
`valid:false` on invalid records and grouped findings or a report link beside
them, rather than as errors or warnings. Only a read that did not finish or a
reference that does not resolve uniquely fails. Findings are grouped by file and
split into nonempty level lists; each message retains its code, line and text.
A message carries its line when it is about one, such as a frontmatter error, a
metadata field, or a link, and omits the key when it is not.
Results are bounded to 10 visible diagnostic messages; overflow points at a JSONL
report in the system temporary directory through `diagnosticReport` when that
file could be written.
One cause is one message: a cause seen in many files is reported once, with the
number of files in its text, instead of once per file.
Context sends content findings to the log even below that ceiling. Doctor always
attempts to write the log, and its human document is a summary plus the link.

V2 exact-path `memory_read` preserves original `content` for readable invalid
entries and adds unambiguous `recoveredMetadata`, including wrong-typed source
values. Existing `metadata` defaults are display projections, not recovered
facts. Missing, numeric or conflicting duplicate-key IDs cannot select a record;
nonblank string IDs are exact, without trimming or coercion. Invalid records are
not current guidance, and reading does not repair their frontmatter. MCP keeps
authored evidence verbatim and flags credential-shaped content. Generated JSONL
diagnostic reports instead redact recognized credential shapes in message text,
file paths and nested detail keys/values before persistence. This is shape-based
protection, not detection of every secret format or cleanup of existing reports.

For helper installation, keep scripts, the adjacent memory worker and template
assets together; see [README](README.md#install). The authoritative implementation
is `skills.v2.src`; regenerate delivered scripts there, never patch bundles.
