# Advanced layout scenarios and view sets

Checked **2026-12-05**. These original planning recipes coordinate the existing
[layout patterns](layout-patterns.md); they add no language rules or tool APIs.
Use them for multi-view decisions, state comparisons, and preserving established orientation.
Start a substantial task with the [view-set plan](../assets/view-set-plan.md).

## Contents

- [Planning contract](#planning-contract)
- [1. Trace a decision across views](#1-trace-a-decision-across-views)
- [2. Turn shared dependencies into a matrix and detail views](#2-turn-shared-dependencies-into-a-matrix-and-detail-views)
- [3. Separate parallel participation from execution guarantees](#3-separate-parallel-participation-from-execution-guarantees)
- [4. Explain nested deployment and correlated failure](#4-explain-nested-deployment-and-correlated-failure)
- [5. Compare states without manufacturing continuity](#5-compare-states-without-manufacturing-continuity)
- [6. Insert change around protected geometry](#6-insert-change-around-protected-geometry)
- [7. Deliver for the actual reading conditions](#7-deliver-for-the-actual-reading-conditions)
- [Acceptance and future expansion](#acceptance-and-future-expansion)

## Planning contract

Keep a working ledger of **claim → evidence → model IDs → view IDs → review**.
This is an authoring record, not an ArchiMate extension or exchange schema.
Give each view one question, state/date, audience, axes, selected relationships,
omissions, and destination. Separate occurrence and model identity; matching names are insufficient.

Distinguish three constraints: a cross-view **anchor** helps recognition, an
**ordering preference** keeps a neighborhood, and a **hard pin** locks agreed
geometry. An anchor need not occupy identical coordinates in views with different
axes. Record which bounds, parent, port, or route are actually protected.

Declare the language edition separately from the tool profile. The following
fictional records illustrate planning; validate any formal relationship pairs
against that edition before creating them. A 3.2 Application Process is not
silently renamed into v4. Common behavior/domain modeling in v4 needs explicit
allocation and endpoint checks; retain unverified semantic statements in a
table until checked. A tool's supported subset is not the complete standard.
See [the source register](layout-sources.md), especially L01, L04, and L06.

## 1. Trace a decision across views

**Input:** “Replace the risk engine while preserving order assessment.” A single
wall diagram mixes business rationale, data access, integration, and deployment.
Anchors are `P-assess`, `D-risk`, and `C-risk`; evidence for a failure assumption is missing.

**Plan:** use the same model revision and state across a short reading journey:

| View | Question | Anchor / detailed evidence |
|---|---|---|
| `V-decision` | What outcome and constraint justify the change? | Decision claims and references to affected behavior |
| `V-behavior` | Which behavior uses which information? | `P-assess`, `D-risk`; relevant Access IDs and modes |
| `V-integration` | Which consumers depend on the offered behavior? | `C-risk`; service/interface and exchange assertions |
| `V-runtime` | Which dependencies could defeat the proposed continuity? | Logical-to-deployment mapping and failure assumptions |

For every decision claim, list the actual supporting relationship IDs, state,
evidence, and location. A reachable graph path alone does not validate a derived
relationship or prove the claim. Keep a trace through intermediate views only
when it is meaningful; otherwise link a separate explanation or mark a gap.
Repeated occurrences and hyperlinks depend on the target tool; use a view index
and model IDs when interactive navigation or export reuse is unavailable.

**Acceptance:** a reviewer can move from the change to affected data/consumers
and back without identifying entities by color or position. Every required
claim has a visible trace or a named unresolved gap. Record represented versus
verified claims separately; full view coverage cannot erase missing evidence.
This operationalizes [L01's connected viewpoints](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/).

## 2. Turn shared dependencies into a matrix and detail views

**Input:** eighteen consuming behaviors depend on three shared services and four
Data Objects. Two consumers need a readable end-to-end explanation; the rest
need impact and access coverage. A central hub obscures the critical routes.

**Plan:** retain an overview, separate service and access matrices, and two
focused detail views. Set matrix scope from the model query/selection and its
revision; record excluded consumers, states, and unresolved relationships.
Keep a stable consumer order across matrices for row comparison.

| Cell or detail | Preserve |
|---|---|
| Service provision | Relationship ID, type, provider/consumer direction and state |
| Data access | Each Access ID, accessor, object, mode and evidence status |
| No assertion | Explicit “no modeled assertion”; this is not proof of no dependency |
| Unknown/out of scope | A distinct marker with reason; never treat it as a negative |
| Focused view | Same IDs and states as the corresponding matrix rows |

Do not merge separate Read and Write relationships into a new Read/Write
relationship merely to fill one cell; the cell can reference both IDs. Keep
Serving, Access, and Flow facts distinct even when they share endpoints.
Show a shared entity once per useful detail view, or reuse occurrences only
where supported. Repeated appearances do not imply additional service instances.

**Acceptance:** reconcile matrix entries to every known in-scope relationship;
reconcile each detail to its selected entries. The consumer owner can find its
provider and read/write obligations without following all eighteen routes.
State that the artifact answers modeled dependency/access, not authorization,
ownership, or observed traffic. [L10's vendor matrix example](https://help.bizzdesign.com/article/horizzon-help/structure-of-an-excel-connection/a/h2_950662872?cm=1&ds=1&gc=1)
supports the representation; the split and reconciliation are authoring choices.

## 3. Separate parallel participation from execution guarantees

**Input:** “Validate order” triggers “Assess credit” and “Reserve stock”; a
rework relation returns to validation. Whether dispatch requires both results,
and whether either branch is exclusive, is not established by the supplied model.

**Plan:** put the two peer behaviors in neighboring lanes after validation and
reserve an outer return corridor. Keep existing Triggering endpoints, Access
modes, and meaningful edge labels. Lay out the normal path and rework as two
reading traces; show each in a separate view if several returns obscure them.
Positioning peers side by side establishes neither simultaneous execution nor
a synchronization barrier. A label saying “approved” does not establish an
exclusive choice, retry count, timeout, compensation, or transaction boundary.

Use an existing AND/OR Junction only with verified same-kind participation and
edition-specific restrictions. Never add one to collect several drawn lines.
If the decision depends on exact completion conditions, link evidence or a
process/sequence specification and record the missing condition explicitly.
Do not reverse a model edge because an engine internally breaks a layout cycle.

**Acceptance:** reviewers can trace the original return edge and each branch
without mistaking a crossing for a connector. They can distinguish the known
participation assertions from the unresolved dispatch condition. Validate any
claimed operational guarantee using its linked specification or evidence, not
the relative positions. See [branching corner cases](layout-corner-cases.md#branching-junctions-feedback-and-crossings).

## 4. Explain nested deployment and correlated failure

**Input:** two regional deployments serve one logical application. Both use a
shared identity provider and a single data service. Nested region/zone/runtime
boxes make the deployment appear independent, but those dependencies cross them.

**Plan:** pair a logical service-dependency view with a deployment view and a
failure-assumption table. Keep distinct deployed instances distinct; map each
to its logical purpose using verified model relationships or a clearly labeled
external mapping. Do not duplicate the logical component to fake occurrence reuse.
Choose one primary nesting dimension, such as environment → region → runtime.
If tenancy, network trust, ownership, and locality cut across one another,
use attributes/matrices or separate views. Distinguish presentation frames from model nesting.

Lay out innermost content first, then size parent frames including headings,
labels, and routes. Expose every relevant cross-boundary dependency at a visible
boundary crossing; a clipped line or unlabeled off-page continuation fails review.
For a shared service outside both regions, give its identity a stable reference
in each view. Do not place it inside a region merely to shorten the connection.

**Acceptance:** walk through “region A unavailable” and “identity provider
unavailable.” List the affected modeled dependencies and the evidence needed for
the claimed surviving service. Two regional boxes alone do not demonstrate
isolation, failover, or recovery time. Record planned/observed placement and
test evidence separately. [L05's nesting guidance](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf)
explains why editor containment behavior must also be checked during layout.

## 5. Compare states without manufacturing continuity

**Input:** a baseline `C-order` is to be split into `C-capture` and `C-fulfill`.
The order data and behavior remain, while a temporary integration bridge exists
only during transition. Baseline and target diagrams currently reorder all nodes.

**Plan:** use baseline, transition, and target small multiples with the same
question, abstraction, legend, and scale where practical. Align unchanged anchors
and comparable bands. Reserve empty space for additions when it helps comparison;
do not insert fictitious elements to make panels symmetric. Put differences in
a separate ledger so a missing shape is distinguishable from a filtered one.

| Identity/state record | Meaning |
|---|---|
| Unchanged ID | Same entity continues; compare changed properties explicitly |
| `C-order` → `C-capture`, `C-fulfill` | Documented split mapping, not automatic ID reuse or a formal edge |
| Temporary bridge | Present only in the named transition state; state removal condition |
| Omitted from a panel | Filtering decision unless the change ledger establishes retirement |

Keep architecture dependencies separate from work/deployment scheduling. Label
each panel with its state, effective/planned date, model revision, and evidence
status. An overlay of all edges needs explicit state filters; otherwise retain
separate panels. A migration across 3.2 and v4 also needs an explicit semantic
mapping; identical positions and names cannot certify equivalence.

**Acceptance:** the change owner can enumerate additions, removals, changed
relationships, identity splits/merges, and temporary dependencies from the ledger.
Record transition entry/exit criteria and rollback assumptions as proposed until reviewed.
Layout stability is not migration proof.

## 6. Insert change around protected geometry

**Input:** add a fraud-check behavior to an accepted order view. The start/end
nodes have hard position pins, the region frame is fixed, and two manually routed
exception paths must remain intact. Existing rows are preferred, not all pinned.

**Plan:** snapshot IDs, memberships, parent coordinate systems, bounds, route
sections, labels, and the renderer. Record the change's authorized semantic delta
separately from geometry. Keep a constraint ledger before generating a proposal:

| Constraint | Treatment |
|---|---|
| Hard node/frame pins | Preserve the agreed coordinates/bounds; account for parent moves |
| Protected manual routes | Preserve waypoints/sections and associated labels; protect necessary endpoints |
| Preferred row/neighborhood | Optimize locally; disclose movement when the preference cannot hold |
| New or explicitly movable content | Place within free space; reroute only the permitted affected edges |

First try local insertion, then local spacing, then permitted route adjustment.
Increasing a canvas or adding a focused detail view may resolve a conflict without
moving pinned objects. A group move can violate a child's absolute pin even when
its local coordinates do not change. A moved endpoint can invalidate a preserved
route; constrain it too, or report the conflict instead of silently rewriting it.

Inspect actual tool capabilities: incremental/from-sketch layout, hard locking,
and route preservation are different features. Never promise them from an engine
name. [yFiles' incremental guidance](https://docs.yworks.com/yfiles-html/dguide/layout-incremental_layout/)
supports reuse of existing geometry, not a universal exact-lock guarantee.

**Acceptance:** compare protected geometry and semantic records with the snapshot;
inspect the intended-size render for new obstructions. List moved occurrences and
changed routes with reasons. If constraints are incompatible, deliver a concrete
alternative and the specific unresolved constraint; necessity is not permission
to move a hard pin. A successful layout call alone does not establish acceptance.

## 7. Deliver for the actual reading conditions

**Input:** the same model must support a projected review, an A4 handout, and a
reader using a text alternative. Its full view becomes illegible when fitted to
one page, and added/retired elements are distinguished only by green/red fills.

**Plan:** create a sparse review overview plus indexed detail pages and a semantic
summary/relationship table. Declare each destination's size and inspect the
actual render there. Preserve full names in the model; use defined short labels
and an index when needed. Check grayscale and low-color interpretation without
changing semantic node glyphs or relationship line/arrow conventions.
Add visible status text such as “added”, “retired”, or “unverified”; include legends on relevant pages.

For a complex diagram, provide a short purpose summary and a structured longer
description covering the essential relationships, direction, groups, states,
and uncertainties. A list of element names alone loses the diagram's message.
[W3C's complex-image guidance](https://www.w3.org/WAI/tutorials/images/complex/)
supports short and long descriptions; its
[Use of Color explanation](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
supports visible alternatives to color. These are accessibility sources, not
ArchiMate notation rules or a complete accessibility conformance assessment.

**Acceptance:** the reader can answer the view's question at the intended size
and through the text alternative. Confirm labels, arrowheads, and boundary
crossings remain distinguishable; split content before shrinking it indefinitely.
Record the actual format, dimensions, and inspection performed. If no render or
assistive-technology check ran, report that limit rather than implying it passed.

## Acceptance and future expansion

Record each stakeholder's question, representative trace, expected answer,
evidence, reviewer, result, and unresolved issue. Distinguish **model checks**,
**render inspection**, **author walkthrough**, and **stakeholder acceptance**.
No reviewer response means “awaiting review”, not approval; continue authorized
preparation and provide concrete acceptance criteria without claiming sign-off.
Index omitted detail; keep decision-critical unresolved claims visible in the acceptance record.

For each future scenario, add a minimal input, selected existing patterns,
identity/state constraints, placement and routing plan, failure/exception case,
and observable acceptance task. Add a primary-source link with edition/tool/date
and distinguish documented behavior from the proposed recipe. Promote a scenario
to executable tooling only after inspecting its actual schema and validating a
small example; keep unsupported constraints as a tool-neutral specification.
