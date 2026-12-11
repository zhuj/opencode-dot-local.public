# Model exchange and repository workflow

## Separate three formats

| Representation | Preserve/use it for | Do not infer |
|---|---|---|
| Native repository or `.archimate` file | Tool-specific persisted model, specializations and editing state | That any `.xml` file has the same structure |
| Open Exchange XML | Transfer semantic concepts, relationships, supported properties and diagrams | Lossless vendor-specific round trips or complete normative semantics |
| SVG/PNG/PDF/PlantUML | A view that readers can inspect | That all model concepts and hidden relationships are present |

Archi's guide describes Exchange as a transfer mechanism and offers XSD validation/copying during export. Its bundled schema has `version="3.1"` while retaining namespace `http://www.opengroup.org/xsd/archimate/3.0/`. Language edition, schema revision and namespace must be recorded separately. [T2, T18, T19]

## Intake

1. Work from a read-only source or snapshot. Inventory native files, Exchange files, diagrams, metadata and vendor extensions.
2. Inspect root, namespace, schema references and exporter metadata. Treat `schemaLocation` as a hint; do not fetch or execute arbitrary content from it.
3. Record language edition as stated by the source; use `unknown` if it cannot be established. Record target importer/version and desired losses, if any.
4. Inventory concepts by ID/type, relationships by ID/type/source/target, views and their references. Ask which stakeholder question the conversion is intended to support.
5. Run the bundled preflight only on supported Exchange input. Native Archi XML requires its own reader or an Archi export.

## Build or edit

Maintain separate inventories for semantic elements, semantic relationships, diagram nodes and diagram connections. Node IDs identify occurrences, while `elementRef` identifies their reusable element. A view connection points to view objects; `relationshipRef` connects it to the semantic relationship. A relationship can target another relationship where the selected metamodel permits it; do not hard-code every target as an element. [T18, T19]

Use deterministic stable IDs or generated UUIDs with a stable mapping table. Reuse an existing concept when it has the same identity; matching labels alone are insufficient. When merging inventories, reconcile duplicate identities with an explicit decision rather than regenerating every ID.

Keep each imported claim's origin, extraction time, confidence and status. A source inventory establishes that a component was observed, not every architectural relationship involving it. Encode unverified relationships as proposals and exclude them from definitive impact claims.

## Compare a round trip

Export from source → import into an isolated target copy → export again → compare before accepting the migration. Do not overwrite the original.

| Compare | Why it matters |
|---|---|
| Concept IDs, types and names | Detect duplication or unintended retyping |
| Relation IDs, types, source/target and direction qualifiers | Detect changed semantics hidden by similar pictures |
| Access mode, influence values, documentation and multilingual text | Detect attribute loss |
| Properties and definitions | Detect flattened, renamed or dropped metadata |
| View membership and references | Detect missing/duplicate occurrences |
| Nesting, bendpoints, styles and images | Detect presentation loss; investigate semantic nesting separately |
| Native specializations and vendor extensions | Record what cannot travel in the agreed profile |

Compare normalized semantic records separately from XML byte ordering. Maintain a loss table with affected IDs, before/after, impact and disposition. A clean structural comparison still needs version-specific relationship validation and an architecture review.

## Collaboration

Use the collaboration plugin's documented repository layout; a directory of split XML objects is not necessarily an ordinary single-file model checkout. Separate local save, local commit and remote publication. Ensure concurrent editing has an agreed merge procedure and preserve authored element IDs. Inspect conflicts as changes to model meaning, including relation direction and view references. [T5, T6]

## Version migration

Keep the 3.2 source immutable. Prepare a mapping ledger: source ID/type → target ID/type or specialization, rule source, unresolved semantic changes, lost attributes and review decision. Do not bulk replace labels and call the result migrated. Verify both the v4 language rules and the exact target tool's support before emitting a native v4 deliverable. If only a 3.2 tool is available, deliver a documented compatibility encoding and a separate migration backlog.

## Original example

`assets/order-service-3.2.xml` models one application component assigned to a function, that function realizing an application service, and the service serving a business process. It provides one view over those four elements and three relationships. The file deliberately uses the 3.x Exchange namespace and an explicit documentation label for the intended 3.2 profile. Its ID structure is illustrative, not a mandated naming scheme. The matching PlantUML file is an independent readable view of the same scenario.
