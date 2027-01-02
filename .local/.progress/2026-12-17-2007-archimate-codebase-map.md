---
id: PG-20261217-2007-archimate-codebase-map-0bc0185d-0671-4b9e-9ae2-4a94b628b385
title: "Map dot-local subsystems, schemas and processes in nested ArchiMate views"
stub: archimate-codebase-map
created: 2026-12-17T20:07:52.516Z
updated: 2026-12-18T10:24:22.684Z
status: completed
# Allowed statuses: active | blocked | completed | abandoned
priority: medium
tags: []
related: []
---

# Map dot-local subsystems, schemas and processes in nested ArchiMate views

> Map the implemented dot-local subsystems to their processes and data in an editable view hierarchy.

## 1. Overview

The requested codebase scan covers the object registry, schema families, source adapters, guarded workflows and diagram service. The follow-up requires native views and subviews.

## 2. Context & Background

Source revision `19597d054c6c97a4e6afadb2d4072e3f059354ca`. Registry: `src/subsystems/index.ts`. Host composition: `src/mcp.ts`. Mounted model: `storage-bbeea7c920ff41b5`, Universal with `archimate4@4.0.0`.

## 3. Goals & Objectives

- [x] Provide an overview and navigable detail without replacing existing model content.

## 4. Acceptance Criteria

- [x] Every native type is accessed by a modeled process, and the diagram catalog is accounted for separately.
- [x] Every new view is reachable from `dl-architecture`.
- [x] All guarded writes are committed and confirmed by readback, validation and complete SVG exports.

## 5. Scope

Logical data and selected implemented behaviors, not runtime measurements, every internal DTO, or formal language certification. No application code changes.

## 6. Plan & Phases

Registry and process inspection, guarded model publication, hierarchy and render checks.

## 7. Detailed Checklist

- [x] Retain existing Progress objects; model assignments through roles and preserve explicit access modes.
- [x] Reconcile source revisions and inspect geometry and exports.

## 8. Blockers & Risks

No remaining model blockers. Snapshot exports in `.tmp` are not authoritative.

## 9. Decisions Log

Use the mounted application view preset. Core workflows and knowledge graph reuse native records. Task contracts are embedded in work items. Native SAFe and graph notation stay distinct.

## 10. Environment & Setup

Use the dot-local diagram tools against the existing project mount. No browser or application tests required for this modeling change.

## 11. Progress Log

<!-- Append durable checkpoints at handoffs, material findings, failed gates and session end. Preserve earlier entries. -->

### 2026-12-17T20:07:52.516Z — Started

**Done:** Created progress file.

**Next:** Define the first concrete step.


### 2026-12-17T20:28:51.800Z — completed

Verified 21 ArchiMate views at revision 52 with all native types covered.

## 12. Report

Revision 46 to 52. Six committed requests `dl-architecture-{root,intent-work,workflows-safe,knowledge-storage,modeling,task-gates}-19597d05` form one checksum chain. Reconciled 882 prepared objects, relationships, view settings and placements with no mismatches. Model checksum: `fb1e0969498a417a36ba2da64c22e76f76b16ca065de9b3351ea5eca4308ce5e`.

`diagram_validate_model`: no diagnostics. Storage index matched the checksum and was fresh, not pending. Confirmed 21 views (1 overview, 8 branches, 12 nested), 57 processes, 130 access links, 33 native types, and 385 qualified source types in 15 families. Pre-existing entities, relationships and four saved views retained matching fingerprints.

`diagram_get_view` and `diagram_export_svg` at revision 52: all views complete, labels and counts present, no overlapping node boxes or repeated edge segments. Checked SVG structure, not a browser session. The snapshot index `.tmp/dot-local-architecture-r52/index.md` and inventory have 60 readable linked files.

### 2026-12-18: work-item and estimation views

Follow-up to the original map at source `a484d413`. Added five work-item views under `dl-work` and `dl-tasks` and four estimation views under `dl-model`. Commands show successful domain changes, not event bus delivery. The allocation view describes optional mappings, not an active allocation or a work-item transition.

After reconnecting the stale project storage, `archimate-wi-services-a484d413` and `archimate-estimation-services-a484d413` advanced the model from 54 to 56. Both guarded receipts matched readback (466 operations). Final checksum `adae7b636ac1775074edce8d2b1fceae03ba500ed2eb33c5b31f6ce942bfc74d`; index fresh and not pending.

`diagram_validate_model` and the repository model validator returned no diagnostics. The nine complete SVG exports passed caption, endpoint, overlap and segment checks. `docs/archimate/model.json` matched all 30 scoped views, 236 entities and 316 relationships. Verified 79 link targets and parsed all 30 SVGs, including the 21 unchanged revision 52 exports. No application tests or browser session.

### 2026-12-18: work-item-centered map

Added `dl-wi-center` under `dl-work` with six detail views: direct process access, field structure, embedded records and writers, outgoing links, incoming references, and allowed intent roles. The same `progress-work-item` identity anchors all seven. Source `a484d413`; previous uncommitted revision 56 preserved.

Guarded receipts `archimate-work-item-centered-a484d413` and `archimate-work-item-captions-a484d413` advanced the model from 56 to 58. Reconciled 253 additions and 18 label adjustments. Final checksum `d70898e08bdb9d32d8a483b1db3d8b891412c8c8007bfb2122fb4e12feea1626`, index fresh and not pending.

`diagram_validate_model` and the repository `validateDocument` check reported no diagnostics. Confirmed all 17 direct process accesses, 37 schema keys (17 required), and 68 role/target checks against `permitsIntentTarget`. Checked SVG paths, captions and geometry for 100 nodes and 93 edges in seven new exports. The portable extract matches all 37 architecture views, 244 entities and 361 relationships. Parsed all 37 SVGs and checked the numbered-view index and document links. `git diff --check` passed. No application or browser tests for this model-only change.

## 13. Lessons Learned

The mounted profile uses component to role to process assignment. Check endpoints on the host before drawing. Registration and native source exposure differ for SAFe; compare `src/diagrams/dot-local/repository.ts#sourceTypes` with the native registry.

## 14. Subagent Interview & Decisions

<!-- progress-tracking:interview:start -->
_No interview notes or subagent decisions recorded yet._
<!-- progress-tracking:interview:end -->
