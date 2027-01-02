# Environment, operations, testing, security and investigations

Choose one [primary category](taxonomy.md#routing-rule); link rather than duplicate.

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
