---
id: PG-20261021-1120-defer-the-startup-reconciliation-3b7f2a19-6d54-4c8e-b3a1-9d0e7f4a2c85
title: "Defer the startup reconciliation for the MCP server"
stub: defer-the-startup-reconciliation
created: 2026-10-21T11:20:00Z
updated: 2026-10-21T11:20:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - mcp
  - startup
  - documentation
related:
  - name-the-file-after-the-id
---

# Defer the startup reconciliation for the MCP server

> **One-liner:** The MCP server begins its first reconciliation in the background and answers while the index is being built; the diagnostic command still waits, and the library's default still waits.

## 1. Overview

**Problem / Motivation:** The server answered nothing until its first reconciliation finished, so a large vault made the startup as slow as the scan. The first pass is also what indexes the existing files and what renames a file whose name disagrees with the id inside it.

**Approach:** Let the server start on the reconciliation rather than after it, keep the waiting behavior everywhere it is a contract, and publish what a caller observes in that window.

**Expected Outcome:** A server that answers immediately, a diagnostic that still describes a completed pass, and a published statement of what a search can see in between.

## 2. Context & Background

The framework's creation awaited the synchronization's start, whose initialization starts the watcher and then runs the initial scan. The CLI's `serve` awaited the framework, so the server did not accept a request until the pass had finished.

## 3. Goals & Objectives

- [x] The MCP server does not wait for the first pass.
- [x] The library's default still waits, so no existing caller changes.
- [x] The diagnostic command still waits.
- [x] A deferred startup failure is reported, not fatal, and stays visible to a waiter.
- [x] The status report tells the truth while the pass runs.
- [x] The published surface states that a search issued right after the start may find nothing.

## 4. Acceptance Criteria

- [x] AC1: The gate is green: 439 pass, 2 skip, 0 fail, 3438 assertions across 25 files, and the stdio smoke passes with 64 tools.
- [x] AC2: A live stdio session against a 352-object vault shows the first status call reporting no objects, a synchronization in progress and no completed report, and the startup then completing with all 352 objects indexed and no issue.
- [x] AC3: The published search description carries the sentence about the background startup, and the documentation quotes it byte for byte.

## 5. Scope

**In scope:** the framework's startup option, the awaitable startup report, the CLI's serve and diagnostic behavior, the published search description, the documentation and the vault records.

**Out of scope:** the reconciliation itself, the watcher, the debounce, the search ranking, the embedding pipeline and the error codes.

## 6. Work Items

1. **The option.** The framework's creation takes an option that makes the start happen without awaiting the initial scan. The default preserves today's behavior for every other caller.
2. **The awaitable.** The framework exposes the startup reconciliation, so a caller can await its report or learn that it failed.
3. **The CLI.** `serve` defers; `sync` and `status` wait, so the diagnostic report describes a completed pass.
4. **The failure path.** The deferred startup attaches a handler, so a failure is delivered to the error channel, is not an unhandled rejection, does not stop the server, and is still visible to a waiter.
5. **The publication.** The search description states that the startup reconciliation runs in the background and that a search issued right after the start may find nothing.
6. **The records.** ADR 0015, the README, the core schema guide, the library guide, the ergonomics proposal, the decisions index, the agent skill and its tool reference, and the vault's decision, contract, two criteria and two tests.

## 7. Verification

- `bun run check`: 439 pass, 2 skip, 0 fail, 3438 assertions across 25 files; the stdio smoke passes with 64 tools.
- A live stdio session against the vault copy: the first status call reports zero objects with a synchronization in progress and no completed report, a search at that moment finds nothing, and the startup then completes with all 352 objects indexed, zero issues, and a search that finds its hits.
- The published description in the tool list carries the new sentence.

## 8. Findings

- A failure seen during this unit's verification was reported as a transaction-control error, "no such savepoint", and was first read as a concurrency defect between the background pass and a request. That reading was wrong, and an independent review corrected it: better-sqlite3's line 73 is the rollback path, and repeated savepoint names are safe for properly nested synchronous calls. The cause is environmental: the MCP stdio transport passes the server a minimal environment without `TMPDIR`, SQLite's temporary directory falls back to a location that is not writable in this sandbox, the operation that needs a temporary file fails inside a transaction, and the rollback cleanup reports the transaction-control error instead of the original one. With a writable temporary directory the same run completes with all 352 objects and no error.
- The consequence worth keeping is that a transaction-control error can mask the original failure, because the rollback path's own error replaces it.
- A separate risk was identified and not changed: a read that opens a transaction on the shared connection can observe the writer's uncommitted rows, so a status call during a pass may report a partial count. The published status surface discloses that a synchronization is running, and the proposed remedy is a dedicated reader connection, which is a deliberate future unit rather than a fix for a proven defect.

## 9. Open Items

- The change is uncommitted.
- The live cache is still at schema version 2 and the owner removes it; the next synchronization rebuilds it.
- A dedicated reader connection for the search and status paths is a candidate follow-up, with the invariant that public reads take one committed snapshot on a connection that never participates in cache-write transactions.

