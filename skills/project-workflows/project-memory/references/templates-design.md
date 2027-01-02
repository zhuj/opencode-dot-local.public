# Architecture, decision, interface and domain templates

[Metadata and write rules](templates.md). Fill relevant sections only; replace placeholders.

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
