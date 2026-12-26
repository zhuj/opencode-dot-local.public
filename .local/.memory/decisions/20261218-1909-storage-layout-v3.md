---
id: "PM-DECISIONS-22e7cdb1-aad7-425b-8386-aafa0322f694"
title: "Storage layout v3 separates canonical objects from model views"
category: "decisions"
status: "active"
created: "2026-12-18T19:09:57.558Z"
updated: "2026-12-18T19:09:57.558Z"
summary: "Since commit 6c2f2e9 (2026-12-17), the default object root is .local/objects with direct object and per-model directories and no generated links; v2 projects require the offline migration script before starting the v3 runtime."
scope:
  - "src/subsystems/layout.ts"
  - "src/lib/config.ts"
  - "dist/migration/261217-v2-to-v3.mjs"
  - "README.md"
tags:
  - "storage-layout"
  - "v3"
  - "migration"
  - "breaking-change"
confidence: "verified"
review_after: "2027-06-18"
builds_on: []
supersedes: []
contradicts: []
related_to:
  - "PM-DECISIONS-55b9b372-34e7-4a9e-ab94-ed976c721fea"
implements: []
constrains: []
motivated_by: []
validated_by: []
---

# Storage layout v3 separates canonical objects from model views

## Decision

Storage layout v3 (commit `6c2f2e9`, merged in PR #45) uses direct `objects/` and per-model `models/<id>/` directories under `.local/`, replacing v2 generated owner links and `.structree`/`.diagram` paths. The default object root is `.local/objects`; each model has its own manifest and views. Existing v2 projects must stop all writers and run the offline migration `bun dist/migration/261217-v2-to-v3.mjs <path/to/.local> [--apply]` before starting the v3 runtime. The migration stages `.local.v3`, preserves the original as `.local.old`, and refuses pending work, identity conflicts, custom roots and isolated models.

## Evidence and links

- Source: `src/lib/config.ts` (`defaultConfig.root`), `src/subsystems/layout.ts`, `dist/migration/261217-v2-to-v3.mjs`, and `README.md` "Upgrade a v2 project to storage layout v3".
- Tests: `scripts/__tests__/storage-migration.test.ts` and `src/subsystems/__tests__/subsystem-layout.test.ts` (20 pass in the 2026-12-18 review).
- Review: [2026-12-18 project review](../../.progress/2026-12-18-1907-review.md). The older decision `PM-DECISIONS-55b9b372-34e7-4a9e-ab94-ed976c721fea` owns configuration layering; its dated current-implementation note predates v3 and its summary default root is historical.

## Scope and limits

Verified against the repository at `a484d41` on 2026-12-18 and focused tests; no live migration was executed on a vault. Review finding REV-04 records that an explicit v2 `root: .local/.structree` config bypasses the startup migration refusal in `ensureSubsystemLayout`.
