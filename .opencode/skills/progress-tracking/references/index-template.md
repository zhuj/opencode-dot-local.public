# Progress Index

> **Purpose:** Entry point for every work session. Read this first, then open
> the relevant progress files for detail. Keep this file current — it is the
> source of truth for what's in flight.

_Last updated: {YYYY-MM-DD-HHmm}_

---

## 🟢 Active

| File                                | Title | Created  | Priority | Phase   | Status Note                 |
|-------------------------------------|-------|----------|----------|---------|-----------------------------|

---

## 🟡 Blocked

| File                                | Title | Blocked Since | Blocker Summary |
|-------------------------------------|-------|---------------|-----------------|

---

## ✅ Recently Completed

<!--
Keep last 10. Older entries can be dropped from the index
(the progress files themselves remain on disk).
-->

| File                                | Title | Completed | One-line Summary  |
|-------------------------------------|-------|-----------|-------------------|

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
