---
description: Compare current-session changes with project records and save authorized routine updates
subagent: false
---

Load skill `project-intent`, then read `references/extraction.md` from its returned base.
Use the current authorized conversation only. Honor excluded intervals and existing restrictions. This is a single capture request, not a mode change. If automatic capture is off, require an explicit selection for this one request. Never replay a disabled interval implicitly. Use the skill’s curator handoff even for a small eligible change; handle it inline only in explicit inline mode. Compare each candidate with the current record before writing. Publish only authorized routine changes and escalate conflicts and agreement changes. If dispatching, acknowledge actual queue or start state and end the response. If no eligible route is available, report the delta as pending. Report confirmed revisions, pending jobs and unsaved items separately.

Current-session selection: $ARGUMENTS
