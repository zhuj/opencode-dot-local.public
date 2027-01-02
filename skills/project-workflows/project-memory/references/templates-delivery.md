# Environment, operations, testing, security and investigation templates

[Metadata and write rules](templates.md). Fill relevant sections only; replace placeholders.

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
