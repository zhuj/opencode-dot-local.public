---
id: PG-20261020-1938-structree-skill-6c1e4a77-2b90-4d18-9f3c-5e7a0c2b8d41
title: "Write the agent skill for using structree"
stub: structree-skill
created: 2026-10-20T19:38:49Z
updated: 2026-10-20T19:38:49Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - documentation
  - ergonomics
  - mcp
related: []
---

# Write the agent skill for using structree

> **One-liner:** A project skill that teaches an agent what the vault is for, when to use it, what the twelve types are, how to read and write them, and how to keep a listing cheap.

## 1. Overview

**Problem / Motivation:** The tool surface had been made legible to a language model, but nothing told an agent how to work with it. A new session could see 64 tools and still list whole types to find one object, forget the checksum discipline, or invent relations to ids that do not exist.

**Approach:** Write one skill with progressive disclosure, keep it to runtime and usage information only, and put it through an independent adversarial review by the model the owner named.

**Expected Outcome:** An agent that loads the skill reads and writes the vault correctly on the first try, without reading the implementation.

## 2. Context & Background

The repository already had the proposal, the review of the proposal, the implementation of the findings, the decision record and the vault. What was missing was the piece a session actually loads: a skill.

## 3. Goals & Objectives

- [x] The skill states what the vault is for and when to use it, including when not to.
- [x] The object model, the tool surface and the workflow are covered, with the detail in two references.
- [x] It carries runtime and usage information only, with no internals an agent cannot act on.
- [x] Every claim is true of the implementation.
- [x] An independent review found no unresolved defect.

## 4. Acceptance Criteria

- [x] AC1: The skill validates against the Agent Skills frontmatter rules, and the name matches its directory.
- [x] AC2: The skill is discovered by the host from `.opencode/skills/`.
- [x] AC3: No storage mechanics, on-disk layout, build steps or repository-specific paths remain in the skill.
- [x] AC4: The independent review's required findings are all resolved.
- [x] AC5: The vault describes the skill, so the project's own model of itself stays complete.

## 5. Scope

**In scope:** the skill, the two reference files, the README pointer, and the vault object that describes the skill.

**Out of scope:** changing the tool surface, changing the object model, and installing the skill globally. A global copy belongs in the OpenCode configuration, which is the owner's to change.

## 6. Work Items

1. **The skill.** `.opencode/skills/structree/SKILL.md`, with `references/object-model.md` and `references/tool-reference.md`.
2. **Placement.** Project-local, next to the MCP registration in `.opencode/opencode.json`, because that is where the server is reachable.
3. **Scope of the content.** Runtime and usage information only. The first draft described the storage arrangement, the cache and the repository paths; all of it was removed.
4. **Verification against the implementation.** Every bound, default, required field, error code and output shape was read from the source and from the live tool schemas, not from memory. That caught two wrong claims in the first draft: the shape of a commitment relation and the names of the tools on the wire.
5. **Independent review.** `gpt-6-astra` reviewed the skill against the implementation and returned REQUEST CHANGES with five required findings and two optional items.
6. **Corrections.** The search default and the request constraints, the test relation targets and the coverage example, the remaining internal leakage, the strict-boundary claim, and the conflict recovery instructions.
7. **Verification pass.** The same reviewer was asked to confirm the corrections, and to say so if a correction was itself wrong. Four findings came back resolved and one partially: the revised recovery rows still promised a named object for a failed read, which the error does not carry. The two rows were corrected to describe what the caller can actually see.

## 7. Verification

- The skill-creator validator reports the skill valid. It caught a real defect on the first run: an unquoted description containing a colon is invalid YAML, and the host's lenient parser had accepted it anyway.
- The independent review found five required defects. A verification pass found four resolved and one partially, and the two rows it still objected to were corrected.
- `biome check` is clean over 103 files.
- The vault holds 282 objects, the resync is clean, and the skill's interface object is indexed and searchable.

## 8. Findings

- The server can repair recognizable input mistakes before validating, and reports what it changed in the response metadata. A skill that claims the boundary is strict and blames the client for a changed key is wrong in both directions.
- `SOURCE_CONFLICT` does not mean two sources disagree. It means the server cannot establish a consistent state for the type, which blocks creation under any id.
- `DUPLICATE_ID` surfaces on a read, not on a create, and choosing a different id does not resolve it.
- A search that returns nothing is not evidence that something is missing: the result is capped and can miss recent changes.

## 9. Open Items

- The skill is project-local. A copy under the global OpenCode configuration would make it available in every project that registers the server; that changes the owner's configuration, so it waits for a request.
- The MCP server attached to this session still runs the previous bundle, so the advertised bounds and the guidance array are only visible after a reconnect.
