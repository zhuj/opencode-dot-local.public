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

---

## 1. Lessons

**Question:** What surprising or non-obvious thing did actual work teach us?

**Store:**

- a bug fix that required non-obvious reasoning,
- an undocumented behavior observed in this project,
- a failed approach and the condition that made it fail,
- a task post-mortem insight,
- a project-specific gotcha that another agent could repeat.

**Do not store:**

- a generic best practice,
- the canonical procedure for future work,
- a mandatory project policy,
- a still-unverified hypothesis,
- a bare error log without the durable conclusion.

**Shape:** Timestamped, evidence-driven, generally historical. Preserve the
original observation. Supersede it when the recommendation no longer applies.

**Example:** “On this repository, generated GraphQL files are included in the
Bun cache key; editing only the schema without clearing that cache leaves stale
runtime types.”

**Boundary:** If the entry mainly says “here is the repeatable method we should
use,” it belongs in `approaches`, with links back to the lessons that justified
it.

---

## 2. Approaches

**Question:** How should we repeatedly accomplish a class of work?

**Store:**

- reusable implementation, debugging, migration, or review methods,
- patterns with applicability, preconditions, and tradeoffs,
- preferred workflows that are not strict obligations,
- generalized guidance derived from several lessons.

**Do not store:**

- a one-off observation,
- exact production recovery commands,
- a mandatory “must/must not” policy,
- an accepted architecture decision’s rationale.

**Shape:** Stable topical file. Update as the method evolves. Record validation
and known failure modes.

**Example:** “When adding a provider adapter, start from the contract fixture,
implement capability discovery, then enable write operations behind a feature
flag.”

**Boundary:** A strategy with choices is an `approach`; an exact ordered
operational procedure with verification and rollback is `operations`.

---

## 3. Rules

**Question:** What must, should, or must not be done in a defined scope?

**Store:**

- coding or architectural constraints,
- required compatibility or review policies,
- prohibited dependencies or data flows,
- naming, ownership, or change-management conventions,
- invariants that agents are expected to enforce.

**Do not store:**

- unapproved preferences,
- rationale without a current obligation,
- general domain facts,
- recommendations that are optional in practice.

**Shape:** Stable topical file with normative wording, scope, authority,
exceptions, and enforcement. Prefer RFC 2119-style `MUST`, `SHOULD`, and
`MUST NOT` only when the strength is intentional.

**Example:** “Public MCP tools MUST validate project-relative paths after
symlink resolution and MUST reject paths outside the repository root.”

**Boundary:** The `rule` says what is active now. The `decision` records why the
project chose it and what alternatives were rejected.

---

## 4. Architecture

**Question:** How is the system structured right now, and where are its
boundaries?

**Store:**

- components, responsibilities, and ownership,
- data and control flows,
- persistence and process topology,
- dependency direction and trust boundaries at a structural level,
- current invariants and known architectural debt,
- diagrams and links to canonical code locations.

**Do not store:**

- detailed API fields or error codes,
- historical rationale without current structure,
- transient task plans,
- generic architecture theory.

**Shape:** Stable, current-state topical files. Update whenever implementation
changes the described structure. Use diagrams when they reduce reading time.

**Example:** “The stdio MCP is a thin client; lifecycle ownership and shared
state live in the per-project singleton server reached through a Unix socket.”

**Boundary:** Architecture says which boundaries exist; `interfaces` specifies
the exact contract crossing those boundaries.

---

## 5. Decisions

**Question:** Why did we choose this option over meaningful alternatives?

**Store:**

- architectural and design decisions with real tradeoffs,
- accepted, rejected, or superseded choices,
- context, alternatives, consequences, and migration implications,
- decisions that establish rules or change current-state documents.

**Do not store:**

- routine implementation details with no meaningful alternative,
- current structure without rationale,
- a personal preference that was never accepted,
- open-ended research before a choice is made.

**Shape:** Timestamped decision record. Once accepted, preserve its original
rationale. Mark it superseded rather than rewriting history.

**Example:** “Use SQLite as the local coordination store instead of JSON files
because cross-process transactions and crash recovery are required.”

**Boundary:** Before a choice is made, use `investigations`. After acceptance,
update `architecture`, `rules`, `interfaces`, or other current-state categories
with the decision’s consequences.

---

## 6. Interfaces

**Question:** What exact contract crosses a component or system boundary?

**Store:**

- APIs, RPCs, MCP tools, CLI contracts, events, schemas, and file formats,
- producers, consumers, inputs, outputs, errors, compatibility, and versioning,
- protocol state machines and ordering guarantees,
- externally visible invariants and examples.

**Do not store:**

- whole generated schemas already canonical in the repository,
- broad component responsibilities,
- implementation details that do not affect consumers,
- credentials or production payloads.

**Shape:** Stable topical file, often one per boundary or contract family. Link
to the canonical schema/code and summarize only what agents need to navigate
and change it safely.

**Example:** “The worker heartbeat message is idempotent, carries a monotonic
lease generation, and older generations MUST be ignored.”

**Boundary:** External service version/setup facts belong in `environment`; the
request/response and compatibility contract belongs here.

---

## 7. Domain

**Question:** What do project-specific concepts mean, and what invariants govern
them?

**Store:**

- glossary terms and aliases,
- entity meanings and lifecycle states,
- business or product invariants,
- domain relationships and examples/non-examples,
- source-of-truth ownership for concepts.

**Do not store:**

- engineering workflow conventions,
- implementation architecture,
- generic industry definitions unless the project uses them differently,
- speculative product ideas.

**Shape:** Stable topical file. Prefer precise definitions and invariants over
long prose.

**Example:** “A task is complete only when the harness marks it complete; a
provider returning a final-looking message does not terminate the task.”

**Boundary:** A business invariant belongs here. A technical obligation used to
enforce it belongs in `rules`, and its wire representation belongs in
`interfaces`.

---

## 8. Environment

**Question:** What runtime, toolchain, version, platform, or setup fact affects
work in this project?

**Store:**

- supported runtimes and operating systems,
- compiler, package manager, database, browser, or SDK version constraints,
- setup facts and compatibility matrices,
- environment-specific quirks,
- reproducible verification commands,
- upgrade implications.

**Do not store:**

- secrets or machine-specific credentials,
- exact operational recovery procedures,
- API contracts,
- ephemeral local state that only affects one workstation.

**Shape:** Stable topical file with explicit versions, applicability, evidence,
and a relatively short review period.

**Example:** “The plugin executes under Bun, but its imports use Node-compatible
built-ins because the same shared library is also executed by the external Node
orchestrator.”

**Boundary:** A surprising version quirk may also justify a `lesson`; keep the
current compatibility fact here and link the historical lesson.

---

## 9. Operations

**Question:** What exact procedure runs, deploys, diagnoses, recovers, or
maintains the system?

**Store:**

- build, release, deploy, backup, restore, rotation, and recovery runbooks,
- ordered commands and prerequisites,
- success checks, rollback, and failure modes,
- safe diagnostic procedures,
- ownership/escalation information when project-relevant.

**Do not store:**

- raw incident logs,
- broad design patterns,
- one-off command history,
- secrets embedded in commands.

**Shape:** Stable executable runbook. Commands should be copyable only when safe;
otherwise use explicit placeholders. Always include verification and recovery.

**Example:** “To rotate the singleton socket protocol version: deploy the
backward-compatible server, verify dual-version connections, then update stdio
clients, then remove the old version in a later release.”

**Boundary:** The reasoning behind the strategy may live in `approaches` or
`decisions`; this category owns the exact procedure.

---

## 10. Testing

**Question:** How is behavior proven, and what fixtures, layers, commands, or
gaps matter?

**Store:**

- test strategy and layer ownership,
- canonical test commands and environment requirements,
- fixture and test-data contracts,
- meaningful coverage gaps or known flakes,
- acceptance evidence for rules, interfaces, and behavior,
- testing anti-patterns specific to the project.

**Do not store:**

- complete test source code,
- transient test output,
- generic testing advice,
- unresolved failures without investigation context.

**Shape:** Stable topical file. Update when test topology, commands, fixtures,
or known limitations change.

**Example:** “Lease-expiration tests use a fake monotonic clock; wall-clock
sleep is prohibited because it makes cross-platform CI flaky.”

**Boundary:** A discovered flake may begin as a `lesson`; the durable test
strategy and fixture rule belong here and may also establish a `rule`.

---

## 11. Security

**Question:** What assets, trust boundaries, threats, and reviewed controls
constrain this project?

**Store:**

- security invariants and trust boundaries,
- threat assumptions and abuse cases,
- required controls and verification,
- sensitive-data classifications at an abstract level,
- reviewed exceptions and their expiry,
- incident lessons after sensitive details are removed.

**Do not store:**

- credentials, exploit-ready production details, private payloads, or customer
  data,
- speculative vulnerabilities presented as confirmed,
- generic security checklists disconnected from project boundaries.

**Shape:** Stable topical file with tight scope, authority, review date, and
links to public or access-controlled canonical sources. Redact aggressively.

**Example:** “The proxy pool may handle only encrypted HTTP CONNECT/TLS traffic;
plaintext HTTP must remain direct because public proxies can observe and alter
content.”

**Boundary:** Security constraints can also be active `rules`. Store the threat
model and control rationale here; store the enforceable obligation in `rules`.

---

## 12. Investigations

**Question:** What remains uncertain, what evidence exists, and how will the
question be resolved?

**Store:**

- hypotheses and competing explanations,
- planned and completed experiments,
- evidence with confidence and provenance,
- unresolved contradictions,
- explicit exit criteria and intended promotion target.

**Do not store:**

- active rules or architecture presented as settled,
- indefinite brainstorming with no resolution path,
- raw logs without interpretation,
- a completed result that should be promoted elsewhere.

**Shape:** Timestamped and time-bounded. Use `draft` or `active` while open.
Resolve by linking to a lesson, decision, approach, or updated current-state
entry, then mark the investigation superseded/obsolete with the outcome.

**Example:** “Determine whether increasing model temperature after repeated
identical tool calls breaks loops reliably across the supported provider set.”

**Boundary:** An investigation records uncertainty. Once verified, promote the
conclusion and stop making readers interpret the experiment log as current
truth.

---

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
