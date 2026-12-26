---
description: Apply only selected items from a reviewed project-intent preview
subagent: false
---

Load skill `project-intent`, then read `references/compare-and-publish.md` from its returned base.
Match the requested batch and item keys to an actual reviewed preview. Require explicit scope, approval and current source revisions. If missing, ambiguous or changed, do not write: recover or refresh the preview and request selection. Exclude unresolved items and dependants. Respect historical import restrictions. Apply only authorized changes through their owners, verify receipts and resulting sources, and report partial results. This command does not grant agreement, implementation or repair authority.

Reviewed batch and selection: $ARGUMENTS
