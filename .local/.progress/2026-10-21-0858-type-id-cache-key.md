---
id: PG-20261021-0858-type-id-cache-key-9b3e1c07-52da-4f68-8e31-6d0a5c7b2e94
title: "Use a type:id cache key and replace the cache instead of migrating it"
stub: type-id-cache-key
created: 2026-10-21T08:58:00Z
updated: 2026-10-21T08:58:00Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - sqlite
  - cache
  - identity
  - documentation
related:
  - publish-observed-surface-and-reject-empty-identifiers
---

# Use a type:id cache key and replace the cache instead of migrating it

> **One-liner:** The cache key is now the type and the id joined by a colon, with the id escaped only when it has to be, the exact id comes from the canonical JSON column instead of the key, and the cache file is replaced rather than migrated.

## 1. Overview

**Problem / Motivation:** The cache key was the JSON encoding of the type and id pair, so the identity of an object was stored as a serialized array and every reader had to decode it.

**Approach:** Decide the encoding with the owner, keep the identity guarantee that the old encoding provided, and treat the cache as the derived state it is.

**Expected Outcome:** A readable key that no code decodes, an unchanged guarantee that distinct objects never share a row, and a clear operator path when the key shape changes.

## 2. Context & Background

The inspection that preceded this unit established the facts the decision rests on. The key is the primary key of `object_meta`, the foreign key of `embeddings`, the join column of the FTS5 table and the join key of the vector query, and it is also the document key the file scan produces. The old encoding was lossless for a measured reason: SQLite's UTF-8 TEXT binding normalizes an unpaired UTF-16 surrogate to U+FFFD, so a raw id would let the distinct ids `id\ud800tail` and `id\ufffdtail` collapse into one cache row.

## 3. Goals & Objectives

- [x] The key is the type and the id joined by a colon.
- [x] Two distinct type and id pairs never share a key, including ids that differ only by an unpaired surrogate.
- [x] The framework never decodes the key.
- [x] The exact id of a row comes from the canonical JSON column.
- [x] A cache file from an earlier schema version is refused with a message naming a fresh cache file, and the derived state is rebuilt rather than converted.
- [x] The decision, the documentation, the skill and the vault agree.

## 4. Acceptance Criteria

- [x] AC1: The gate is green: 376 pass, 2 skip, 0 fail, 3075 assertions across 24 files, and the stdio smoke passes with 64 tools.
- [x] AC2: An independent probe of the new encoder confirms the plain form, the escaped form for a colon, a quote, a backslash, a control character and an unpaired surrogate, the exact round trip of every escaped part, the refusal of a type containing a colon, and two distinct rows for the two surrogate-like ids through a real TEXT binding.
- [x] AC3: No injectivity breach over a sample of awkward pairs, and the existing lone-surrogate test passes unchanged.
- [x] AC4: The old key format survives only in the historical decision records, and the live cache is confirmed to be at version 2, so the new build refuses it with the operator message.

## 5. Scope

**In scope:** the key encoding, the label extraction, the cache schema version, the tests that build a key by hand, the documentation, the decision record and the vault records.

**Out of scope:** the table shapes, the search behavior, the ranking, the chunking, the embedding pipeline, the file name of a vault object and any migration of an existing cache file.

## 6. Work Items

1. **The encoder.** `objectKey` joins the type and the id with a colon. A type containing a colon is refused with a `TypeError`, because registered type names never contain one and an ambiguous key is worse than a refusal. The id part is verbatim unless the id contains a colon, a double quote, a backslash, a control character or an unpaired surrogate, in which case it is the JSON encoding of the id. A plain id part never contains a quote, so a JSON part is recognizable by its leading quote.
2. **The labels.** `exactLabels` reads the id from the canonical JSON column, with the row's id column as the fallback, and the key is not decoded anywhere.
3. **The version.** `SCHEMA_VERSION` moves from 2 to 3, so a cache file from the previous key encoding is refused with "use a fresh cache file and resync the Markdown sources" instead of being read as if it were current.
4. **The tests.** The three places that built a key by hand now use the exported encoder, and new cases cover the plain form, valid Unicode including an emoji, the escaped forms, every control character, both unpaired-surrogate ranges, the replacement-character distinction, the round trip and the refused type. The existing lone-surrogate identity test is unchanged and passes.
5. **The records.** ADR 0012, the README, the database guide, the decisions index, the amended `object-identity-key` contract, a new contract for the injectivity guarantee, a scenario with four criteria and the scenario and acceptance tests.

## 7. Verification

- `bun run check`: 376 pass, 2 skip, 0 fail, 3075 assertions across 24 files; the stdio smoke passes with 64 tools.
- An independent probe of the encoder: `project:structree-initial` for a plain id; `project:"a:b"`, `project:"say \"hi\""`, `project:"back\\slash"`, `project:"bell\u0007here"` and `project:"id\ud800tail"` for the escaped cases, each parsing back to the exact id; the replacement-character id and an emoji left verbatim; the two surrogate-like ids producing different keys and two rows through a real TEXT binding; `Type "a:b" must not contain a colon.`; no injectivity breach over the sample pairs.
- A grep of the documentation scope: the old key format survives only in the historical decision records and in ADR 0012's deliberate quotation of the former contract.
- The live cache reports `user_version` 2, so the new build refuses it with the operator message.

## 8. Findings

- The guarantee that the old encoding provided was narrow but real, and it survives: the vault itself cannot hold an unpaired surrogate, so the guarantee protects the publicly exported reusable library.
- The key is now an opaque handle everywhere. The type comes from the type column and the exact id from the canonical JSON column, so a future key format is a local decision rather than a cross-layer one.
- The cache is derived state, and the version bump is the whole migration story. The migrator in this repository is additive and refuses a changed primary key, so a conversion path would have been the wrong shape.

## 9. Open Items

- The cache file at `.local/.structree/.cache/index.sqlite` is still at version 2 and the user removes it. The next synchronization rebuilds the index and re-embeds the corpus; the model snapshot is already cached, so nothing is downloaded.
- The change is uncommitted.
- The file name of a vault object is a separate question, investigated separately.
