---
name: dot-local-structree-view-layout
description: Size Markdown cards, place columns, route fan-in and fan-out or verify SVG content in Structree views. Not for hierarchy design or requirement edits.
metadata:
  cross-skill-refs/optional: "dot-local:dot-local-diagrams"
---

# Structree view layout

Start with the question a reader should be able to answer. Return a view plan for advice, findings for a review, or verified changes for an authorized save. Do not run layout, prepare changes or write just to inspect a view.

For connected edits, load skill `dot-local:dot-local-diagrams` for tool discovery, guarded changes and recovery. If the companion or required capability is unavailable, give a plan from authorized evidence and name the gap. Never edit storage YAML to bypass a missing operation.

## Choose the view before placing nodes

Read the model, composed profile, saved tree and affected views at one **revision and checksum**. Recheck both after any change. Compare raw membership with visible occurrences, including hidden items and all pages. Find views by parent and contents, not prefixes. Virtual `@all` is not a saved parent. Preserve the tree during layout work.

For [goal, feature and scenario patterns](references/placement-and-verification.md#view-patterns) follow actual relationships. Guard's examples are observations, not required cardinalities. A test definition is not a passing run. Map source type and ID through semantic ID to occurrence ID. Reuse objects outside the view and preserve ports, endpoints and directions. Key geometry and hints by **view plus occurrence**, never semantic ID alone.

## Plan geometry

1. Record bounds, pins, frames, routes, captions, overrides and hints. Treat protected occurrences as obstacles. Resolve conflicting manual choices before editing them.
2. [Measure cards and center stacks](references/placement-and-verification.md#size-first-then-place) from actual visible content, wrapping and font metrics. Mark estimates unverified. Preserve meaningful ordering; center shorter columns against the entire tallest stack. Propose focused detail views rather than hiding edges.
3. [Route from final bounds](references/placement-and-verification.md#route-from-the-final-bounds). Preserve manual routes. Order neighbors consistently through gutters; check terminal legs, hub capacity, unrelated obstacles and caption rectangles. Do not reverse a semantic edge for appearance.

When spokes from farther cards must cross a nearer column, use [staggered crossings](references/placement-and-verification.md#staggered-crossings).

## Save and verify

For authorized changes only, [review the exact delta](references/placement-and-verification.md#save-only-the-reviewed-scope). Discover supported operations and limits. Serialize writes per model. Read saved occurrence IDs or placement before dependent stages. Replan on drift. Keep request IDs and reconcile receipts against source before retrying; never replay a commit to fix projection lag.

[Check each claim separately](references/placement-and-verification.md#verify-and-report-separately). Report model, profile, views, observed guards, preserved geometry and unresolved occurrences. Separate saved identity and membership, projection freshness, geometry and content. Compare exported card bodies with their own sources, not metadata or neighboring cards. Complete SVG does not prove coverage; matching text does not rule out clipping. Claim readability only after separately authorized visual inspection at the intended scale. State any limit and the smallest next check.
