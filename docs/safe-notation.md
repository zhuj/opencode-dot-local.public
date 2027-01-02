# SAFe diagram notation

SAFe elements use the editor's shared visual style: pale fills, stronger outlines, dark navy labels, and compact vector symbols. Seven families make a large model easier to scan without assigning a different color to every palette category. The full type caption remains the primary identifier; related types can deliberately share a symbol.

This is an editor notation for the repository's SAFe vocabulary. It is not an official SAFe poster or a claim that SAFe specifies these diagram colors and shapes.

## Color families

| Family | Fill | Outline and symbol | Examples |
| --- | --- | --- | --- |
| Scope and organization | `#E8EDF4` | `#52657C` | Enterprise, Portfolio, Agile Release Train, Agile Team, SAFe Role |
| Strategy and outcomes | `#FFF0CB` | `#947016` | Portfolio Vision, Strategic Theme, Objective, PI Objective, Portfolio Outcome |
| Work and backlogs | `#E4EEFC` | `#466DAB` | Epic, Capability, Feature, Story, Enabler, backlogs |
| Systems and flow | `#DEF1EF` | `#357C77` | Product, Solution, value streams, delivery pipelines, Curated Data, AI Agent |
| Coordination and governance | `#F0E7F8` | `#79529A` | Planning Interval, Iteration, Roadmap, Risk, AI Governance and Ethics, AI Decision Record |
| Discovery and evidence | `#FBE8DC` | `#A15E37` | Hypothesis, Experiment, Prototype, Evidence, Insight, Customer Research |
| Quality and measures | `#E5F0DF` | `#557942` | Test Case, Built-In Quality, Key Result, Metric, Human Review, AI Evaluation |

AI concepts reuse the family that describes their purpose. For example, an AI Agent is a system element, an AI Risk is a governance element, and an AI Evaluation is an assurance element. Risk uses a caution symbol within the governance family rather than a permanent red alert fill.

## Forms, symbols, and type labels

Existing SAFe outer shapes are preserved: groups, rounded cards, rectangles, ellipses, diamonds, hexagons, components, documents, events, parallelograms, and cylinders retain their current meanings. Compact symbols add recognition within those shapes. They do not change the type, its properties, or allowed relationships.

The implementation maps every one of the 129 canonical types explicitly in `src/diagrams/safe-notation.ts`. It also recognizes the legacy `aiNativeArt`, `aiNativeTeam`, and `outcomeRoadmap` IDs. These aliases share the canonical appearance of ART, Agile Team, and Roadmap while retaining their legacy type labels.

### Motifs informed by official framework images

The official images listed below were inspected as visual references. The editor's symbols are newly drawn line geometry; no poster SVG paths, embedded images, or copied compositions are included in the renderer.

| Reference motif | Editor types | Symbol treatment |
| --- | --- | --- |
| Enterprise buildings; portfolio and leadership groups | Enterprise, Portfolio, SAFe Role | Building group, nested folder, person |
| Train; human team | Agile Release Train, Solution Train, Agile Team | Train outline and wheels; people with a surrounding collaboration arc |
| Binoculars | Portfolio Vision, Product Vision | Two connected lenses |
| Folded map | Roadmap, Implementation Roadmap | Three map panels |
| Target; strategy list and funding chart | Strategic Theme, objectives, outcomes, strategies, budgets | Target rings, a list with a chart, or a pie chart |
| Stacked work cards; columns | Epic, backlogs, planning boards, Portfolio Kanban | Layered cards, bounded backlog rows, or board columns |
| Product cube; flow chevrons | Product, Solution, value streams | Cube forms and repeated forward chevrons |
| Delivery loop; pipeline stages | Continuous Delivery Pipeline, DevOps, AI Innovation Pipeline | Continuous loop or five connected stage blocks |
| Data funnel; structured grounding information | Curated Data, Intent, Specification, Context | Funnel, focus mark, document, or stacked information layers |
| Human and robotic participants | AI-Empowered Agility, Agile Team, AI Agent | Separate human and robot forms; the team symbol remains human |
| Cadence, planning targets, pulse | Planning Interval, PI Outcome Planning, Sense and Respond | Calendar, target cycle, pulse within a cycle |
| Innovation, learning, marketing | Product Innovation, Learning Plan, Marketing Campaign | Light bulb in a package, open book, megaphone |

Some useful model concepts do not have a distinct standalone icon in the inspected overview images. Their editor symbols are supplemental design choices: a question mark for Hypothesis, a flask for Experiment, a linked record for Evidence, a caution triangle for Risk, a person with a magnifier for Human Review, and a chip with a magnifier for AI Evaluation. Test Case and Definition of Done use empty checklist boxes, which do not imply a passing result.

### Source imagery

The references were inspected on 2026-11-30 from the [SAFe framework home page](https://framework.scaledagile.com/):

| Reference | Official image |
| --- | --- |
| Core SAFe | [Core SAFe overview](https://framework.scaledagile.com/wp-content/uploads/2026/06/Core-SAFe-1.svg) |
| AI-Native SAFe | [AI-Native SAFe overview](https://framework.scaledagile.com/wp-content/uploads/2026/09/AI-Native-SAFe-BP-HP-summit-2.svg) |
| Lean Portfolio Management | [LPM discipline](https://framework.scaledagile.com/wp-content/uploads/2025/09/LPM_discipline_keystone.svg) |
| Team and Technical Agility | [TTA discipline](https://framework.scaledagile.com/wp-content/uploads/2025/09/TTA_discipline_keystone_adj.svg) |
| Product Development Flow | [PDF discipline](https://framework.scaledagile.com/wp-content/uploads/2025/09/PDF_discipline_keystone.svg) |
| Large Solution Integration and Delivery | [LSID discipline](https://framework.scaledagile.com/wp-content/uploads/2026/09/LSID-patterns-discipline-keystone-summit.svg) |
| Leadership and Culture | [Leadership and Culture discipline](https://framework.scaledagile.com/wp-content/uploads/2026/03/LC_discipline_keystone-2.svg) |

The [official poster page](https://framework.scaledagile.com/posters/) describes the conditions for using SAFe graphics. The original symbols in this editor keep those source illustrations separate from its implementation. The [framework audit](glsp/research/safe-framework-audit-2026-11-30.md) records the accompanying vocabulary review.

## Identity, authored qualifications, and state

The native appearance is scoped to the `safe`, `safe-core`, and `safe-ai` namespaces. A custom type named “Feature” or “Portfolio” does not acquire SAFe styling merely because its label matches. Explicit presentation overrides remain available through the shared renderer.

Core and AI-Native teams and trains keep the same base shape and family color. The authored `operatingModel` value provides their Core or AI-Native qualification. Legacy AI-Native type IDs also preserve that authored identity. Role, event, team activity, and pipeline-stage `kind` values can provide more specific captions without creating new model types.

Type colors do not change when work becomes active, blocked, approved, or complete. A selection indicator and any actual status label are separate from the element's family appearance. An AI evaluation symbol does not indicate a successful evaluation; a test symbol does not indicate a passed test. Likewise, the directed, dashed `Approves` relationship expresses approval responsibility from a role to an outcome. Drawing that relationship does not change status, grant permissions, or record an approval decision.

The shared symbol geometry is usable at both node and palette sizes. Related concepts retain their full type labels or accessible descriptions when a compact glyph alone would be ambiguous. These defaults are presentation metadata; the SAFe vocabulary and its semantic constraints remain the authority for what can be modeled.
