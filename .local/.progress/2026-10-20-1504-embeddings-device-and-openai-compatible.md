---
id: PG-20261020-1504-embeddings-device-and-openai-compatible-3a6cccd6-35a8-440b-a472-5feaa02b6a69
title: "Add the ONNX execution device and an external OpenAI-compatible embedding endpoint"
stub: embeddings-device-and-openai-compatible
created: 2026-10-20-1504
updated: 2026-10-20T15:05:49.453Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Add the ONNX execution device and an external OpenAI-compatible embedding endpoint

> **One-liner:** Let the ONNX provider run on CPU or CUDA, and let any OpenAI-compatible endpoint be configured with a literal key, a base URL, and a model.

## 1. Overview

**Problem / Motivation:** The user asked to "add support local onnx (both cpu only and cuda)" and to "add support for external openai api compatible provider with apikey, baseurl, model, ....". The framework already had an ONNX provider pinned to CPU and an OpenAI provider that only accepted a key through an environment variable.

**Approach:** Add a `device` field to the ONNX configuration and thread it into the pipeline options and the fingerprint, map a CUDA backend failure to a stable error code, and extend the OpenAI provider with a literal key, a keyless mode, stricter base URL validation, and a request body that only sends `dimensions` to the model family that accepts it.

**Expected Outcome:** A configurable ONNX execution device that invalidates cached vectors when it changes, and an OpenAI-compatible surface that works against a self-hosted server, with the secret kept out of every fingerprint, error message, and file.

## 2. Context & Background

The local override file `.local/.structree/config.yaml` sets `embeddings.provider: onnx`, so the YAML layer owns the embeddings section and overrides the provider of any `--config` file. No model snapshot is prepared in this environment and downloads are not allowed, so real inference, and a real CUDA session, could not be exercised. The literal key is only acceptable in the git-ignored local file.

## 3. Goals & Objectives

- [x] The ONNX provider runs on a configured CPU or CUDA device.
- [x] Any OpenAI-compatible endpoint can be configured with a key, a base URL, and a model.

## 4. Acceptance Criteria

- [x] AC1: `device` accepts `cpu` and `cuda`, defaults to `cpu`, and rejects any other value with the existing configuration error.
- [x] AC2: The device reaches the runtime options and the fingerprint, so the same model on two devices has two fingerprints.
- [x] AC3: An unusable CUDA backend is reported as `DEVICE_UNAVAILABLE` naming `cpu` as the alternative, and a missing model keeps its own error.
- [x] AC4: A literal `apiKey` is sent as the bearer token, `apiKeyEnv: ""` sends no authorization header, and a missing environment variable still raises `API_KEY_MISSING`.
- [x] AC5: The key never enters the fingerprint, an error message, or any file, and a base URL with a query or fragment is rejected.
- [x] AC6: The request body sends `dimensions` only to the `text-embedding-3` family.
- [x] AC7: The ordinary gate and the build smoke remain green.

## 5. Scope

**In scope:** `src/lib/config.ts`, `src/lib/types.ts`, `src/lib/embeddings/onnx.ts`, `src/lib/embeddings/openai.ts`, `src/lib/embeddings/index.ts`, `test/embeddings.test.ts`, `test/config.test.ts`, `README.md`, `docs/configuration.md`, `docs/embeddings.md`, `.local/.structree/config.yaml`, and this record.

**Out of scope:** Preparing a model snapshot, installing a CUDA runtime, dependency or lockfile changes, network access, commits, and pushes.

## 6. Plan & Phases

1. The parent grounded the request in the installed runtime: the transformers device vocabulary, the ONNX Runtime execution provider mapping, and the CUDA install variables.
2. One lane implemented both features, because both change the same configuration schema.
3. The parent reviewed the diff, corrected the stale `docs/embeddings.md`, and ran the full gate.

## 7. Detailed Checklist

- [x] Ground the request in the installed runtime and the configuration surface.
- [x] Implement the device selection and the OpenAI-compatible surface with tests.
- [x] Review, correct the stale documentation, and verify.

## 8. Blockers & Risks

No blocker for the implementation. Two limits remain: no model snapshot is prepared, so real inference and a real CUDA session were not exercised, and the CUDA backend itself is not installed, so that path is covered by unit tests and the failure mapping only.

## 9. Decisions Log

The device is part of the fingerprint because the same model on two devices can produce different vectors, so cached vectors must not be reused across devices. The literal key wins over the environment variable but never enters the fingerprint, and an empty environment variable name selects a keyless endpoint instead of failing. The `dimensions` request field is limited to the `text-embedding-3` family because it is the only one that accepts an explicit output dimension.

## 10. Environment & Setup

Linux x64, Bun 1.4.3, Python 3. `bun run check` ran Biome over 103 files, `tsc --noEmit`, 334 passing tests with the two opt-in ONNX skips, 2373 assertions across 336 tests in 24 files, and the stdio smoke. `bun run smoke:build` bundled 59 modules and repeated the smoke against the bundle. A parent probe with a stub fetch confirmed the keyless request carries no authorization header and no `dimensions`, and that the literal key is sent as a bearer token but is absent from the fingerprint.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261020-1504 — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.

### 2026-10-20 — Implemented and Verified

**Landed:** the ONNX device field with runtime options, fingerprint, and failure mapping; the OpenAI literal key, keyless mode, stricter base URL validation, and the `dimensions` rule; tests for all of it; documentation in the README, the configuration reference, and the embeddings guide.

**Parent corrections:** `docs/embeddings.md` still claimed that inference always runs on CPU and that the ada family was the one omitting `dimensions`; both statements were wrong after the change and were corrected, and the fingerprint description now names the device.

**Gate:** `bun run check` passed with 334 tests, 2 skips, 0 failures; `bun run smoke:build` bundled 59 modules and passed the smoke against the bundle.

**Independent probe:** a stub fetch showed the keyless request carrying only `content-type`, a body without `dimensions` for a non `text-embedding-3` model, the literal key sent as a bearer token, and the key absent from the fingerprint.

**Limits:** no model snapshot is prepared and downloads are not allowed, so no real inference ran and no real CUDA session was created.


### 2026-10-20T15:05:49.453Z — completed

ONNX cpu/cuda device and OpenAI-compatible endpoint shipped; gate and build smoke green; no model snapshot prepared so real inference and a real CUDA session remain unexercised

## 12. Report

Completed. The ONNX provider takes a `cpu` or `cuda` device, and any OpenAI-compatible endpoint can be configured with a literal key, a base URL, and a model. The full gate and the build smoke are green. What remains is the owner's decision to prepare a model snapshot for semantic search, to install a CUDA runtime if GPU inference is wanted, and to commit the working tree.

## 13. Lessons Learned

Two reusable findings: the ONNX Runtime Node build advertises CUDA on Linux x64 regardless of whether the CUDA libraries are present, so the failure arrives as an opaque runtime error and needs an explicit mapping; and a documentation file outside the lane's ownership can silently keep stating the old behavior, so the parent has to sweep the documents after a behavior change.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
