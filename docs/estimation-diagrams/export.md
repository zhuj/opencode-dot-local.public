# Estimation interchange: JSON and YAML

Both formats serialize the same `dot-local.estimation` version 1 document. The
unit is always **SP**. Exporting reads one model snapshot and makes no graph,
layout, or storage changes. A selected subtree controls the report scope;
folding, zoom, search, and view membership do not trim estimation work.

The machine-readable contract is
[estimation-export.schema.json](estimation-export.schema.json). The graph
validator additionally checks ordered triples and hierarchy constraints that
JSON Schema cannot express by comparing arbitrary fields or traversing a graph.

## Obtain an export

Use **JSON** or **YAML** in the estimation editor, or the
`diagram_estimation_export` MCP tool. HTTP clients can read:

```text
GET /api/models/{modelId}/estimation/export?format=json
GET /api/models/{modelId}/estimation/export?format=yaml&rootId={nodeId}
```

`format` defaults to `json`. `rootId` can select a root or a smaller estimation
subtree. Omit it to export all estimation components in the model. Unknown roots,
unknown options, duplicate query parameters, and unsupported formats are errors.
The response is a download with its media type and a filename, plus
`X-Estimation-Revision` and `X-Estimation-Checksum` headers identifying the source.

For a structured read without a download:

```text
GET /api/models/{modelId}/estimation?rootId={nodeId}
```

This returns the source revision/checksum, semantic tree, and calculations. The
existing HTTP host/origin protections also apply to estimation endpoints.

## Document fields

| Field | Purpose |
| --- | --- |
| `schema`, `schemaVersion` | Interchange identity and version; check both before conversion. |
| `unit` | Fixed `SP`; never infer days or hours from the numbers. |
| `model` | Source model ID, name, revision, and checksum. |
| `scope` | Selected root IDs and the explicitly requested subtree ID, if any. |
| `policy` | Hierarchy relation, contribution rule, weighted formula, unknown-value policy, and absence of time conversion. |
| `nodes` | Canonical authored entities with stable IDs, types, labels, properties, and any retained graph attributes. |
| `edges` | Authored hierarchy and cross-links touching the report scope. |
| `externalNodes` | Referenced endpoints outside the selected report scope; they are context, not extra contributions. |
| `boundaryEdgeIds` | IDs of incoming parent relationships crossing the selected subtree boundary. The full relationships are retained in `edges`. |
| `hierarchy` | Ordered parent/child structure, paths, depths, and branch-side preferences. |
| `calculation` | Per-node rollups, scope summary, missing-work information, and diagnostics. |
| `rows` | Deterministic preorder rows suitable for tabular conversion. |
| `valid`, `diagnostics` | Whether numerical and structural evaluation succeeded, with specific findings. |

Canonical objects and derived projections are separate. A node's authored
`properties.optimistic`, `properties.mostLikely`, and `properties.pessimistic`
are inputs only when its notation kind is `estimate`. Group values belong under
`calculation.rollups`, never back in group input properties.

For a subtree export, the first node can retain a parent outside the exported
scope. Its parent edge is retained in `edges` and identified by the top-level
`boundaryEdgeIds` array; the parent record is included in `externalNodes`.
Preserve that original placement when reconciling an export back to its model.
Neither boundary parents nor externally linked nodes contribute to subtree totals.

## Rows and spreadsheet mapping

Every row identifies its source object (`id`, `type`, `kind`, `label`) and
placement (`parentId`, `parentRelationshipId`, `depth`, `order`, `pathIds`,
`pathLabels`, `path`). IDs distinguish repeated labels. `pathIds` and
`pathLabels` are arrays: the display `path` is convenient for readers but should
not be reparsed as an identity path because labels can themselves contain `/`.

Role/category context accompanies rows so converters need not infer it from
parenthesis syntax. Three-point inputs and their weighted value are numbers or
`null`. A row's `rollup` contains its derived subtree values and completeness.

| Suggested workbook sheet | Source data | Suggested columns |
| --- | --- | --- |
| Work breakdown | `rows` | ID, parent ID, depth, kind, title, role, category, contribution flag, optimistic SP, most likely SP, pessimistic SP, weighted SP, status. |
| Summary | `calculation.summary` and selected rollups | Scope ID, complete/partial status, entered estimate count, missing counts, known subtotal, complete total. |
| Relationships | `edges` | Edge ID/type, source ID, target ID, caption, order, external endpoint indicator. |
| Notes | Rows whose kind is `note`, with the matching canonical node | Note ID, parent ID, title, note kind, description. |

### Avoid counting rollups twice

`isContribution` identifies estimate rows. Sum the entered numeric columns only
for these rows. Parent rows carry derived rollups for display and grouping, so
adding their rollups to leaf inputs would count the same work repeatedly.

```python
import json

with open("release.estimation.json", encoding="utf-8") as source:
    diagram = json.load(source)

assert diagram["schema"] == "dot-local.estimation"
assert diagram["schemaVersion"] == 1
assert diagram["unit"] == "SP"

contributions = [row for row in diagram["rows"] if row["isContribution"]]
entered = [row for row in contributions if row["optimistic"] is not None]
summary = diagram["calculation"]["summary"]

# Numbers remain numbers. Missing values remain blank/unknown cells.
work_rows = [
    (row["id"], row["label"], row["role"], row["optimistic"],
     row["mostLikely"], row["pessimistic"], row["weighted"], row["status"])
    for row in contributions
]
```

Write IDs, labels, and descriptions as literal spreadsheet strings, including
labels beginning with `=`. Write the estimate fields as numeric cells and nulls
as blank cells. Preserve missing-value status in a separate column rather than
converting blanks into zero-valued estimates.

## Completeness and arithmetic

For each valid estimate, `0 <= O <= M <= P`; decimals and `0/0/0` are valid.
All three omitted means unestimated. Partly supplied triples, negative values,
unordered triples, and nonfinite values fail graph validation.

The weighted value is `(O + 4M + P) / 6`. Implementations may divide before
adding to avoid unnecessary floating-point overflow, so compare computed values
with a floating-point tolerance. Exports retain the full numeric values; format
cells for display instead of rounding the stored inputs.

`knownSubtotal` sums the valid estimates already entered. `total` is `null`
when the scope is empty, invalid, or has missing work. Explicit blank estimates,
leaf tasks without an estimate, and unallocated work types/roles are reported.
A complete zero-valued estimate remains distinguishable from an unknown value.
If aggregate values cannot be represented as finite numbers, the result reports
an error rather than publishing a misleading numeric total.

`depends-on`, `requires`, `relates`, and other cross-links do not add effort.
External referenced endpoints do not enter the selected scope's total. Root
totals count each owned estimate once, regardless of how many views display it.

The export deliberately supplies neither a confidence percentile nor a
story-point-to-time conversion. `correctionFactor: 1` records that the entered
SP values are unadjusted; the predecessor's legacy report multiplier is not
applied.

## Examples and regeneration

The repository includes equivalent
[JSON](../../examples/estimation/release.estimation.json) and
[YAML](../../examples/estimation/release.estimation.yaml) examples. They show a
four-stage tree, categories, roles, notes, all four edge kinds, and one explicitly
unestimated allocation. Their known subtotal is **11 / 20 / 35 SP**, with
weighted **21 SP**; the complete total is unknown until that allocation is filled.

Regenerate both from the actual domain implementation:

```bash
bun scripts/generate-estimation-examples.ts
```

The script uses its own temporary repository and writes only the two documented
example files. XLSX generation remains an external consumer of this contract.
