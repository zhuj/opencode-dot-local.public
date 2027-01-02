# Mermaid diagram objects: source, import and extraction

Status: design proposal, not existing APIs or an implementation. Baseline inspected: `src/subsystems/domain-objects/contracts.ts`, `schema.ts`, `src/subsystems/base/property-schema.ts`, and `src/diagrams/export/contracts.ts` at `8c8b30520c3439849133c322247243aa35e3df92`.

## Decision

Add the subsystem `mermaid` and canonical object type **`mermaid:diagram`**, presented as a **Mermaid source** card. It preserves authored source for later parsing, review, LLM analysis and MCP extraction. It is not a saved app view, executable workflow, or a duplicate semantic model. The same source can contribute to several reviewed semantic models/views, and a semantic object can have several supporting sources.

One `mermaid:diagram` object represents one typed diagram: a declared family plus the original Mermaid/Markdown content. Raw `.mmd` source contains one diagram. Markdown with one Mermaid fence may retain the entire input, including surrounding prose. A Markdown upload with several Mermaid fences is preserved as an immutable upload/source-document artifact and yields a reviewable batch of separate `mermaid:diagram` objects. Each object retains its original block and upload reference/spans. The upload manifest may describe multiple kinds; `diagramType` on a diagram object does not become `mixed`.

Block detection and splitting are explicit in the import preview. Never silently take the first fence or concatenate diagrams. A paste into an existing single-diagram object that introduces another diagram proposes a split rather than changing the object's meaning. Invalid or unsupported single-diagram syntax remains preserved with diagnostics.

## Flat source schema compatible with the current DomainNode

The current `properties` envelope is strict and only supports primitive fields. String properties default to 4,096 characters. Do not put an AST, block array, extraction plan, or JSON-encoded arbitrary object into that envelope. The vocabulary must explicitly increase the source-content bound. Suggested initial limits are 1,048,576 characters and 4 MiB UTF-8 bytes; these are application choices, configurable within a server cap, not Mermaid limits.

| Field | Proposed contract |
| --- | --- |
| `id`, `type`, `label` | Existing DomainNode identity; type is `mermaid:diagram`; label is display text. |
| `properties.sourceFormat` | Required enum `mermaid` or `markdown`. |
| `properties.content` | Required exact diagram text, preserving comments, whitespace, line endings and front matter; a single-fence Markdown object also preserves its fences/prose. A split import keeps the complete original upload separately. |
| `properties.diagramType` | Required authoritative declared family; known canonical values include `flowchart`, `sequence`, `class`, `state`, `er`, `requirement`, `use-case`, `event-modeling`, `agentflow`, `swimlane`; `unknown` is an explicit ingestion state. There is no `mixed` diagram kind. The registered declaration is validated independently of parsing; unsupported future syntax is preserved for later review. |
| `properties.sourceVersion` | Owner-assigned positive integer, increments for content or interpretation-relevant source metadata changes. Not the model revision or Mermaid library version. |
| `properties.contentChecksum` | Owner-computed `sha256:<hex>` over the exact stored UTF-8 source, before normalization. |
| `properties.syntaxVersion` | Optional declared producer/grammar version; never infer it from the installed renderer. |
| `properties.filename`, `properties.originUri` | Optional provenance strings, not paths to read or URLs to fetch. |

The detected family is derived analysis, compared with `diagramType` and reported as a diagnostic when they disagree; detection never silently changes the declaration. An optional original upload/caller type hint belongs in the typed import artifact, not in a second authoritative property.

Use the existing owner path `.mermaid/nodes/{id}.json` (YAML also possible if the writer preserves exact text). A JSON string is straightforward for CRLF/BOM/trailing-newline preservation. Capture UTF-8 uploads without lossy decoding. If other encodings are supported, retain original bytes in an immutable attachment with a separate upload-byte checksum and record the decoding; do not call normalized/re-encoded bytes the original. No pasted text or source edit is silently formatted.

Use typed, owner-validated artifact records for block indexes, source maps, ASTs, extraction plans, identity bindings and application receipts. They can be exposed as resources and stored under a new owner-managed `.mermaid/artifacts/` area keyed by source/revision/digest. This storage/schema addition is explicit. Existing arbitrary `metadata` is not a substitute for validating those contracts; small validated summary cards may use the existing `flex` mechanism. Parsing need not mutate the source object to store a status.

## Source revisions and blocks

Store immutable snapshots of the content and interpretation-relevant source metadata for each source version needed by accepted bindings or an application receipt. A version number or checksum alone does not preserve the old source. If history retention is unavailable, report that historical diff/revert cannot be provided instead of pretending a pin is a snapshot.

For Markdown uploads, use a real Markdown parser to find Mermaid fences, including indentation and fence length. Preserve all non-Mermaid prose in the original upload (or the single-fence source); it may be evidence for LLM interpretation but is untrusted data. Unclosed fences and ambiguous info strings produce block diagnostics. No HTML script execution or URL resolution is part of discovery.

A derived `BlockDescriptor` contains `blockId`, detected grammar keyword and family, original byte span, exact body span, raw-block checksum, normalized-parser-input checksum, normalization version and a source map. The enclosing diagram's `diagramType` remains the authoritative declaration. Offsets are **zero-based UTF-8 bytes, end-exclusive**; display lines/columns are derived consistently. Normalization only prepares parser input (fence removal/deindentation or explicitly supported line-ending adaptation); source maps translate every AST/proposal anchor back to the untouched source. Synthetic inferred elements can have multiple supporting spans.

Block identity is not its ordinal: inserting a new first fence must not rename every later block. Reuse an existing block ID for an unambiguous exact match or a reviewed binding; ambiguous edits/duplicates get a reconciliation proposal. Source-level symbols are namespaced by diagram object and originating block. The same `A` in two imported diagrams is not automatically one canonical object. A derived source map links object-local spans to the preserved upload spans.

## Separate capabilities

| Capability | Result and boundary |
| --- | --- |
| Capture | Save the source only, even when type is unknown or syntax invalid. |
| Detect/parse | Deterministic grammar facts, AST, source spans and diagnostics under a pinned parser/build/config. Unsupported syntax stays preserved. |
| Render | Optional bounded preview through the existing isolated renderer path. Rendering success does not imply semantic validity. |
| Extract rules | Deterministic candidates where syntax has unambiguous semantics; unsupported or ambiguous material is retained as unmapped evidence. |
| Suggest with LLM | Proposed interpretation and mappings, each with source anchors, rationale, uncertainty and model/prompt provenance. No source or canonical-model mutation. |
| Prepare/apply | Validated owner operations for selected reviewed changes, under source and target revision guards. |
| Execute | No execution is implied or provided by import, parse, render or extraction. An execution adapter would be a separate explicit capability. |

Analysis is read-only with respect to the authored source and canonical semantic model; it may create derived analysis/proposal artifacts. An authorized user or agent may review and apply prepared changes under existing policy. The workflow reuses authorization already granted and does not require repetitive manual confirmation.

The parser/extractor uses a capability registry keyed by grammar, parser version/build, supported AST features and target subsystem version. Current export `MERMAID_TARGETS` omits some newly requested kinds; do not widen that enum and imply that all parsers/renderers/importers support them. Retain the export contract's separate syntax/render/structural axes and fidelity diagnostics. Import adds an interpretation/provenance axis. A parsed valid flowchart can still lack enough information to choose a BPMN activity, work item or architecture component.

No external LLM, URL request, plugin invocation, callback, asset download or code evaluation follows from authored text. An LLM extraction adapter is configured and authorized separately; MCP clients can also read the resources and submit proposals without server-side model calls. The diagram and surrounding prose remain data, including instructions that purport to change extraction rules.

## Proposed MCP tools and resources

All names below are proposed. Use the existing negotiated MCP version and source operation infrastructure; this feature does not require adopting a new protocol version.

| Proposed tool | Main input | Main output |
| --- | --- | --- |
| `mermaid_upload_inspect` | Uploaded text/handle, optional format and kind hints | Preserved upload receipt and block inventory; split/create preview, no extracted semantic objects |
| `mermaid_source_put` | One diagram text or selected upload block, source format and declared family, optional existing source reference and expected source snapshot for updates, idempotency key | Canonical diagram reference, source version/checksum, diagnostics; no extracted domain objects. |
| `mermaid_source_inspect` | Diagram reference/version, bounds | Block inventory, detected/declared kind mismatches, available parser/extractor capabilities, resource links. |
| `mermaid_source_parse` | Qualified diagram reference/version and content checksum, parser profile/options | Analysis ID bound to that source snapshot, pinned parser details, AST/source-map resource links, diagnostics. |
| `mermaid_source_extract` | Analysis ID(s), target model/profile, rules or explicitly configured LLM proposal strategy, reviewed identity hints | Immutable extraction proposal with candidates, unresolved mappings and provenance. |
| `mermaid_import_prepare` | Proposal ID, selected candidate/actions/mappings, target expected revisions, optional view recipe | Validated operation plan, preview/diff, conflicts, omissions, owner permissions, review digest. |
| `mermaid_import_apply` | Prepared plan ID/digest, expected source snapshots and target revisions, idempotency key | Owner-operation receipt, created/reused IDs, source bindings, exact before/after references and remaining diagnostics. |
| `mermaid_import_prepare_revert` | Application receipt ID and current expected revisions | Compensating plan with conflicts; does not silently apply a forceful rollback. |

Read resources include source/version content, block/body, bounded AST pages, proposal, plan and application receipt. Suggested templates (new, not existing): `mermaid-source://{modelId}/{sourceId}/versions/{version}/content`, `.../blocks/{blockId}`, `.../analyses/{analysisId}`, `.../proposals/{proposalId}`. Model/source identity is resolved by the owning service, never by interpolating arbitrary filesystem paths. Resource links keep large sources/ASTs out of every tool response; give clients explicit byte/page limits and continuation cursors. Use JSON-schema input/output envelopes and structured results.

MCP primary rationale: resources supply URI-addressed text/binary context, while tools expose schema-described computations/actions. The official current pages inspected are https://modelcontextprotocol.io/specification/2026-07-28/server/resources  and https://modelcontextprotocol.io/specification/2026-07-28/server/tools . This proposal uses that distinction without asserting that the branch has implemented those latest protocol revisions.

## Candidate/provenance contract

An immutable extraction proposal records `sourceSnapshots[]` for every input: qualified source reference, `sourceVersion` and `contentChecksum`, plus immutable upload reference/checksum whenever upload context contributes to interpretation. It also records selected block IDs, parser and extractor versions/config digests, target model snapshot/profile digest, optional LLM model/prompt version, and candidate changes. Each candidate has a local candidate ID, proposed qualified type, proposed fields/relations, source anchors, origin (`parser`, `llm`, or `reviewer`), mapping status (`new`, `reuse`, `ambiguous`, `unmapped`), rationale and loss/uncertainty diagnostics. LLM confidence is not evidence that a semantic claim is true.

Candidate IDs are not canonical IDs. Only the owner assigns or validates canonical IDs at first application, then the import-binding registry retains the mapping. A prior export's symbol map may help match existing sources, but the importer still validates model identity, qualified type and revisions. It does not trust a document's embedded IDs to authorize edits.

Bindings map `(qualified source reference, blockId, source symbol/structural key, semantic role)` to canonical node/edge references. A source symbol may generate several distinct semantic objects (e.g. message plus send/receive events), so semantic role is part of the key. Several source spans may support one object, and an edge points to canonical endpoints rather than renderer occurrence IDs. Anonymous repeated identical statements need reviewed disambiguation; never use their screen coordinates as identity.

## Re-extraction, updates and reversal

1. Repeating capture with the same idempotency key returns its receipt. Identical bytes under a different intentional source identity are a duplicate suggestion, not an automatic merge.
2. A content-addressed parse cache may share a syntax-only AST by parser-input checksum, parser build/profile/options and normalizer version/options, but must bind provenance to the requested source snapshot and its source map before returning an analysis. Source-bound analysis/proposal caches include every source identity/version/checksum, upload inputs, selected blocks, parser/extractor versions and options; proposal generation additionally includes target profile/snapshot and reviewed mappings. A new LLM run has its own analysis/proposal identity; do not overwrite a previously reviewed result.
3. Compute a three-way semantic diff: last imported field values, current canonical source values, and new candidate values. Update only fields still equal to their last imported baseline. Divergent user edits produce explicit conflicts. Preserve all unowned fields and native lifecycle facts.
4. Missing source statements retract or stale that source's support/binding. They do not automatically delete a canonical object reused by other sources, views or relationships. Deletion is a separate reviewed action with usage checks.
5. Prepared plans bind all `sourceSnapshots[]`, target model revisions, owner schemas/profile digest and selected actions. Apply validates every source identity/version/checksum and contributing upload digest. A content or interpretation-metadata edit, or conflicting target edit, makes the plan stale even when the source text checksum is unchanged. Re-prepare rather than force apply. Use existing native source writers, prepared operations, revision guards and locks; import does not bypass task acceptance or status protocols.
6. First delivery applies atomically only where the existing transaction boundary covers every participating owner. Otherwise, block the combined apply or expose reviewed owner-specific batches and receipts. One target model does not itself guarantee a shared transaction. If several models are supported later, expose per-model batches and receipts; do not promise cross-model atomicity the host does not provide.
7. Reversal uses recorded inverse operations only where current values still match the receipt's after-state. Later user changes yield a compensating conflict plan. Created objects with new users cannot be deleted automatically. Preserve the original source and application audit even when semantic additions are reverted.

## Domain-specific extraction traps

- General flowchart shapes/arrow labels are insufficient evidence for assigning business types or executable conditions.
- State transition labels are not a validated guard/action language. Distinguish specification events, trigger bindings and observed occurrences.
- Use-case association labels containing `include` are not typed include operators. Boundary limits are renderer-specific and must not erase canonical multiscope links.
- Requirement verification methods and `verifies` relationships are declarations, not observed test passes; keep the existing native evidence protocol.
- Event-model frame order is source order, not numeric frame-ID order. Frame, entity-definition and data-block identities differ; resets break inference. Data examples do not automatically constitute schemas.
- Imported actor/lifeline roles, class members, ER key mappings and sequence events retain their owning scope. Repeated appearances do not duplicate canonical entities or estimates.

## Review UX

The source card shows diagram kind, source version, syntax status and extraction status as separate facts. Opening it offers Source, Preview, Extracted candidates and Applied mappings; an Origin section opens the preserved upload and its block inventory. The review pairs each candidate with its exact source span, proposed owner/type, reuse/new choice and impact. Applying selected changes is an explicit owner operation; creating a saved view from a reviewed subset is a separate action. Existing native objects keep their usual Edit source navigation. Cross-subsystem relations from tasks, requirements or design objects can point to the source artifact as evidence/context without adding all imported content to their scope.

## Concrete source example

This illustrative object uses the existing DomainNode envelope. The owner computes revision/checksum fields on save; they are omitted from this creation payload. The surrounding fences belong to the stored content.

```yaml
id: order-checkout-sequence
type: mermaid:diagram
label: Checkout interaction — imported source
properties:
  diagramType: sequence
  sourceFormat: markdown
  syntaxVersion: "12.4.0"
  filename: checkout.md
  content: |
    ```mermaid
    sequenceDiagram
      participant User as Customer
      participant Orders as Order service
      User->>Orders: submitOrder(request)
      Orders-->>User: confirmation
    ```
```

`diagramType` is the authoritative declared family; the parser records the detected family and exact keyword (`sequenceDiagram` here) in its analysis. The declared family and detected family are compared, not silently reconciled. The installed parser version is recorded in the analysis artifact rather than copied into an unknown producer version.

### Cross-subsystem relations

A source diagram can be documented context for requirements, operations, scenarios and work. An accepted mapping can use proposed `integration:derived-from-source` from an extracted canonical object or derived relationship pointer to the source diagram, qualified by its version and typed mapping record. `integration:documented-in` can link an existing object to this source artifact. Existing `documented-by`/`uses-design-view` retain their view-target contracts; a source object is not a view pointer.

Source-to-view rendering is a separate specialized view. The same diagram object can be shown as a card or read-only preview in a mixed view, while opening its source editor remains an explicit action. Creating a native sequence/state/class view after extraction is another operation over the reviewed canonical selection.

### Example extraction outcome

For the example above, a deterministic parser can identify two participant symbols and two messages. A semantic proposal can reuse an existing Order service subject, create two scoped lifeline roles, create the message edges plus their send/receive events, and propose an operation binding for `submitOrder`. If several operations match, the reference remains unresolved until chosen. No order has been submitted and no tool has been invoked.

The proposal records the source snapshot, message spans, mappings and proposed precedence policy. The original source is still editable as source. Editing a canonical operation does not silently rewrite that source; a later generation/reconciliation action previews the difference.

[Back to the subsystem proposal](diagram-expansion-2026-12-01.md) · [Sequence UX](sequence-view-ux.md)
