# Diagram and layout evidence

Checked **2026-12-05**. This register distinguishes teaching examples, original
practitioner guidance, tool behavior, and language rules. The new workflow,
pattern selector, corner-case remedies, and fictional layout studies are
original advisory synthesis. They are not additional ArchiMate requirements.

## Design and diagram sources

| ID | Primary source | Inspected scope / how to use it |
|---|---|---|
| L01 | [ArchiMate 101, User Community](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/) | Stakeholder concerns, connected viewpoint stories, and presentation practices. Teaching material using mainly 3.x vocabulary, CC BY-SA 4.0; not the normative specification. Numerical complexity advice is heuristic. |
| L02 | [Visual Paradigm: Layered Viewpoint](https://s.visual-paradigm.com/support/documents/vpuserguide/4455/4456/86488_layeredviewp.html) | Concrete layered example; explicitly cites 3.0.1. Useful geometry and service-boundary illustration; not a current endpoint matrix or fixed band order. |
| L03 | [Declan Bright: Diagram Layout Techniques](https://declanbright.com/archimate-diagram-layout-techniques/) | Original expanded/compact interface example and warning about ambiguous nesting. Older vocabulary; use the comparison to reason about space, not as a new semantic rule. |
| L04 | [Archi project: Selecting, Copying, Duplicating and Merging](https://github.com/archimatetool/archi/wiki/Selecting%2C-Copying%2C-Duplicating-and-Merging) | Model concepts versus view occurrences, including multiple occurrences of one element. Actual support remains tool-specific. |
| L05 | [Archi User Guide](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf) | Retrieved manual identifies 5.12.0. Connections, nesting, Automatic Relationship Management, grid and alignment. Tool behavior, not proof of v4 conformance. |
| L06 | [Marc Lankhorst: What Really Changes in ArchiMate 4](https://bizzdesign.com/blog/archimate-4-changes) | Published 2026-08-20. Domains/common behavior versus 3.2 vocabulary; do not mistake bands for a compulsory abstraction hierarchy. Author explanation, not the complete formal relation matrix. |
| L07 | [Gerben Wierda: ArchiMate 3.2 Overview PDFs](https://ea.rna.nl/archimate/free-archimate-overview-pdf/) | Explicitly 3.2. Original notation examples, alternative color schemes, and connection finishing. Check artifact terms before redistribution. |
| L08 | [Bizzdesign: Expressing BIAN in ArchiMate](https://bizzdesign.com/blog/bian-reference-model-banking-archimate-modeling-language) | Published 2025-09-25, ArchiMate 3. Connected capability, motivation, integration and application-usage examples. Domain example, not a mandatory universal view set. |
| L09 | [Archi relationship implementation, pinned revision](https://github.com/archimatetool/archi/blob/9826e95b764aa1072ddb54b0e5b36835ec5a9bef/com.archimatetool.model/model/relationships.xml) | Declares 3.2. Used to check the original fixture's ApplicationProcess Triggering ApplicationProcess, ApplicationProcess Access DataObject, and ApplicationComponent Assignment ApplicationProcess tuples. Implementation compatibility is narrower than normative conformance. |
| L10 | [Bizzdesign: Structure of an Excel connection](https://help.bizzdesign.com/article/horizzon-help/structure-of-an-excel-connection/a/h2_950662872?cm=1&ds=1&gc=1) | Rolling vendor documentation; application/data Access cross-reference example. Evidence for a coverage matrix when individual edges are difficult to trace, not a mandatory interchange convention. |
| L11 | [Bizzdesign: Modeling a Process architecture view](https://help.bizzdesign.com/article/horizzon-help/modeling-a-process-architecture-view?cm=1&ds=1&gc=1) | Rolling vendor documentation; process landscape and visual-arrangement versus model-hierarchy approaches. A landscape is not automatically an execution flow. |

## Example browsing guide

- Compare the [expanded interface drawing](https://declanbright.com/content-software/images/archimate-interface-layout-default-example.png)
  and [compact drawing](https://declanbright.com/content-software/images/archimate-interface-layout-condensed-example.png).
  Ask which relation a reader could mistake after nesting and how the model
  retains it.
- Inspect the [historical layered example](https://images.visual-paradigm.com/docs/vp_user_guide/11/4455/4456/4458/c_1_12_layered_viewpoint_34365.png).
  Separate support/realization from progression before reusing its visual idea.
- Use L01's application examples and L08's connected views to compare a single
  detailed view with a sequence of focused views.
- Use [the original worked layout](layered-layout-example.md) for an editable,
  small process–data–component example without copying a source diagram.

No third-party diagram or specification is bundled. Links remain with their
authors. Direct Open Group 3.x chapter access was unavailable during this pass;
do not report that the full normative specification was retrieved. The core
skill's version and relationship references retain the formal verification route.

## Algorithm evidence and update procedure

For engine option identifiers and their verified limitations, when the optional
tooling companion is available:
Load skill `dot-local:archimate-tooling`, then read `references/layout-engines.md` from its returned base.
Without it, use the tool-neutral workflow and verify the selected engine's own
documentation before claiming support for a constraint.

On refresh, verify the live page and edition, inspect the linked example rather
than relying on a search snippet, and keep source rules separate from synthesis.
Older blog URLs can redirect to another notation. Historical junction tricks,
generic numeric element limits, and fixed color/band conventions must not become
current conformance checks. Recheck tool-specific occurrence, nesting, routing,
and label behavior in the installed build.
