# Estimation diagrams — references and provenance

Inspected on 2026-11-28. This reference index accompanies [the design](design.md) and records provenance for its [original-to-new decisions](design.md#11-original-to-new-decisions). It distinguishes inspected evidence, upstream behavior and new integration decisions. It does not bundle third-party screenshots, commercial assets or a copy of the full reference archive.

## Evidence supplied by the user

The user supplied `estimation-tools-reimplementation(1).zip`, a reimplementation dossier prepared on 2026-11-27, and an image showing a central Estimation Tool root with stages, tasks, role topics, three-point leaves and yellow callouts. The archive records source repository commit `2d33f39fb85015c9710f9d143c7f485fe5d6e387` and wiki commit `d61439e05a689845ae721dbfdfc4be059a355ab1`. These are the dossier's pinned evidence revisions, not a claim that current upstream HEAD is unchanged.

Paths below are relative to `estimation-tools-reimplementation/` inside the supplied archive. That archive is reference input; none of its local extraction paths is a runtime dependency of dot-local.

| ID | Attached path or source | What was inspected and what it establishes |
| --- | --- | --- |
| R01 | `reference/wiki/Home.md`; [source wiki](https://github.com/zhuj/estimation-tools/wiki) | Full supplied wiki text: general decomposition topics, estimate/role/comment conventions, one common unit, three-point arithmetic and workbook intent. |
| R02 | `contracts/node-taxonomy.md`, `contracts/node-taxonomy.csv` | Original parser distinctions versus inferred semantic categories. Category has no dedicated legacy syntax; role means activity/resource type. |
| R03 | `contracts/model-notes.md` | Proposed standalone model, preservation rules, numeric validity, explicit allocations, uncertainty grouping and source-versus-view distinction. Its allocation-projection model is superseded by the current requirement for persistent graph entities. |
| R04 | `reference/analysis/example-xmind-topics.json`, `.csv`; `reference/extracted-xmind/content.xml` | Stable topic IDs and hierarchy from the source diagram. The inventory has 89 topics and distinguishes attached topics from callouts. |
| R05 | `replica/design/layout-and-navigation.md`, `contracts/keyboard-map.json` | Proposed interaction and layout specification. These are design proposals, not evidence that the original converter implements those interactions. |
| R06 | `reference/upstream/estimation_tools/estimate.py`; [pinned source](https://github.com/zhuj/estimation-tools/blob/2d33f39fb85015c9710f9d143c7f485fe5d6e387/estimation_tools/estimate.py) | Original converter source and adjacent calculation audit: title-driven normalization, role estimates, report policy and implementation limitations. |
| R13 | `reference/analysis/calculation-audit.md`, `contracts/calculation-fixtures.json` | Detailed predecessor audit and examples; particularly the difference between task-level and role-level variance grouping. |
| R14 | `README.md`, `NOTICE.md`, `reference/upstream/LICENSE` | Snapshot provenance, reference-use boundaries and upstream MIT notice. |

The live [repository README](https://github.com/zhuj/estimation-tools/blob/master/README.md) was retrieved through the GitHub connector. It confirms the mindmap-to-XLSX workflow and points to the wiki. The live wiki could not be retrieved during this session, so R01 is the complete attached wiki snapshot. No interaction or formula decision depends on pretending that retrieval succeeded.

The original image establishes presentation, not mouse-button or key behavior. Its arrangement supports a center-out tree with compact work topics, role labels, estimates and callouts. Keyboard/navigation decisions were checked against public product documentation separately.

## Public interaction and accessibility references

Only official product documentation and W3C material were used for the interaction recommendations. Pages may evolve; the table records the limited observations used here, not a complete feature inventory of each product.

| ID | Source | Evidence used | Adaptation in dot-local |
| --- | --- | --- | --- |
| R07 | [XMind: Topic](https://xmind.com/user-guide/topic-editing-new) | Rapid peer/child creation; title editing; sibling reorder; hierarchy moves. | Enter for sibling and Alt+Up/Down for reorder are familiar patterns. Use Insert for child and leave Tab for browser focus. |
| R08 | [XMind: Outliner](https://xmind.com/user-guide/outliner-new) | The same content can be presented as mindmap or outline and reorganized hierarchically. | Offer diagram and conventional outline presentations over the same graph identities. |
| R09 | [XMind: Fold/Unfold Subtopic](https://xmind.com/user-guide/fold-unfold-subtopic-new) | Folding controls descendant visibility. | Keep folding separate from numerical inclusion and export scope. |
| R10 | [WAI-ARIA APG: Tree View Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/) | Conventional hierarchical navigation, expanded state, focus versus selection. | Use standard tree interaction in Outline; keep spatial diagram navigation a distinct presentation. |
| R11 | [WCAG 2.2: Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) | Drag actions need a single-pointer alternative without dragging. | Provide Move dialog and reorder controls; keyboard support alone is insufficient for that pointer requirement. |
| R12 | [WCAG 2.2: Character Key Shortcuts](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html) | Character-only commands must be disableable/remappable or active only while their component has focus. | Scope typeahead/character commands to the focused component; do not capture typing globally. |
| R15 | [WAI-ARIA APG: Developing a Keyboard Interface](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/) | Consistent composite-widget navigation and visible focus. | Preserve a normal Tab route and distinguish focus from selected state. |
| R16 | [XMind: Relationship](https://xmind.com/user-guide/relationship-new) | Cross-topic relations are distinct from the main topic hierarchy. | Secondary relation presentation complements `parent-of` rather than changing tree ownership. |

XMind's exact shortcuts vary by product/platform and can be customized. The design's key table is an explicit application choice, checked against the implemented client handlers. It must not be read as a claim that every XMind version uses those keys. The sources informed the choice; application test evidence is recorded separately from research.

## Existing repository integration references

| File | Contract this subsystem retains |
| --- | --- |
| [Diagram architecture](../diagram-architecture.md) | Domain owns vocabulary/validation; diagrams own views, editing and transport. |
| [Visual editor](../visual-editor.md) | Canonical objects versus view occurrences; view membership, source rules and guarded writes. |
| [GLSP MCP](../glsp-mcp.md) | Revision/checksum guards, preview/apply, atomic graph batches, durable receipts and source-recovery handling. |
| [Tasks subsystem](../tasks-subsystem.md) | Native task workflows remain separate from modeled estimation task entities. |

The notation is integrated into the model graph. It is not a new Markdown object store or a copy of the native task subsystem. General and `@all` views retain their normal membership and rendering contracts.

## Decisions derived from the evidence

The following are new application decisions, not claims of an upstream implementation:

- Seven explicit graph node types replace title parsing as the normal authoring interface.
- Roles and estimates are persistent entities, even though the supplied standalone design proposed allocation projections.
- `parent-of` alone establishes numerical ownership; dependency/requirement/association links do not expand the counted scope.
- Only explicit estimate nodes own numeric inputs. Missing estimates remain unknown, and derived totals carry completeness.
- SP is fixed as the estimation unit; historical report correction factors, P95/P99 labels and any conversion to hours are absent.
- Insert creates a child while Tab retains native focus traversal.
- A diagram and an outline present one canonical graph without replacing general-view geometry.
- JSON/YAML include graph identity plus flat contribution-aware rows for external XLSX converters.

## Attribution and reuse

The inspected upstream repository is `zhuj/estimation-tools`. Its supplied source license is MIT, copyright © 2016 Viktor A. Danilov. Preserve the upstream license notice if copying source or substantial licensed documentation. This integration documentation records facts and new design decisions; it does not copy the original converter, workbook or screenshot assets.

The supplied dossier states that its wiki snapshot has no separate license file. Accordingly this documentation summarizes the relevant semantics with attribution rather than reproducing that wiki wholesale. XMind is cited as a product reference, not an affiliation, and its commercial assets, fonts and branding are not shipped.

The supplied image and original source examples can remain with the user's research materials. No original screenshot is required at runtime, and this repository's new view should use its existing visual system and original rendering code.

## Evidence limits

This research was documentation- and source-based. No live XMind account was operated, no usability trial was conducted, and no conformance certification is asserted. The integration record now includes passing diagram/domain/MCP/HTTP/layout gates, example export parity and the passing official estimation and workspace browser sequences exercising pointer/keyboard behavior, history, views, exports, Find focus and narrow layouts. No assistive-technology certification or empirical usability claim is implied. A source citation can justify a design pattern, but cannot substitute for testing the new editor. See the [user guide](README.md) and [verification report](verification.md) for the current tested scope and limitations.
