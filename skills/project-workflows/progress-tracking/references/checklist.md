# Checklist notation, PG mapping, and gate evidence

This guide covers the **file-backed PG record** (`active | blocked | completed |
abandoned` in `.local/.progress`). For the structured `work_item` backend, use
the dot-local checklist mapping instead — never mirror live status between the
two owners:

Load skill `dot-local:dot-local`, then read `references/checklist-integration.md` from its returned base.

Notation itself is owned by `checklist-conventions` — one status per item,
`[x]` means done **and verified**, a parent never rolls up from its children:

Load skill `checklist-conventions`, then read `SKILL.md` from its returned base.

## Ownership in one line each

| Concern | Owner |
|---|---|
| Notation (symbols, legend, summaries) | `checklist-conventions` |
| Record body and checkpoints; lifecycle | Authorized file edits for the body; `progress_files_transition` for lifecycle |
| Completion evidence for an acceptance criterion | The cited artifact: a test/report, or an unlazy gate when one is cited |
| Optional lint for notation and recorded gate citations | `scripts/checklist-check.mjs` (read-only, not a proof of acceptance) |

A checklist records state; it creates no authority to implement, approve, or
transition. The validator never changes lifecycle. Verify acceptance and fill the
Report before an authorized `progress_files_transition` to `completed`; the
transition tool does not enforce this evidence checklist.

## Combined flow

```mermaid
flowchart TD
    A["Start / resume work<br/>source-mode progress_files_list · progress_files_create · progress_files_read"] --> B["PG record .local/.progress<br/>§4 AC · §7 checklist · §8 blockers · §11 checkpoints"]
    B --> C["Do the work<br/>update symbols per checklist-conventions<br/>[•] active · [r] review · [!] blocked"]
    C --> D{"§4 AC cites<br/>unlazy gate?"}
    D -->|"Yes"| E["Inspect current recorded gate evidence<br/>through the separately approved gate workflow"]
    D -->|"No"| F["Cite test / report<br/>after em dash"]
    E --> G
    F --> G["checklist-check.mjs --gate (read-only)<br/>symbols · legend · Blockers · leaf summary<br/>gate refs classified, CHECK never executed"]
    G -->|"Findings"| C
    G -->|"Clean"| H["Checkpoint §11<br/>+ Progress (leaf tasks) summary"]
    H --> I{"Record done<br/>and verified?"}
    I -->|"Blocked / waiting"| J["§8 Blockers entry<br/>owner + unblocks when"]
    J --> C
    I -->|"No"| C
    I -->|"Yes"| K["Report §12 + evidence<br/>progress_files_transition with source routing if authorized"]
```

## Where symbols live in a PG record

- **§4 Acceptance Criteria** — one item per verifiable criterion. `[x]` only
  with cited evidence after an em dash: `gate: GATES.md:G1`, a report path, or
  an explicit verification note. An `[x]` with none of these is a validator
  warning, because unverified completion is exactly what `[x]` must not claim.
- **§7 Detailed Checklist** — the counted task list. Nest subtasks with two
  spaces; do not mix ordinary bullets in. Summary counts cover **leaf tasks
  only** (items with no deeper-indented follower). The denominator excludes
  `[-]` skipped and `[c]` cancelled items. The JSON report keeps those counts
  separate; the text summary shows only selected statuses.
- **§8 Blockers & Risks** — entries backing every `[!]`, in the form
  `**Item title** — cause: …; owner: …; unblocks when: …`.

Required context: `[!]` matching Blockers entry; `[d]` named owner; `[w]`
dependency plus ETA or explicit unknown; `[>]` target cycle/date or explicit
unknown; `[-]` not-applicable reason. The helper checks for markers such as
`owner:`, `ETA` and `target:` heuristically, not that all values are present or
supported. Missing blocker/delegation/wait/defer context can error; weak
blocker context, missing skip reason and missing or unused legend symbols warn.
Use a `Status legend:` comment or Legend section for extended symbols used.

## PG lifecycle ↔ markers

Markers describe items; the frontmatter describes the whole record. They must
agree in meaning, but neither derives the other mechanically:

| PG state | Typical checklist shape |
|---|---|
| `active` | Mix of `[•]`, `[ ]`, `[r]`; a `[!]` may exist for one task without blocking the record |
| `blocked` | At least one `[!]` or `[w]` explains the block; Blockers names owner and unblocking condition |
| `completed` | Every applicable AC is `[x]` with evidence; remaining checklist items are `[x]`, `[-]`, or `[c]` with reasons — never `[•]`, `[r]`, or `[!]` |
| `abandoned` | Items state the handoff; do not render abandonment as `[x]` |

## Unlazy gates as AC evidence (optional, external)

Unlazy is an optional external workflow, not a dot-local tool. The helper
reads explicitly supplied ledgers, never executes `CHECK:` lines and never
writes ledgers. Its limited parser classifies recognized text; do not treat
it as equivalent to unlazy's own status or as proof an oracle ran. For checked
automatic entries it compares a definition digest and looks for a recognized
evidence prefix. It does not verify the output fingerprint or verify real
execution. Verify evidence and ambiguity independently before counting a gate.

| Helper result | AC item treatment |
|---|---|
| Recognized checked evidence | An open item may warn `gate-met-but-item-open`; independently verify the cited evidence before `[x]` |
| Detected stale, unmet or abandoned | `[x]` errors with `gate-not-met`; leave open or record the handoff |
| Unresolved citation | Errors with `gate-ref-unknown`; use a uniquely named ledger and a unique gate ID |
| No `--gate` supplied | Warns `gate-ref-unchecked`; this does not verify the cited gate |

Cite `gate: G1` for a single unambiguous gate or qualify it with a unique file
stem, such as `gate: GATES.md:G1` or `gate: leaf-1.1:G2`. Use comma-separated
citations without spaces (for example `gate: G1,G2`) so both are parsed. Any
execution, approval or update belongs to the separately authorized gate owner.

## Validate and summarize

```text
node scripts/checklist-check.mjs <record.md …>
node scripts/checklist-check.mjs --strict --gate GATES.md <record.md>
node scripts/checklist-check.mjs --json <record.md>
```

Exit `0` means no failing findings (warnings allowed unless `--strict`),
`1` failing findings, and `2` usage/read error. For example the text summary
can show `Progress (leaf tasks): 4/10 done · 2 in progress · 2 pending · 1 blocked · 1 waiting`.
Run from the skill base or use its absolute script path, with authorized record
and ledger inputs. Use before checkpoint and completion claims when available;
The validator does not establish lifecycle or prove the cited checks were executed.
