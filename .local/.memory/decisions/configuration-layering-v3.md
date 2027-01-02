---
id: "PM-DECISIONS-d99df83b-5ae7-4f61-b99f-709513caa41a"
title: "Configuration layering and default storage paths in v3"
category: "decisions"
status: "active"
created: "2026-12-18T21:06:43.481Z"
updated: "2026-12-18T21:06:43.481Z"
summary: "The CLI applies built-in defaults, then --config JSON (relative to its file), then optional .local/.config.yaml (relative to the project); v3 defaults to .local/objects for authoritative objects and .local/.cache/index.sqlite for the derived SQLite index."
scope:
  - "src/lib/config.ts"
  - "src/lib/__tests__/config.test.ts"
  - "README.md"
  - ".local/.progress/2026-12-18-1907-review.md"
tags:
  - "configuration"
  - "precedence"
  - "layout"
  - "local-override"
confidence: "verified"
builds_on: []
supersedes:
  - "PM-DECISIONS-55b9b372-34e7-4a9e-ab94-ed976c721fea"
contradicts: []
related_to:
  - "PM-DECISIONS-22e7cdb1-aad7-425b-8386-aafa0322f694"
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Configuration layering and default storage paths in v3

The CLI applies built-in defaults, then --config JSON (relative to its file), then optional .local/.config.yaml (relative to the project); v3 defaults to .local/objects for authoritative objects and .local/.cache/index.sqlite for the derived SQLite index.
