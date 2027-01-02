---
id: PG-20261021-0455-startup-model-preparation-9a4d2e18-6c37-4b50-8f92-1d7e5b3a0c68
title: "Prepare the model snapshot at startup instead of by hand"
stub: startup-model-preparation
created: 2026-10-21T04:55:00Z
updated: 2026-10-21T04:55:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - embeddings
  - documentation
  - configuration
related: []
---

# Prepare the model snapshot at startup instead of by hand

> **One-liner:** The local ONNX provider fetches its pinned snapshot at startup when the configuration permits it, so a fresh install reaches semantic search without a manual step and the offline switch stays.

## 1. Overview

**Problem / Motivation:** The embedding provider was deliberately offline-first, so a fresh install could not use semantic search until a person ran the preparation script by hand, and this repository's own vault had no vectors at all.

**Approach:** Keep the fetch inside the provider, make it a preparation step rather than a first-query side effect, and let the host decide when to run it.

**Expected Outcome:** Starting the server prepares the model, a failed preparation is visible without being fatal, and an air-gapped deployment can still refuse the fetch.

## 2. Context & Background

The provider already knew how to download a pinned snapshot; the configuration kept it switched off. The work was to decide when the download happens, who asks for it, and what a failure means.

## 3. Goals & Objectives

- [x] A missing snapshot is fetched at startup when the configuration permits it.
- [x] A complete snapshot costs no network request.
- [x] The offline switch keeps the previous behavior, including the refusal.
- [x] A failed preparation is recorded, does not stop the server, and leaves full-text search working.
- [x] The model stays unloaded until a query needs it.

## 4. Acceptance Criteria

- [x] AC1: The gate is green: 369 pass, 2 skip, 0 fail, 2945 assertions across 24 files.
- [x] AC2: The real snapshot was fetched through the implemented path: 113 MB of ONNX weights, a 17 MB tokenizer, and a successful 384-dimension embedding in 2 seconds.
- [x] AC3: The advertised mode description states the new behavior and is verbatim in the implementation and in every file that quotes it.
- [x] AC4: The vault records the decision, the contract, the criteria and the test evidence.

## 5. Scope

**In scope:** the provider preparation, the framework method, the CLI trigger, the configuration default, the error message, the advertised description, the tests, the documentation, the decision record and the vault records.

**Out of scope:** the tokenizer option, the readiness field, a status shape change, and any change to the provider error codes.

## 6. Work Items

1. **The provider.** `ensureModelSnapshot` returns the pinned directory with no network request when every required file is present, and fetches the missing files when one is absent. The provider exposes it as an optional `prepare` that does not load the model.
2. **The framework.** `prepareEmbeddings` calls the provider, records a failure as the last error and rethrows it. The library fetches nothing on its own.
3. **The CLI.** The serve and sync commands prepare; the read-only status command does not.
4. **The configuration.** The built-in default for `localFilesOnly` becomes false; setting it to true keeps the offline-only behavior and the `MODEL_NOT_CACHED` refusal, whose message now names both paths.
5. **The surface.** The mode description states that the local provider fetches its snapshot at startup, and every file that quotes it was updated in the same change.
6. **The evidence.** New tests cover the default, the complete snapshot without a request, the refusal, the download, and the framework's failure recording.
7. **The records.** ADR 0010, the five guides, the README, the skill with its tool reference, the plan's quoted description, and the vault objects.

## 7. Verification

- `bun run check`: 369 pass, 2 skip, 0 fail, 2945 assertions across 24 files, and the stdio smoke passes with 64 tools.
- The real fetch ran through the implemented path with the repository's own configuration and produced a working model.
- All five advertised descriptions were compared against the implementation and match; the four that did not change are unchanged.
- The vault holds 308 objects.

## 8. Findings

- The ONNX runtime prints thread-affinity errors in this sandbox. They are environment noise: the embedding succeeded and produced 384 finite dimensions.
- The model load costs about two seconds and 750 MB of resident memory, which is why the preparation fetches files only and leaves the load to the first query that needs it.
- The first reconciliation with the model in place embedded the whole corpus in five minutes, and the issue list went from one embedding issue per object to none.
- A natural-language question with no keyword overlap now answers correctly: "how is the vault kept consistent when a scan is incomplete" returns the incomplete-scan contract first, then the vault test and the partial-scan scenario, in both semantic and hybrid mode.

## 9. Open Items

- The change is uncommitted.
