---
id: PG-20261020-1800-structree-graph-filling-9c41d7ae-2b58-4f6d-8a31-0d5c7e4b2f19
title: "Fill the structree vault from the project code, sessions and tests"
stub: structree-graph-filling
created: 2026-10-20T17:57:19Z
updated: 2026-10-20T18:28:37.532Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags:
  - structree
  - mcp
  - documentation
related: []
---

# Fill the structree vault from the project code, sessions and tests

> **One-liner:** Register the project and its goal, then describe the system as a linked graph of features, scenarios, acceptance criteria, tests, ADRs, contracts, interfaces and domain entities.

> **Correction note.** This record was written at about 17:57 and then revised at 18:28 after an
> independent adversarial review, which was asked to check every claim in it against the
> session evidence. The review found several overstated statements, two wrong counts and one
> wrong conclusion. The corrections are listed in section 9 and are applied below. The
> corrected record is the authoritative one.

## 1. Overview

**Problem / Motivation:** The user asked to "fill structree from the project code": register the project `structree initial` and the goal `initial implementation`, analyze the code, extract features, scenarios, acceptance criteria, linked tests, ADRs from the sessions, and extract interfaces, contracts and domains with linked tests.

**Approach:** Derive the object material in read-only analysis lanes, turn each lane's result into a machine-readable create file in the session scratch, validate the files by script, then replay them through the structree MCP write tools.

**Expected Outcome:** A vault that describes this project from the inside, with the traceable chain project to goal to feature to scenario to criterion to acceptance test, plus decisions, contracts, interfaces, entities and the test objects that hold the implementation to them.

## 2. Context & Background

The MCP server runs against the new layout, so the source root is `.local/.structree/objects` and the derived index is `.local/.structree/.cache/index.sqlite`. Both are inside the git-ignored `.local/`, so the vault never appears in `git status` and nothing about it is committed. The local override selects the `onnx` embedding provider and no model snapshot is prepared in this environment, so every object records an `EMBEDDING` issue and no vector is stored; full-text search is unaffected.

## 3. Goals & Objectives

- [x] The project and the goal exist and are linked.
- [x] Features, scenarios and acceptance criteria come from the code and the test suite.
- [x] Every criterion is covered by an acceptance test.
- [x] Most test files have a scenario-level test object; the gap is recorded rather than papered over.
- [x] ADRs come from `docs/decisions/` and from the session records, and each commits to the scenarios it names.
- [x] Contracts, interfaces and domain entities are extracted and linked to each other and to the decisions.

## 4. Acceptance Criteria

- [x] AC1: `objects_status` reports 275 objects over the 12 registered types, with `issues` holding only `EMBEDDING` entries.
- [x] AC2: `objects_resync` scans 275 files and reports 0 indexed, 275 unchanged and 0 deleted.
- [x] AC3: 275 Markdown files exist on disk, distributed across the 12 type directories.
- [x] AC4: Every relation target resolves to an object that exists. Verified by an independent type-aware audit of 883 relation references performed by the review lane, not by the parent.
- [x] AC5: Full-text search returns cross-type hits, for example `checksum` returns criteria, contracts and scenario tests.

## 5. Scope

**In scope:** the twelve registered object families, the object graph, and the local vault only.

**Out of scope:** changing the configuration, preparing the embedding model, committing the vault, and any change to the implementation.

## 6. Work Items

1. **Project and goal.** The parent created `structree-initial` and `initial-implementation` directly through the MCP tools, with the scope, the exclusions and the completion condition in their bodies. These two objects are the only ones the parent wrote.
2. **Analysis lanes.** Three lanes derived the material: one for features, scenarios, criteria and the test inventory, one for interfaces, contracts and domain entities, and one for the ADRs, which drew on `docs/decisions/0001` to `0006`, the session decision record, the lessons and the progress records. The lanes were read-only with respect to the repository; they wrote their deliverables into the session scratch.
3. **Create files.** Each lane wrote a JSON array of create instructions into the session scratch, so the payloads did not have to pass through the parent context.
4. **Validation.** The create files were checked by script before their replay, for shape, for unique ids and for relation targets that resolve inside the file.
5. **Replay.** Four child sessions replayed the files through the MCP write tools, in disjoint lanes by object family: 16 ADRs, 78 interface, contract and entity objects, 111 feature, scenario, criterion and acceptance-test objects, and 68 unit-test and scenario-test objects.
6. **Verification.** The parent re-read the vault afterwards by type and compared counts, read the resync report, ran a cross-type search and spot-checked individual objects.

## 7. Verification

- `objects_status`: `objects: 275`, `issues`: 275 entries, all with code `EMBEDDING`, `lastError: null`.
- `objects_resync`: `scanned: 275`, `indexed: 0`, `unchanged: 275`, `deleted: 0`, generation 277 at the time of the check.
- Counts per family: 1 project, 1 goal, 13 features, 24 scenarios, 50 criteria, 16 ADRs, 31 contracts, 24 interfaces, 23 entities, 24 unit tests, 44 scenario tests, 24 acceptance tests.
- On disk: 275 Markdown files, in `projects`, `project-goals`, `features`, `scenarios`, `scenario-acceptance-criteria`, `adrs`, `contracts`, `interfaces`, `entities`, `unit-tests`, `scenario-tests` and `acceptance-tests`.
- `git status` was clean at the end of the population; the vault is inside the ignored `.local/`.

## 8. Findings

- `relations.scenario` on an acceptance criterion is a single string, not a list. The create file shipped it as a one-element list, and the tool rejected the first three attempts with `Expected string`. The file was corrected and the three entries were accepted on retry.
- The lane that produced the create file kept regenerating it after that correction, so the correction had to be applied again, this time with an atomic replace, at about 17:54:41Z. Replaying a file that another agent may still rewrite is not safe.
- The whole graph was written by child sessions through the same MCP server, so the write path is proven to work outside the parent session.
- The 275 `EMBEDDING` issues are environmental, not structural: the local override selects the `onnx` provider and the model snapshot is absent.
- All 275 objects carry the same creation and update time, because the run used one constant timestamp for the whole population. That is an artifact of the run, and it is visible in the data.

## 9. Corrections after the independent review

The review was asked to check this record against the session evidence. The following statements in the first version were wrong and are corrected here.

1. **"Relation wiring was verified before any write."** Not true. The parent created the project and the goal first, and the ADR replay began before the lane-A relation check finished. What was true is narrower: each create file was validated by script before the lane that replayed it started.
2. **"Five replay lanes."** Four production lanes plus one separate capability probe that created and deleted a single object. The four production lanes recorded 16, 78, 111 and 68 successful creates, which is 273, plus the parent's two, which is 275.
3. **"Payloads were byte-exact."** Too strong. Each lane read the JSON, parsed it and passed the per-item values from the fetched snapshot. No frozen-file checksum was recorded and no final payload comparison was performed, and the producer changed the file during the run.
4. **"The producer rewrote the file once."** Three times after the first correction, at about 17:53:38Z, 17:53:54Z and 17:54:08Z.
5. **"Every test is linked to the criteria it proves."** Overstated. All 50 criteria are referenced by an acceptance-test object, but 10 of the 24 unit-test objects have an empty `relatesTo`, because no scenario-level test object was derived for their files: `chunking-test`, `database-test`, `json-repair-safety-test`, `json-repair-schema-test`, `json-repair-test`, `json-syntax-test`, `library-boundary-test`, `mcp-repair-filesystem-test`, `onnx-integration-test` and `schemas-test`. The 14 files that do have one are covered.
6. **"Every artifact was re-read afterwards."** The parent re-read the vault by type and compared counts, read the resync report, ran a cross-type search and spot-checked objects. That is not a payload comparison of every artifact.
7. **"The children created the whole graph."** The parent created the project and the goal; the four replay children created the other 273.
8. **"Disabling embeddings makes semantic and hybrid search usable."** Wrong. Disabling the provider makes an omitted search mode select full-text; an explicit semantic or hybrid request still fails with `EMBEDDINGS_DISABLED`.
9. **Created and updated timestamps.** The first version declared 18:00 and 18:12. The record was written at about 17:57 and revised at 18:28.
10. **A factual error inside the vault.** The `onnx-integration-test` unit-test object claimed to verify `openai-embedding-request`, while the test exercises the local ONNX provider and no external endpoint. The claim was removed on 2026-10-20 at about 18:26, and a note was added that the test is skipped unless a model configuration is supplied.

## 10. Open Items

- Semantic and hybrid search stay unusable until a model snapshot is prepared, which needs network access or a compatible local model directory, or until the local override names the `disabled` provider. The local configuration was left as the owner set it.
- The ten unit-test objects with an empty `relatesTo` are a coverage gap in the extraction, not a defect in the objects. Closing it means deriving scenario-level test objects for those ten files and, where no criterion covers them, adding criteria first.
- The vault is local state, not repository content, so there is nothing to commit for this work.
- The proposal for improving the MCP surface for language models is `docs/llm-ergonomics-proposal.md`, which was revised after the same review.
