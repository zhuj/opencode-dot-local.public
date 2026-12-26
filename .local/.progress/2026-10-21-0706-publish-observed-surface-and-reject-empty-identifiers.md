---
id: PG-20261021-0706-publish-observed-surface-and-reject-empty-identifiers-5c1e7a42-9d38-4b6f-8a20-3f7c1e2b9d64
title: "Publish the observed surface and reject empty identifiers"
stub: publish-observed-surface-and-reject-empty-identifiers
created: 2026-10-21T07:06:00Z
updated: 2026-10-21T07:06:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - mcp
  - tool-surface
  - schemas
  - documentation
related:
  - structree-tool-scenario-check
---

# Publish the observed surface and reject empty identifiers

> **One-liner:** The four gaps found by driving the live tool surface are closed: the published surface now names the lexical overflow class, states the hybrid fallback and the retired-object rule, and an empty identifier is refused instead of stored.

## 1. Overview

**Problem / Motivation:** The previous session's check of the tool surface found four places where the published text was silent or incomplete about what the server actually does. Three were publication gaps; one was a validation gap.

**Approach:** Decide each gap with the owner, then change the smallest thing that makes the surface true, and put the reasoning where it survives.

**Expected Outcome:** The published descriptions, the documentation, the agent skill, the decision log and the project vault all state the same behavior, and an empty identifier no longer produces an object that points at nothing.

## 2. Context & Background

The four findings, as observed against the live server on 2026-10-21:

- A query with 129 distinct tokens fails with `INTERNAL`; the published query description said only "more causes an error".
- A punctuation-only query yields no lexical match, but hybrid mode still returns semantic-ranked hits; the mode description did not say so.
- A retired object stays in its listing and in search results; nothing said so.
- A create with `project: ""` is accepted and stored, so a required owner identifier can point at nothing.

The 128-token cap was traced to a hard-coded guard in `src/lib/sqlite/fts-index.ts` with no recorded rationale since the initial commit. A probe showed it is not a SQLite limit: SQLite 3.53.4 executed 2000 AND-joined and 5000 OR-joined terms without error.

## 3. Goals & Objectives

- [x] The published surface names the error class of a lexical overflow.
- [x] The published surface states the hybrid fallback for a query with no lexical tokens.
- [x] The published surface states that a retired object remains listed and searchable.
- [x] An empty identifier is rejected as invalid input.
- [x] The 128-token cap keeps its behavior and gains a recorded rationale.
- [x] The documentation, the skill, the decision log and the vault agree with the implementation.

## 4. Acceptance Criteria

- [x] AC1: The gate is green: 370 pass, 2 skip, 0 fail, 2986 assertions across 24 files, and the stdio smoke passes with 64 tools.
- [x] AC2: A fresh stdio MCP session over the official client confirmed every published statement at runtime, including the two refusal paths and the hybrid fallback.
- [x] AC3: Every document that quotes a published description quotes the current source text byte for byte, and the stale wording survives only in the protected historical records.
- [x] AC4: The vault records the decision, the three contracts, the scenario, the two criteria and the tests, and resyncs clean.

## 5. Scope

**In scope:** the published tool descriptions, the identifier schemas, the three path `id` arguments, the documentation, the agent skill, the decision log and the vault.

**Out of scope:** the error taxonomy, the lexical cap's value, target-existence validation, the listing and search behavior, and the historical decision records.

## 6. Work Items

1. **The owner's decisions.** Publish the class rather than reclassify the overflow; keep the cap and record why; reject empty identifiers; publish the retired rule rather than hide retired objects.
2. **The search surface.** The query description names `INTERNAL`; the mode description states that hybrid still runs the semantic ranking for a query with no lexical tokens and that those hits carry no lexical evidence.
3. **The listing surface.** The `retiredAt` field description and the per-type list description state that a retired object is still listed and searchable, and that the field is how a caller excludes it.
4. **The identifiers.** `IDSchema` is a non-empty string, so every relation identifier inherits the rule; the published JSON Schema exposes `minLength: 1`; the `id` and `object` argument descriptions and every identifier field description state it. The three path `id` arguments are non-empty too, so an empty id is refused instead of looked up.
5. **The cap.** The guard is unchanged and now carries a comment recording what it counts, that it is a self-imposed bound rather than a SQLite limit, with the measurement, and that the failure surfaces as `INTERNAL` by decision 0008.
6. **The records.** ADR 0011, the documentation, the agent skill, and nine vault objects plus two updated unit-test objects.

## 7. Verification

- `bun run check`: 370 pass, 2 skip, 0 fail, 2986 assertions across 24 files; the stdio smoke passes with 64 tools.
- A fresh stdio MCP session over the official client, with a temporary vault and the pinned ONNX snapshot: 64 tools; the query description names `INTERNAL`; the mode description states the hybrid fallback; the list description and the `retiredAt` description state the retired rule; a 129-token query fails with `INTERNAL` and the overflow message; an empty `object.id`, an empty `object.relations.project` and an empty `id` each fail with an input validation error naming the argument; a retired object stays listed with its `retiredAt` and stays a search hit; a punctuation-only hybrid query returns semantic-ranked hits with a null `fulltextRank` and a set `semanticDistance`, while the same query in fulltext mode returns none.
- An independent grep of the documentation scope: the old mode description and the old list wording survive only in the protected historical decision records, and the current query and mode strings appear in every file that carries them.
- The vault holds 317 objects, all embedded, with zero issues after a clean resync.

## 8. Findings

- The overflow class is still `INTERNAL`, so a caller's own over-limit query is still reported as a server fault. The mitigation is that the published description now names the class, so an agent shortens its own query instead of reporting a fault. Reclassifying it as `VALIDATION` remains available and would contradict decision 0008.
- The cap is a bound the framework needs, not a capacity limit it inherits; the number is conservative and now carries its rationale in the code, the decision record and the documentation.
- Retirement is a marker, not a filter. A caller that wants active-only results must inspect `retiredAt`; the surface now says that rather than leaving it to be discovered.

## 9. Open Items

- The change is committed with the previous session's work as `eb1bc25`, because the two units share files whose hunks cannot be split without leaving the documentation inconsistent with the code. The commit is not pushed.
- A live MCP connection keeps serving the build it started with until the host restarts it.
