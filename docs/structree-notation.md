# Structree shapes and colors

Native Structree objects use a consistent visual notation: **color identifies
the family; shape, mark, and type label identify the object type**. The object
name remains the main caption. A type label stays beneath it, including when the
name wraps onto another line.

Open **View settings → Structree shapes & colors** for the legend. This section
starts collapsed and is available when the current model supports native
Structree types. It shows the families and the types available in that model,
without placing a permanent legend over the diagram.

The editor gallery below uses example native source records, including a
selected Project, authored status badges, and a compact acceptance-criteria node.

![Native Structree objects in the editor](assets/structree-notation.png)

The [legend on a narrow screen](assets/structree-notation-legend.png) shows the
same families inside the scrolling View settings menu.

## Family palette

Soft fills distinguish related objects while the darker borders and marks make
their forms visible. The default title and type-label ink is `#172B4D`.

| Family | Types | Fill | Border and mark |
| --- | --- | --- | --- |
| Project | Project | `#E8EDF4` | `#52657C` |
| Intent and requirements | Project goal, PRR, Scenario acceptance criteria | `#FFF0CB` | `#947016` |
| Delivery | Feature, Scenario | `#E4EEFC` | `#466DAB` |
| Decisions and agreements | ADR, Contract | `#F0E7F8` | `#79529A` |
| Structure | Interface, Entity | `#DEF1EF` | `#357C77` |
| Experiments | Experiment, Experiment run | `#FBE8DC` | `#A15E37` |
| Verification | Unit test, Scenario test, Acceptance test | `#E5F0DF` | `#557942` |

Type identity uses several cues together. The text label and mark remain useful
when colors are difficult to distinguish or a diagram is printed in grayscale.
An explicit appearance override retains its supplied fill and border; dark
fills use contrasting light text. Transparent fills are read against the light
diagram surface.

## Object forms

| Object type | Family | Shape | Mark |
| --- | --- | --- | --- |
| Project | Project | Solid folder with a top tab | Folder |
| Project goal | Intent and requirements | Ellipse | Target rings |
| PRR | Intent and requirements | Document with a gently waved bottom | Document lines |
| Feature | Delivery | Rounded rectangle | Layered cards |
| Scenario | Delivery | Straight rectangle with a leading rule | Three connected steps |
| Scenario acceptance criteria | Intent and requirements | Rounded rectangle | Neutral list boxes and lines |
| ADR | Decisions and agreements | Document with a gently waved bottom | `ADR` |
| Contract | Decisions and agreements | Rectangle with a header division | Agreement lines |
| Interface | Structure | Component with two connector tabs | Connector |
| Entity | Structure | Rectangle with a header division | Attribute table |
| Experiment | Experiments | Shallow hexagon | Flask |
| Experiment run | Experiments | Document with a gently waved bottom | Run report |
| Unit test | Verification | Shallow hexagon | `U` |
| Scenario test | Verification | Shallow hexagon | `S` |
| Acceptance test | Verification | Shallow hexagon | `A` |

The three test types intentionally share a family and silhouette. Their
`U`, `S`, and `A` marks identify verification scope. The list mark on acceptance
criteria contains no completion ticks. An Entity uses an attribute-table mark,
so its appearance does not imply that it is a database. An ADR remains a record
rather than using a flowchart decision diamond.

## Selection and status

Selecting an object adds an outer ring and editing handles. The family fill and
border stay recognizable. Hover emphasis also preserves the object's type
color.

An authored status appears in a separate neutral, labeled badge when there is
room. An absent status does not acquire a default value. Status text can be
shortened to fit a small badge; use the object's details to read the full value.
Compact palette symbols omit status badges.

Native records supply their own status or verdict:

| Native record | Badge value comes from |
| --- | --- |
| PRR | `requirements.status` |
| ADR | `decision.status` |
| Experiment run | `verdict` |

These values are displayed without editing the source record. A run's verdict
belongs to that run: it does not set the status of a linked test definition or
acceptance criterion. The full authored value remains available in the object's
details even when a compact diagram node cannot show its badge.

The sage verification color identifies a test object; it does not mean that the
test passed. Likewise, a requirement's acceptance status is distinct from its
implementation or verification results. Type identity stays stable when status
changes.

## Presentation modes, previews, and export

Native Structree objects keep these forms and colors in all three presentation
modes:

| Presentation mode | Native Structree objects | Named slots |
| --- | --- | --- |
| Subsystem | Structree type notation | Hidden |
| Structree | The same type notation | Collapsed initially |
| Structree with slots | The same type notation | Expanded initially |

The two Structree presentation modes continue to show other vocabularies as
generic source cards. Changing the presentation mode does not change source
objects, relationships, view membership, saved node bounds, or saved routes.
The mode remains a browser preference. See the
[visual editor guide](visual-editor.md#global-display-mode) for slot controls
and presentation settings.

The canvas, object and relationship previews, diagram thumbnails, and SVG output
share the native Structree shape and mark definitions. The creation palette
uses compact versions of the same filled silhouettes. Full previews include
names, type labels, and authored statuses as space permits. Editor selection
and editing controls are transient and do not become source-object styling.

## Native types and compatibility

This notation applies to the 15 native Structree types listed above. The older
seven-type Structree diagram profile keeps its existing appearance. Other
subsystems, custom source vocabularies, annotations, view references, and
unknown future types retain their own rendering behavior.

The appearance system uses native type identity, rather than matching a display
name such as “Feature.” A similarly named object in another subsystem therefore
does not acquire Structree styling.

## Browser regression

Run `CHROMIUM_PATH=/path/to/chromium bun run smoke:structree-notation` to build
the editor and exercise the native gallery, palette, selection, presentation
modes, status badges, and keyboard-accessible legend. The regression also checks
that these presentation interactions preserve source bytes and saved geometry.
