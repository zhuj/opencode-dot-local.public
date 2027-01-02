# SAFe framework and ontology audit

Reviewed **30 November 2026** against the public official framework site and the
repository's `safe@1.0.0` vocabulary. This is a source-backed review of the
editor's modeling vocabulary, not a claim that SAFe publishes a formal
node/relationship metamodel or that this editor is certified by Scaled Agile.

## Scope and source access

The [framework home](https://framework.scaledagile.com/) exposes a Big Picture
tab with Core and AI-Native choices, plus five discipline tabs. It separately
links the earlier SAFe 6.0 configurations. The
[knowledge base](https://framework.scaledagile.com/safe-knowledge-base/) was
checked against the editor's navigation: five disciplines, 27 published
competencies, 13 announced competencies, and 23 AI-Native topic links remain
represented. Navigation topics are documentation facets, not new business
object types. Community contributions retain their separate attribution.

All five discipline overviews and the public portions of the 16 distinct
AI-Native articles below were read. Shared articles on business value,
foundations, portfolio leadership, and products/solutions were also read.
Many article bodies require sign-in after their introductions, summaries or
takeaways; those gated sections were not inspected. The AI-Native index's
Business Owners link resolves to the AI-Native ART article. Direct retrieval
of Customer Centricity, Development Value Streams, the SAFe Requirements
Model, and Operating Value Streams for Large Solution Development failed.
The accessible discipline overviews and Features and Capabilities article
provided the evidence used for the related changes instead.

## Result

The existing **129 canonical node types** cover the modeled concepts in the
reviewed material. No node types were added. The audit adds one relationship,
`approves`, bringing the unified catalog to **42 relationship types**, and
adds **29 explicit ordered endpoint pairs** in total. These are editor
representations of the cited propositions, not inferred semantics from an
illustration's layout or arrows.

The new relation represents approval **responsibility**. It does not execute an
approval, grant application permissions, or change an outcome's status. Role
kind and context still determine who is responsible in a real organization;
the generic `safeRole` endpoint is not an authorization rule.

| Correction | Exact modeled addition | Evidence |
| --- | --- | --- |
| Outcome creation and approval are separate responsibilities | `safeRole → approves → portfolioOutcome / artOutcome / piOutcome / teamOutcome`; `safeRole → setsOutcome → portfolioOutcome / artOutcome / piOutcome` | [ART Outcomes](https://framework.scaledagile.com/ain-safe-art-outcomes), public scope/horizon/creator/approver table |
| Published leadership roles can be selected | Add `Enterprise Executives` and `ART Leadership` to unified `safeRole.kind` | [ART Outcomes](https://framework.scaledagile.com/ain-safe-art-outcomes) and [Portfolio Leadership](https://framework.scaledagile.com/portfolio-leadership) |
| Portfolio responsibility and strategy parts are explicit | `safeRole → owns → portfolioStrategy / portfolioVision / investmentStrategy / leanGovernance`; `portfolioStrategy → includes → portfolioOutcome / investmentStrategy` | [LPM](https://framework.scaledagile.com/lean-portfolio-management-discipline/), [Portfolio Leadership](https://framework.scaledagile.com/portfolio-leadership), [Portfolio Outcomes and Investment Strategy](https://framework.scaledagile.com/ain-safe-portfolio-outcomes-and-investment-strategy) |
| AI governance has accountable roles | `safeRole → owns → aiGovernance` | [AI Governance and Ethics](https://framework.scaledagile.com/ain-safe-ai-governance-and-ethics), public portfolio-leadership/VMO responsibility |
| A pipeline can contain its reusable components | `art → owns → aiInnovationPipeline`; `aiInnovationPipeline → includes → aiWorkflow / embeddedPolicy / evidence / insight / sharedPlatform` | [AI Innovation Pipeline](https://framework.scaledagile.com/ain-safe-ai-innovation-pipeline), public explanation of ART management and pipeline components |
| AI teams participate in ART planning and learning | `agileTeam → participatesIn → piOutcomePlanning / senseAndRespond` | [PI Outcome Planning](https://framework.scaledagile.com/ain-safe-pi-outcome-planning) and [Sense and Respond](https://framework.scaledagile.com/ain-safe-sense-and-respond), public participant descriptions |
| The ART feedback event inspects measures and records decisions | `senseAndRespond → reviews → metric`; `senseAndRespond → produces → aiDecision` | [Sense and Respond](https://framework.scaledagile.com/ain-safe-sense-and-respond), public event agenda; `aiDecision` remains the editor's existing decision-record type |
| Agent grounding includes purpose and environment | `aiAgent → uses → intent / context` | [Intent, Specifications, and Context](https://framework.scaledagile.com/ain-safe-intent-specifications-context), public shared grounding for people and agents |
| Value streams can deliver products as well as solutions | `developmentValueStream → delivers → product` | [Products and Solutions](https://framework.scaledagile.com/solution/), public development-value-stream context |
| Large solutions can express value-stream intent and aligned roadmaps | `developmentValueStream → defines → solutionIntent`; `roadmap → alignsTo → roadmap` | [Large Solution Integration and Delivery](https://framework.scaledagile.com/large-solution-integration-and-delivery-discipline/), public description of nested/networked value-stream coordination |

Two descriptions are made more precise in unified refinements: `teamOutcome`
contributes to the ART's **PI outcomes**, and `capability` describes
large-solution functionality, often across multiple ARTs, sized for a PI.
The latter follows [Features and Capabilities](https://framework.scaledagile.com/features-and-capabilities/).

## Compatibility and interpretation

- Keep all canonical identifiers and the three legacy aliases:
  `aiNativeArt → art`, `aiNativeTeam → agileTeam`, and
  `outcomeRoadmap → roadmap`.
- Leave the legacy `safe-core` and `safe-ai` declarations unchanged. The new
  roles and relationships extend only the unified `safe` vocabulary.
- Keep Core and AI-Native operating-model properties and event names distinct.
  Core PI objectives are not silently converted into AI-Native outcomes.
- Preserve native `safe_*` records and their display mappings. Native
  observations and assignments do not acquire guessed modeled counterparts.
- Treat the outcome hierarchy as traceability, not an inferred reporting line.
  Outcomes, releases, realized value and ROI remain distinct records.
- Do not convert every heading, competency, operating-model dimension, diagram
  motif or typical team size into a new node type or mandatory validation rule.

## Official reading ledger

Access descriptions refer to the review above, not to a promise of complete
access to the publisher's knowledge base. Page dates can remain unchanged
while article text evolves; the review date identifies this observation.

| Official source | Access observed |
| --- | --- |
| [Lean Portfolio Management](https://framework.scaledagile.com/lean-portfolio-management-discipline/) | Public overview and competency list |
| [Team and Technical Agility](https://framework.scaledagile.com/team-and-technical-agility-discipline/) | Public overview and competency list |
| [Product Development Flow](https://framework.scaledagile.com/product-development-flow-discipline/) | Public overview and competency list |
| [Large Solution Integration and Delivery](https://framework.scaledagile.com/large-solution-integration-and-delivery-discipline/) | Public overview and competency list |
| [Leadership and Culture](https://framework.scaledagile.com/leadership-and-culture-discipline/) | Public overview and competency list |
| [Outcome-Driven Product Development](https://framework.scaledagile.com/ain-safe-outcome-driven-product-development-in-ai-native-safe) | Public introduction/summary; further body gated |
| [ART Outcomes](https://framework.scaledagile.com/ain-safe-art-outcomes) | Public introduction, responsibility table and takeaways; further body gated |
| [PI Outcome Planning](https://framework.scaledagile.com/ain-safe-pi-outcome-planning) | Public introduction/summary/takeaways; further body gated |
| [Sense and Respond](https://framework.scaledagile.com/ain-safe-sense-and-respond) | Public introduction/summary/takeaways; further body gated |
| [AI-Native Teams](https://framework.scaledagile.com/ain-safe-ai-native-teams) | Public introduction/summary/takeaways; further body gated |
| [AI-Native ART](https://framework.scaledagile.com/ain-safe-ai-native-art) | Public introduction/summary/takeaways; further body gated |
| [AI Value Architect](https://framework.scaledagile.com/ain-safe-ai-value-architect) | Public introduction/summary/takeaways; further body gated |
| [Intent, Specifications, and Context](https://framework.scaledagile.com/ain-safe-intent-specifications-context) | Public introduction and intent explanation; further body gated |
| [Curated Data](https://framework.scaledagile.com/ain-safe-curated-data) | Public definition, qualities and takeaways; further body gated |
| [AI Innovation Pipeline](https://framework.scaledagile.com/ain-safe-ai-innovation-pipeline) | Public stages/components and takeaways; further body gated |
| [AI Governance and Ethics](https://framework.scaledagile.com/ain-safe-ai-governance-and-ethics) | Public governance areas/accountability; further body gated |
| [Portfolio Outcomes and Investment Strategy](https://framework.scaledagile.com/ain-safe-portfolio-outcomes-and-investment-strategy) | Public definition, strategy parts and takeaways; further body gated |
| [Product Vision and Roadmap](https://framework.scaledagile.com/ain-safe-product-vision-and-roadmap) | Public vision/roadmap introduction; further body gated |
| [Return on Investment](https://framework.scaledagile.com/ain-safe-return-on-investment) | Public forecast/actual and economics introduction; further body gated |
| [Go-to-Market](https://framework.scaledagile.com/ain-safe-go-to-market/) | Public strategy/cycle introduction; further body gated |
| [AI-Native Implementation Roadmap](https://framework.scaledagile.com/ai-native-safe-implementation-roadmap/) | Public five-phase summary; detailed phase bodies gated |
| [Business Value](https://framework.scaledagile.com/business-value) | Public definition and introduction |
| [Mindset, Core Values and Principles](https://framework.scaledagile.com/lean-agile-mindset-safe-core-values-safe-principles/) | Public foundation overview |
| [Portfolio Leadership](https://framework.scaledagile.com/portfolio-leadership) | Public responsibilities/collaboration introduction; further body gated |
| [Products and Solutions](https://framework.scaledagile.com/solution/) | Public definition and value-stream context; further body gated |
| [Features and Capabilities](https://framework.scaledagile.com/features-and-capabilities/) | Public definitions and decomposition explanation; further body gated |

## Visual-reference inventory

These are the seven interactive image URLs actually referenced by the
official homepage at review time. They establish which current picture or
discipline was used as a visual reference; they are not a formal notation
catalog. The ontology audit verified the links. The separate visual review
inspects the images and develops original small geometric glyphs.

| Tab / variant | Homepage image |
| --- | --- |
| Big Picture — Core | [Core-SAFe-1.svg](https://framework.scaledagile.com/wp-content/uploads/2026/06/Core-SAFe-1.svg) |
| Big Picture — AI-Native | [AI-Native-SAFe-BP-HP-summit-2.svg](https://framework.scaledagile.com/wp-content/uploads/2026/09/AI-Native-SAFe-BP-HP-summit-2.svg) |
| Lean Portfolio Management | [LPM_discipline_keystone.svg](https://framework.scaledagile.com/wp-content/uploads/2025/09/LPM_discipline_keystone.svg) |
| Team and Technical Agility | [TTA_discipline_keystone_adj.svg](https://framework.scaledagile.com/wp-content/uploads/2025/09/TTA_discipline_keystone_adj.svg) |
| Product Development Flow | [PDF_discipline_keystone.svg](https://framework.scaledagile.com/wp-content/uploads/2025/09/PDF_discipline_keystone.svg) |
| Large Solution Integration and Delivery | [LSID-patterns-discipline-keystone-summit.svg](https://framework.scaledagile.com/wp-content/uploads/2026/09/LSID-patterns-discipline-keystone-summit.svg) |
| Leadership and Culture | [LC_discipline_keystone-2.svg](https://framework.scaledagile.com/wp-content/uploads/2026/03/LC_discipline_keystone-2.svg) |

The [official poster page](https://framework.scaledagile.com/posters/) states
conditions for unchanged use and restrictions on modifications/derivatives.
Product icons should therefore be original geometric interpretations of the
concepts, not extracted, cropped or recolored publisher paths. Poster
proximity, decorative shapes, colors and arrows alone do not establish model
types, mandatory workflow, relationship direction or approval authority.

## Validation

`src/subsystems/safe/vocabulary/__tests__/framework-audit.test.ts` checks every
added ordered pair, rejects unsupported approval endpoints and accidental
cross-products, checks the unchanged canonical inventory/aliases and separate
legacy operating models, and verifies reference integrity and pair
deduplication. The existing native-display regression tests cover the
unchanged native/model boundary. These two files pass together (8 tests).
