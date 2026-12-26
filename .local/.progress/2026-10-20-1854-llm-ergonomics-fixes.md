---
id: PG-20261020-1854-llm-ergonomics-fixes-5f2b8c13-90d7-4e6a-b41c-7a3e5d9c8206
title: "Fix the language-model ergonomics findings in the MCP tool surface"
stub: llm-ergonomics-fixes
created: 2026-10-20T18:54:05Z
updated: 2026-10-20T18:54:05Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - mcp
  - documentation
  - ergonomics
related: []
---

# Fix the language-model ergonomics findings in the MCP tool surface

> **One-liner:** Make the tool surface state the bounds it enforces, keep the status report bounded, publish the registered type names and the shared workflow, and record the decision.

## 1. Overview

**Problem / Motivation:** The user asked to "fix findings" after a proposal for improving the MCP surface for language models was written and put through an independent adversarial review.

**Approach:** Implement the changes the proposal ranked as actionable, in one implementation lane with a written specification, verify them at the protocol level against the built bundle rather than through the lane's report, and record the decision in `docs/decisions` and in the vault.

**Expected Outcome:** A caller that reads the advertised schema is never rejected for a bound the schema allowed, a status call does not flood the context, a wrong type name is corrected from the error, and the shared object-model contract is stated in one place.

## 2. Context & Background

The proposal recorded 13 findings and 5 omissions. The review found that several findings were accurate but overstated, that two misattributed a cause, and that the priority order was wrong. The corrected priority put the transport isolation first, the cheap truthfulness fixes second, compact discovery third, the workflow guidance after that, and three new API shapes last.

## 3. Goals & Objectives

- [x] The advertised tool schemas state the enforced bounds and the effective defaults.
- [x] The status report is bounded and says what the bound left out.
- [x] The registered type names travel with the errors and the schema that need them.
- [x] The shared workflow contract is published once and pointed at from every per-type tool.
- [x] A list call can omit the Markdown body.
- [x] The decision is recorded in `docs/decisions`, in the proposal and in the vault.

## 4. Acceptance Criteria

- [x] AC1: `bun run check` is green with 342 pass, 2 skip, 0 fail and 2429 assertions across 24 files, and the stdio smoke passes with 64 tools.
- [x] AC2: `bun run smoke:build` is green.
- [x] AC3: The advertised list schema carries `limit` 1 to 1000 and "Defaults to 50", and the search schema carries `topN` 1 to the configured maximum with its default.
- [x] AC4: An over-bound value is rejected by input validation with the bound in the message.
- [x] AC5: The status carries `issuesTotal`, `issuesTruncated` and `issuesByCode` at the top level and inside `lastSync`, and `objects_resync` still returns every issue.
- [x] AC6: The `types` filter is published as an enum, and an unknown type error carries `registeredTypes`.
- [x] AC7: Listing the 16 ADRs with `includeBody` false answers with 12,378 characters instead of 47,811.

## 5. Scope

**In scope:** the tool surface, the facade contracts it exposes, the tests, the documentation, and the records that describe them.

**Out of scope:** the observed client path, which is not in this repository; server-owned timestamps, partial update and batch writes, which are new API shapes; and any change to the configuration or the object model.

## 6. Work Items

1. **Tool input schemas.** The list and search schemas are now built per facade from the effective configuration, so the advertised bounds are the enforced ones. The list and search constants moved to `src/lib/types.ts` and are shared with the framework.
2. **Search default and provider failure.** The `mode` description states the default rule, and a provider failure now ends with the recovery hint. The code, the cause and the mode resolution are unchanged.
3. **Bounded status.** The status report bounds its issue list, reports the total, the truncation flag and the count per code, and leaves the stored report untouched.
4. **Type names.** `UNKNOWN_TYPE` carries the registered names, and the search type filter is published as an enum.
5. **Definitions contract.** `objects_definitions` takes an optional `type` and returns the seven-string guidance array; every per-type tool description points at it.
6. **Compact listing.** The list tools take an optional `includeBody`.
7. **Decision record.** `docs/decisions/0007` records the decision, the rejected alternatives and the consequences, with the index updated.
8. **Proposal status.** The proposal gained a status table for every finding and omission.
9. **Vault.** One ADR and five contract objects were created, and the two interface objects that describe the definitions and status endpoints were updated. The vault holds 281 objects.
10. **Record corrections.** The remediation record said all 25 findings were implemented while its own section 2 defers one. Seven lesson summaries described fixed defects in the present tense. Both were corrected.

## 7. Verification

- `bun run check`: biome clean over 103 files, `tsc --noEmit` clean, `bun test` 342 pass / 2 skip / 0 fail with 2429 assertions across 24 files, stdio smoke passing with 64 tools.
- `bun run smoke:build`: 60 modules bundled, the smoke passing against the bundle.
- A protocol probe against the built bundle confirmed the advertised schemas, the enum, the guidance, the status fields, the unknown-type details, the compact listing and the bound rejections.
- The vault resync reports 281 scanned, 0 indexed, 281 unchanged, 0 deleted, with only the known `EMBEDDING` issues.

## 8. Findings

- The observed client path discards keys the server never sees, which is why an unknown field appeared accepted. The server's own boundary is strict, so isolating the transport is the first step, ahead of any library change.
- The dangling relation is a documented design choice, so no write is rejected on its account and no link diagnostic was implemented.
- The three failed acceptance criteria in the earlier vault run were caused by a handoff instruction that named the wrong shape, not by the schema.

## 9. Open Items

- The transport that drops non-canonical keys is outside this repository and is not isolated yet.
- Server-owned timestamps, partial update and batch writes are deferred as new API shapes that need their own decision record.
- Ten unit-test objects in the vault still have no scenario-level link, which is a coverage gap in the earlier extraction rather than a defect in the objects.
- The ONNX model snapshot is still not prepared, so every object records an `EMBEDDING` issue and semantic search stays unusable.
