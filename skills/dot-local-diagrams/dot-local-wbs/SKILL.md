---
name: dot-local-wbs
description: Build or review dot-local work breakdown structures, deliverables, work packages and dictionary coverage. Not for task status, scheduling, budget rollups or earned value.
metadata:
  cross-skill-refs/requires: "dot-local:dot-local-diagrams"
  cross-skill-refs/optional: "dot-local:dot-local-tasks"
---

# Work Breakdown Structures with dot-local

Load `dot-local:dot-local-diagrams` for capability checks, model/view discovery, and guarded edits. Use [PMI's Practice Standard for Work Breakdown Structures, Third Edition](https://www.pmi.org/standards/work-breakdown-structures-third-edition) for total-scope decomposition across project life cycles (public overview), and the [NASA WBS Handbook, June 2025](https://ntrs.nasa.gov/citations/20250006071) for product-oriented decomposition and dictionary guidance in NASA's context. Neither is a file format implemented by the observed `wbs@1.0.0` profile.

1. Agree on the project scope, decomposition basis, exclusions and owner. Build a deliverable breakdown, not a chronological dependency graph. Choose an explicit root for a project breakdown. The local forest permits several roots; its validity does not establish complete project scope.
2. Discover exact type IDs, endpoint pairs and dictionary fields through `diagram_get_model_profile` and `diagram_get_relationship_options`. The catalog includes `project`, `phase`, `deliverable`, `control-account`, `work-package`, and `planning-package`; `decomposes` points **parent to child**. Each child has at most one parent and cycles are rejected. Use only supported pairs. The phase type is an application option, not proof of NASA-style compliance.
3. At each parent, review the 100% rule manually: children together account for the parent's scope without overlaps and without introducing out-of-scope work. Use available dictionary properties such as `wbsCode`, `scope`, `owner`, and `completionCriteria` as appropriate to the type. Preserve stable semantic IDs when codes or titles change. Record unknown budgets, windows and responsibility instead of inventing them.
4. Keep the proposed breakdown separate from a saved model. Before saving, check each `decomposes` edge against the complete parent set. Do not infer budget or effort rollups, schedule, critical path, cost performance, or task completion from the diagram. For canonical queued work and evidence, load skill `dot-local:dot-local-tasks` if available. Otherwise report the gap; do not create a second work register.

Report the profile pin, scope root, dictionary coverage, overlaps/omissions, and local validation separately from manual scope review or baseline approval.

For an authorized model edit, use the common preview, apply, readback and validation procedure:
Load skill `dot-local:dot-local-diagrams`, then read `references/changes.md` from its returned base.
