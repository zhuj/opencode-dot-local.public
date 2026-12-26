# Unified diagram notation review

Reviewed and implemented on 30 November 2026. The goal is a consistent visual
finish across subsystems while preserving the meaning of their existing shapes,
native identities, relationship directions and source records.

## Actual editor examples

These screenshots use synthetic review fixtures rendered by the editor.

![Shared SAFe, ArchiMate, WBS, Planning and Tasks notation](unified-notation-preview.png)

![Work breakdown, Planning and general node examples](wbs-planning-notation-preview.png)

## Shared presentation

The canvas, palette, node and relationship previews, view thumbnails and SVG
exports use shared shell and glyph geometry. General nodes have a restrained
fill, a type-colored outline, a small identity symbol, a readable title and a
separate type caption. A wrapped title no longer makes the type disappear.
Status appears only when an authored value exists and space permits; its neutral
chip does not imply a result or replace the type's color.

Application notations reuse the same families: slate scope, amber direction,
blue work, teal systems, violet coordination, peach discovery and green
assurance. Colors identify conceptual families, not workflow success or failure.
Explicit custom shapes, colors, fills and icons remain authoritative. Dark and
translucent fills receive contrast-adjusted label and glyph ink.

Selection, Find and connection feedback use external rings. Their temporary
colors do not replace the node's semantic border. Symbols and labels do not
intercept connection or selection gestures. Slots, resizing, dynamic-view
markers and their accessible controls remain available.

## Subsystem decisions

| Subsystem | Presentation rule |
| --- | --- |
| Structree | Retain the approved 15 type identities and seven families, including separate authored status. |
| SAFe | Cover all 129 canonical types and preserved aliases with original small SVG symbols informed by all seven current homepage images. Retain meaningful outer shells and explicit Core/AI-Native distinctions. |
| ArchiMate 4 | Preserve seven domain palettes, canonical rectangular/rounded/octagonal shells, black/white junctions and all 40 pinned native glyphs used by 44 types. Native glyphs stay in the notation's upper-right position. |
| WBS | Preserve scope decomposition and existing shells; distinguish deliverables, control accounts and packages with explicit symbols and shared families. |
| Tasks and Planning | Keep canonical native work items and queues. Task kind selects its symbol and explicit caption only after validating the source observation; milestones and synchronization gates remain distinct. |
| General, dependencies, mind map and estimation | Use the same typography, fills, outline weight and original geometric symbols, while retaining existing node identities and outer forms. |
| BPMN and DFD | Keep their specialized notation, event/relationship semantics and caption placement; share readable ink and external interaction rings. |

The palettes for application notations are design conventions. They are not a
claim that a standards body mandates these colors. The ArchiMate source assets
and attribution are documented separately; the generated runtime data contains
only trusted typed SVG primitives. It performs no remote asset requests and
accepts no raw SVG from user fields. Mask identifiers are unique per rendered
occurrence and surface.

## Review findings resolved

The designer and UX reviews found and corrected normal-size status truncation,
qualified native SAFe source icons falling back in exports, repeated AI-Native
alias captions, dynamic-reference marker collisions, and Find/connection
feedback replacing the family border. Short elliptical nodes now use a leading
symbol lane so the title and type have more vertical space. The complete
type/qualification label remains available at constrained sizes; long object
titles can be deliberately ellipsized without resizing saved nodes.

ArchiMate Motivation's clipped octagon is a real supported shape. Center-directed
and orthogonal edge attachments meet its actual boundary. This does not change
edge routing preferences, saved bends or the direction of relationships.

## Evidence and verification

- [SAFe ontology and source audit](safe-framework-audit-2026-11-30.md)
- [SAFe visual references and motifs](../../safe-notation.md)
- [ArchiMate 4 notation and provenance](archimate4.md)
- [WBS, Tasks and Planning audit](wbs-tasks-planning-audit-2026-11-30.md)

`scripts/smoke-unified-notation.ts` exercises the actual editor with all 129 SAFe
and 44 ArchiMate types, native task records, WBS/Planning/general examples,
palettes, popup previews, constrained bounds, authored overrides and SVG exports.
It checks real text bounds, glyph masks, interaction paint, complete type
captions, source bytes and model immutability. The existing Structree browser
regression covers all 15 native types and source/slot modes.

Focused unit tests cover exact namespace scoping, source identity, semantic
relationship inventories, explicit overrides, safe escaping, caption geometry,
octagon edge anchors and canvas/export notation parity. The build ships the
glyph provenance and third-party notices with its other licenses.
