# Progress Index

> **Purpose:** Entry point for every work session. Read this first, then open
> the relevant progress files for detail. Keep this file current — it is the
> source of truth for what's in flight.

_Last updated: 2026-12-18-2306_

---

## 🟢 Active

| File                                | Title | Created  | Priority | Phase   | Status Note                 |
|-------------------------------------|-------|----------|----------|---------|-----------------------------|
| [graph-tools-diff-workflow](2026-10-23-2355-graph-tools-diff-workflow.md) | Read-model graph tools, semantic diff and daily workflow integration | 20261023 | medium | Phase 1: graph tools | User approved building the recorded follow-on tools in recommended order: graph tools, semantic diff, daily workflow. |

---

## 🟡 Blocked

| File                                | Title | Blocked Since | Blocker Summary |
|-------------------------------------|-------|---------------|-----------------|
| [dependency-refresh](2026-12-18-2306-dependency-refresh.md) | Refresh compatible dependencies on main | 2026-12-18T23:13:57.954Z | 20 dependency pins updated; install, build and static gates pass. Existing MCP inventory assertions reproduced on baseline block all-green verification. <!-- progress-tracking:phase=Update%20and%20verify --> |
| [tolerant-document-reads](2026-10-23-1101-tolerant-document-reads.md) | Read and index recoverable document content despite invalid frontmatter | 2026-10-23T13:08:53.920Z | Feature implementation and 95 scoped tests are verified; final acceptance waits for concurrent materialization and environment gate failures plus an unconfirmed Code review result after restart. <!-- progress-tracking:phase=Review%20corrections --> |

---

## ✅ Recently Completed

<!--
Keep last 10. Older entries can be dropped from the index
(the progress files themselves remain on disk).
-->

| File                                | Title | Completed | One-line Summary  |
|-------------------------------------|-------|-----------|-------------------|
| [review-remediation](2026-12-18-2059-review-remediation.md) | Remediate the 2026-12-18 project review | 2026-12-18T21:11:02.252Z | Addressed REV-01 through REV-09; 202 focused tests and local gates passed. Hosted CI not run. <!-- progress-tracking:phase=Implement%20and%20verify --> |
| [review](2026-12-18-1907-review.md) | Evidence-backed project review — 2026-12-18 | 2026-12-18T19:09:43.133Z | Review complete; remediation pending and unapproved; see Report <!-- progress-tracking:phase=Audit%20complete%3B%20review%20record --> |
| [archimate-codebase-map](2026-12-17-2007-archimate-codebase-map.md) | Map dot-local subsystems, schemas and processes in nested ArchiMate views | 2026-12-17T20:28:51.800Z | Verified 21 ArchiMate views at revision 52 with all native types covered. <!-- progress-tracking:phase=Model%20current%20architecture --> |
| [review-2026-12-10](2026-12-10-0505-review-2026-12-10.md) | Evidence-backed project review 2026-12-10 | 2026-12-10T05:09:05.618Z | Review complete; remediation pending and unapproved; see Report <!-- progress-tracking:phase=1.%20Orient%20and%20define%20scope --> |
| [review-2026-12-06](2026-12-06-1824-review-2026-12-06.md) | Evidence-backed project review 2026-12-06 | 2026-12-06T18:47:40.406Z | Review complete; remediation pending and unapproved; see Report <!-- progress-tracking:phase=1.%20Orient%20and%20define%20scope --> |
| [dynamic-view-scenario-check-2026-12-06](2026-12-06-1708-dynamic-view-scenario-check-2026-12-06.md) | Check: adding a dynamic view from the editor UI | 2026-12-06T17:09:07.784Z | Scenario traced and verified (91 tests pass); two doc wording drifts noted; see Report <!-- progress-tracking:phase=Scenario%20trace%20and%20verification --> |
| [editor-ui-ux-proposals-2026-12-06](2026-12-06-1646-editor-ui-ux-proposals-2026-12-06.md) | Editor UI/UX inspection and improvement proposals | 2026-12-06T16:46:40.936Z | Inspection complete; proposals in Report; no implementation <!-- progress-tracking:phase=Proposal%20(no%20implementation) --> |
| [dependency-update-2026-12-06](2026-12-06-1335-dependency-update-2026-12-06.md) | Dependency update 2026-12-06 | 2026-12-06T13:36:02.558Z | Six patch/minor deps updated and verified; three majors deferred; see Report <!-- progress-tracking:phase=Outdated%20inventory%20and%20safe%20updates --> |
| [review-2026-12-05-remediation](2026-12-05-2324-review-2026-12-05-remediation.md) | Remediation of 2026-12-05 review findings (Astra-verified) | 2026-12-06T13:06:14.801Z | Remediation complete on fix/review-2026-12-05-findings (uncommitted); Astra commit-ready; see Report <!-- progress-tracking:phase=Astra%20adjudication%20and%20scope%20freeze --> |
| [review-2026-12-05](2026-12-05-2233-review-2026-12-05.md) | Evidence-backed project review 2026-12-05 | 2026-12-05T22:54:53.297Z | Evidence-backed review complete; remediation pending and unapproved <!-- progress-tracking:phase=1.%20Orient%20and%20define%20scope --> |

---

## 🗃 Archive

<!--
Stubs of older completed or abandoned work.
Progress files are on disk; this section is optional shorthand.
-->

| File                                | Title | Closed   | Disposition           |
|-------------------------------------|-------|----------|-----------------------|

---

## 📋 Index Maintenance Rules

1. **On session start** — read this file, then open Active progress files
2. **On file creation** — add a row to Active immediately
3. **On status change** — move the row (Active → Blocked → Completed)
4. **On completion** — update Completed summary; prune to 10 rows max
5. **Status Note column** — update whenever something meaningful happens
6. **Never delete** progress `.md` files; only remove index rows when archiving

---

## 🔖 Context Hint for Agent

When resuming work:

1. Identify all Active rows
2. Read each linked progress file
3. Find the last Progress Log entry in each file
4. Check the "Next:" field — that is where to resume
5. Write a new Progress Log entry: `### {timestamp} — Session resumed`


## Abandoned

| File | Title | Abandoned | One-line Summary |
|---|---|---|---|
| [body-reference-sync](2026-10-25-1825-body-reference-sync.md) | Additive Obsidian body links and frontmatter references | 2026-10-25T18:37:44.273Z | User canceled automatic reference extraction; retained statically verified manual dual-authoring skill guidance only. <!-- progress-tracking:phase=Clarify%20relation%20mapping --> |
