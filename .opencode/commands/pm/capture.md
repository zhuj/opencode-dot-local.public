---
description: Save verified reusable findings from an eligible current-session selection
subagent: false
---

Load skill `project-memory`, then read `references/session-curation.md` from its returned base.
Run one current-session capture without changing modes. If automatic capture is off require an explicit one-time selection. Honor exclusions, including previews and history. Compare findings with existing records before saving only authorized routine changes. Use the skill’s curator handoff even for a small eligible change; handle it inline only in explicit inline mode. If dispatching, acknowledge actual queue or start state and end the response. If no eligible route is available, report the delta as pending. Report verified identities, revisions and status separately from pending or conflicted items. No implied activation.

Current-session selection: $ARGUMENTS
