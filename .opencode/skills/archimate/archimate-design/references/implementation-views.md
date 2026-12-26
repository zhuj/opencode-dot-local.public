# Layouts for implemented behavior

Choose one question. These names describe drawing patterns, not language
viewpoints, profile IDs or layout algorithms. Use the declared edition and
verified relationships. Preserve semantic identities, access modes and endpoint
directions independently of where the boxes appear.

## Event, service and data access

Use `event-service-data-access` when the reader needs to see what changes,
what records it and who can retrieve it. Columns denote roles, **not time**.
Use one row per outcome or information concern, and bands for genuinely distinct
boundaries (for example, canonical records and a separate file adapter).

| Resulting event | Mutating service | Data object | Reading service |
| --- | --- | --- | --- |
| Checkpoint recorded | Update progress | Checkpoint history | Resume work |
| Work planned | Plan work | Work item | Review work |

This is a placement sketch, not a claim that every row has four objects or
that all neighboring cells are connected. Leave unsupported cells empty.

- For a resulting event, the supported Triggering runs **from the behavior to
  the event**, visually leftward in this arrangement. For an incoming event,
  model the actual direction or use a process spine instead.
- Both Access relationships start at the accessor and target the information.
  Show the actual read, write or combined mode. A read arrowhead may point
  toward the reader. Do not reverse the stored relationship to match it.
- If the reader accesses a containing record rather than a separate history,
  connect it to that record. Require evidence for any whole-to-part composition.
- Share the data object's identity across concerns. Prefer one central occurrence;
  if many accessors obscure each other, use a focused view or access matrix.
- Leave room for labels and cross-row edges. Route after sizing and placement.
  Check that a reader can trace a write to its outcome and the data to its reader
  without treating the row as a message pipeline.

## Other questions

| Pattern | Placement and decision rule | Avoid |
| --- | --- | --- |
| `component-service-data` | Group by provider. Place component, performing behavior where needed, offered service and accessed information in adjacent columns. | Direct component-to-service or service-to-data edges inferred solely from alignment. |
| `command-query-separation` | Put writers and readers on opposite sides of shared information. Keep genuinely different write and read representations distinct. | Inferring separate databases, asynchronous replication or CQRS from operation names. |
| `service-realization` | Use the [service realization slice](layout-patterns.md#4-service-realization-slice) for consumer, contract, realizing behavior and performer. | Treating a caller as the provider or reversing Serving. |
| `storage-ownership` | Separate authoritative objects, projections and disposable caches into bands. Show the observed writer, reader and refresh behavior; disclose potential lag. | Treating a view occurrence, mirror or storage location as a new authoritative object. |

For complex cases use the [layout workflow](layout-workflow.md). Keep existing
pins and protected routes. Resolve ambiguity by splitting the view rather than
adding unsupported semantic edges.
