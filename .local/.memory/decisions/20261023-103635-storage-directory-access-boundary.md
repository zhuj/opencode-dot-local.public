---
id: "PM-DECISIONS-9e9c3873-60f8-47e2-b243-32a2b77aa95b"
title: "Storage directory controls access to colocated derived caches"
category: "decisions"
status: "active"
created: "2026-10-23T10:36:44.146Z"
updated: "2026-10-23T10:39:26.138309+00:00"
summary: "User decision: a database cache beside its source files shares the storage directory access boundary; do not add cache-specific chmod/chown restrictions."
scope:
  - "src/lib/sqlite"
  - "src/lib/vault"
  - ".local/.progress/2026-10-22-2117-review.md"
tags:
  - "sqlite"
  - "cache"
  - "permissions"
  - "storage-boundary"
confidence: "verified"
review_after: "2027-10-23"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Storage directory controls access to colocated derived caches

## Decision State

Accepted by the user on 2026-10-23. This records an explicit project policy, not an inferred security requirement or a code change.

## Context

The project audit proposed tighter permissions for a derived SQLite cache after measuring different creation modes for source Markdown and a synthetic cache. The user rejected that policy assumption: a cache alongside the files it indexes belongs to the same storage-directory access boundary.

## Decision

- A database cache colocated with its source files must not receive additional access restrictions beyond the source files merely because it is a cache.
- The storage directory, including its cache, is the intended security/access boundary.
- Do not add cache-specific ownership or permission hardening using `chown`, `chmod`, private cache subdirectories, or equivalent access restrictions to implement the withdrawn audit proposal.
- This decision does not authorize changing existing source-file or directory permissions, relaxing current protections, moving cache storage, or changing application code.

## Alternatives Considered

| Alternative | Benefits | Costs / reason not selected |
| --- | --- | --- |
| Use the storage directory as the access boundary | Matches the owner's intended storage and sharing model; avoids artificial restrictions on derived data | Access to the directory must be managed by the operator; selected by the user |
| Enforce owner-private cache files or subdirectories | Adds an independent cache-specific barrier | Rejected by the user: the colocated cache should not be harder to access than its source files |
| Add a cache-specific private/shared setting or restrictive umask requirement | Could configure a separate cache policy | Not selected: reintroduces the rejected independent cache restriction policy |

## Consequences

The audit's `SEC-02` permission-hardening recommendation is withdrawn, not fixed or deferred. Its measured modes remain observations, not evidence of a defect against this accepted policy. Other audit findings are unaffected. The application must not impose a stricter cache-only access policy in the stated colocated-storage scenario.

## Implementation and Rollback

Recordkeeping only: update the review disposition and pending action plan. No source, configuration, ownership, or filesystem permissions are changed. Reconsider only on an explicit owner policy change or if cache placement leaves the stated source/storage boundary; the decision does not establish a policy for an unrelated remote or separately located cache.

## Resulting Memory Updates

This entry owns the colocated-cache access-policy decision. No pre-existing memory entry covering this policy was found by lexical search for permissions, chmod, chown, security boundary, or cache security. The original audit and later policy disposition are retained in the linked review rather than duplicated as transient task state.

### Claim: The storage directory is the access boundary for source files and their colocated derived cache

- **Evidence:** User decision on 2026-10-23: "db cache located next to files it built on top of **should not** have more security restrictions as files themselves, especially if it is a cache, so do not try to mask/restrict an access to it by chown/chmod - the storage file directory (including the cache inside) - this is the point". Recorded in [project review, Decisions Log and SEC-02 disposition](../../.progress/2026-10-22-2117-review.md), progress ID `PG-20261022-2117-review-af118439-cd47-4ab6-83c6-2948707a35db`.
- **Basis:** Explicit accepted user policy; not a runtime measurement or an inference that all deployments are secure.
- **Scope:** This project's derived database cache when colocated with its source files within the same storage-directory boundary. Does not prescribe restrictions for unrelated remote or separate caches.
- **Producer:** User; recorded by the orchestrator.
- **Verification state:** Policy wording checked against the explicit user decision; no application execution or permission changes are needed for this record.
- **Freshness limits:** Valid until the owner changes the policy or the colocated-storage assumption changes.
