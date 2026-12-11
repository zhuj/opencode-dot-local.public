# Third-party components

The imported first-party GLSP Modeler application code is distributed under dot-local's MIT license by authorization from the Modeler owner. See [import provenance](provenance.md). The third-party material described below retains its own licenses.

The imported editor uses Eclipse GLSP 2.8.0 and its Sprotty-based browser client, Inversify, Zod, and other packages pinned in `bun.lock`. The standalone GLSP Modeler's MCP SDK integration is not part of this import.

The Bun build copies available license and notice files for packages bundled into the browser application to dist/licenses/ and writes an inventory in dist/licenses/THIRD-PARTY.txt. Server dependencies remain external packages; Bun installs their own license files with them.

GLSP component packages declare their upstream licenses. This project's package is private and is not published by the build or start commands.

## Linked.Archi ArchiMate 4 data

The ArchiMate 4 profile adapts the **ArchiMate 4.0 Relationship Tables** and **ArchiMate 4.0 Visual Notation** by Kalin Maldzhanski, published by Linked.Archi under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). See the [source attribution and license statement](https://meta.linked.archi/docs/TRADEMARKS/), [relationship tables](https://meta.linked.archi/archimate4/relationship-tables/), and [visual notation](https://meta.linked.archi/archimate4/notation/).

The adaptation selects direct ordered element pairs, normalizes type identifiers, expands grouped endpoints, and encodes the element Association table as a Cartesian product. It adds junction-segment handling as editor logic. Source file versions and relationship-rule transformations are recorded in [ArchiMate 4 evidence for the editor profile](research/archimate4.md).

The editor also adapts **40 SVG type glyphs** from the November 7, 2026 Linked.Archi Visual Notation release. Original coordinates, nested groups, and mask geometry are retained in generated, allowlisted primitives; visible dark ink follows the node outline color with contrast adjustment for custom fills, while mask black/white paint is preserved. Mask IDs are namespaced for each rendered instance. The default rectangle, rounded rectangle, Motivation octagon, and junction silhouettes retain their notation roles, with the application's shared domain palette, typography, and selection treatment. These changes affect presentation, not element identity or relationship direction. The glyph URLs, individual SHA-256 checksums, license, and generation details are in the [native glyph source manifest](research/archimate-native-glyphs.json). Run `python3 scripts/generate-archimate-glyphs.py` to verify the pinned source hashes and regenerate the typed data, or pass `--source-dir` for an offline copy of the original SVG files.

Linked.Archi is an independent implementation and its notation data is marked draft. The integration does not claim formal ArchiMate conformance or certification.

ArchiMate® is a registered trademark of The Open Group.

## SAFe source references

The SAFe catalogs use framework names and original modeling summaries linked to Scaled Agile's public [framework site](https://framework.scaledagile.com/). The release does not include Scaled Agile's Big Picture artwork, downloaded SVG/poster assets, or sign-in-only article text. The editor's relationship matrix and view filters are application rules, not a Scaled Agile interchange format or certification. See the dated [source inventory](research/safe-expanded-sources.md).

## opencode-dot-local

GLSP Modeler used a pinned MIT-licensed [zhuj/opencode-dot-local](https://github.com/zhuj/opencode-dot-local) vendor snapshot at `d6bdc1b8e5ed3eceedf121ae584a60e4671bb28b`. The generated catalog adapts those definitions for the diagram editor. This integration uses native dot-local modules instead of redistributing the former vendor snapshot. See [snapshot provenance](provenance.md). The build includes the dot-local MIT notice and this provenance in `dist/licenses`.

## Structured table design

The user-supplied memory-os source was inspected for database, table, column, converter and graph projection concepts. The implementation uses the separately licensed dot-local database primitives and new application projection code. The attachment is not redistributed. The [adoption record](research/memory-os-adoption.md) identifies the inspected source files and resulting design.

## BPMN and WBS

The BPMN vocabulary and original SVG geometry refer to [OMG BPMN 2.0.2](https://www.omg.org/spec/BPMN/2.0.2/). The WBS vocabulary refers to the cited PMI, NASA and U.S. Department of Defense guidance in the [BPMN and WBS source record](research/bpmn-wbs.md). These are editor modeling subsets and do not include standards text or process execution engines.

## Schematic placement and routing

Schematic uses [elkjs](https://github.com/kieler/elkjs) **0.12.2** (declared `EPL-2.0 OR GPL-3.0-or-later`; distributed here under EPL-2.0) for placement and [libavoid-js](https://github.com/Aksem/libavoid-js) **0.5.0** (LGPL-2.1-or-later) for obstacle routing. Browser bundle notices are copied to `dist/licenses`. The libavoid WASM is a separate replaceable asset at `dist/editor/assets/libavoid.wasm`; it is not embedded in the application bundle. The server adapter remains an installed dependency.

The source and notices accompanying the pinned libavoid binary are included in `vendor/libavoid-source` and copied to `dist/licenses/libavoid-source` during the build. The bundle contains the wrapper and Adaptagrams source archives for the pinned release, license texts, and checksums; `vendor/libavoid-source/README.md` is the sole inventory of its contents and describes rebuilding and replacement (see also [the project-specific build and replacement paths](provenance.md#libavoid-replacement)). The bundled WASM and adapters were checked against the recorded upstream release bytes; a byte-for-byte C++ rebuild is not claimed. Source, license and replacement instructions should accompany redistribution of the binary, including when publishing the browser application.
