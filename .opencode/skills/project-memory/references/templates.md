# Project Memory Templates

Use these templates when dot-local MCP is unavailable or when a category
needs a richer hand-written entry. Keep scalar frontmatter values on one line;
write every non-empty list as a block sequence with one item per line. Empty
lists may remain compact.

For manual writes, follow the single-lock protocol in
[concurrency](concurrency.md). Don't hold a manual lock while invoking MCP
mutators. Templates describe valid content, not a prerequisite for discovery:
malformed files remain inspectable and are labeled invalid until repaired.

## Metadata Contract

```yaml
---
id: "PM-LESSONS-4f71e9e5-32e8-4a60-a312-fc5949a278d2"
title: "Build cache key includes generated schema"
category: "lessons"
status: "active"
created: "2026-08-01T15:01:22.000Z"
updated: "2026-08-01T15:01:22.000Z"
summary: "Changing the schema requires invalidating the generated-code cache."
scope:
  - "src/schema/**"
  - "scripts/generate.ts"
tags:
  - "build"
  - "cache"
  - "schema"
confidence: "high"
review_after: "2027-08-01"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---
```

### Required authoring fields

These are the skill’s authoring conventions, not a claim that the file parser
checks every field or enforces category-path agreement for existing files.

| Field | Meaning |
|---|---|
| `id` | Stable project-wide identifier. Never reuse an ID. |
| `title` | Precise human-readable title. |
| `category` | Exactly one primary category directory name. |
| `status` | `draft`, `active`, `superseded`, or `obsolete`. |
| `created` | ISO-8601 timestamp of first creation. |
| `updated` | ISO-8601 timestamp of latest meaningful change. |
| `summary` | One sentence sufficient for an index entry. |
| `scope` | Project-relative paths, components, environments, or `"**"`. |
| `tags` | Small retrieval vocabulary; prefer established project terms. |
| `confidence` | `low`, `medium`, `high`, or `verified`. |

### Recommended fields

| Field | Meaning |
|---|---|
| `review_after` | Date after which freshness must be verified. Empty only when aging is irrelevant. |
| relationship arrays | Typed links to entry IDs. Keep empty arrays rather than inventing links. |

New tool-generated IDs are `PM-<CATEGORY>-<UUID>`, generated once and stable across
moves. Preserve legacy IDs and relationship targets. The ID above is illustrative;
generate a fresh unique ID for each new entry rather than copying it. Human
templates may use unique illustrative IDs, but a filename or leaf-derived ID
isn't guaranteed unique. Exact path reads can inspect missing or duplicate IDs;
ID lookup rejects ambiguous duplicates; the file adapter has no traversal tool.

### Status semantics

- `draft`: useful working memory but not yet confirmed or accepted.
- `active`: current guidance or verified history.
- `superseded`: replaced by another entry; retain links and reason.
- `obsolete`: no longer applicable, invalid, or intentionally retired.

Validation is separate from lifecycle. `valid` primarily checks the parsed
frontmatter and recognized category and ID; noted or ambiguous documents can
still have `valid: true`. Only valid active non-note unambiguous records are
eligible for current guidance. Missing folder indexes do not invalidate source
content.

For a decision that is proposed or rejected, keep lifecycle `status` separate
from the body’s decision outcome. For example, an accepted historical decision
is usually `active`; a rejected proposal may also be `active` as a valid record
of what was rejected.

### Confidence semantics

- `low`: early report, weak evidence, or incomplete reproduction.
- `medium`: plausible and supported, but not independently verified.
- `high`: directly observed or accepted with good evidence.
- `verified`: reproduced, tested, or checked against an authoritative source.

Confidence does not replace status. An active rule may have verified authority;
an active lesson may be high-confidence but still narrowly scoped.

## Optional Body-Level Claim Provenance

Use this optional body section only when a material claim needs more provenance
than its surrounding category template already supplies. Keep it in the body.
Do not add nested OKF frontmatter, new metadata fields, or parser/schema
requirements. See [evidence and provenance](evidence.md) for selection and
freshness rules.

```markdown
### Claim: {concise material claim}

- **Evidence:** {exact paths, commands, tests, artifacts, or authorities}
- **Basis:** {observation, measurement, specification, interpretation, or inference}
- **Scope:** {applicable components, paths, versions, environments, and exclusions}
- **Producer:** {person, agent, tool, or process}
- **Verification state:** {state, verifier, and check when applicable}
- **Freshness limits:** {baseline and invalidation trigger}
```

This is not a replacement for required frontmatter, typed relationships, or
category-specific evidence sections. Omit it for trivial claims and when the
same facts are already explicit nearby.

---

## Root Index Template

Use the [copy-ready root index](../assets/memory-template/index.md). The root maps categories and task routes and holds recent changes. Keep permanent navigation outside the recent-change block. Refresh updates the root's marked recent-change block; repair missing indexes and marker pairs before refreshing.

## Category Index Template

Each folder index routes its immediate entries and may include authored child-folder links and an authored relationship map. Keep permanent navigation and diagrams outside the generated block. Refresh fills the block in an existing index; preserve exactly one ordered entries marker pair, even in an empty seed. Use a topical purpose for a topic index. Missing indexes do not hide entry files.

````markdown
# {Category Title}

> {One-sentence purpose.}

**Put here:** {concise inclusion rule}

**Do not put here:** {concise exclusion rule}

This index routes immediate entries and child folders. Only valid active
entries are current guidance; invalid entries remain visible for inspection.

## Relationship Map

_Optional authored diagram; keep it consistent with entry metadata._

## Entries and Child Folders

<!-- project-memory:entries:start -->
_No entries yet._
<!-- project-memory:entries:end -->

## Grooming Notes

- Review trigger: {category-specific trigger}.
- Preserve superseded and obsolete entries in the generated list.
- Add manual notes only when they improve routing or explain a migration.
````

---

## Lesson Template

```markdown
## Context

What task, component, environment, and intended outcome led to this lesson?

## Observation

State the surprising or non-obvious project-specific finding. Separate what
was directly observed from what was inferred.

## Evidence

- Exact file paths, symbols, versions, commands, test names, or retained
  artifacts.
- Failed attempt(s) and the condition that caused failure when useful.

## Why It Matters

What breaks, wastes time, or becomes unsafe if the next agent does not know
this?

## Recommendation

Direct, actionable guidance. Include applicability and any verification step.

## Anti-patterns

What should not be repeated, and what failure does it cause?

## Applicability and Expiry

Where does this lesson apply? What change would make it stale?
```

---

## Approach Template

```markdown
## Goal

What recurring class of work does this approach solve?

## Use When

- Preconditions and applicable scopes.

## Do Not Use When

- Counterexamples or conditions where another approach is better.

## Method

1. Ordered high-level steps.
2. Decision points and required checks.
3. Links to exact runbooks when operational commands are needed.

## Tradeoffs

Benefits, costs, complexity, and alternatives.

## Validation

Tests, metrics, observed results, or lessons that support the approach.

## Failure Modes and Recovery

Known ways this approach fails and how to detect or recover.
```

---

## Rule Template

```markdown
## Rule

State the obligation using deliberate `MUST`, `SHOULD`, `MUST NOT`, or an
unambiguous equivalent.

## Scope

Paths, components, environments, actors, and exceptions.

## Rationale

Why the rule exists. Link to decisions, lessons, security findings, or domain
invariants.

## Authority

Who or what established the rule: accepted decision, specification, owner,
policy, or user instruction.

## Enforcement

Tests, linters, hooks, review checks, or runtime validation.

## Examples

Correct and incorrect examples, kept small.

## Exceptions and Change Process

How exceptions are approved and how the rule may be superseded.
```

---

## Architecture Template

````markdown
## Scope

The subsystem or concern this current-state note covers.

## Current Structure

Components, responsibilities, ownership, dependency direction, and persistence.

## Data and Control Flow

```mermaid
flowchart LR
  A[Component A] --> B[Component B]
```

## Boundaries and Invariants

What must remain true across components and failure modes?

## Key Locations

| Concern | Project location |
|---|---|
| Implementation | `src/...` |
| Configuration | `...` |
| Tests | `...` |

## External Dependencies

Services/libraries and links to their interface or environment entries.

## Known Drift and Risks

Where implementation and intended architecture differ, or where review is due.

## Change History

Link to decisions that produced meaningful changes; do not duplicate their
rationale.
````

---

## Decision Template

```markdown
## Decision State

`proposed`, `accepted`, `rejected`, or `superseded`, with date and authority.

## Context

The problem, constraints, and forces that made a decision necessary.

## Decision

The selected option, stated precisely.

## Alternatives Considered

| Alternative | Benefits | Costs / reason not selected |
|---|---|---|
| ... | ... | ... |

## Consequences

Positive, negative, operational, compatibility, and migration effects.

## Implementation and Rollback

How the decision is applied, how partial rollout is handled, and whether it can
be reversed.

## Resulting Memory Updates

Links to architecture, rules, interfaces, operations, testing, or security
entries changed by this decision.
```

---

## Interface Template

```markdown
## Contract Scope

Boundary, producers, consumers, ownership, and canonical source.

## Compatibility and Versioning

Version negotiation, stability guarantees, deprecation, and migration rules.

## Inputs

Fields, types, validation, ordering, and size constraints.

## Outputs

Success forms, side effects, idempotency, and consistency guarantees.

## Errors and Timeouts

Error taxonomy, retryability, cancellation, timeout, and partial-failure rules.

## Invariants

Contract properties that every implementation and consumer must preserve.

## Security

Authentication/authorization assumptions and links to security entries. Never
include credential values.

## Examples

Small representative examples; link to canonical fixtures for complete cases.
```

---

## Domain Template

```markdown
## Definition

Precise project-specific meaning, aliases, and non-meanings.

## Invariants

Facts that remain true across implementations.

## Lifecycle or States

States, allowed transitions, and terminal conditions when applicable.

## Relationships

How this concept relates to other domain concepts.

## Examples and Non-examples

Concrete boundary cases that prevent ambiguous interpretation.

## Source of Truth

Owner, specification, code, or decision that defines the concept.
```

---

## Environment Template

```markdown
## Applies To

Operating systems, runtimes, deployment tiers, or developer environments.

## Supported Versions

| Component | Supported / required version | Evidence |
|---|---|---|
| ... | ... | ... |

## Setup and Verification

Minimal setup facts and commands that verify the environment without exposing
secrets.

## Compatibility Notes and Quirks

Project-specific differences, unsupported combinations, and observed behavior.

## Upgrade Impact

What must be re-verified or migrated when versions change?

## Review Trigger

Version release, dependency update, platform change, or explicit review date.
```

---

## Operations Template

```markdown
## Goal and Safety Scope

What operation this runbook performs and where it is safe to run.

## Preconditions

Access, backups, compatibility state, maintenance windows, and placeholders for
secret-backed values.

## Procedure

1. Exact ordered steps.
2. Stop conditions before destructive or irreversible actions.
3. Expected output or state after each important step.

## Verification

How to prove the operation succeeded and no hidden partial failure remains.

## Rollback or Recovery

Steps, limits, data-loss implications, and escalation conditions.

## Failure Modes

Known symptoms, causes, and safe diagnostics.

## Ownership and Review

Owner, last rehearsal, and next review trigger.
```

---

## Testing Template

```markdown
## Behavior and Scope

What behavior or subsystem this testing note covers.

## Test Layers

Unit, component, integration, end-to-end, property, security, or performance
responsibilities.

## Commands and Environment

Canonical commands, required services, and deterministic setup.

## Fixtures and Test Data

Ownership, builders, clocks, randomness, isolation, and cleanup invariants.

## Acceptance Evidence

Rules, interfaces, or domain behavior these tests validate.

## Known Gaps and Flakes

Impact, reproduction, mitigation, owner, and intended resolution.

## Anti-patterns

Project-specific test practices that create false confidence or instability.
```

---

## Security Template

````markdown
## Scope and Assets

What is protected, sensitivity level, and who owns the boundary.

## Trust Boundaries

```mermaid
flowchart LR
  U[Untrusted input] --> V[Validation boundary] --> T[Trusted component]
```

## Threats and Assumptions

Relevant abuse cases and assumptions; label unresolved claims.

## Required Controls

Preventive, detective, and recovery controls with enforcement links.

## Prohibited Actions

Unsafe data flows, logging, storage, or bypasses.

## Verification

Tests, reviews, monitoring, or audits that demonstrate the controls.

## Exceptions and Expiry

Approved exception, owner, compensating control, and expiration date.

## Sensitive Detail Policy

State where restricted details live; do not reproduce them here.
````

---

## Investigation Template

```markdown
## Question

One answerable uncertainty with project impact.

## Why It Matters

What decision, risk, or implementation is blocked or affected?

## Hypotheses

| Hypothesis | Current confidence | Disconfirming evidence sought |
|---|---|---|
| ... | ... | ... |

## Evidence

Chronological, sourced observations. Distinguish measurement from
interpretation.

## Experiments

Reproducible procedure, variables, expected signals, and results.

## Current Assessment

What is known, unknown, and contradicted right now. Do not present this as an
active rule or architecture fact.

## Exit Criteria and Promotion Target

What evidence resolves the question, by when, and whether the result should
become a lesson, decision, approach, environment fact, or current-state update.

## Resolution

When closed, link the promoted entries and explain why this investigation is
superseded or obsolete.
```

---

## Supersession Note

When marking an entry superseded or obsolete, add this near the top of the body:

```markdown
> **Lifecycle note:** Superseded on YYYY-MM-DD by
> [`PM-CATEGORY-ID`](../category/replacement.md) because {specific reason}.
```

Update `status`, `updated`, relationship fields, and an explicit return link in
the retired entry. Use the current file lifecycle workflow and verify the
retained source, routing and cache separately. These
are writer obligations; adding `supersedes` doesn't automatically change the
target's status or create an inverse edge. See [relationships](relationships.md).
