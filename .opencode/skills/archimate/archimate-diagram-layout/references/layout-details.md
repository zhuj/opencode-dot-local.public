# ArchiMate placement and notation reference

Use these details to implement the [layout and review criteria](../SKILL.md). The numeric targets are project conventions, not language conformance rules. Apply the vocabulary of the model's declared edition.

- **[SPEC]** language rule (via public summaries of the specification)
- **[COMMUNITY]** ArchiMate 101 guide by the ArchiMate User Community (written for 3.x)
- **[RESEARCH]** graph-drawing user studies (generic graphs, not ArchiMate-specific)
- **[CONVENTION]** a practical starting point, subject to the layout criteria and stated exceptions.

## Audience and scope

Pick purpose (informing, deciding, designing) and detail (overview, coherence, details). [SPEC/COMMUNITY] For non-architects, aim for 2–3 element types and 2–3 relationship types. Check that the view fits a screen, stays legible at A5 and works in greyscale. A useful trial is whether a new reader can describe the message in 30 seconds.

## ArchiMate 4 vocabulary [SPEC]

Layers are now **domains**, and the framework is drawn as nested hexagons (the "hexagonion"). That picture classifies concepts. It is not a template for your views.

| Domain | Elements |
|---|---|
| Motivation | Stakeholder, Driver, Assessment, Goal, Outcome, Principle, Requirement, Meaning, Value |
| Strategy | Resource, Capability, Value Stream, Course of Action |
| Common | Role, Collaboration, Path, Service, Process, Function, Event, Grouping, Location |
| Business | Business Actor, Business Interface, Business Object, Product |
| Application | Application Component, Application Interface, Data Object |
| Technology (incl. physical) | Node, Device, System Software, Technology Interface, Communication Network, Artifact, Equipment, Facility, Distribution Network, Material |
| Implementation & Migration | Work Package, Deliverable, Plateau |

- Show the domain of common behaviour by position or a label such as `«application service»`. A container can clarify a recorded assignment, but is not evidence for it.
- Migration is separate from layout. Check replacement types, specializations and relationship legality against the target edition before changing a 3.2 model.
- Relationships may carry multiplicity. Show it only when the reader needs it.

## Where elements go

### Vertical order (top to bottom) [CONVENTION]

```
Motivation            why
Strategy              what we are able to do
Business              who does what
Application           which software supports it
Technology/physical   what it runs on
Implementation        how and when it changes (or a separate view)
```

The domains are peers in ArchiMate 4; top-to-bottom is a reading aid for dependency views, not a rank.

### Inside the stack: consumers above providers [CONVENTION]

```
Actor / Role
  Process (business behaviour)
  ---------------- boundary
    Service «application»     (exposed, sits at the top of its band)
    Function
    Application Component  |  Data Object (beside, not in the chain)
  ---------------- boundary
    Service «technology»
    System Software / Node  |  Artifact (beside)
```

- Each band: exposed service or interface on top, internal behaviour in the middle, active structure at the bottom. The top business band starts with actors.
- Serving and realization then point **upward**, consistently.
- Reserve a consistent side for passive structure where possible. For Access, prefer a short vertical connection to the behaviour above or below.

### Alternative: aspect columns [CONVENTION]

For a framework-style overview, use fixed columns left to right: **Passive | Behaviour | Active**, domains as rows, Motivation in its own side column. Use when the question is "what do we have", not "what depends on what".

### Placement by element

| Element | Put it |
|---|---|
| Stakeholder, Driver, Assessment | Start (left or bottom) of the motivation chain |
| Goal, Outcome | End (top or right) of that chain; the point of the view |
| Principle, Requirement | Between goals and the core elements that realize them |
| Capability, Resource | Strategy band; capabilities as a nested grid |
| Value Stream | Horizontal chain of stages, left to right |
| Actor, Role, Collaboration | Above the behaviour they perform, or nest behaviour inside |
| Process, Event | In sequence, left to right |
| Function | Stable grouped blocks, not a sequence |
| Service | On the boundary between provider and consumer |
| Interface | On the edge of its owner, facing the consumer |
| Application Component | Application band; most connected one central |
| Data / Business Object, Artifact | Above or below its user; shared clusters between users, with links to the exact targets |
| Node, Device, System Software | Bottom; nest to show hosting |
| Communication Network, Path | Horizontal bar between or below nodes |
| Location, Grouping | Outer containers |
| Plateau, Work Package, Deliverable | Time axis, left to right |

## Additional patterns and relationship cues

| Question | Pattern | Direction | Main relationships |
|---|---|---|---|
| What supports this business? | Layered stack | bottom serves top | serving, realization, assignment |
| What happens, in what order? | Process chain; role lanes if useful | left → right | triggering, flow |
| How do applications exchange data? | Cooperation: sources left, consumers right, hub centre | left → right | flow, serving |
| What can we do? | Capability map: nested tiles, equal size, 2–3 levels | grid, no edges | nesting |
| Why are we changing? | Motivation tree | influences upward or left → right | influence, realization |
| What runs where? | Nested boxes: Location ⊃ Node ⊃ System Software ⊃ Artifact | containment | nesting, association |
| What is the information structure? | Hierarchy, general and whole on top | top → down | specialization, composition |
| How do we get there? | Plateaus in columns, work packages between | left → right | triggering, realization |
| Show end-to-end traceability | One narrow column per thread | bottom → top | realization, serving |

Do not mix patterns freely. The one common combination is horizontal bands (domains) with left-to-right sequence inside a band.

## Nodes

**Size and grid**
- Same type and same level means same size. Bigger reads as more important, so use size only on purpose. [COMMUNITY]
- Align centres and edges on a grid. [COMMUNITY]
- Starting values [CONVENTION]: box 120×55 px (wider for long names), 40 px between siblings, 60–80 px between bands, 10–20 px container padding.

**Labels** [CONVENTION unless noted]
- Short, centred, high contrast [COMMUNITY]. Nouns for structure ("Billing Engine"), verb phrases for behaviour ("Handle claim"), noun or verb-ing for services ("Payment processing").
- Never truncate. Widen the box.

**Shape and colour**
- Keep standard notation: square corners for structure, rounded for behaviour, cut corners for motivation. Keep type icons. [SPEC]
- Colour has no formal meaning [SPEC]. Domain colours are optional cues; in ArchiMate 4 examples Common is warm grey.
- Use one colour variable per view: domain, **or** change status, **or** scope. [CONVENTION]
- Back colour with a label or line style, for colour-blind readers and printing. [COMMUNITY]

**Nesting**
- Nesting replaces composition, aggregation or assignment lines and is usually easier for non-experts. [COMMUNITY]
- Keep ambiguous relationships such as realization explicit. Explain each containment style in the legend.
- Do not draw both the nest and the line.
- One meaning per container style; at most 3 levels. [CONVENTION]
- Keep them separate (no nesting) when the point is to contrast *what* with *how*. [COMMUNITY]
- Prefer whitespace to a Grouping box when spacing alone shows the group. [COMMUNITY]

**Repeated occurrences** [CONVENTION]: repeat a widely used element near distant users. Mark each extra occurrence `(copy)` in the view only. For a shared service, a single full-width bar can also avoid a fan of long lines.

## Edges

| Relationship | Notation [SPEC] | Place [CONVENTION] |
|---|---|---|
| Composition / Aggregation | filled / hollow diamond at whole | nest, or whole above parts |
| Assignment | dot at source, arrowhead at target | nest, or short vertical |
| Realization | dotted, hollow triangle | realizer below realized |
| Serving | solid, open arrow | provider below (or left of) consumer |
| Access | dotted; arrow shows recorded read/write mode | short vertical to the specific object; label the action |
| Influence | dashed, open arrow | toward the goal; add +/- only if known |
| Triggering | solid, filled arrow | left → right |
| Flow | dashed, filled arrow | left → right; **label what flows** |
| Specialization | solid, hollow triangle | general on top |
| Association | plain line | last resort; label it |

Draw relationships in their real semantic direction. Never reverse an arrow to make the layout nicer; move the nodes.

### Priorities, in order
1. **Fewer crossings.** By far the strongest factor in Purchase's 1997 study. [RESEARCH]
2. **The path the reader traces stays straight and uncrossed.** Path continuity helps tracing. [RESEARCH]
3. **Fewer bends.** A smaller but real effect. [RESEARCH]
4. **Orthogonal routing** for a tidy grid look. [CONVENTION; the 1997 study found no significant benefit from orthogonality]

If a crossing is unavoidable, cross at a wide angle and use line jumps. Shallow crossings are harder to follow. [RESEARCH]

### Rules [CONVENTION]
- Reorder siblings within a band (place each near the average position of its neighbours) before rerouting.
- No edge runs through a box, along a box border, or on top of another edge with a different meaning.
- Leave ports on the side facing the target; spread several ports evenly.
- Same-type edges into one target may merge into a shared trunk. Do not merge if the reader must tell sources apart.
- Use a junction (and/or) for real forks and joins, not just to tidy lines.
- Labels go on a straight segment near the middle, horizontal, never over another line.
- If one hub causes a star of lines, use a bar, a container relationship, or a matrix instead.
- Only display a derived shortcut when already supported by the model. Identify it in the legend; do not introduce it during layout.

### Line styling
Low-saturation lines when elements matter most; stronger colour when relationships are the message. [COMMUNITY] Highlight one path, and mute the rest.

## View metadata [COMMUNITY]

- Title with view type and scope.
- Legend for elements, relationships, colours and nesting meaning.
- Date or version, with status if useful.

## Automated layout [CONVENTION]

- Use a layered (Sugiyama-style) layout for directed views, never a force-directed layout.
- Constrain ranks by domain and aspect (ELK partitioning; `rank=same` in `dot`) so the engine cannot reorder bands.
- Semantic arrow direction and layout direction differ: for upward serving, set rank direction bottom-to-top, and handle left-to-right chains within a band.
- Treat nesting as compound nodes, not edges.
- Run placement, edge routing, label placement and overlap removal as separate checks, then inspect the rendered image.
- Keep positions stable between revisions so returning readers keep their bearings.

## Sources
- The Open Group, ArchiMate 4 Specification (C260, April 2026): https://publications.opengroup.org/c260
- Bizzdesign, changes in ArchiMate 4: https://bizzdesign.com/blog/archimate-4-changes
- Caplo, 3.2 to 4 mapping: https://caplo.ai/blog/archimate-4
- ArchiMate 101: https://archimate-community.pages.opengroup.org/workgroups/archimate-101/
- Purchase 1997, "Which aesthetic has the greatest effect on human understanding?": https://link.springer.com/doi/10.1007/3-540-63938-1_67
- Huang, eye-tracking study of edge crossings: https://arxiv.org/abs/0810.4431
