# Lesson, approach and rule templates

[Metadata and write rules](templates.md). Fill relevant sections only; replace placeholders.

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
