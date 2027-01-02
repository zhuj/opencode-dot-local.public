---
id: PG-20261021-0055-search-quality-implementation-5f2c9b13-8d47-4a06-b7e1-2c4f6a8d9e30
title: "Implement the search-quality guidance and excerpt milestones"
stub: search-quality-implementation
created: 2026-10-21T00:55:00Z
updated: 2026-10-21T00:55:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - search
  - mcp
  - documentation
related: []
---

# Implement the search-quality guidance and excerpt milestones

> **One-liner:** The search surface now states how to query it, and a full-text hit carries bounded evidence of why it matched, with the contracts, decision records, documentation, skill and vault all saying the same thing.

## 1. Overview

**Problem / Motivation:** The plan was approved and its open questions were closed. The work was to implement the two milestones it authorizes and to close the contracts each one carries.

**Approach:** Two implementation lanes with disjoint write scopes, each verified by the full gate, with the knowledge closure performed by the parent because the lanes deliberately had no vault scope.

**Expected Outcome:** An agent that reads the tool list can form a valid query, and a search hit explains itself without a read per hit.

## 2. Context & Background

The preceding record holds the plan, the runtime probe and the closed decisions. This record covers the implementation.

## 3. Goals & Objectives

- [x] P1 and P2: the advertised descriptions state the real query semantics, the provider requirement and the limits of discovery.
- [x] P3a and P3b: a bounded lexical excerpt reaches the search hit and the MCP surface.
- [x] Each milestone carries its decision record, its documentation, its skill text and its vault closure.
- [x] The full gate is green after each milestone.

## 4. Acceptance Criteria

- [x] AC1: The gate is green: 364 pass, 2 skip, 0 fail, 2928 assertions across 24 files, with the stdio smoke reporting the excerpt check passed for the source and for the bundle.
- [x] AC2: The five planned description strings are verbatim in the built bundle and in the five documents that repeat them.
- [x] AC3: A full-text hit carries the excerpt, the body stays absent unless requested, and a semantic-only hit carries a null excerpt with its chunk unchanged.
- [x] AC4: The vault records the new contract, the new decision, the new criteria and the updated interfaces, entities and test records, and a resync is clean.

## 5. Scope

**In scope:** the descriptions, the excerpt projection, the public field, the tests, the decision records, the documentation, the skill and the vault records.

**Out of scope:** the tokenizer option, the readiness field, any status shape change, a fallback from semantic to full text, and every operational action.

## 6. Work Items

1. **Guidance milestone.** The five descriptions in `src/lib/mcp.ts`, the encoder and provider-path coverage in three test files, ADR 0008 with its index row, five documentation files, the skill and its tool reference. The only runtime change is the description text.
2. **Guidance knowledge closure.** One decision object, one new contract, three acceptance criteria, three scenario tests, two acceptance tests, six rewritten objects and three updated test records.
3. **Excerpt milestone.** The native excerpt projection in the SQLite layer with a shared private helper, the optional public field, the output schema, the cap, the disclosure sentence, sixteen new tests across both drivers, the stdio smoke assertion, ADR 0009, the documentation and the skill.
4. **Excerpt knowledge closure.** One decision object, one new contract, three acceptance criteria, three scenario tests, one acceptance test, and eleven rewritten objects.
5. **Independent verification.** The gate was run by the parent after each milestone, the built bundle was compared against the plan's own strings, and the excerpt was observed over the real protocol against a copy of the vault, including a frontmatter-only match.

## 7. Verification

- `bun run check`: 364 pass, 2 skip, 0 fail, 2928 assertions across 24 files, and the stdio smoke reports `lexical_excerpt: passed` against the source and the bundle.
- The protocol probe shows the excerpt on a body match, a frontmatter-only relation-id match and a title match, with the body absent and the semantic chunk null.
- The vault holds 301 objects with a clean resync: 301 scanned, 0 indexed, 0 unchanged, 0 deleted.

## 8. Findings

- The excerpt does disclose content the body opt-in keeps out of the body field. A frontmatter-only match returns the raw YAML fragment holding the matched relation id, and a short document can come back whole. The disclosure sentence is therefore part of the contract rather than a caveat.
- The live MCP server attached to this session still runs the bundle from before the excerpt milestone, so the new field appears only after a reconnect.

## 9. Open Items

- The excerpt milestone's own public contract cannot be un-disclosed once a caller has seen it; the decision record states the disclosure rather than implying a redaction boundary.
- The `.depwire` cache directory created by a host tool was added to `.gitignore` so it cannot reach a commit.
- The change set is uncommitted and unpushed.
