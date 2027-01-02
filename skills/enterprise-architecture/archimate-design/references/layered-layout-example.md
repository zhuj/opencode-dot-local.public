# Worked example: process, data object, component

## Contents

- [Question and model](#question-and-model)
- [Relationship ledger](#relationship-ledger)
- [A: progression across bands](#a-progression-across-bands)
- [B: categories across columns](#b-categories-across-columns)
- [Extend the example without changing its meaning](#extend-the-example-without-changing-its-meaning)
- [Business and v4 variants](#business-and-v4-variants)
- [Editable fixture and checks](#editable-fixture-and-checks)

## Question and model

**Question:** Which software performs each order-processing step, and which
information does each step create or use?

This is an original fictional **ArchiMate 3.2** example. The behavior is
application behavior, so the compact example uses `ApplicationProcess`,
`ApplicationComponent`, and `DataObject`. Both drawings use the same nine
elements and ten relationships. They differ only in view occurrences, placement,
and routes. The SVGs are explanatory typed-box studies; the XML fixture can be
rendered with native ArchiMate notation in a compatible tool.

| Model ID | 3.2 type | Meaning |
|---|---|---|
| `p-register` | ApplicationProcess | Register order |
| `p-assess` | ApplicationProcess | Assess order |
| `p-pay` | ApplicationProcess | Prepare payment |
| `d-order` | DataObject | Order record |
| `d-risk` | DataObject | Risk decision |
| `d-payment` | DataObject | Payment request |
| `c-order` | ApplicationComponent | Order gateway |
| `c-risk` | ApplicationComponent | Risk engine |
| `c-payment` | ApplicationComponent | Payment adapter |

The shared Order record is one concept used by two processes. A component's
placement near a record does not establish ownership, storage, or direct access.
The declared application performers do not imply human accountability.

## Relationship ledger

Store the source and target below even where read-access arrowheads point in the
opposite visual direction. Names are present only on the two Triggering edges;
blank labels remain blank rather than becoming repetitive type-name captions.

| ID | Stored source | Relationship / mode | Stored target | Custom name |
|---|---|---|---|---|
| `r-registered` | `p-register` | Triggering | `p-assess` | order registered |
| `r-assessed` | `p-assess` | Triggering | `p-pay` | assessment complete |
| `a-register` | `c-order` | Assignment | `p-register` | — |
| `a-assess` | `c-risk` | Assignment | `p-assess` | — |
| `a-pay` | `c-payment` | Assignment | `p-pay` | — |
| `x-order-write` | `p-register` | Access / Write | `d-order` | — |
| `x-order-read` | `p-assess` | Access / Read | `d-order` | — |
| `x-risk-write` | `p-assess` | Access / Write | `d-risk` | — |
| `x-risk-read` | `p-pay` | Access / Read | `d-risk` | — |
| `x-payment-write` | `p-pay` | Access / Write | `d-payment` | — |

These three type triples are supported by the pinned 3.2 Archi implementation
listed as L09 in [layout sources](layout-sources.md). This is a bounded
compatibility check, not a full normative validator or a claim about v4.

## A: progression across bands

![Original process-support band layout](../assets/process-data-component-bands.svg)

Read x as **process progression** and y as **presentation category**. These
three rows all use application-domain concepts; they are not three language
layers. Follow the top row first, then inspect data and performers.

| Band | First stage | Second stage | Third stage |
|---|---|---|---|
| Application processes | Register order | Assess order | Prepare payment |
| Data objects | Order record | Risk decision | Payment request |
| Application components | Order gateway | Risk engine | Payment adapter |

Placement recipe:

1. Set the three process nodes at x = 160, 500, 840; y = 120.
2. Place data at the corresponding x values and y = 300; place performers at
   y = 480. Start with 180 × 64 node bounds for these short English labels.
3. Use the two Triggering relationships to establish horizontal progression.
4. Route each Assignment around the intervening data node in a side corridor.
   Do not run it through the data box or reinterpret it as a data relationship.
5. Route the shared-data reads separately from writes and assignments. The
   Order record is written by registration and read by assessment; the Risk
   decision is written by assessment and read by payment preparation.
6. Keep the two custom Triggering captions on clear segments. Use the legend
   and native notation for relationship kinds rather than repeating kind names.

The numbers are reproducible example geometry, not recommended universal sizes.
Measure the target renderer's actual fonts and add space for translated labels.

**Tradeoff:** Putting data in the middle gives it visual prominence but makes
Assignment routes longer. If performers are the main question, place them next
to the process band and move data to the outer band. Reuse the same semantic
model; explain the changed presentation priority.

## B: categories across columns

![Original process-data-component column layout](../assets/process-data-component-columns.svg)

Read x as **process / data / component categories**. Read process order down the
left column, not across the page. Component Assignment points back toward the
process column; it does not become a process-to-component dependency.

| Row | Process column | Data column | Component column |
|---|---|---|---|
| Registration | Register order | Order record | Order gateway |
| Assessment | Assess order | Risk decision | Risk engine |
| Payment preparation | Prepare payment | Payment request | Payment adapter |

Use x = 160, 500, 840 for the category columns and y = 120, 300, 480 for rows.
Keep the same 180 × 64 bounds initially. Route the process sequence down an
outer-left corridor; route assignments back around the top of each row. Use
separate Access routes for information created in the row and read from an
earlier row. Keep relationship endpoints and access modes exactly as in the
ledger.

This form answers a coverage or support question well. It requires longer
assignments and makes chronology less prominent. If the reader needs detailed
sequence, use A or a linked behavioral view. Neither form asserts runtime
request/response flow; add that evidence in a separate view if needed.

## Extend the example without changing its meaning

| New fact or problem | Design and layout response |
|---|---|
| Assessment requests missing order information | Add an evidenced Triggering/Flow statement with its actual meaning; route the return outside the main progression. Do not reverse it to preserve an acyclic drawing. |
| One component performs several steps | Reuse its model ID. Use one shared occurrence where readable, or separate views/additional occurrences only if the tool supports them. |
| Many steps read the Order record | Keep one shared data identity. Try a clear common position; use a read/write matrix or focused information view when routes become ambiguous. |
| A name is too long | Resize/wrap and reroute locally. Preserve the semantic name and meaningful custom edge text; do not shrink everything to fit. |
| User requests no model changes | Reposition, resize and reroute only. Propose any newly discovered dependency separately. |
| The tool cannot draw the exact middle-data band | Use supported occurrence geometry plus routing, or provide a placement specification and state the limitation. Do not invent a layout option. |

## Business and v4 variants

For a **business-process** question, first change the semantic brief. Do not
perform a blind text replacement of `ApplicationProcess` with `BusinessProcess`.
Consider a business process using a Business Object, an Application Service
serving that process, application behavior realizing the service, a component
performing the application behavior, and a Data Object realizing the business
meaning. Add only the distinctions needed for the question; validate every
chosen tuple using the selected edition. See [semantic patterns](patterns.md).

For **ArchiMate 4**, establish the model's actual profile, common behavior types,
domain conventions, and endpoint rules through the core version guidance. The
two geometric recipes remain useful, but the 3.2 fixture is not a v4 model.
Keep a conceptual allocation/relationship table when exact v4 serialization or
admissibility is unverified; do not silently fall back to old element types.

## Editable fixture and checks

When the optional tooling skill is available:
Load skill `dot-local:archimate-tooling`, then read `assets/process-data-component-3.2.xml` from its returned base.
Without that skill, use the element/relationship ledger and placement tables
above to reconstruct the example in a compatible tool; do not claim a file was
imported.

The XML has `v-bands` and `v-columns`, each with nine separate node occurrences
and ten connection occurrences referencing the same semantic objects. The
fixture includes bendpoints but leaves attachment/label rendering to the
receiving tool. The SVG studies show intended routes, not screenshots of an
executed Archi import.
The studies demonstrate composition and endpoint preservation, not a pass on
all layout criteria. In particular, the unlabeled Access edges do not demonstrate
the action-label criterion; do not fill the fixture with invented model names.

Before reusing it, run the tooling skill's structural preflight; if required,
validate against a pinned exchange XSD and a version-matched relation table.
Compare the IDs/types/endpoints/access modes between views, render in the target
tool, and inspect the actual routes. Report import, round-trip, XSD, semantic,
and visual checks separately.
