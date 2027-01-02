# Architecture, decisions, interfaces and domain

Choose one [primary category](taxonomy.md#routing-rule); link rather than duplicate.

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
