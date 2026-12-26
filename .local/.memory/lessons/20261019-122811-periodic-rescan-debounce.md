---
id: "PM-LESSONS-36e01b93-de92-4883-bba6-873ee35b13d3"
title: "Periodic recovery can starve behind trailing debounce"
category: "lessons"
status: "active"
created: "2026-10-19T12:28:19.291Z"
updated: "2026-10-19T12:29:04.416308+00:00"
summary: "Periodic recovery must make progress independently of the debounce; the watch lifecycle no longer resets periodic work behind a longer debounce."
scope:
  - "src/lib/vault/watch-lifecycle.ts"
  - "test/vault-sync.test.ts"
tags:
  - "reconciliation"
  - "debounce"
  - "periodic-recovery"
confidence: "verified"
review_after: "2026-11-19"
builds_on: []
supersedes: []
contradicts: []
related_to: []
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Periodic recovery can starve behind trailing debounce

## Context

`WatchLifecycle` provides periodic recovery when filesystem notifications are absent. The source baseline was inspected on 2026-10-19 with Bun 1.4.3; no Git revision was available. This lesson records a defect that was **fixed** on 2026-10-20; the current behavior is described under Resolution.

## Observation

Periodic ticks called the same trailing-edge `requestResync` path as watcher events. With a 10 ms periodic interval and 100 ms debounce, each idle tick reset the pending deadline. An offline probe of the actual class observed only the startup pass after 180 ms, with dirty state still true. A zero-debounce control completed eight passes in 80 ms. These observations establish scheduler starvation for the tested configuration, not a whole-framework failure measurement.

## Evidence

- [Source review R-003 and action plan](../../.progress/2026-10-19-1148-review.md), progress ID `PG-20261019-1148-review-c9a31615-b4ff-4098-a626-78add13b6031`.
- [Runtime probe commands/results and source hashes](../../.progress/2026-10-19-1148-review-evidence.json).
- `src/lib/vault/watch-lifecycle.ts:102` schedules periodic calls; `:112` resets the debounce deadline.
- `test/vault-sync.test.ts:337` exercises periodic recovery only with zero debounce.

## Why It Matters

A recovery timer must guarantee eventual work independently of a stream of debounce resets. Source scans can otherwise remain stale indefinitely under an accepted non-default configuration; the default long periodic interval was not shown to starve.

## Recommendation

Before changing this scheduler, preserve a regression that uses a nonzero debounce longer than the periodic interval and verifies progress, non-overlap, follow-up work, and shutdown. Separating periodic admission from event debounce is an unapproved proposal in R-003, not an accepted design decision or an implemented fix.

## Resolution

Fixed on 2026-10-20. Periodic recovery no longer routes through the event debounce, so a periodic tick cannot be postponed by a debounce that keeps resetting. Verified: with a 100 ms debounce and a 10 ms periodic interval the passes keep progressing, an event burst still coalesces into a single pass, and shutdown stops further passes. The regression test deliberately waits for a periodic pass before asserting that passes never overlap, so the assertion cannot be satisfied by the startup pass alone.

## Anti-patterns

Do not validate a periodic recovery mechanism exclusively with zero debounce. Do not infer that scheduling a timer guarantees its work can reach the execution deadline. Do not let two different triggers share one resettable deadline, because the one that resets it can starve the other.

## Applicability and Expiry

Applies to the reviewed `WatchLifecycle` implementation and its callers. The defect it describes was fixed on 2026-10-20, so the lesson is now a regression guard: revalidate after timer, admission or coalescing changes, and keep the regression that uses a nonzero debounce longer than the periodic interval. Keep the general progress-guarantee lesson.

### Claim Provenance

- **Basis:** Source control-flow inspection plus direct, synthetic, offline runtime observation; no filesystem, database, model, or network work in the timer probes.
- **Producer:** STORAGE specialist identified the condition; parent independently read the source and ran the actual class, then reproduced it again during the second review at commit `ed94d404` with the same result.
- **Verification state:** Independently corroborated for the tested scheduler configuration, not full application integration; the fix was independently verified.
- **Freshness limits:** The defect was observed on 2026-10-19 and fixed on 2026-10-20. No broader performance conclusion is implied.
