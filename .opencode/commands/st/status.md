---
description: Show session capture mode, confirmed saves, pending work and conflicts
subagent: false
---

Load skill `project-intent`. Read-only. Report the effective session mode and restrictions, last confirmed checkpoint, available receipts, outstanding batch/item keys, conflicts and unsaved work from this session and authorized handoff. Distinguish unknown from none. Do not poll, dispatch, read other sessions, initialize, persist or infer a durable queue.

Optional scope: $ARGUMENTS
