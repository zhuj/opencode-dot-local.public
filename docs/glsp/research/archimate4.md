# ArchiMate 4 evidence for the editor profile

Reviewed November 25, 2026.

## Standard and scope

The Open Group lists **ArchiMate 4, C260**, as adopted on April 27, 2026 and superseding C226 (ArchiMate 3.2). Use the exact language version in the profile ID and document metadata. The current Archi desktop site advertises support for 3.2. The Open Group tool register also lists an enterprise tool whose product version 4 is certified against language version 3.1. [C260 publication record](https://publications.opengroup.org/c260) · [Archi](https://www.archimatetool.com/) · [The Open Group tool register](https://training.opengroup.org/tool-register/archimate/).

C260 replaces layers with domains. The Common Domain contains a single role, collaboration, service, process, function and event vocabulary and includes Path. The three interaction elements, Constraint, Contract, Gap and Representation are removed. The publisher also confirms relationship-end multiplicity and the change from Path aggregating a technology internal active structure element to an active structure element realizing Path. [C260 changes](https://publications.opengroup.org/c260) · [Open Group regional announcement](https://www.opengroup.org.cn/node/12886).

The publisher-authored preview lists conformance in §1.3, notation in Appendix A, normative relationship tables and derivation rules in Appendix B, and example viewpoints in Appendix C. The full publisher HTML and Appendix B redirected to sign-in. The publisher offers member and registered license access from C260. The research uses the public publication metadata and headings. A complete specification review and product certification remain unverified. The public register reviewed lists ArchiMate 3 certifications. [Publisher-authored preview](https://www.everand.com/book/1029751722/ArchiMate-4-Specification) · [Official Appendix B](https://pubs.opengroup.org/architecture/archimate4-doc/appendixb.html) · [Certification register](https://training.opengroup.org/tool-register/archimate/).

## Palette inventory

The 42 element types below match the Linked.Archi relationship table and the element headings in the publisher-authored preview. The two junctions are connector types with their own small circle symbols. [Publisher-authored preview](https://www.everand.com/book/1029751722/ArchiMate-4-Specification) · [Linked.Archi ontology](https://meta.linked.archi/archimate4/onto/) · [Linked.Archi visual notation](https://meta.linked.archi/archimate4/notation/).

| Domain | Element types |
| --- | --- |
| Common | Role, Collaboration, Path, Service, Process, Function, Event, Grouping, Location |
| Business | Business Actor, Business Interface, Business Object, Product |
| Application | Application Component, Application Interface, Data Object |
| Technology | Node, Technology Interface, Device, System Software, Equipment, Facility, Communication Network, Distribution Network, Artifact, Material |
| Strategy | Resource, Capability, Value Stream, Course of Action |
| Motivation | Stakeholder, Driver, Assessment, Goal, Outcome, Principle, Requirement, Meaning, Value |
| Implementation and Migration | Work Package, Deliverable, Plateau |
| Junctions | AND Junction, OR Junction |

## Ordered relationship rules

Linked.Archi provides draft relationship and relationship-shape assets by Kalin Maldzhanski based on C260 Appendix B. Use the downloaded Turtle predicates as the release fixture. Each subject is the source. Each object is the target. Expand `arch:Element` to the 42 element types. Expand `arch:ModelConcept` as defined by the asset. The concrete node-to-node count uses the 42 elements only. The editor can use a Cartesian product for Association between these elements, preserving the other ordered pairs as explicit tables. The 512-pair profile limit accommodates each other relationship type. [Linked.Archi tables](https://meta.linked.archi/archimate4/relationship-tables/) · [Relationship shapes](https://meta.linked.archi/archimate4/shapes/).

| Relationship | Direct ordered element pairs | Including derivation-only pairs |
| --- | ---: | ---: |
| Access | 18 | 116 |
| Aggregation | 193 | 244 |
| Assignment | 29 | 220 |
| Association | 1,764 | 1,764 |
| Composition | 193 | 244 |
| Flow | 23 | 518 |
| Influence | 115 | 420 |
| Realization | 186 | 578 |
| Serving | 26 | 508 |
| Specialization | 52 | 134 |
| Triggering | 26 | 520 |
| **Total** | **2,625** | **5,266** |

For authoring use `permitsDirect*` (uppercase matrix entries). `permits*` covers direct pairs and pairs available through derivation. `draws*` records examples in metamodel figures. The asset describes an example where a figure shows Application Interface serving Application Component, while the ordered table marks that pair derived-only. The HTML matrix and Turtle both count 2,712 direct pairs including its generic Relationship row and column. The additional 87 are Association between each element and a relationship in both directions plus Aggregation from Grouping, Location or Plateau to a relationship. The Relationship-to-Relationship cell in the detailed published matrix is blank. The current platform contract accepts only element IDs in relationship endpoints. Record the limitation if that remains the implementation scope. [Linked.Archi relationship tables](https://meta.linked.archi/archimate4/relationship-tables/).

Useful positive fixtures are Application Component → Realization → Path, Business Actor → Assignment → Role, Service → Serving → Process, Process → Access → Data Object, and Work Package → Access → Deliverable. Negative fixtures include Path → Aggregation → Application Component, Application Component → Assignment → Business Actor, and direct Application Interface → Serving → Application Component. [Linked.Archi relationship tables](https://meta.linked.archi/archimate4/relationship-tables/) · [C260 release changes](https://publications.opengroup.org/c260).

## Relationship qualifications and notation

- Give each relationship stable identity. Bind visual connections to that identity, and treat end multiplicities as claims about related instances. The platform’s per-type maximum incoming or outgoing edge rules represent a separate constraint. [C260 release changes](https://publications.opengroup.org/c260) · [Linked.Archi ontology](https://meta.linked.archi/archimate4/onto/).
- Model Access as one relationship with access mode and Association as one relationship with directedness. Read access places an open arrowhead at the semantic source, write access at the target, and read-write access at both. Influence can carry a sign or strength. The external ontology's qualified relation classes and Access subclasses encode these properties for RDF. [Linked.Archi notation](https://meta.linked.archi/archimate4/notation/) · [Linked.Archi ontology](https://meta.linked.archi/archimate4/onto/).
- Keep source and target decorations independent of routing. The external notation uses a filled source diamond for Composition, a hollow source diamond for Aggregation, source dot and closed target arrow for Assignment, hollow target triangles for Realization and Specialization, and a half-arrow for directed Association. The notation asset supplies default shape, size, fill, line style and optional glyph references for 44 element and junction symbols. It also describes alternate silhouettes. [Linked.Archi notation](https://meta.linked.archi/archimate4/notation/).
- Validate an AND or OR junction against incident type consistency and the effective ordinary endpoints of its connected segments. A junction is a semantic connector. The junction-specific checks, Composition part ownership, and Composition and Aggregation cycle checks lie outside the ordered table. The Linked.Archi SHACL assets document an independent interpretation of those checks. [Linked.Archi element shapes](https://meta.linked.archi/archimate4/element-shapes/) · [Linked.Archi relationship shapes](https://meta.linked.archi/archimate4/shapes/).
- Keep authored, valid derived, and potential inferred relationships separately identifiable. A pair permitted by derivation still needs premises and provenance to support an inferred result. The same elements may appear in several stakeholder views. Keep example viewpoints and their palette filters as view policy. [Linked.Archi metamodel catalogue](https://meta.linked.archi/#archimate-40) · [Publisher-authored preview](https://www.everand.com/book/1029751722/ArchiMate-4-Specification).

## Reproducible data and attribution

The primary implementation assets are independent draft work by Kalin Maldzhanski, published by Linked.Archi under CC BY 4.0. The editor can adapt their ordered-pair data and visual descriptors with attribution, the license link, and a description of the transformation. ArchiMate® is a registered trademark of The Open Group. [Linked.Archi license and trademark notice](https://meta.linked.archi/docs/TRADEMARKS/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

| Asset downloaded | SHA-256 |
| --- | --- |
| [Relationship tables, October 15, 2026](https://meta.linked.archi/archimate4/relationship-tables/archimate4-relationship-tables.ttl) | `882133f3c967d08c6b28cee28a95fe2c5d870471dfa2e37f1f59da158676b0f6` |
| [Visual notation, November 7, 2026](https://meta.linked.archi/archimate4/notation/archimate4-notation.ttl) | `0af180a29be6bf368ba4991846dbb788722a926399af57cf58f6f44bbe3b4e4b` |
| [Relationship SHACL shapes](https://meta.linked.archi/archimate4/shapes/archimate4-relationship-shapes.ttl) | `c1714633031831114f7027b15aa7d80f1ee5850ce9607066ea9cfc8af875a6d0` |
| [Element and metamodel SHACL shapes](https://meta.linked.archi/archimate4/element-shapes/archimate4-element-shapes.ttl) | `f2a55cf24504fb71600f4dd19880d66f4674fd055f694e020ea308b77c1b3896` |

Extract the named relationship-table predicate blocks before the RDF 1.2 figure reification statements. Retain the distinct direct, permitted and depicted modes. Validate exact ordered triples and totals against the published matrix. Extract visual settings from the separate notation download, preserving qualification-specific marker placement. Include source and license metadata in the generated artifact, and keep editor-specific validations separate from the upstream data.

## Implemented profile

`archimate4@4.0.0` declares the 42 element types, the two junction types, and 11 relationship types. `src/subsystems/archimate/direct-targets.ts` stores the ordered direct pairs, with Association represented compactly in the profile. The matrix test checks the SHA-256 of the sorted `relationship:source:target` triples joined by newlines without a final newline. The digest for the 2,625 normalized element triples is `43704065cdbc02030f1b2c81dab922c48892c714810e6c2cf6b3976ff7baee0b`.

Relationship properties include Access mode, Association directedness, Influence strength, and both end multiplicities. Strength and multiplicity are recorded as text. Their grammar and applicability to instance models are outside the validation scope. Junctions preserve relationship type and ordered rules across their connected ordinary endpoints. An incomplete junction reports a warning while it is being edited. Composition has one distinct effective whole per part. Composition and Aggregation each prohibit cycles.

The notation adapts domain colors and relation markers to the editor. The shared renderer uses the source's default rectangles, rounded rectangles, true Motivation octagons, and junction circles, together with the native type glyphs in the top-right position. The 40 original glyph assets are converted to trusted typed SVG primitives: coordinates and mask geometry remain intact, visible ink uses the resolved node color with contrast adjustment for custom fills, and each instance receives independent mask IDs. Source URLs, hashes, license, and transformation details are recorded in the [native glyph manifest](archimate-native-glyphs.json). The regeneration command supports an offline source directory and verifies all source hashes before parsing. Explicit custom shapes, fills, outlines, and icons remain overrides.

The domain palette, title/type typography, and selection ring are presentation conventions shared with the other editor notations. Selection retains the domain fill; no lifecycle state is inferred from color. Alternate symbols, viewpoint restrictions, and nesting grammar remain outside this pack. The example includes an AND junction, read Access between typed ports, end multiplicities, and both smooth and polyline routes.

The supported matrix covers relationships between elements. Endpoints that name relationships, automatic derivation, and ArchiMate exchange-format import and export remain unimplemented. The upstream table and shapes are an independent implementation. Formal conformance and certification remain unverified. [Third-party attribution](../THIRD_PARTY_NOTICES.md).
