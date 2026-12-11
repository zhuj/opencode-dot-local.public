# Diagram and subsystem ownership

`src/subsystems/<name>` owns domain vocabulary, native schemas and relation
descriptors where applicable, storage policy, workflow validation, domain tools,
and domain help. `src/subsystems/base` owns shared application graph semantics;
`src/subsystems/domain-objects` composes the common node/edge source contracts, strict
subsystem validation, and owner routing. `src/lib` remains generic: vault and
locking, table/SQLite and search/RAG primitives, source graph, and MCP types.

`src/diagrams` owns model/view editing, layout, GLSP/HTTP, client rendering and
presentation MCP. A diagram consumes domain definitions; a subsystem does not
import diagram code. The browser uses semantic definitions and transport data,
not the application registry, source filesystem, or database.

## Source and view authority

- Mounted Effect definitions drive source forms, relation ports, and typed
  `studio_source_*` columns. Frozen profiles exist only for historical identities;
  the Studio database is derived and rebuildable.
- A native node in a view references its source record. Editing a native field
  goes through the guarded writer; moving the node updates the view only.
  Source mutation receipts identify the durable native write; any returned
  diagram snapshot is a separate postcommit observation, not a transaction
  spanning independent native writes.
- New managed models share the primary guarded facade by default, but not
  their view files or Studio indexes. Each existing isolated model keeps its
  scope; a new shared model persists its primary identity, not its host path.
- Subsystem node and edge instances have canonical owner directories beside
  `.local/.safe` and `.local/.tasks`. Estimation, ArchiMate, planning, annotations,
  and the other authored vocabularies share stable source identities across
  project model presentations. They use the common YAML/JSON source envelope
  and their subsystem schemas; they are not synthesized as duplicate native
  Markdown records. The source catalog exposes these adapters alongside native
  definitions. See [subsystem objects and relationships](domain-objects.md).
- Views own occurrences, geometry, filters, and layout hints. Removing a view
  does not delete its objects. New estimation branch-side edits write
  `view.nodeHints[occurrenceId].branchSide`; legacy node-side fields remain read
  fallbacks so existing presentations retain their meaning.
- A view is itself a strict source object, identified by owning model and view
  ID. The Source type `view` exposes that presentation record. A canonical
  `universal:view` node references its `modelId` and `viewId` without copying the
  view body; ordinary graph edges can target that node. Cross-model navigation
  and copy preserve the owning model, and guarded source mutations check the
  target before accepting a reference or deleting a referenced view.
- Native SAFe records keep their workflow guards and typed project/task links.
  Model-facing projections may attach `safeModeledType`, `safeModeledEdge`, and
  `safeModeledDirection` hints. For example, stream-to-ART `organizes` has the
  reverse display direction of the native ART-to-stream relation. Hints do not
  change IDs, endpoints, stored fields, or write routing, and a dated observation
  is not converted into a modeled metric.
- Markdown memory/progress file adapters have their own codecs and lifecycles
  under the same domain owner. Their original tool names and paths stay intact.

The [visual editor guide](visual-editor.md) covers storage paths and operational
limitations. The [GLSP MCP reference](glsp-mcp.md) covers native versus presentation
operations and their write tokens.
