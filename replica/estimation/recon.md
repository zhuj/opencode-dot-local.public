# Estimation subsystem recon map

Prepared 2026-11-28. Scope: adapt the user-supplied Estimation Tools approach into dot-local's existing graph and visual editor. This is subsystem research, not a claim to clone every XMind or workbook feature. The implementation contract is [docs/estimation-diagrams/design.md](../../docs/estimation-diagrams/design.md); provenance is in [references.md](../../docs/estimation-diagrams/references.md).

## 1. Source inventory and confidence

| Source | Evidence | Confidence and boundary |
| --- | --- | --- |
| User's diagram image | Central root; left/right stage branches; tasks; analysis/coding/admin role topics; O/M/P leaves; callouts | Direct visual evidence of composition; does not establish interactions. |
| Attached `reference/wiki/Home.md` | Three-point syntax, role/comment semantics, shared unit and spreadsheet intent | Complete supplied wiki snapshot; live wiki retrieval unavailable. |
| Attached original source and `contracts/node-taxonomy.*` | General-node implementation and parser-specific role/estimate/comment handling | Source-backed behavior at the dossier's pinned revision. |
| Attached XMind content inventory | 89 topics and their original hierarchy/IDs | Observed source-document facts; category/section meanings are partly inferred. |
| Attached calculation audit | Additive effort, legacy correction and uncertainty behavior, parser/report defects | Reimplementation research, distinguished from current code verification. |
| Official XMind product docs | Rapid authoring, outline, collapse, hierarchy moves | Current public docs; platform-specific details not universally assumed. |
| W3C APG/WCAG docs | Tree navigation, focus, keyboard scope and pointer alternatives | Authoritative interaction guidance, not certification of this implementation. |
| dot-local architecture/editor/MCP docs | One canonical graph, model-scoped notation, view membership, guarded edits | Existing integration contract. |

The original repository is a converter. It does not contain a native interactive estimation editor. The editor screen inventory below is an adaptation informed by the screenshot and public documentation, subsequently checked against the new client source. It is not reconstructed from hidden application bundles or private endpoints.

## 2. Original workflow and adapted core loop

Original workflow: author a work decomposition in a mindmap editor; add role, estimate and comment topic syntax; export to a converter-compatible mindmap format; run the Python converter; inspect or edit the resulting XLSX report. The attached package investigates this workflow and proposes a replacement editor.

Adapted loop: create ordinary estimation graph entities; connect an ordered parent hierarchy; enter three SP numbers; inspect known/complete totals; reorganize work without losing identity; use cross-relations for context; change view while preserving the same graph; export JSON/YAML for a chosen spreadsheet converter.

The highest-value implementation slice is one root, one task with two role estimates, a second unestimated task, and a note. It exercises identity, hierarchy, arithmetic, missing work, authoring, generic-view visibility and export. More report variants should not precede this slice.

## 3. Screen and state inventory

| ID | Surface | Entry or route | Purpose | Required states |
| --- | --- | --- | --- | --- |
| S01 | General/All model graph | Existing view selector, `@all` | Inspect all estimation objects as ordinary graph records alongside other concepts | Normal, filtered, selected, hidden occurrence, invalid relation |
| S02 | Estimation diagram | Estimation tree view (notation `estimation`, local view ID `tree`) | Center-out work tree with numeric leaves and notes | Empty, multi-root, complete, partial, invalid, collapsed, selected |
| S03 | Estimation outline | Diagram/Outline toggle | Linear hierarchical navigation over identical IDs | Expanded/collapsed, focus, selected, typeahead match, no match |
| S04 | Typed node editor | F2, Edit action, double-click | Choose type during creation; edit title and applicable estimate/note fields | Clean, dirty, invalid triple, saving, conflict, cancelled |
| S05 | Move/reorder interface | Move action or drag/reorder controls | Change hierarchy/order without changing entity identity | Valid target, invalid descendant target, no eligible target, conflict |
| S06 | Relation picker/list | Link action or selected-node related list | Add/navigate depends-on, requires, relates | Empty, search match, duplicate label, invalid endpoint, selected relation |
| S07 | Scope/summary/diagnostics | Estimation view toolbar and diagnostic list | Choose root/component, see totals and missing/invalid work; arbitrary subtree through MCP/HTTP | Empty scope, known subtotal, complete total, unknown, invalid |
| S08 | Structured export | JSON/YAML actions or domain MCP | Capture committed graph for external XLSX conversion | Ready, incomplete-data notice, download, failure |

S01 reuses an existing surface. S02–S08 describe implemented subsystem surfaces with detailed diagnostics available through get/validate; implementation and verification status are in [features.csv](features.csv). Diagram/Outline does not create a second semantic document.

## 4. User flows

| Flow | Goal and route | Edge case that must remain visible |
| --- | --- | --- |
| F01 | S02 → Add root/section/task → S04 → S07: create first estimate | Blank inputs are unknown, explicit zero is complete. |
| F02 | S02 → add two role/estimate branches → S07 → S01: estimate by role | Same entity IDs in the regular graph; no duplicate rollup contributions. |
| F03 | S02/S03 → Insert/Enter/F2 → S04: rapid keyboard authoring | Tab inside fields remains native; composition/repeat cannot create accidental structural changes. |
| F04 | S02 → S05 → S02: move/reorder work | Descendant target rejected; root total unchanged for same-root move. |
| F05 | S02 → S06 → S01: add dependencies/requirements | Cross-links never expand effort scope or become parents. |
| F06 | S07 → S03 → S04: locate and resolve unestimated work | Collapsed/filtered work remains counted as missing. |
| F07 | S07 → S08: export root or subtree | External relation target is context, not an extra contribution. |
| F08 | MCP read/preview/apply → S01/S02 | Original revision/checksum still guards the write after concurrent edits. |

Concrete values and expected outcomes are specified in the design document. Do not infer click counts from the static screenshot; the new interaction implementation must be measured directly.

## 5. Component inventory

| Component | Responsibility | Important states |
| --- | --- | --- |
| Scope selector | Choose forest/root/subtree explicitly | Empty, selected, missing scope |
| SP summary | Show O/M/P, weighted mean and completeness | Complete, partial, unestimated, empty, invalid |
| Estimation topic | Display one canonical entity with type styling | Hover, focus, selected, collapsed, diagnostic |
| Hierarchy connector | Show `parent-of` without changing ownership | Normal, preview, invalid target |
| Estimate label | Compact triple or unknown marker | Complete, blank, invalid; units visible |
| Note display | Bounded annotation preview with full editable content | Collapsed preview, focused, multiline |
| Typed editor | Labeled fields for the selected type | Dirty, validation error, pending, conflict |
| Move dialog | No-drag parent/order selection | Valid/invalid destination, saving |
| Link picker and relation list | Typed context links and target navigation | Empty, search, duplicate names, selected |
| Disclosure action | Fold view descendants | Expanded/collapsed, leaf disabled |
| Diagram/Outline switch | Alternate presentations of same selection | Selected mode, focus retention |
| Export actions | Choose serialization of committed scope | Ready, pending, error |
| Diagnostic item | Explain problem and select related entity | Error/warning/info, navigable target |

Use host styles and focus tokens. Original commercial fonts, screenshots, decorative images and XMind branding are outside the shipped UI.

## 6. Explicit data model

The graph has seven local estimation node types: `root`, `section`, `task`, `category`, `role`, `estimate`, `note`. The role is labeled **Type / role**. There is no separate verified upstream “type” node. Type, category and hierarchy depth are not interchangeable.

Estimate nodes contain O/M/P numbers in SP. Group/root/task/role/category rollups are derived. Notes never add effort. `parent-of` carries parent-to-child direction and sibling order, with forest constraints. `depends-on` is dependent-to-prerequisite, `requires` is requiring-to-required and `relates` is an association. Cross-relations remain outside numerical traversal.

The predecessor's proposed allocation projection is not adopted: the current user expressly wants all authored notation elements in the existing graph. Canonical nodes and relationships are the source of truth, including role/estimate/note. The estimation view computes arrangement, folding and display without replacing ordinary-view geometry. Flat export rows are a derived convenience, not a second editable document.

Stable IDs allow duplicate labels and prevent effort duplication across views. Whole-forest calculation counts every unique estimate contribution once. A scoped calculation follows only parent descendants; cross-linked outside nodes are contextual references. An invalid graph receives bounded diagnostics rather than being silently normalized.

## 7. Feature matrix and prioritization

[features.csv](features.csv) records priority, observed source capability, adaptation status and evidence. `must` identifies the requested subsystem contract; `should` identifies usability or integrity quality that supports it; `could` is optional scope. The `clone` column uses `no`, `partial`, `yes` or `skip` and must only change to `yes` when implementation and meaningful verification support the claim. `partial` can mean source exists but runtime verification remains outstanding; its note explains the boundary.

Source versus adaptation is explicit: the original converter can calculate and export spreadsheets, while interactive navigation belongs to XMind/public docs or the attached proposal. The new export is JSON/YAML, so direct workbook generation is intentionally outside this adaptation.

## 8. Hard parts and risk boundaries

The first hard part is maintaining one canonical graph while supplying a strong specialized presentation. UI convenience must not hide role/estimate entities from general views or treat view occurrences as numerical input.

The second is numerical completeness and graph integrity. Missing work cannot become zero; group rollups cannot become contributions; malformed hierarchy cannot produce infinite traversal. Generic editing and specialized MCP tools must agree on constraints.

The third is input and focus handling. A diagram's mirrored navigation differs from a conventional tree; both need discoverable commands and predictable field editing. The implemented editor uses Insert for child creation, preserves Tab focus navigation and provides a click Move dialog. The instrumented browser sequence exercises these controls and shared history. Readable focus, initial narrow Outline and stable outline refresh behavior are deliberate usability decisions; automation is not empirical usability evidence.

Automatic diagram arrangement, especially with long labels and annotations, needs direct testing. The screenshot alone cannot establish overlap-free behavior. All-model/general-view rendering and storage/concurrency semantics are existing host contracts that must be preserved.

## 9. Deliberate exclusions

Direct XLSX writing, time conversion, calendars, scheduling from dependencies, default correction factors, P95/P99 claims, legacy parser compatibility, scenario inclusion and advanced variance policy are outside the initial requested adaptation unless separately implemented and documented. They are not silently inherited merely because the archive discusses them.

No original screenshot or commercial asset is bundled into this subsystem. The external source is cited and its MIT provenance is recorded in the references. The wiki snapshot's separate licensing uncertainty is handled through attributed summary, not wholesale redistribution.

## 10. Verification handoff

Use design acceptance cases A01–A29. Verify the smallest useful two-role example across domain calculation, guarded mutations, specialized UI, ordinary `@all` graph and JSON/YAML export. Test malformed hierarchy and missing estimates through generic graph inputs, not only clean specialized UI paths. Verify scoped exports and parsed serialization equality, including multiline/Unicode text and YAML-sensitive scalar strings.

Integration reports 379 passing diagram tests across 57 files, including 17 focused estimation tests; 25 compiled-editor gate tests; successful build/typecheck, stdio discovery and example format/schema parity. The official estimation browser sequence passed all phases without console/page errors, exercising authoring, navigation, editing, history, membership, export, Ctrl+F focus and reload. The existing workspace browser smoke also passed narrow-layout and ordinary graph-drag checks. Detailed results, the broad-suite interruption and unrelated lint/environment baseline are owned by [verification.md](../../docs/estimation-diagrams/verification.md).

The feature matrix records evidence by feature rather than equating source presence with verification. These checks do not claim that the full repository suite is green or establish screen-reader compatibility, cross-browser support or empirical usability.
