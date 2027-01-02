---
id: PG-20261021-1020-name-the-file-after-the-id-3d7a41f0-8c56-4e29-b0d3-6a1f8c5e7b02
title: "Name the file after the id and let the scanner keep the name true"
stub: name-the-file-after-the-id
created: 2026-10-21T10:20:00Z
updated: 2026-10-21T10:20:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - vault
  - naming
  - mcp
  - documentation
related:
  - type-id-cache-key
---

# Name the file after the id and let the scanner keep the name true

> **One-liner:** The object id is the file name, the id is always lowercase and restricted to a portable file name, and the reconciliation restores a name that disagrees with the id inside the file.

## 1. Overview

**Problem / Motivation:** The vault's file name was a SHA-256 hash of the JSON-encoded id, so the name of a file told a reader nothing, and the id could be any non-empty string.

**Approach:** Decide the domain with the owner, name the file after the id, and let the scanner keep the name true because the file content is the source of truth.

**Expected Outcome:** A file a reader can name from its content, an id domain that makes the name safe on any filesystem, and a scanner that corrects a name which has drifted from the id inside the file.

## 2. Context & Background

The hash was not decoration. It supplied a fixed length, no separators, no leading dot, ASCII-only output with no case or normalization equivalence, no reserved device name, and the property the guidance published, that an id is never a path. The schema allowed any non-empty string, and the existing test proved an id of `../../outside:project` was stored verbatim while its file stayed `projects/id-<64 hex characters>.md`.

The owner chose to narrow the id domain instead of keeping a second naming scheme, and to have the scanner correct the name rather than a separate migration.

## 3. Goals & Objectives

- [x] The id domain is a portable lowercase file name, expressed once and enforced by the schema and the creation path.
- [x] The framework lowercases the object id and every relation identifier at the entry of create, get, update and delete.
- [x] A created object is stored at `<type directory>/<id>.md`.
- [x] The reconciliation renames a file whose base name disagrees with its id and updates the indexed path.
- [x] A rename never overwrites, and a target that already names the same file is accepted rather than reported.
- [x] The published descriptions, the documentation, the skill, the decision log and the vault agree.

## 4. Acceptance Criteria

- [x] AC1: The gate is green: 430 pass, 2 skip, 0 fail, 3294 assertions across 25 files, and the stdio smoke passes with 64 tools.
- [x] AC2: An independent probe over a temporary vault confirms a mixed-case id stored lowercase under `<id>.md`, the mixed-case form finding it, each domain rule refused with its code, a hand-renamed file renamed back with the indexed path following, and a swapped pair of files left untouched with `RENAME_CONFLICT` on each.
- [x] AC3: The same probe over the MCP surface confirms a create with `MyThing` stores `mything` at `projects/mything.md`, a get with `MyThing` finds it, `UP` stores `up`, and `a/b`, `Con` and `.hidden` are refused.
- [x] AC4: The published JSON Schema carries `minLength: 1` and the domain description for the object id and for every relation identifier.

## 5. Scope

**In scope:** the id domain, the lowercase normalization, the creation naming, the reconciliation rename, the published descriptions, the documentation, the decision record and the vault records.

**Out of scope:** the cache key, the search behavior, the ranking, the chunking, the embedding pipeline, the file body and the relation semantics.

## 6. Work Items

1. **The domain.** One shared predicate expresses the rules: not empty and not entirely whitespace, lowercase, no path separator, neither `.` nor `..`, no leading dot, no control character and no unpaired surrogate, not a Windows reserved device name, and at most 200 UTF-8 bytes. The schema and the creation path share it, so a registered custom type cannot bypass it.
2. **The normalization.** The framework lowercases the object id and every relation identifier at the entry of create, get, update and delete, below the tool boundary, so the tools and the library agree. Two ids differing only in case are therefore one id, and the second create is refused on every filesystem.
3. **The naming.** A created object is stored at `<type directory>/<id>.md`, and the hash is gone.
4. **The rename.** The reconciliation renames a discovered file whose base name is not `<id>.md`, in the directory it is already in, and updates the indexed path. A different file at the target name is a conflict and excludes the object; a target that already names the same file is accepted, because a filesystem that folds case or normalizes names may spell the name differently while naming the same file.
5. **The published surface.** The guidance line names the rule, the identifier descriptions state the domain, and the tool descriptions say the identifiers are lowercased and must be portable file names.
6. **The records.** ADR 0013, the README, the core schema guide, the database guide, the library guide, the ergonomics proposal, the decisions index, the agent skill and its two references, the vault decision, two contracts, a scenario with five criteria and the scenario and acceptance tests.

## 7. Verification

- `bun run check`: 430 pass, 2 skip, 0 fail, 3294 assertions across 25 files; the stdio smoke passes with 64 tools.
- The library-path probe: `MyThing` stored as `mything` at `projects/mything.md`; the mixed-case form finds it; empty, blank, `../escape`, `a/b`, `a\b`, `.hidden`, `..`, `Con`, `nul` and a 300-byte id each refused with `VALIDATION`; a hand-renamed file renamed back with the indexed path following and no issues; the swapped pair left in place with `RENAME_CONFLICT` for each.
- The MCP-surface probe: the same rules through the tool surface, and the files on disk named `mything.md`, `up.md` and the lowercased form of the capital dotted I.
- The published JSON Schema: the object id and every relation identifier publish `minLength: 1` and their descriptions.

## 8. Findings

- The mixed-case conflict was in the specification, not in the implementation: the schema runs before the framework entry, so a schema that refuses a mixed-case id would have refused it at the tool boundary while the library accepted it. The domain applies to the stored id, and the input check applies it to the lowercased form.
- A schema annotated after its filter publishes neither the description nor the length bound, so the identifier schemas were rebuilt around a factory that attaches the description first.
- The exclusive hard link that prevents a rename from overwriting anything also prevents renaming a file to a spelling of itself, which is why the identity check exists and why an equivalent name is accepted rather than reported.

## 9. Open Items

- The live vault's files still carry their hash names. The next reconciliation renames them to their ids, because the file content is the source of truth and the name follows the id in it.
- The live cache is at schema version 2 and the owner removes it; the next synchronization rebuilds it.
- The change is uncommitted.
