---
id: PG-20261021-1100-model-snapshots-in-the-user-cache-6d41b8e2-07c3-4f95-a1e6-5b2d9c0f7a34
title: "Keep the model snapshots in the user cache"
stub: model-snapshots-in-the-user-cache
created: 2026-10-21T11:00:00Z
updated: 2026-10-21T11:00:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - embeddings
  - configuration
  - documentation
related:
  - type-id-cache-key
---

# Keep the model snapshots in the user cache

> **One-liner:** The pinned ONNX snapshot lives in the global user cache at `~/.cache/onnx/models` and is shared by every project on the machine, instead of a 130 MB copy per project.

## 1. Overview

**Problem / Motivation:** The default model cache was a project-relative path, so every project using the same pinned model downloaded its own copy, and the weights sat beside the project's authoritative sources and its derived search index.

**Approach:** Change the default to the user cache, keep every override and every validation rule, and move the existing snapshot so nothing is downloaded again.

**Expected Outcome:** One snapshot per machine, the project directory free of weights, and no change to the snapshot's identity or to the vectors already computed.

## 2. Context & Background

The pinned model is `Xenova/multilingual-e5-small` at an immutable commit, q8 weights, 384 dimensions, and the whole snapshot is roughly 130 MB. The default cache directory was the project's own state directory, resolved against the base directory.

## 3. Goals & Objectives

- [x] The default is the user cache, honouring an absolute `XDG_CACHE_HOME`.
- [x] The default is resolved when the configuration is loaded, not at import.
- [x] An explicit cache directory still wins, and a relative one still resolves against the project.
- [x] The model cache must still be outside the object directory.
- [x] The snapshot's identity, the preparation behavior and the embedding fingerprint are unchanged.

## 4. Acceptance Criteria

- [x] AC1: The gate is green: 439 pass, 2 skip, 0 fail, 3438 assertions across 25 files, and the stdio smoke passes with 64 tools.
- [x] AC2: The resolved default is the user cache, the snapshot is present there, and a real preparation and inference succeeded with no network request, producing 384 finite dimensions.
- [x] AC3: The embedding fingerprint is byte-identical to the live index's, so the move invalidates no vector.
- [x] AC4: The vault records the decision, the contract and the criterion, and the resync is clean.

## 5. Scope

**In scope:** the default cache directory, the project's configuration override, the snapshot's location, the documentation and the vault records.

**Out of scope:** the snapshot layout, the verification, the preparation behavior, the offline switch, the fingerprint and the embedding pipeline.

## 6. Work Items

1. **The default.** One named helper resolves the user cache directory: `XDG_CACHE_HOME` when it holds an absolute path, the home cache directory otherwise, joined with `onnx` and `models`. A relative `XDG_CACHE_HOME` is ignored, because the XDG base directory specification requires an absolute path.
2. **The timing.** The default is a getter on the ONNX defaults, so the environment is read when the configuration is loaded rather than when the module is imported.
3. **The project.** The configuration no longer names a cache directory, the existing snapshot moved to the user cache, and the project's empty models directory is gone.
4. **The records.** ADR 0014, the README's layout table, the configuration guide, the embeddings guide, the decisions index, and the vault's decision, contract and criterion.

## 7. Verification

- `bun run check`: 439 pass, 2 skip, 0 fail, 3438 assertions across 25 files; the stdio smoke passes with 64 tools.
- A live preparation and inference against the user cache: the snapshot is found, nothing is fetched, and the embedding has 384 finite dimensions.
- The embedding fingerprint computed with the new location is byte-identical to the fingerprint the live index carries, so the existing vectors remain valid.
- The vault holds 358 objects after this unit's records, with zero issues.

## 8. Findings

- The fingerprint covers the provider and the chunking and never the cache location, so a snapshot can move without invalidating a vector cache. The provider's own fingerprint is a different value and was compared separately to avoid a false alarm.
- The snapshot's file verification is unchanged: a fetched file is checked against its pinned hash, and the same files satisfy it in the new location.

## 9. Open Items

- The change is uncommitted.
- A later unit in this series moved the vault's files to their ids; the model cache is independent of that.
