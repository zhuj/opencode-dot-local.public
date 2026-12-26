# Legacy progress index

> Legacy example only, not the routing shape expected by current file tools.
> Current tools scaffold and maintain their own `index.md`. Preserve it, use
> approved repairs, and confirm lifecycle in the PG record's frontmatter.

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

When resuming, read the relevant PG record by ID or path. Check the last
observed result and next action against the current sources. Add a checkpoint
only for material new information, within the authorized writer scope.
