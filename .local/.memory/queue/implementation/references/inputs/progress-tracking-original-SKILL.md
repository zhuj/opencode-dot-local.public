---
name: progress-tracking
description: >
  Tracks multi-step project work and preserves intermediate decisions,
  observations and interview results under .local/.progress. Use at the start
  of non-trivial tasks, during discovery or interviews, on restart, or when
  asked about plans, status, blockers, todos, completion, or what to do next.
---

# Progress Tracking

Progress records own task state, activity and checkpoints. Preserve working
context, not just final status: save intermediate decisions, observations and
interview results while work is active so later sessions can resume without
repeating analysis or interviews. Unverified hypotheses stay explicitly uncertain
here, separate from confirmed findings.

Keep one timestamped record per task and a routing `index.md` in each folder.
The progress root is `.local/.progress/`; records may sit at the root or under
any number of kebab-case topic folders. Unlike project memory, progress paths
have no category anchor: `<topics...>/<YYYY-MM-DD-HHmm>-<stub>.md`. An existing
authorized root symlink whose resolved target stays inside the project is
supported. Never create a root alias automatically or allow an external root
or nested symlink through this rule.

## Markdown Frontmatter Style

In YAML frontmatter, every non-empty list MUST use block sequence syntax with one item per line. This rule does not apply to Markdown lists in the document body.

Forbidden:

```yaml
tags: [golang, distributed-systems]
aliases: [opencode]
owners: [{ name: backend, reviewers: [alice, bob] }]
```

Correct:

```yaml
tags:
  - golang
  - distributed-systems
aliases:
  - opencode
owners:
  - name: backend
    reviewers:
      - alice
      - bob
```

Empty lists MAY remain in compact form:

```yaml
aliases: []
```

## Choose the operation

Prefer the connected progress-tracking MCP tools for agent operations. Pass the
absolute project directory as `root` when the server's startup directory may
differ. `root` selects the target project and does not bypass helper
authorization. Use the standalone MJS helper for terminal or script workflows,
when MCP is unavailable, or when a CLI-only option or output format is needed.

| Need | Do this | Writes? |
| --- | --- | --- |
| Resume or inspect | `progress_context({ root })` or `progress_status({ root, id })` | MCP may initialize missing storage |
| Start authorized new work | `progress_start({ root })`, then `progress_create({ root, path, title })` | Yes |
| Change lifecycle state | `progress_transition({ root, id, from, to, note })` | Yes |
| Diagnose links or routing | `progress_doctor({ root })` or `progress_repair_preview({ root })` | MCP may initialize missing storage; preview is read-only |
| Apply an inspected repair | `progress_repair_apply({ root, select })` | Yes |

At the start of a task, load relevant existing records first. MCP progress tools
initialize missing storage silently on first access, including context and
status calls. If initialization is not authorized, do not call any MCP progress
tool: inspect existing files directly or use the standalone helper's read-only
`context` and `status` commands instead; absent trees return absent without
creation. Only use `progress_start` and `progress_create` when writes and
initialization are allowed. `progress_start` creates or reads the root index; it
doesn't repair topic routes. `progress_create` creates its own topic indexes
without overwriting existing files. Exact `progress_status({ id })` needs one
unambiguous ID. With scoped status, read the separate target result, global-health
assessment and omitted diagnostic count; MCP `allErrors` (CLI `--all-errors`)
expands scan diagnostics, not mutation authority. Unsafe paths, incomplete scans
and ambiguous IDs remain failures. For CLI options and legacy output details, use
the standalone helper's `manifest` command; it does not initialize a tree. See
[README](README.md) for CLI syntax.

A read reports the read, not the material: `context` and `status` return the
records even when their metadata is invalid, with `valid:false` on the record and
the grouped finding list beside it, rather than as errors or warnings. Only a
read that did not finish or an ID that does not resolve uniquely fails. Findings
are grouped by file and split into nonempty level lists; each message retains its
code, line and text. A message carries its line when it is about one, such as a
resolved link or a metadata field, and omits the key when it is not. Results are
bounded to 10 visible diagnostic messages;
one cause is one message, so a cause seen in many files is reported once with
the number of files in its text rather than once per file;
overflow points through `diagnosticReport` to a complete JSONL log in the system
temporary directory when the log could be written. Doctor always attempts to
write that log, with a summary and link in its human document.

Readable invalid records also carry exact original `content` and unambiguous
`recoveredMetadata`; their display metadata is not a source-validity guarantee.
Parser findings and `INVALID_METADATA` stay in `data.diagnostics`, separate from
outer read-failure diagnostics. Valid normal records keep their summary shape.
An unreadable source does not acquire invented empty content or recovered data.
Identity is an exact nonblank source string: no coercion, trimming, filename
fallback or selection of one conflicting duplicate key. Authored evidence is
returned verbatim; MCP flags credential-shaped content rather than rewriting it.

The V2 interview and transition paths re-resolve identity under the existing
cooperative lock, then check source bytes, inode and directory binding before
publication. Changed or ambiguous targets refuse mutation. A saved record can
still precede a failed index update: follow the partial-write recovery receipt,
not a blind retry. These guards are not an atomic filesystem compare-and-swap
against writers that ignore the lock.

Authorization follows the resolved target: a link whose target lands inside the
project root or a `MEMORY_ALLOWED_ROOTS` root resolves, and one whose target
lands outside every authorized root is unsafe with its content never read. The
allowed roots widen what a link may reach, never what a repair may write. The
progress tree stays closed to links: a symlinked child of `.local/.progress` is
refused wherever it resolves.

On restart, inspect the root index, relevant child indexes and active records,
then confirm the last completed item, evidence, blockers and next step. Discovery
is files-first: a missing folder index creates a routing diagnostic, not an
invisible record. Add a brief resume checkpoint only when it preserves context
the record doesn't already contain. For a new task, record the goal, constraints,
testable acceptance criteria and next action. Add phases and owners only if work
has real dependent gates; don't advance past an unresolved approval or review.

Update the checklist and index note when their state changes. Append a durable
Progress Log checkpoint at a handoff, pause, decision, material finding, failed
verification, phase gate or session end. Include evidence and a concrete next
step. Don't log each command or edit and don't duplicate terminal output. Keep
confirmed findings separate from raw logs, cite sources and distinguish
observation from inference. Never mark an acceptance item done without evidence.

Capture material intermediate context in the existing record sections, without
waiting for the final Report:

- Decisions Log: record choices, rationale, alternatives and whether each
  decision is provisional or confirmed.
- Progress Log: save material observations with evidence and their implications
  for the next step; label inferences and unverified hypotheses explicitly.
- Subagent Interview & Decisions: summarize user and subagent interview results,
  including agreed requirements, constraints, preferences and open questions.
  Preserve outcomes, not raw transcripts or sensitive details.

Before closing, verify acceptance criteria, fill in the Report and any reusable
Lessons Learned, then transition using the actual current `from` value (CLI:
`--from`). Active and blocked may switch or become completed/abandoned; terminal
states have no ordinary outgoing transition. Legacy finished/discarded require explicit
finished-to-completed or discarded-to-abandoned migration. Don't invent dates,
phase history or a new status. Blocked work needs a reason and a next action.
Use the [lifecycle recipe](references/operations.md#lifecycle-and-recovery) for
missing phases and partial writes.

## Promote reusable conclusions

A Progress Log or Report's Lessons Learned remain task-scoped; they are candidates
for memory, not themselves a promotion.

Task completion alone doesn't promote notes to durable memory. Promotion is a
separate, deliberate step, only for verified, reusable conclusions and only when
memory writes are authorized. Search memory for the owner of the same question
and scope first; prefer updating that owner over creating a duplicate. Distill
the conclusion, not Progress Log activity or raw output, and reference the source
progress record's path/ID using project-memory's existing
[evidence convention](../project-memory/references/evidence.md). Preserve the
supporting evidence, basis, scope and freshness limits; only valid active memory
entries are current guidance. If verification, reuse or permission is missing,
leave memory unchanged and keep the task notes in progress with uncertainty
explicit. Follow project-memory's write and recovery procedure for any permitted
promotion; a lifecycle transition never authorizes or performs it automatically.

## Safety and deeper procedures

- [Operations](references/operations.md): new work, restart, moves, routing,
  index upkeep, lifecycle transitions, selected repair and partial recovery.
- [Progress template](references/template.md): compact default record; add
  context or phased detail only when the work needs it.
- [Index template](references/index-template.md): index format and routing.
- [Error codes](references/error-codes.md): observed conditions, finding levels
  and concrete actions for result, diagnostic and selected-repair codes.

`progress_repair_preview` is read-only. Inspect candidate IDs and diffs before
selecting repairs; no apply-all. `progress_repair_apply` checks root
authorization, preimages and live candidates under a lock. Writes are atomic per
file, not across a plan. Never call `progress_doctor` with `fix: true` or apply a
repair without explicit approval. If a write partially succeeds, preserve saved
files and follow its reported recovery rather than retrying blindly. Read-only
`progress_doctor` with `policy: advisory` (CLI: `doctor --policy advisory`) may
classify repairable issues as warnings while `complete:false`; it can't be paired
with `fix: true`. Unsafe paths, incomplete scans, failed locks and writes still
fail. Use the operations recipe before moving records or touching a partial
result.
