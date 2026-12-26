---
description: Suspend automatic project-intent capture and dispatch in this session
subagent: false
---

Suspend automatic project-intent extraction, dispatch and writes now and carry that restriction into handoffs until `/st/on`. Preserve necessary checks against commitments. Do not flush, replay, delete data or change configuration.

For outstanding automatic work: Load skill `project-intent`, then read `references/background-handoff.md` from its returned base.
Check what pending operations have already saved without issuing new writes. Confirm the mode and report any uncertainty. Arguments do not expand scope: $ARGUMENTS
