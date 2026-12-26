---
id: PG-20261025-1908-resilient-tool-access-options-12463e1c-5a8d-4a00-8358-e55107af4181
title: "Astra advice on tolerant tools, disaster reads and doctor workflows"
stub: resilient-tool-access-options
created: 2026-10-25-1908
updated: 2026-10-25T19:56:26.000Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: high
tags: []
related: []
---

# Astra advice on tolerant tools, disaster reads and doctor workflows

> **One-liner:** Ask Astra for source-grounded availability/recovery and doctor proposals; do not implement or adopt new policies automatically.

## 1. Overview

**Problem / Motivation:**

User: “ask astra to think about relaxing restrictions on read/write/correctness so that small errors will not prevent working with tools, and any errors will never prevent reading (we should have an option to read even in disaster scenarious)”. Amendment: “+ ask to think about doctor tools/cli”.

**Approach:**

One read-only Astra architectural advisory, grounded in current access/bootstrap/validation boundaries and the completed audit. Parent verifies consequential source claims and records recommendations. Treat logical error tolerance, physically possible reads, source-preserving writes, and diagnosis/repair as distinct concerns.

**Expected Outcome:**

Useful alternatives and a recommended minimal direction for everyday tolerant operations, an explicit disaster-read option, and first-party doctor CLI/MCP workflows. State trade-offs, hard limits, failure-injection acceptance scenarios and material owner decisions. Advice is not implementation authorization or an accepted design.

## 2. Context & Background

Runtime baseline `48ea99784ad29d0f1214bd54185b6d2e31a417d3`, `master`. Completed audit: `2026-10-25-1742-review.md`, containing current evidence and explicit coverage limits. Runtime source/tests were unchanged at its final comparison; the only tracked diff is separately authorized manual dual-authoring skill guidance. Existing tolerant reads already preserve partial content/identity/issues, but global bootstrap/discovery or mutation restrictions may still obstruct recovery. This advisory may challenge those policies; it does not change them.

## 3. Goals & Objectives

- [✓] Obtain and reconcile Astra's combined resilient-access and doctor recommendation.

## 4. Acceptance Criteria

- [✓] AC1: Delegate the exact amended request to the explicitly selected Astra model under read-only authority.
- [✓] AC2: Ground the proposal in current source gates; compare viable options and clarify normal versus disaster reads and tolerant versus destructive writes.
- [✓] AC3: Include doctor tools/CLI, diagnosis-only defaults versus explicit and policy-approved safe automatic repair, safe reports, reversibility, readiness limits and recovery-read independence.
- [✓] AC4: Record the advice, uncertainty, failure scenarios and owner decisions; verify the artifact without implying implementation or runtime recovery has passed.

## 5. Scope

**In scope:**

Advisory source inspection and proposal synthesis only: read/write validation and global consistency gates, bootstrap dependencies, raw/path-addressed partial/byte access, disaster-mode availability, local versus global write blockers, and first-party diagnostic/repair tools and CLI. Consider malformed/incomplete metadata, duplicate IDs, unreadable siblings, bad config/registry/plugins, broken indexes/native dependencies, unavailable providers, failed startup and partial generated state. Recovery reading must not require a successful doctor run. Parent-owned writes are limited to this relevant progress/advisory artifact and routing.

**Out of scope:**

Implementation, repair, automatic policy adoption, code/config/dependency/permission changes, source deletion, commits/pushes, tests/builds/project runtime/probes, actual doctor invocations, live/private vault/cache/generated/config/credential contents, network/model/download/browser/real OpenCode use, account changes or recursive delegation. No new generic framework or silent lowering of test/correctness evidence requirements.

## 6. Plan & Phases

1. Parent: scope and route the combined advisory.
2. Astra: inspect bounded source and return alternatives, recommendation, failure matrix and doctor proposal.
3. Parent: reconcile, save and summarize; obtain separate approval before any implementation.

## 7. Detailed Checklist

- [✓] Include the doctor amendment in the exact Astra brief.
- [✓] Receive and verify the read-only architectural recommendation.
- [✓] Save/summarize advice and unresolved owner decisions; close only the advisory task.

<!-- Status legend: [✓] Completed. -->

## 8. Blockers & Risks

No blocker at dispatch. “Errors never prevent reading” cannot restore missing bytes or bypass OS permissions; the proposal must make logical failures non-gating and retain a clear best-effort recovery route with honest per-file failures. Proposed relaxation of source safeguards requires explicit policy approval, not an advisor's assumption.

## 9. Decisions Log

- Confirmed: User selected Astra and explicitly included doctor tools/CLI. Mode is thinking/advice, not implementation.
- Confirmed: Bun runtime only. Existing `node:*` imports are Bun-compatible APIs, not permission to launch Node.
- Confirmed: The storage directory is the access boundary for a colocated cache; no cache-only chmod/chown/private isolation proposals.
- Confirmed: Automatic body-wikilink-to-frontmatter extraction remains canceled. Retained authoring guidance is deliberate/manual only; do not reintroduce additions or pruning.
- Provisional: Architectural alternatives and suggested API names will remain unapproved until the owner chooses a direction.
- Proposed by Astra, not adopted: Relax semantic admission while preserving source truth, confinement, revision checks and coordinated writes. Separate source access, interpretation, global assurance and derived-state publication.
- Proposed by Astra, not adopted: Independent byte/path recovery first; source-first normal capabilities as the destination; diagnosis-only doctor before write-capable repair.
- Parent qualification: Explicit recovery roots are operator/host choices. A future MCP caller must not acquire arbitrary filesystem roots through an unrestricted tool argument. Existing-root read-only opening cannot simply reuse initialization that creates directories/databases.
- Confirmed amendment: User requested “add autorecovery for safest scenarious”. Extend the proposal with an allowlisted safe autorecovery tier. This is a follow-up to the illustrated proposal, not permission to implement the entire recovery architecture or silently change runtime policy.
- Proposed parent extension, not an additional Astra review: Automatically use non-mutating fallbacks and bounded retries; persistent derived-state repair requires a pre-authorized target policy and established safety conditions. Source and environment repairs remain explicitly approved operations.

## 10. Environment & Setup

Use ready read-only CodeGraph CLI for source and dedicated reads for docs. No test/build/doctor execution is needed for this advisory. Prior audit results are supplied context, not newly reproduced evidence or proof that a proposed disaster route exists. Do not invoke host `codex-doctor`, `memory_doctor` or `progress_doctor` to answer a design question about a first-party doctor.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 20261025-1908 — Started

**Done:** Created progress file.

**Done:** Routed one coherent `architecture-decision` advisory to `oracle`, canonical `openai/gpt-6-astra#high`, explicit user model override under inferred quality-fast. The architecture row normally starts Sol high; user selection takes precedence. No premium speed, paid fallback or account change was requested.

**Delegation:** `ses_e8b87c609ffeuitZ7mdQo0dJOY`, admission-4, background/read-only. Parent owns source-claim verification, artifact writes and synthesis. The brief includes both exact user messages, current audit/source pointers, accepted boundaries, normal/disaster access questions, doctor diagnosis/repair and future acceptance scenarios.

**Next:** Wait for completion notification without polling. Do not duplicate the advisor's source investigation or make implementation changes.

### 20261025 — Astra delivered; parent source checks completed

**Received:** The requested Astra advisory returned a dependency map, tolerant read/write policy, byte/path disaster recovery, a thirteen-row failure matrix, diagnosis/repair doctor design, three architectural alternatives, four delivery stages and three owner decisions. Its source inspection was read-only; no tests/probes/runtime or files were executed/changed by the advisor. Parent does not treat the supplied audit checks as newly reproduced evidence.

**Independently checked:** Ready CodeGraph CLI returned the current bodies of `FileStore.get/create/readRaw/initialize`, `ObjectFramework.create/list`, `ConfinedFilesystem.readFrom/decode/walk`, and CLI startup. The identified scan-wide gates, any-issue create refusal, all-partial mutation refusal, whole-file/UTF-8 read restrictions, directory/database initialization and pre-MCP preparation attempt are present. Individual file-read failures do not necessarily mark discovery incomplete; directory failures do. Preparation failures are caught by the CLI, but the attempt is awaited before MCP exposure. These nuances are preserved in the proposal.

**No implementation evidence claimed:** Recovery entry points, tolerant mutation policy, doctor report/exit contracts and repair workflows below are future proposals, not existing or tested functionality. Runtime source remains unchanged; no new tests/builds/doctor runs were needed for this advisory.

**Next:** Validate this artifact/routing and summarize recommendations plus approval decisions. Close only the advisory, not any implementation task or audit remediation.

### 20261025 — Advisory artifact verified

**Verified:** Bun read back the saved report and checked nine substantive proposal sections, unique owning-index routing, approval/authority/recovery/coordination qualifications, unchanged accepted cache/manual-authoring boundaries, explicit unimplemented status and whitespace. Git comparison found no runtime source/test/script/example/docs/package/type/lint input diff. Scoped progress status reports this target active and valid; 23 unrelated global diagnostics remain unchanged.

**Disposition:** Advisory acceptance is complete. Close this task and summarize the recommended direction and three approval decisions. No implementation contract, doctor execution or repair is authorized by completion.


### 2026-10-25T19:20:59.212Z — completed

Astra advisory delivered and source-checked: independent recovery reads, tolerant source capabilities and diagnosis-first doctor proposed; no policy or implementation approved.

### 20261025 — Owner-requested safe autorecovery amendment

**Request:** “add autorecovery for safest scenarious”. Interpreted as extending the current illustrated proposal, not starting implementation of the unapproved recovery architecture.

**Added:** Automatic non-mutating fallbacks and bounded retries; policy-approved background repair of a dedicated derived cache only after ownership, coordination, paths and source coverage are established. Diagnosis and disaster reads remain non-mutating and never wait for repair. Source/environment repair, lock bypass and automatic body-link extraction remain excluded. These additional tier details are parent-authored, not another Astra result.

**Verification scope:** Check the saved amendment, unchanged runtime source and owning completed-record routing. No application execution or autorecovery behavior is claimed. No durable memory policy is promoted from this proposal amendment.

**Verified:** Bun read-back checks passed for the tier boundaries, no-wait/no-diagnosis-side-effect rules, recovery budgets, unique routing and unchanged runtime baseline. Scoped progress status confirmed this record remains completed/valid with targetOutcome ok. No application tests or doctor/recovery operations were run.

## 12. Report

### Status And Executive Recommendation

**Advisory delivered; design and implementation remain unapproved.** Astra's central recommendation is **relax semantic admission, not source preservation**. Reading bytes, interpreting metadata, proving global consistency, updating a source and refreshing derived state should be separable capabilities. Small errors should degrade the affected interpretation/capability, not lock the owner out of otherwise readable content or unrelated operations.

Recommend a **source-first ordinary tool layer plus an independently runnable minimal Bun recovery reader**. Doctor diagnoses by default, proposes selected repairs, and never becomes a prerequisite to reading. The recovery CLI is the first safety net; splitting normal source access from optional derived capabilities is the longer-term destination. This is an architectural recommendation, not an accepted ADR, implementation plan or permission to lower test expectations.

**Owner-requested extension:** Add safe autorecovery as described below. The new automatic-tier details are the parent's scoped amendment to Astra's proposal, not newly attributed Astra findings. No autorecovery code or runtime policy has been implemented.

### Current Source Evidence

| Gate | Inspected location | Current behavior |
| --- | --- | --- |
| Typed get | `src/lib/filesystem.ts:209` | Resolves identity through a full type-directory scan and rejects incomplete discovery. A readable path can be inaccessible through the typed selector. |
| Listing | `src/lib/framework.ts:403` | Rejects an incomplete scan instead of returning readable entries with an incomplete-result flag. |
| Creation | `src/lib/filesystem.ts:231` | Refuses if the type scan is incomplete **or has any issue**. An unrelated partial/unreadable/duplicate source can block a new ID. |
| Partial-source mutation | `src/lib/filesystem.ts:257` / `:286` | Refuses update and delete of every partial source, even with an explicit identity/checksum. |
| Current raw reading | `src/lib/filesystem.ts:157`; `src/lib/vault/confined-filesystem.ts:199/242` | Raw means whole-file bounded UTF-8 text. Files above the limit or with invalid UTF-8 still fail; no byte-range disaster interface exists. |
| Discovery assurance | `src/lib/vault/confined-filesystem.ts:438` | Directory failures mark the walk incomplete; individual file-read failures can remain issues without changing `complete`. Completeness does not prove every possible identity was decoded. |
| Normal startup | `src/lib/framework.ts:205`; `src/lib/filesystem.ts:99`; `src/cli.ts:1/50/58/76` | Config/registry/provider/framework and SQLite coordination initialization precede normal tool exposure. The CLI awaits a model-preparation attempt; its failures are caught, but slow/unsettled preparation still delays exposure. Static imports can fail before command routing. |
| Read-only initialization gap | `src/lib/vault/confined-filesystem.ts:79/85` | Current initialization can create the root. A genuinely read-only recovery/doctor path must open an existing root without that side effect. |
| Existing useful separation | `src/lib/framework.ts:326`; `src/lib/materialization/validate.ts:130` | Source commits already tolerate later index-update failures; validation can avoid the framework/cache, but still needs working definitions/setup. Neither is a complete disaster-read route. |

Parent verified these consequential bodies after receiving Astra's result. The advisor's broader inspection is not a runtime reproduction. The audit's prior 580 passing tests and two 67-tool smoke results remain context only; no proposed recovery behavior has been tested.

### Proposed Read And Write Policy

**Everyday reads:** Return safely obtained content and separate diagnostics for byte retrieval, decoding/parsing, metadata validity, identity assurance and discovery coverage. Exact source paths are fundamental recovery addresses; a typed ID is a convenient selector, not permission to access a file. Preserve actual path spelling. Recovery discovery should not hide duplicates, unknown directories, or noncanonical names merely because the registry cannot interpret them.

Typed lookup must not silently choose one duplicate. If discovery cannot establish uniqueness, return observed candidates/uncertainty and offer exact-path access. Listings should return the readable subset with `complete: false`, issues, observed counts and continuation information. An observed count must not masquerade as an exhaustive `total`; incomplete discovery cannot prove absence. Preserve unknown fields/source text while labeling any typed projection as unvalidated.

**Tolerant writes and repair:** Do not force the owner to repair every unrelated defect before editing one source. Offer explicit path-addressed body/field edits, exact text/byte patches, replacement and salvage-copy operations. A repair may leave the document partial; return before/after issues and state what was committed. Never regenerate authoritative text from recovered JSON: recovery may omit ambiguous fields, non-JSON values, comments or ordering.

Preserve untouched bytes/unknown fields/comments where the chosen edit permits it. If malformed YAML makes field editing unsafe, explain that and offer an exact patch or replacement instead of guessing. Current revision, explicit target, confinement and coordinated source publication remain meaningful safeguards, not schema-admission requirements.

Ordinary complete-object creation can initially retain its strong validation/uniqueness guarantee. An explicit draft/source route may allow incomplete content or unknown identity assurance without inventing dates/relations. Unrelated issues should not block path-local edits. Typed uniqueness cannot honestly be guaranteed while relevant identities are unobserved.

**Coordination qualification:** The SQLite source coordination file is not merely a disposable search cache. Do not bypass/delete it while ordinary writers remain active. Initially require an approved exclusive/offline repair condition or write a salvage copy when safe shared coordination is unavailable. Any future database-independent writer lock must be adopted consistently by **all** writers. Checksums do not provide atomic filesystem compare-and-swap against arbitrary noncooperating editors; report that limit. Do not overwrite an original when the full current revision cannot be established merely because some ranges were recovered.

**Strict checks remain useful:** Global schema, graph, uniqueness and publication checks belong in explicit validation/CI/release gates and in assurance claims, not mandatory raw-read admission. A source write can be committed while an index is degraded; the result should expose those facts separately. Wrong graph direction, wrong indexes, unsafe staging and private diagnostic disclosure remain real defects, not warnings to suppress for availability.

### Independent Disaster Reading

Illustrative future command, **not implemented**:

```text
structree-recover read --root <explicit-root> --path <relative-path>
```

Use a separate minimal Bun entry point whose byte-reading path imports only Bun/standard-library facilities and small dependency-free confinement helpers. It must not require the normal config loader, registry/plugin, YAML parser, SQLite/native extension, model, watcher or MCP SDK. A fallback hidden inside the normal CLI is insufficient if that CLI's imports cannot load. Open an existing root without scaffolding directories or databases; do not guess a vault when configuration is broken.

Return bounded byte ranges/base64 or an explicit binary CLI stream. Include offset, returned length, continuation/EOF state, encoding and revision information. Text is an optional decoding, not a silently lossy replacement for bytes. Clearly distinguish page hashes from whole-file checksums, report observed source changes between pages, and retain already recovered bytes on a later read error. Do not claim a coherent snapshot against arbitrary external edits or silently truncate a large source.

**Root authority:** CLI root selection is an explicit operator action. Future MCP recovery tools must use an authorized host-selected root/allowlist, not grant arbitrary filesystem access through a caller-controlled root argument. Path confinement and actual OS authorization remain in force. Content delivery to an authorized reader is distinct from copying that content into diagnostic/support logs.

The guarantee is **no semantic/derived-state gate on access to readable authorized source**, not restoration of destroyed bytes or bypass of permissions. Missing files, OS denial, failed storage, a broken Bun executable or dead transport remain honest failures. A standalone local reader survives normal MCP/bootstrap failure; it cannot make a dead MCP connection deliver responses. Platform-specific path/filename handling, packaging and actual confinement guarantees still require implementation-time validation.

### Failure Matrix

| Failure | Proposed read behavior | Write/doctor treatment |
| --- | --- | --- |
| No/broken frontmatter | Exact source, available body, recovered fields and issues. | Explicit repair may remain partial; no invented metadata. |
| Missing/invalid/unknown fields | Preserve source/unknown fields; mark projection validity. | Validate touched fields where meaningful; unrelated defects remain findings. |
| Invalid UTF-8 | Byte/base64 route; explicitly lossy preview only if requested. | Byte patch or salvage; no silent replacement of malformed sequences. |
| Oversized file | Paged/ranged retrieval independent of parser cap. | Streaming hash/copy and bounded parsing; no unbounded allocation or silent truncation. |
| Duplicate IDs | Show all observed paths; path reads remain available. | Explicit target; no automatic selection, merge or rename. |
| Unreadable sibling/incomplete discovery | Read target/subset; expose incomplete assurance. | Unrelated issues do not block local edits; do not claim proven uniqueness/absence. |
| Bad config/registry/plugin | Explicit-root recovery bypasses them. | Isolate the failed capability; no guessed write roots or plugin execution to read. |
| Broken/locked SQLite or native dependency | Source reading stays available. | Bounded busy retries; distinguish derived index from live write coordination. A policy-approved derived rebuild may run automatically only when its safety conditions hold. |
| Model unavailable | Source reading and available lexical capability continue. | No automatic download/inference during diagnosis; semantic readiness remains unknown/unavailable. |
| Startup/reconciliation failure | Recovery route stays usable; derived status stays qualified. | Recoverable retry, not permanent scheduler poisoning. |
| Partial generated publication | Read sources and raw artifacts without claiming consistency. | Inspect/archive/regenerate explicitly; no manifest forgery or adoption of edited/unowned output. |
| MCP/bootstrap/transport failure | Independent local recovery CLI. | Diagnose reachable layers; do not claim MCP itself recovered. |
| Target missing, denied or failing I/O | Honest target error, preserving already recovered ranges; other readable files remain available. | No chmod/chown, fabricated content or absence claim from incomplete discovery. |

### First-Party Doctor Tools And CLI

Illustrative future `structree doctor` and MCP diagnosis/repair tools should share versioned report semantics, **not mandatory framework initialization**. The standalone recovery executable can provide a minimal diagnostic subset when normal startup is broken. Doctor success is never required before reading.

**Diagnosis-only by default:** Independently inspect accessibility, configuration syntax, registry availability, discovery coverage/duplicates, derived-state condition, publication drift and capability readiness. Return partial findings when a probe fails or exceeds its budget. Distinguish `not checked`, `blocked` and `failed`; a provider label does not prove inference works. Do not create databases/directories, reconcile, rename, prepare/download models, run inference or execute arbitrary plugins merely to produce a basic report. Reusing a normal constructor is unsafe if it creates files or changes journal/schema state; any database inspection path must genuinely satisfy its claimed no-write contract or report the check unavailable.

**Reports:** Versioned JSON with probe status, coverage, stable finding codes, severity, affected capability, safe relative location and proposed actions. No source/config values, credentials, raw exceptions or absolute home paths in support reports. On-demand source content is returned through authorized read operations, not copied into health logs.

**Repair classes and consent:**

1. Rebuildable derived state: explicitly selected and approved; preserve/quarantine old state where useful, respect live coordination, rebuild and post-check. Never indiscriminately treat the live coordination database as a replaceable index.
2. Source edits: exact path, preview/diff, expected current checksum, explicit approval and byte-exact backup or salvage destination. A backup failure is not permission to proceed silently.
3. Environment actions: installs, downloads, permissions, external connections and plugin execution require separate authorization. The accepted colocated-cache access boundary remains unchanged.

Prefer **diagnose → selected repair plan → approved apply → post-check**, not a universal `--fix`. Repeated application returns already-satisfied or conflict, not duplicate changes. Rollback also checks current revisions so it cannot overwrite later legitimate work. “Repair applied” does not imply global consistency or model inference readiness. For partial materialization, a doctor may automate the documented inspect/archive/regenerate procedure only after approval; it must not overwrite edited/unowned output.

The owner subsequently requested safest-case autorecovery. A pre-authorized, narrowly allowlisted derived repair may therefore avoid a new prompt for every occurrence; it still follows the guarded repair/post-check contract below. `doctor diagnose` itself remains non-mutating and must not start repair jobs.

**Suggested exit codes, not current contracts:** `0` requested checks completed without blocking findings; `2` findings remain; `3` diagnosis incomplete; `1` usage/bootstrap/internal failure prevented a usable report. Reports retain probe detail and visible warnings; final precedence when findings and incomplete probes coexist needs specification. MCP returns equivalent structured state rather than treating every degraded result as total tool failure.

### Safe Autorecovery, Owner-Requested Proposal Extension

Use **automatic capability recovery**, not a general automatic fixer. An unknown failure is never permission to expand the action's scope. Failed autorecovery leaves the best available source-reading route usable and returns the original issue plus the recovery outcome.

| Tier | Cases and automatic action | Boundary |
| --- | --- | --- |
| A: recommended initial default, no persistent repair | Broken metadata → raw/partial output; invalid UTF-8 or a parser-size limit → bounded byte/page access; failed optional index/model → available source or lexical route with actual mode/coverage disclosed. | No rewriting, lossy conversion, guessed identity/root, hidden truncation, model preparation or persistent filesystem repair. Never label a fallback as the requested semantic result. |
| A: bounded retry | Transient read/lock-busy failure or recoverable source/projection-pass failure → limited retry/backoff, then degraded output. | Honor cancellation and an overall budget. Do not turn retries into model downloads, source renames, schema migration or lock bypass. Permission denial, invalid configuration and unsafe paths are not retry-and-change-permissions cases. |
| B: policy-approved persistent autorecovery | A missing/stale/corrupt **dedicated rebuildable index cache** → single background rebuild into a separate candidate, post-check, then guarded publication. Preserve the old usable cache until replacement is ready; retain/quarantine corrupt state rather than deleting it automatically. | Only for explicitly pre-authorized cache targets with known format/ownership, an established cooperating-writer/exclusive-maintenance boundary, safe paths and adequate source coverage for the assurance claimed. Never the live coordination database, authoritative sources, model assets or edited/unowned generated modules. |
| C: never automatic under this tier | Ambiguous/duplicate identity resolution, source rewrites/deletion/rename, unknown-field or relation removal, config resets, permission/ownership changes, installs/downloads, plugin execution or overwriting edited generated output. | Return findings and an explicit proposed operation. Existing automatic body-link extraction cancellation and cache access policy remain unchanged. |

**Persistent repair admission:** All conditions must be established before Tier B starts. If ownership, coordination, source coverage, path safety or output ownership is unknown, do not repair; serve source/degraded results and report what is blocked. Broken optional/native dependencies do not authorize installing replacements. A repairable index is not the same thing as `.object-mcp-lock.sqlite`; never unlink/recreate a lock held by another writer. Publish only with the source-revision/coverage assurance actually established; changed sources require qualified stale state or a bounded retry, not a false complete-current claim.

For this initial conservative tier, source discovery/read coverage for the replacement must be complete even though individual documents may be semantically partial. Every unreadable source contributes unknown coverage; today's `walk.complete` alone is insufficient. Incomplete coverage selects the non-mutating fallback. Automatic cache work initially covers metadata/lexical projections; it must not silently trigger model loading, inference or downloads to rebuild semantic vectors.

**No hidden coupling:** Reads must not wait for a rebuild or successful doctor result. Read-only recovery and `doctor diagnose` never create caches as a side effect. Persistent jobs belong to a separate explicitly enabled application recovery policy or requested safe-recovery operation. Do not blindly reuse today's `resync()` as a supposedly harmless retry: current reconciliation can rename validated sources and perform embedding work; those effects must be separated from a safe source/projection refresh.

**Bounded and observable:** Use a finite allowlist, one in-flight job per target/revision, bounded attempts/time/resource use, cancellation, cooldown/circuit breaking and idempotent action IDs. Report `attempted`, `recovered`, `degraded` or `blocked/failed` separately from source-read success, with safe diagnostics and actual read/search mode. Do not repeatedly quarantine/rebuild the same failing state or suppress its original error. A failed or partially complete rebuild must not be advertised as a healthy complete index.

**Future acceptance:** Inject each admitted failure and prove exact content remains accessible, every action stays within its tier, reads do not wait, duplicate requests coalesce, budgets/cancellation stop loops, and post-check failures retain the prior usable state. Snapshot filesystem/provider side effects around diagnosis and disaster reads. Corrupt coordination, unsafe staging aliases, incomplete discovery, edited generated files and denied permissions must select the non-mutating fallback rather than trigger broader repair. Use synthetic data and fake providers; no real keys, model downloads, chmod/chown or automatic body-link synchronization.

### Architectural Options

| Option | Approach | Benefit | Limitation/trade-off |
| --- | --- | --- | --- |
| A | Add fallback tools inside the existing framework. | Small initial change and familiar surface. | Cannot survive the imports/config/provider/index/framework initialization that prevent exposure. Not sufficient for the disaster-read requirement. |
| B | Split source access from optional derived capabilities. | Best everyday resilience; explicit source-first ownership and degraded results. | Lifecycle/composition and coordinated-write boundaries require careful work. |
| C | Package a minimal independent Bun recovery executable. | Strongest safety net for normal bootstrap/dependency failure. | Extra packaged entry point; it does not itself restore typed workflows, a dead transport or unavailable storage. |

**Astra recommends B as the destination and C as the first safety net.** Parent agrees this addresses the verified dependency gates without pretending that an existing-framework fallback solves disaster bootstrap failure. This agreement is a recommendation, not policy adoption; keep the boundaries small rather than inventing a general health/plugin framework.

### Proposed Stages And Future Acceptance

| Stage | Scope | Future verification, not executed now |
| --- | --- | --- |
| 1 | Independent path/byte recovery reader. | Missing/malformed metadata, duplicates, invalid bytes, oversized files, unknown directories and broken optional dependencies. Assert exact bounded byte recovery, pagination/revision distinctions, no writes/scaffolding and honest per-target failures. |
| 2 | Tolerant everyday reads, deferred optional capabilities and Tier A autorecovery. | Unreadable siblings, corrupt/locked index, provider failure and failed initial reconciliation. Unrelated reads survive; incomplete listings never establish absence or a false total; fallbacks/retries have explicit modes and bounded budgets. |
| 3 | Diagnosis-only doctor CLI/MCP. | Independent probe failures, deadlines and synthetic private markers. Assert useful partial reports, defined exit/status precedence and no filesystem/provider/plugin side effects. |
| 4 | Explicit scoped source repair/draft writes, then policy-approved Tier B derived autorecovery. | Stale checksums, duplicate targets, malformed YAML, unknown-field/comment preservation, backup failure, cooperative writers, repeated apply/rollback and interrupted publication. Assert source safety, repair admission/coalescing and honest degraded-state reporting. |

Retain strict regressions for confinement, stale writes, source preservation, graph semantics and index correctness. Change only expectations explicitly superseded by an owner-approved tolerant contract. No implementation agents are dispatched and no work is approved by this sequence.

### Audit Reframing And Owner Decisions

`SYNC-01` and `NF-01` are availability/recovery defects; `NF-03` unnecessarily rejects supported identities. The unknown-type coverage facet of `DOC-01` can remain permissive with explicit explanatory output rather than adding a new hard gate. But wrong impact direction (`NF-02`), wrong derived indexes (`DB-01/02`), escaped preparation ownership (`EMB-01`), redirected staging (`NF-04`) and private diagnostic disclosure (`SEC-01`) remain defects. Isolating a capability to keep reading available is not approval to return false results or suppress errors.

Only three material policy decisions precede implementation:

1. Approve the independent byte/path recovery route, everyday partial-result read contract and Tier A autorecovery; define which dedicated derived caches, if any, are pre-authorized for Tier B. Diagnosis-only doctor remains an adjacent read-only capability.
2. Choose explicit source/repair operations for partial edits, as recommended, versus changing default typed-update behavior.
3. Choose whether an explicit draft/source creation route may report uncertain identity while typed creation retains its stronger guarantee.

No body-wikilink/frontmatter extraction or pruning is proposed. No cache-only chmod/chown/private isolation is proposed. Physical impossibilities, platform packaging, the precise shared coordination guarantee and compatibility of revised result schemas remain explicit limits/questions, not assumed solved.

### Validation And Disposition

One user-selected Astra advisory completed in `ses_e8b87c609ffeuitZ7mdQo0dJOY` through `openai/gpt-6-astra#high`. Parent inspected actual current source bodies supporting the key restrictions and bootstrap chain through CodeGraph. No runtime code, tests, builds, doctor, source repair, model/network/browser/OpenCode host or private-data access was performed for this advisory. Proposed behavior is unimplemented and unverified.

Save this advice in this record; do not rewrite the completed audit as though a new tolerant policy were already accepted. No durable memory policy is written: these are unapproved alternatives, while accepted storage and manual-authoring constraints already have owners. The only existing tracked diff remains the separately authorized skill-only guidance; this task changes progress/advisory artifacts only.

## 13. Lessons Learned

Source availability, semantic validity, identity assurance, global consistency and derived-state readiness are different claims. Keeping them separate can preserve access without hiding corruption. These are advisory principles until the owner approves a contract; retain them here rather than promoting an unapproved architecture to active memory.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
- User expressly selected Astra, requested resilient read/write/correctness thinking and added doctor tools/CLI before dispatch. No implementation was requested.
- Astra recommended source-first capabilities plus a minimal independent reader; diagnosis defaults to no writes, selected repairs require consent, and partial edits should not reconstruct source from recovered metadata. Parent checked consequential gate claims directly.
- Parent added explicit host/operator authority for recovery roots, the existing-root/no-scaffolding requirement, and the need to specify doctor exit precedence and actual concurrency/platform guarantees before implementation. These are proposal qualifications, not new code or accepted policy.
<!-- progress-tracking:interview:end -->
