# Project Memory Taxonomy

This taxonomy keeps `.local/.memory/` useful as it grows. Every entry has one
primary category. Cross-category relevance is represented by typed links, not
copied paragraphs.

## Routing Rule

Choose the category by the **main question the entry answers**, not by the file
or team involved. A single task may update several categories, but each durable
statement still has one primary home.

Category and index ownership are different: place each entry under exactly one
category directory segment with arbitrary kebab-case topics before and/or after
it. Its immediate folder index owns the row; ancestor indexes route child
folders rather than duplicate descendants. Missing indexes never hide files.
Invalid entries are inspectable but aren't current guidance, even with raw
`status: active`. Only valid active entries can guide work within their scope.

### Write Criteria and Interpretation

Write when a project-specific finding will prevent repeated discovery,
incompatible changes, or avoidable risk after the task is forgotten. Ask whether
another reader can act without guessing, whether evidence supports the claim,
whether an existing entry already owns it, and whether it can be shorter.
Purely mechanical work, generic advice, transcripts, and temporary progress
don't warrant entries. Never store secrets or raw sensitive evidence.

For overlapping valid active entries, start with current user instructions and
authoritative sources, then rules and accepted decisions, current architecture,
interfaces/domain/security, environment/operations/testing, and applicable
approaches/lessons. Investigations supply hypotheses and evidence, not settled
truth. Verify conflicts rather than selecting by modification date.

Stable topical files describe current state. Lessons, decisions, and
investigations require explicit timestamped filenames, for example
`lessons/20260905-120000-cache-key.md`; `architecture/runtime.md` is a state
example. `memory_files_create` accepts one relative path and does not add a timestamp. Preserve
event history, stable IDs, and links when reorganizing topics.

## Category examples

- [Lessons, approaches and rules](categories-practice.md)
- [Architecture, decisions, interfaces and domain](categories-design.md)
- [Environment, operations, testing, security and investigations](categories-delivery.md)

## Frequently Confused Pairs

### Lesson vs. Approach

- “This failed because the generated file is cached” → `lessons`.
- “Always invalidate generated-code cache after schema changes” → `approaches`
  or `rules`, depending on whether it is optional or mandatory.

### Rule vs. Decision

- “Paths MUST remain within project root after symlink resolution” → `rules`.
- “We chose post-resolution containment checks over lexical checks because…” →
  `decisions`.

### Architecture vs. Interface

- “Worker talks to coordinator over a Unix socket” → `architecture`.
- “Socket handshake fields, version negotiation, errors, and timeouts” →
  `interfaces`.

### Approach vs. Operations

- “Use staged rollout with compatibility overlap” → `approaches`.
- “Run these commands in this order, verify X, rollback with Y” → `operations`.

### Domain vs. Rule

- “A provider session may contain many tasks” → `domain` if it defines project
  meaning.
- “Agents MUST NOT equate session closure with task completion” → `rules`.

### Environment vs. Lesson

- “Bun 1.x resolves this import differently in this project” → `environment`
  as the current compatibility fact.
- “We lost two hours because the documented import path was wrong; this check
  exposed it” → `lessons` as the historical learning.

### Investigation vs. Decision

- “We are comparing SQLite and append-only files” → `investigations`.
- “We selected SQLite; here are the tradeoffs and consequences” → `decisions`.

---

## Categories Deliberately Excluded

The following usually belong elsewhere rather than in durable project memory:

- **Tasks / progress / roadmap:** use the project’s task or planning system.
- **Raw incidents / logs:** use incident artifacts or log storage; retain only
  sanitized lessons and runbook changes.
- **Source code documentation:** keep canonical API docs and comments near the
  code; memory provides routing and non-obvious context.
- **Personal preferences:** make them project rules only after explicit project
  adoption.
- **Secrets / environment values:** use a secret manager and documented variable
  names, never values.
- **General knowledge:** use normal documentation or retrieval; project memory
  is for project-specific consequences.
