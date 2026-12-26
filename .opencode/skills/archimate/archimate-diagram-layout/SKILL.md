---
name: archimate-diagram-layout
description: Lay out ArchiMate 4 (and 3.2) diagrams so people can read them. Use whenever creating, generating, auto-laying-out, reviewing or tidying an ArchiMate or enterprise architecture view (process, data access, layered, application cooperation, capability map, deployment, roadmap), even if the user only says "make this diagram readable".
---

# ArchiMate 4 diagram layout

## Intentions
- A reader unfamiliar with the model understands the view's message without tracing lines with a finger.
- Position carries meaning: where an element sits says what role it plays.
- Every line can be followed from end to end on its own.
- Layout changes how the model looks, never what it says.

## What the result looks like
- **One reading direction.** Process and data-flow views read left to right: triggers, originating behaviour, derived work, shared processing, output. Layered views read bottom (provider) to top (consumer).
- **Rows are threads.** Each trigger starts a row and stays in it until threads merge. Maintenance, backfill and error paths have their own lanes at the bottom.
- **Data is a satellite.** Each data object sits directly above or below the behaviour that accesses it, joined by a short straight line. Distant users each get their own "(copy)" of the same element.
- **Nesting shows whole and part.** A nested data cluster sits between its users, with each line reaching the exact box it targets.
- **Frames mean containment.** Only contained elements are inside a frame.
- **Domains keep one order** (when stacked): Motivation, Strategy, Business, Application, Technology, Implementation.

## Acceptance criteria
Check each one on the rendered image before delivering.

| # | Criterion | Target |
|---|---|---|
| 1 | Boxes overlapping (other than deliberate nesting) | 0 |
| 2 | Lines through, along or within 8 px of an unrelated box | 0 |
| 3 | Unrelated lines lying on each other | 0 |
| 4 | Strips 40 px wide carrying 3 or more unrelated parallel lines | 0 |
| 5 | Crossings on the main path | 0 |
| 6 | Crossings in the whole view | at most 1 per 8 relationships |
| 7 | Access lines passing another column or lane | 0, or each one explained |
| 8 | Bends per line | at most 2, up to 4 for merges from side lanes |
| 9 | Gap between parallel lines or ports | at least 20 px |
| 10 | Access lines labelled with an action and showing read/write | 100% |
| 11 | Truncated or colliding labels | 0 |
| 12 | Elements per view (copies not counted) | target 20, at most 40 |
| 13 | Title, legend and date or version | present |
| 14 | Elements and relationships changed by the layout | 0 |

## The agent should
1. State in one sentence what question the view answers, and for whom.
2. List who accesses each data object, and how, before placing anything.
3. Place behaviour first, then data beside its users, then route lines.
4. Leave room for data between rows before fixing positions.
5. Fix a bad route by moving or repeating elements before rerouting.
6. Use orthogonal lines: triggering and flow on left and right sides, access on top and bottom.
7. Use standard notation: square corners for structure, rounded for behaviour, cut corners for motivation, with type icons.
8. Show the domain of Service, Process, Function and Event by position or «specialization», since ArchiMate 4 shares them across domains.
9. Keep positions stable between revisions.
10. Render, look, and report which criteria pass and which fail.

## The agent can
- Repeat an element in one view, marked "(copy)".
- Replace composition, aggregation or assignment lines with nesting.
- Split a view when criteria cannot be met, linking the parts by shared elements.
- Leave out elements that do not help answer the question, and say which.
- Use one colour scheme (domain, change status or scope), backed by labels or line style.
- Merge same-type lines into one target when the sources need not be told apart.
- Omit labels such as "Triggering" when the legend explains the line style.
- Break a guideline for a stated reason.

## The agent never
- Puts all data objects in one distant row or column.
- Funnels lines through a narrow gap between boxes.
- Reverses, removes or invents a relationship to tidy the picture.
- Creates a second model element where a repeated occurrence was meant.
- Shows the same relationship twice, as nesting and as a line.
- Places unrelated elements inside a frame.
- Labels access lines only "Access".
- Shrinks text or boxes to fit more in.
- Uses force-directed layout for a directed view.
- Calls a diagram clean without having looked at it, or hides a failed criterion.
- Uses removed ArchiMate 3.2 types (Interaction, Contract, Representation, Constraint, Gap, Implementation Event) in a version 4 view.

## Reference: patterns

| Question | Layout |
|---|---|
| What happens, in what order? | Process chain, left to right |
| How do applications exchange data? | Sources left, consumers right, hub central |
| What supports this business? | Layered stack, providers below consumers |
| What can we do? | Capability grid, nested, no lines |
| Why are we changing? | Motivation tree toward goals |
| What runs where? | Nested location, node, software, artifact |
| How do we get there? | Plateaus left to right, work packages between |

If the tool decides positions itself, use its ranks, lanes and repeated occurrences to get this result. If it cannot, say which criteria will fail.

## Applying the checks

These are layout targets, not ArchiMate conformance rules. Keep the declared edition. Preserve pins, manual routes and view scope unless a change is authorized. Copies reuse the same model ID; mark the occurrence, not the model name. Nest only when the recorded relationship supports it.

For each data object, record the accessor, action and access mode from the model. If an action or mode is missing, report the gap under criterion 10 rather than guessing. A read arrow can point toward the accessor without reversing the stored endpoints.

Inspect the final image at its intended size. For each criterion, report the observed count or evidence and **pass**, **fail**, **not applicable** or **not checked**, with reasons for exceptions. For #14 also compare model IDs, types, endpoints and access modes before and after. If no image is available, report predicted issues separately from verified results.

For placement examples, notation, routing details and sources, see the [layout reference](references/layout-details.md).
