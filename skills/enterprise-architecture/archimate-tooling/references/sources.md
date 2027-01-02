# Tooling sources

Checked **2026-11-27**. Descriptions are an original synthesis. These links support project capabilities and file structure; the Open Group language specification remains authoritative for semantics. No copyrighted specification is bundled.

| ID | Primary source | Evidence / access |
|---|---|---|
| T1 | [Archi downloads](https://www.archimatetool.com/download/) | Live page read: 5.12.0, 2026-11-23, ArchiMate 3.2 |
| T2 | [Archi User Guide 5.12.0](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf) | PDF read; model/view distinction, validator pp. 102–103, exchange pp. 113–114 |
| T3 | [jArchi repository](https://github.com/archimatetool/archi-scripting-plugin) and [plugins distribution](https://www.archimatetool.com/plugins/) | Public README and distribution terms read; MIT source, compiled distributions described separately |
| T4 | [jArchi Model Functions](https://github.com/archimatetool/archi-scripting-plugin/wiki/Model-Functions) | API page read, including `isAllowedRelationship` |
| T5 | [coArchi repository](https://github.com/archimatetool/archi-modelrepository-plugin) | Official project; Git collaboration, MIT; plugin instructions also T3 |
| T6 | [coArchi2 repository](https://github.com/archimatetool/archi-modelrepository-plugin2) | README read; explicit work-in-progress/non-production warning, MIT |
| T7 | [PlantUML ArchiMate syntax](https://plantuml.com/archimate-diagram) | Page read; macro conventions and relationship types; rendering examples do not establish semantic validity |
| T8 | [PlantUML standard library](https://plantuml.com/stdlib) | Page read; bundled ArchiMate library and upstream macro repository |
| T9 | [pyArchimate repository](https://github.com/pyArchimate/pyArchimate) | README read; advertised 3.x support, formats, GPL-3.0 and evolving layout features; exact release must be pinned |
| T10 | [Linked.Archi project overview](https://meta.linked.archi/docs/guide/what-is-linked-archi/) | Page read; independent RDF/OWL/SHACL project, separate v3/v4 assets; project claims, not normative conformance |
| T11 | [Linked.Archi qualified relationship guide](https://pub.linked.archi/posts/custom-archimate-relationship-types/) | Author's guide, 2026-09-19, CC BY 4.0; relation identity/provenance and custom validation |
| T12 | [Open Group tool certification register](https://training.opengroup.org/tool-register/archimate/) | Official register read; product and language version are distinct |
| T13 | [Archi CLI](https://github.com/archimatetool/archi/wiki/Archi-Command-Line-Interface) | Official wiki read; command syntax, provider order and Linux headless considerations; verify installed `--help` |
| T14 | [ArchiMate Community](https://archimate-community.org/) | Open Group-hosted page read; models/patterns, contribution rules, Apache-2.0 submission requirement; general content supplied as-is |
| T15 | [GEMMA modeling](https://www.gemmaonline.nl/wiki/ArchiMate_modelleren) | VNG reference architecture's official working approach: Archi, Git and Exchange |
| T16 | [GEMMA exports](https://www.gemmaonline.nl/wiki/DisplayArchiMateExports) | Official table read; visible 2026 exports declare 3.1; export date may precede latest import |
| T17 | [Archived ArchiModels](https://github.com/archimatetool/ArchiModels) | README read; archived 2021-02-11, explicitly outdated |
| T18 | [Archi-shipped Model XSD](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/org.opengroup.archimate.xmlexchange/xsd/archimate3_Model.xsd) | Source read; XSD version 3.1, 3.0 namespace, concept keys and reference attributes |
| T19 | [Archi-shipped Diagram XSD](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/org.opengroup.archimate.xmlexchange/xsd/archimate3_Diagram.xsd) | Source read; view-scoped node/connection references and diagram types |
| T20 | [Open Group exchange distribution](https://www.opengroup.org/xsd/archimate/) | Canonical upstream destination; direct access returned HTTP 403 in this research; do not claim the latest package was retrieved |
| T21 | [Archi v4 feature request](https://github.com/archimatetool/archi/issues/1280) | GitHub API read; open request created 2026-11-08, not proof of an implementation |
| T22 | [Archi license](https://github.com/archimatetool/archi/blob/master/License.txt) | License file read; MIT project copyright lists authors and The Open Group |

The sample model, diagram and checker in this skill are original. Upstream tools and models retain their own licenses. Read the exact artifact license before redistributing code, schema packages or models; a tool's MIT license does not automatically cover an incorporated standard's documentation.

## Layout research 2026-12-05

Accessed **2026-12-05**. T2 was reread as User Guide **5.12.0**, printed pp. 44–49,
94 and 163–164, for routers, nesting and relationship-management behavior.
The following are primary project documentation snapshots, not pinned installed
versions or ArchiMate conformance claims. T24 is the maintainer's dated account
of the then-upcoming ELK 0.11.0; verify newer runtime options separately.

| ID | Primary source | Evidence / scope |
|---|---|---|
| T23 | [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) | Live algorithm reference read; layered orientation, ports, labels, orthogonal and compound support |
| T24 | [ELK Layered overview](https://eclipse.dev/elk/blog/posts/2025/25-08-21-layered.html) | Sören Domrös, 2025-08-21; five layout phases and cycle/rank constraints |
| T25 | [ELK JSON format](https://eclipse.dev/elk/documentation/tooldevelopers/graphdatastructure/jsonformat.html) | Format read; caller supplies label dimensions, edges may have several sections |
| T26 | [ELK partitioning](https://eclipse.dev/elk/reference/options/org-eclipse-elk-partitioning-activate.html) | Ordered partitions; documented caveat for cycles crossing partitions |
| T27 | [ELK port constraints](https://eclipse.dev/elk/reference/options/org-eclipse-elk-portConstraints.html) | Node-level constraint enum; no language semantics |
| T28 | [ELK layer constraint](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-layering-layerConstraint.html) | FIRST/LAST variants; not a numeric rank setter |
| T29 | [ELK hierarchy handling](https://eclipse.dev/elk/reference/options/org-eclipse-elk-hierarchyHandling.html) | INCLUDE_CHILDREN/SEPARATE_CHILDREN layout-run scope |
| T30 | [ELK feedback edges](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-feedbackEdges.html) | Routing around nodes; geometry option |
| T31 | [ELK consider model order](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-considerModelOrder-strategy.html) | Ordering preference with crossing/conflict limitations |
| T32 | [ELK force node model order](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-crossingMinimization-forceNodeModelOrder.html) | Crossing-minimization constraint with prerequisite established order |
| T33 | [ELK separate components](https://eclipse.dev/elk/reference/options/org-eclipse-elk-separateConnectedComponents.html) | Independent processing of disconnected components |
| T34 | [ELK merge edges](https://eclipse.dev/elk/reference/options/org-eclipse-elk-layered-mergeEdges.html) | Shared attachment points for edges without explicit ports |
| T35 | [yFiles for HTML hierarchical layout](https://docs.yfiles.com/yfiles-html/dguide/hierarchical_layout/) | Current unversioned HTML guide read; labels, grouping, layers, sequencing and layout-directedness |
| T36 | [yFiles for HTML incremental layout](https://docs.yworks.com/yfiles-html/dguide/layout-incremental_layout/) | Current HTML guide read; from-sketch placement and scoped routing need starting coordinates |
| T37 | [Graphviz rankdir](https://www.graphviz.org/docs/attrs/rankdir/) | `dot` layout orientation; live attribute reference |
| T38 | [Graphviz rank](https://graphviz.org/docs/attrs/rank/) | `dot` subgraph rank constraints, including `same` |
| T39 | [Graphviz constraint](https://graphviz.org/docs/attrs/constraint/) | `dot` edge exclusion from ranking |
| T40 | [Graphviz splines](https://graphviz.org/docs/attrs/splines/) | Explicit `ortho` limitation: ports and `dot` edge labels unsupported |

The layout contract, repair heuristics and acceptance workflow in
[layout-engines.md](layout-engines.md) are original synthesis. They do not extend
these products' documented guarantees or the ArchiMate metamodel.
