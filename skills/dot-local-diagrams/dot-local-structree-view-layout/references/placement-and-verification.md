# Placement and verification for Structree views

Use the applicable sections after [selecting the view](../SKILL.md).

## View patterns

Read the model, composed profile, saved view tree and affected views at one **revision and checksum**. Recheck both even when the revision looks unchanged. Compare raw membership with visible occurrences, page completely and note hidden or unavailable sources. Do not treat virtual `@all` as a saved parent.

In Guard, Structree has seven numbered sections: Project overview, Requirements, Features, Scenarios, Architecture, Verification and Experiments. Preserve the tree during layout work. Find existing detail views by contents and parent IDs, not just names.

| Reader's question | Where to look or add an authorized child | Columns, left to right | Arrow direction |
| --- | --- | --- | --- |
| What supports this goal? | `goals` under `project-overview` | requirements, goal, features | Both outer columns point to the goal. |
| Which requirements does a feature address? | `feature-requirements-<feature-id>` under the existing `scenarios-<feature-id>` in Features | feature, requirements, goal | Feature to requirements, then requirements to goal. |
| What verifies one scenario? | `scenario-acceptance-<scenario-id>` under `scenario-detail-<scenario-id>` in Scenarios | requirements, scenario, criteria, test definitions | Scenario to requirements, criteria to scenario, tests to criteria. Arrows point left. |

These are observed patterns, not required cardinalities or tool options. Follow actual relationships. A test definition is not a passing run. Report missing links rather than inventing them. For dense many-to-many traces, keep a compact index and propose focused children instead of hiding inconvenient edges.

Map source type and ID to semantic entity or relationship ID to occurrence ID. Reuse existing objects, including those outside the view. Preserve endpoints, ports and direction. The same `n-req-01` can appear in two views with different bounds. Key geometry and hints by **view ID plus occurrence ID**.

## Size first, then place

1. Snapshot user bounds, pins, frames, routes, captions, display overrides and `nodeHints`. Freeze out-of-scope occurrences as obstacles. Resolve conflicts before overriding manual choices. For example, retain `goals` → `n-req-01` → `viewReferenceDisplay: card` when resizing is authorized. Do not rebuild hints from defaults.
2. Pick the reading mode. Keep index cards compact. For requested body text, the observed saved `layout` used `representation: structree`, `slotDisplay: collapsed`, `structreeMarkdown: show` and `caption: both`. Collapsing slots is not hiding Markdown. Check the current schema and per-node overrides. These are saved values, not an operation payload.
3. Read the actual body, not just the description. Reserve space for title, type, status, visible slots, padding and body. Wrap paragraphs and list items at the usable width, count explicit breaks and test long code spans. Prefer measured font and line metrics. Otherwise use similar cards as estimates and mark fit unverified. In Guard, short cards often started at 450 wide and longer ones at 540 to 660. Do not assign one height per type.
4. Keep meaningful stack order. Where free to reorder, sort by connected neighbors to reduce inversions, then by stable ID. Size each column to its widest card. Center narrower cards on that axis. Center short stacks against the **whole** tallest stack, not its middle item.

For a free area, try these starting values from the saved detail views, in model units. Adapt to actual text and obstacles. Never move pins to make the formula fit.

```text
stackHeight = sum(cardHeights) + max(0, count - 1) * 54
firstY      = top + (tallestStackHeight - stackHeight) / 2
nextY       = previousY + previousHeight + 54
cardX       = columnLeft + (columnWidth - cardWidth) / 2
nextLeft    = columnLeft + columnWidth + gutter
```

Try `top = columnLeft = 50` for the first column and `gutter = 390` between columns, or 440 for the denser goal fan. A 7,726-unit stack can be disjoint yet unreadable at fit-to-window scale. Offer an overview plus detail when needed.

**Check the arithmetic.** In `feature-requirements-runtime-policy-decisions` the five requirements are 604, 604, 604, 604 and 668 high. Four gaps give a stack of 3,300. Its center is `50 + 3300 / 2 = 1700`. The 284-high feature starts at `y = 1558` and the 140-high goal at `y = 1630`. The widest requirement is 660, so a 600-wide card is inset 30.

## Route from the final bounds

- Preserve protected routes. For editable links, sort each side's neighbors by vertical center. Maintain their order through the gutter. Do not flip a semantic edge to suit the reading order.
- For a free polyline fan, try a waypoint rail **34 outside the column envelope**, not 34 outside each narrower card. On the hub side use `y = centerY + (i - (k - 1) / 2) * 16` for zero-based neighbor `i` of `k`. Use the peer's center for a single link. Keep points in source-to-target order. If the fan exceeds usable port space, enlarge an editable hub or propose a split.
- Example: the four leftward links from the build-exception scenario at `centerY = 1349` use `1325, 1341, 1357, 1373` on the near rail. The first runs from `(1066, 1325)` to `(744, 352)` between rails. These are waypoints, not the shape intersections.
- Place labels on clear segments. The saved two-waypoint edges used `segment: 1`, `ratio: 0.5`, `offset: -10`. This is a candidate, **not a passing check**. Inspect the caption rectangle against cards, other labels and unrelated routes. Stagger ratios or offsets and retest. Do not overwrite a manual route just because a reviewer flags it.

### Staggered crossings

Use this pattern when spokes between a hub and farther cards must cross a nearer column. Work from the [current saved view](../SKILL.md#choose-the-view-before-placing-nodes). Keep the hub fixed by default, preserve pins and protected manual routes, and keep card sizes unless resizing is requested. Treat fixed geometry as obstacles.

1. Place the nearer stack first. Use measured bounds and gaps, keep meaningful card order, and center the nearer stack on the hub where constraints permit. With unequal card sizes, find each gap from the facing card bounds, not a row grid. Check that the gap stays open across the whole column band, including any other obstacles.
2. Assign the farther spokes to usable gaps in stack order on each side. Prefer distinct gaps or separately spaced tracks within a gap wide enough for them. Where clear and compatible with port placement, align a farther card’s center with its gap midpoint for a single track, or its assigned track for multiple tracks. If capacity is short, consider reversible changes to editable geometry: rebalance the columns without forcing equal counts, widen gaps, or use more layout space. If none fits the constraints, report the limitation or propose a focused view instead of disturbing protected geometry or hiding links.
3. Cross the full nearer band on a straight track parallel to the gap (horizontal for vertical columns). From the farther side, do not turn toward the hub until the track is beyond the hub-side edge of the band. Mirror the geometry on either side of the hub, or transpose it for rows. Maintain track order through the hub approach and store routing points in semantic source-to-target order regardless of which way the arrow points.
4. Check the full crossing and approaches against actual rendered geometry when authorized and available. Include bends, terminal and port legs, and the visible stroke against card boundaries, other tracks and unrelated obstacles. Put captions on clear segments and check their full boxes for overlaps; verify the offset separately for each arrow direction. Do not infer curved or rendered clearance from clear waypoints or centerlines.

For an authorized save, follow [the guarded preview and readback workflow](#save-only-the-reviewed-scope). The delta is geometry-only for the intended view: preserve authoritative content, membership, edge identities and directions, view settings and other views. In the [verification report](#verify-and-report-separately), include the view link or ID, saved revision and checksum (or state that it is a proposal), card counts per column, and the smallest verified crossing clearance when measurable. Report hub-entry congestion separately from collisions with unrelated cards, and state any limits on render or clearance verification.

## Save only the reviewed scope

For authorized changes, discover operation schemas and batch limits. If membership must be saved first, read back the resulting occurrence IDs before placing. Prefer one reviewable placement and routing batch. If routing follows a placement commit, reread saved bounds and plan route-only from the new guard. Serialize batches sharing a model. Replan on drift; never paste a fresh checksum onto old operations.

Preview the exact delta against the current revision and checksum. Inspect differences for lost hints, unexpected defaults, moved pins and unrelated edits. Apply only the reviewed delta and only when saving is authorized. Read back saved source, including its revision and checksum. Keep the original request ID and receipt. If the result is uncertain, check the matching receipt and saved state before considering another mutation. Projection lag is not permission to replay a write.

## Verify and report separately

- **Identity and persistence:** compare parent, membership, endpoints, occurrence IDs, protected geometry, hints and settings against the baseline plus intended delta. Report model, profile, view IDs and observed revision/checksum. Distinguish a proposal from a save.
- **Projection:** compare the storage index model ID, revision and source fingerprint to the same observation. Report pending, stale or unavailable status separately from the source commit.
- **Geometry:** inspect `diagram_review_layout` where available, including completeness, omissions and protected targets. Check node intersections, all segments including terminal legs, unrelated obstacles, clearance, shared runs, crossings and caption boxes separately. A clean centerline test does not disprove clearance or label findings. Report unresolved occurrence IDs.
- **Content:** check export capability, view ID, token, counts, completeness and diagnostics. For each intended card compare its visible title and distinctive opening and closing body text with the matching source, ignoring formatting and whitespace. Exclude metadata, tooltips and text on other cards. Report ambiguous matches and empty bodies separately. A complete SVG does not prove body coverage; matching text does not rule out clipping. Only claim editor readability after separately authorized visual inspection at the intended scale.

Stop when the requested scope is verified or a specific limit is identified. Report that limit and the smallest next check, not a blanket success or a speculative repair.
