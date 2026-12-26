---
name: dot-local-estimation
description: Build, review or revise dot-local estimation trees and three-point story-point inputs. Use for scope decomposition, missing estimate coverage, identity-preserving reparenting, O/M/P rollups and estimation exports. Not for calendar scheduling, queued task completion or converting story points to hours.
metadata:
  cross-skill-refs/requires: "dot-local-diagrams"
  cross-skill-refs/optional: "dot-local-wbs dot-local-planning"
---

# Estimation with dot-local

Use `dot-local-diagrams` for model discovery. Before a mutation or recovery:
Load skill `dot-local-diagrams`, then read `references/changes.md` from its returned base.
Discover the exact composed profile and advertised `diagram_estimation_*` tools.
Specialized mutators apply directly with the current model revision/checksum;
they do not accept prepared-change arguments. If absent from the catalog, use
only an explicitly supported equivalent operation or produce a concrete proposal.

## Work from meaning and coverage

1. Read `diagram_estimation_get({modelId,rootId?})` for the semantic tree,
   parent/order/path identities, cross-links, external endpoints and rollups.
   View filters and collapsed branches do not limit the calculation hierarchy.
2. Reuse an existing root. For a new authorized estimate, `diagram_estimation_create`
   adds a root and specialized view inside an existing model. All items remain
   ordinary graph objects visible in suitable General/All views.
3. Add the supported root/section/task/category/role/estimate/note kinds with
   explicit parent relationships. These modeled tasks are not canonical queued
   `work_item.task` records. Link relevant owners instead of mirroring workflow.
4. Set or clear the complete triple with `diagram_estimation_set_estimate`.
   Finite values must satisfy `0 ≤ optimistic ≤ mostLikely ≤ pessimistic`.
   `points:null` means unestimated; authored zero is valid. Do not silently fill
   missing values or convert points to hours, confidence or a resource forecast.
5. Use `diagram_estimation_reparent` to move a subtree while retaining object IDs
   and cross-links. `diagram_estimation_reorder` requires every child ID exactly
   once; view `branchSide` changes presentation only.
6. Calculate and validate. Report known subtotals separately from complete totals,
   missing estimates/tasks/roles and invalid inputs. The PERT weighted value is
   `(O+4M+P)/6`; it is not a calibrated probability guarantee.

`depends-on`, `requires` and `relates` cross-links do not contribute to totals
or change parentage. Generic links to other subsystems retain that distinction.
Changing a displayed branch or copying a view must not duplicate the estimated
work. Use canonical IDs when showing the same subtree elsewhere.

## Deliver

Return the changed or reviewed root/model/view IDs, source revision, authored
inputs, assumptions and unresolved coverage. Export through the advertised
JSON/YAML estimation exporter when needed; an oversized export fails rather than
silently truncating. For scope completeness use `dot-local-wbs` when available;
for dates use `dot-local-planning`, retaining explicit assumptions between units.
