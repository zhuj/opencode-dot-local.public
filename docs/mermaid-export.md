# Mermaid export

The editor exports a reviewed snapshot of canonical objects and relationships through **Export Mermaid…**. The common dialog supports graph and specialized views, a selection, a complete model, a query result, and semantic estimation/planning scopes. Export does not change sources, create tasks, assign dates, convert estimates to time, or upload content to an external renderer.

## Use the editor

Choose the scope and representation, then **Preview export**. **Current visible view** uses logical membership after filtering; scrolling or viewport virtualization does not remove off-screen members. **Saved complete view** reads its saved membership independently of temporary UI filtering. **Selection** includes selected identities and the displayed relationships between selected endpoints. A selected relationship includes labeled boundary endpoints.

Choose **Confirmed source snapshot** for a reproducible source export. **Current working content + sync state** includes the browser's working model and records its pending state separately from its confirmed checksum/revision. A checksum is never presented as a checksum of uncommitted content.

**Expand owned fields / members explicitly** adds canonical class properties, operation parameters, data-type fields, ER key members, or sequence occurrences through their ownership relationships. Referenced shared types remain their existing identities. It does not create members or convert their owners.

The review panel offers rendered previews, exact source, and diagnostics. Inspect the selected runtime, scope, source revision, missing information, and approximations before sharing. Download a selected `.mmd`, Markdown, JSON companion, or the complete JSON bundle, which contains each named file and the manifest. Copying one Mermaid diagram does not include its companion files.

## Supported targets and limits

The installed runtime is exactly **Mermaid 12.4.1**. Representative fixtures for all nine emitters are parsed and rendered in the browser smoke test. Use-case and swimlane syntax remain beta; a successful local preview does not certify another Markdown host's version or installed modules.

| Target | Supported projection | Important boundary |
| --- | --- | --- |
| Flowchart | Arbitrary loaded canonical nodes and directed typed relationships, properties, reference cards, and compatible bounded previews | Domain glyphs, validation, exact geometry, ports, and interaction are not reproduced as equivalent semantics. |
| Sequence | Canonical lifeline roles, message edges with canonical send/receive event references, authored ordering, and supported alternative/parallel/loop fragments | Unsupported or inconsistent interaction structure falls back to a graph. Independent source events may need an explicitly diagnosed textual linearization. Execution activation spans remain companion data. |
| Class | Classifiers, shared type definitions, property/operation/parameter rows, and supported inheritance/association links | Full constraints and defaults remain in the companion. Grammar-safe member names map back to their original source IDs and labels. |
| ER | Entities, attributes, supported key markers and cardinalities | Composite-key structure, foreign-key refinements, arbitrary bounds, and provider constraints remain explicitly documented companion facts. No DDL is produced. |
| Gantt | Existing planning dates and milestones | Inclusive source finish dates are converted to target end dates. Unscheduled/context nodes get a separate diagram; no dates are invented. The exporter does not re-solve FS/SS/FF/SF, lag, gates, or resource constraints. |
| Mindmap | A tree or forest with supported hierarchy links; estimation labels use the owner's calculator | Cross-links, multiple parents, and cycles use a graph fallback. Unknown totals remain unknown; a known subtotal is labeled separately. |
| Kanban | A declared status/team/lane grouping | Columns do not become lifecycle transitions. Non-membership relationships remain in the companion. |
| Use case | Native `usecase-beta` actors, use cases, boundaries, and supported participation/include/extend/generalization links | Additional conditions and source facts remain in the companion. |
| Swimlane | Native `swimlane-beta` responsibility lanes and typed flows, including effective BPMN pool scope | This is not full BPMN exchange. Multiple memberships use explicit appearance aliases or a diagnosed primary-lane projection. |

**Portable flowchart subset** is the API default. The editor initially offers the pinned local runtime. A target that lacks the requested native syntax receives a complete typed flowchart and a capability diagnostic. Unsupported semantics are reported instead of being silently retyped.

## References, identity, and completeness

View references default to cards with their addressed model/view. **One-level compatible graph previews** expands bounded compatible graph content using appearance aliases. **Separate referenced diagram sections** permits different grammars in separate files/Markdown sections. Cycles, depth, unavailable targets, and multi-model observations are reported. The compiler does not copy sources into another model.

Confirmed exports resolve addressed cross-model sources through the server. The working-copy dialog currently captures its open model; external references remain explicit cards with an unavailable-preview diagnostic. Compiler hosts can supply additional frozen model observations when they have them.

The manifest records canonical-to-Mermaid symbol mappings, appearance aliases, source revisions, scope/query/filter settings, diagnostics, four fidelity dimensions, and separate structural/parser/render verification. Labels do not establish identity. Relationship-pointer nodes resolve to the one backing edge; they do not create a second message or assertion source. Review state and qualifiers remain source facts even when evidence attachments are excluded.

Query JSON values can be exported as derived value/table cards with exact JSON companions. Their synthetic display identities are marked as values, not canonical domain objects. Empty complete results and incomplete observations are distinct.

Default limits are 500 node appearances, 1,000 relationships, 1 MiB of downloadable files including their manifest, eight diagrams, and one reference level. Explicit requests can raise these within the advertised maximums. Exceeding a budget returns a blocked export with an actionable diagnostic; no truncated diagram is labeled complete. A large failed export returns a bounded protocol summary with counts and explicitly omitted inventories/query parameters. If even that manifest does not fit the requested file budget, no file is returned; the structured error summary remains available. Narrow the scope or split it into saved views when needed.

## HTTP and MCP

Discover capabilities with `GET /api/export/mermaid/capabilities` or `diagram_get_mermaid_capabilities`. The read-only HTTP export is:

```http
POST /api/models/my-model/export/mermaid
Content-Type: application/json
X-Diagram-Client: 1
```

```json
{
  "source": { "kind": "view", "viewId": "architecture" },
  "representation": "auto",
  "targetProfileId": "local-12.4.1",
  "references": "document-sections",
  "includeSourceData": true,
  "package": "bundle"
}
```

The MCP equivalent is `diagram_export_mermaid` with `{ "modelId": "my-model", "request": { ... } }`. Both return `artifacts`, `manifest`, `diagnostics`, `completeness`, and `verification`. They read confirmed snapshots; working exports run in the browser with explicit sync metadata.

Server scopes include `model`, `view`, `visible-view`, `selection`, `object`, `relationship`, `native-family`, `query`, `query-result`, `estimation`, and `planning`. A `query` accepts the existing jq `expression`, `resultKind`, and `parameters`; its observed checksum must still match the source snapshot used for export. Use `source.kind: "query-result"` only for an already frozen result, supplying its observation checksum when known.

`fidelity: "require-supported-semantics"` rejects diagnosed semantic/structural approximations. The ordinary `annotated-projection` mode retains the source companion and explains the projection. Server verification is structural; parser/render verification requires the pinned browser runtime and is recorded separately.

## Implementation and verification

The browser, HTTP, and MCP call the same pure compiler in [export/compiler.ts](../src/diagrams/export/compiler.ts). Typed intermediate models separate scope resolution, source adapters, safe symbol/label generation, and syntax emission. The browser preview uses the local pinned dependency, strict Mermaid security, SVG sanitization, and a sandboxed frame. There is no floating CDN or implicit external editor transmission.

Run the focused compiler, HTTP, and MCP tests. The separate manual browser
smoke needs an installed Chromium executable; it builds its own fixture,
not the full editor, and is not part of the
[GLSP editor smoke workflow](../.github/workflows/editor-smoke.yml):

```sh
bun test src/diagrams/__tests__/mermaid-export.test.ts src/diagrams/__tests__/mermaid-http.test.ts src/diagrams/__tests__/mermaid-mcp.test.ts
CHROMIUM_PATH=/path/to/chromium bun run smoke:mermaid
```

The smoke writes a runtime report and dialog screenshot under `.tmp/mermaid-export`. Parsing/rendering validates the supported export syntax; it does not claim complete UML, BPMN, database, or runtime-behavior conformance.
