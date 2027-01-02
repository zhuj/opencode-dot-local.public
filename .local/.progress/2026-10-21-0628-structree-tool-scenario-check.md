---
id: PG-20261021-0628-structree-tool-scenario-check-3f7c1d90-5b62-4a8e-9c14-7d2e6b0a5c31
title: "Check the structree MCP tools across different scenarios"
stub: structree-tool-scenario-check
created: 2026-10-21T06:28:00Z
updated: 2026-10-21T06:28:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - verification
  - mcp
  - tool-surface
related: []
---

# Check the structree MCP tools across different scenarios

> **One-liner:** All 64 structree MCP tools were exercised live against the project vault across discovery, read, search, write, conflict and error paths; the vault ended in exactly the state it started, and four observations remain open.

## 1. Overview

**Problem / Motivation:** The MCP tool surface had been built and unit-tested, but the previous session's evidence was a stdio smoke run with 64 tools. Nobody had driven the tools as an agent would, through a realistic sequence, against the real vault.

**Approach:** Treat the tool surface as the product. Drive the documented workflows end to end through the MCP connection, assert the contract each call advertises, then delete every object created so the vault returns to its starting state.

**Expected Outcome:** Evidence that the tool surface works for an agent in ordinary use, plus an honest list of the places where the advertised contract and the behavior disagree.

## 2. Context & Background

The vault at `.local/.structree/objects` held 308 objects over 12 registered types, all embedded, with zero index issues. The 64 tools are 60 per-family CRUD tools plus `objects_status`, `objects_definitions`, `objects_search` and `objects_resync`.

## 3. Goals & Objectives

- [x] Exercise discovery, read, search, write, concurrency and error paths through the live MCP connection.
- [x] Assert the contract each tool advertises, including the documented invariants.
- [x] Leave the vault byte-identical in content to the state before the check.
- [x] Report every disagreement between advertised behavior and observed behavior.

## 4. Acceptance Criteria

- [x] AC1: Every one of the 64 tools was called at least once, or deliberately excluded with a reason.
- [x] AC2: A full object graph was created across all 12 types, updated, conflict-checked, searched, resynced and deleted.
- [x] AC3: The vault ended with 308 objects, 308 embeddings, zero issues and the same per-type counts it started with.
- [x] AC4: Each finding was reproduced twice or confirmed by a second call.

## 5. Scope

**In scope:** the 64 MCP tools of the project-local structree server, exercised against the project vault.

**Out of scope:** changes to the implementation, the configuration, the documentation and the test suite. This session observed; it did not repair.

## 6. Work Items

1. **Discovery.** `objects_status` reported the driver, the index path, 308 objects, 308 embeddings, zero pending, zero issues, 12 registered types and the provider fingerprint. `objects_definitions` returned the 12 type schemas and the 7 guidance lines, and the same call with a `type` filter returned exactly that type.
2. **Read.** All 12 list tools were called with `includeBody: false`; each returned its `total`, and the totals sum to the 308 objects in the status report. `get` returned the object, its body, its path and its checksum.
3. **Search.** Full-text, semantic and hybrid all returned ranked hits with their own evidence fields: a full-text hit carried a bounded excerpt, a semantic hit carried a distance and a matched chunk, and a hybrid hit carried an RRF score. A natural-language question with no keyword overlap returned the incomplete-scan contract first. The type filter narrowed candidates, `types: []` returned no hits without touching a provider, `topN` bounds were enforced at 1 and 100, an unknown type and an unknown mode were rejected by the schema, and a blank query was rejected with `VALIDATION`.
4. **Write.** A graph of 15 objects was created across all 12 types: project, goal, feature, scenario, criteria, interface, contract, entity, decision, and the three test kinds. Each create returned a path, a checksum and a body.
5. **Index.** The objects were searchable immediately, without an explicit resync, and were embedded automatically: the status report moved from 308 to 323 objects and 323 embeddings with zero pending. `objects_resync` was idempotent over them: 323 scanned, 0 indexed, 323 unchanged, 0 deleted, 0 issues.
6. **Concurrency.** An update with the current checksum succeeded. The same update repeated with the now-stale checksum and with a wrong checksum both failed with `CHECKSUM_CONFLICT` and reported the actual checksum. An update of a missing object failed with `NOT_FOUND`, so the missing object wins over the bad checksum.
7. **Invariants.** An update that changed `object.id` failed with `IMMUTABLE_ID`; one that changed `createdAt` failed with `IMMUTABLE_CREATED_AT`. A second create of an existing id in the same type failed with `ALREADY_EXISTS`, while the same id in a different type was accepted, matching the documented rule that ids are unique within their type. A create that omitted a required relation key was rejected by the schema.
8. **Deletion.** All 15 objects were deleted in one pass with their current checksums; deleting an already deleted object and deleting one that never existed both failed with `NOT_FOUND`.
9. **Restoration.** The vault returned to 308 objects, 308 embeddings, zero pending, zero issues and the same 12 per-type counts. The object directory holds 308 files and no scratch file remains. The Git working tree is unchanged by this session, because `.local` is ignored.

## 7. Verification

- `objects_status` after the check: 308 objects, 308 embedded, 0 pending, 0 issues, no last error.
- The 12 list totals after the check equal the totals before the check, one for one.
- `objects_resync` after the check: 308 scanned, 0 indexed, 308 unchanged, 0 deleted, 0 issues.
- `find .local/.structree/objects -name '*.md'` counts 308 files, and no file name contains the scratch prefix.

## 8. Findings

Four observations are open. None of them breaks the documented contract, and none was repaired in this session.

- **F1. A client-input limit is reported as `INTERNAL`.** A search with 129 distinct tokens fails with `INTERNAL` and the message "Full-text search accepts at most 128 distinct tokens." The limit is advertised in the tool description, and the neighbouring blank-query case is reported as `VALIDATION`, so the class of this error is inconsistent with the rest of the input surface. The boundary itself is exact: 128 tokens are accepted and return no hits, 129 fail.
- **F2. A punctuation-only query returns hits in hybrid mode.** The text "--- !!! ???" produces no lexical match, as documented, but hybrid still ranks 10 objects because the semantic ranking has no lexical candidate to fall back on. Full-text mode returns no hits for the same query. The behavior is defensible, but the description does not warn that a query with no lexical meaning still produces a semantic answer.
- **F3. An empty required relation is stored.** A feature created with `project: ""` is accepted, and the value is stored as the empty string, while omitting the key entirely is a schema error. Dangling targets are documented as allowed, so the question is only whether the empty string is intended to be a target like any other.
- **F4. A retired object stays visible.** Setting `retiredAt` on a feature leaves it in the list of features and in full-text search results. `retiredAt` is a passive marker with no filtering anywhere in the implementation, and no document promises that retired objects drop out of listings.

## 9. Open Items

- The four findings are observations, not defects with agreed owners. F1 is the one with a clear expected answer.
- The working tree still holds the uncommitted work of the previous session, including ADR 0010.

## 10. Progress Log

### 2026-10-21T08:35:00Z — The checked scenarios are now in the vault

The sweep's behaviors had no home in the vault: the sixty existing criteria covered the CRUD round
trip, the error contract, the search modes and the index, but not the properties this sweep actually
established. The scenario `agent-tool-surface-sweep` now carries six criteria for them, with two
scenario tests and an acceptance test as the evidence, and the four unit-test objects and four
governing decisions are linked to it. The vault holds 327 objects with zero issues after a clean
resync. The four findings above were decided in the follow-on unit recorded in
[publish-observed-surface-and-reject-empty-identifiers](2026-10-21-0706-publish-observed-surface-and-reject-empty-identifiers.md).
