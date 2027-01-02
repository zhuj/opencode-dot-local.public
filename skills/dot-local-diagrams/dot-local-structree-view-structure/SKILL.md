---
name: dot-local-structree-view-structure
description: Design or review Structree view hierarchies, parentage, membership and evidence traces without duplicating objects. Use the layout skill for geometry.
metadata:
  cross-skill-refs/optional: "dot-local:dot-local-diagrams dot-local:dot-local-structree-view-layout"
---

# Structree view structure

Use the tree for navigation and the graph for meaning. A child view answers a narrower question than its parent. It **does not inherit the parent's nodes**. A feature, scenario or requirement can appear in many views without becoming a new object.

## Choose the task

- **Design:** choose [questions and levels](references/hierarchy-design.md) for this audience. A focused child is useful only when it answers a different question.
- **Trace:** check [actual membership, identity and direction](references/membership-and-traces.md). Report hidden elements and coverage gaps separately.
- **Review or extend:** follow [review and change checks](references/extension-and-review.md). Return findings for a review and a plan for advice. For an authorized edit, load skill `dot-local:dot-local-diagrams`. Verify the tree and unchanged siblings after saving.
- **Size, place or route:** load skill `dot-local:dot-local-structree-view-layout`. If a needed companion or capability is unavailable, stop its operation at a plan and name the gap.

Only for the specific [Guard inventory and worked traces](examples/guard/index.md), check the snapshot revision and checksum before using saved names, counts or links. Do not impose them on another project.
