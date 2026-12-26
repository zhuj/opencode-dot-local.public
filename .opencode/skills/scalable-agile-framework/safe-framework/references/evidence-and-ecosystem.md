# Evidence, adjacent approaches, and projects

Checked **2026-11-27**. Use this as a capability map, not an endorsement or purchasing recommendation. Recheck availability, features, licenses, and deployment requirements before selection.

## Contents

- [Use empirical evidence carefully](#use-empirical-evidence-carefully)
- [Tool and project map](#tool-and-project-map)
- [Evaluate fit before integration](#evaluate-fit-before-integration)
- [Combine approaches deliberately](#combine-approaches-deliberately)
- [Read official collateral](#read-official-collateral)

## Use empirical evidence carefully

Putta, Paasivaara, and Lassenius's financial-corporation case used 24 interviews with 27 participants. It describes perceived benefits and challenges, including value-stream/ART misalignment and competing project priorities. It is a single qualitative study; use it to formulate diagnostic questions, not forecast an effect size. [F26](sources.md#f26)

The SME multiple-case study provides another contextual perspective. Its public abstract does not justify imposing a large enterprise structure on every small organization. [F27](sources.md#f27)

Publisher-hosted Philips and Dutch Tax and Customs Administration accounts illustrate healthcare engineering and government service settings. Treat reported gains as customer/vendor reports with selection and attribution limits. Do not transfer a headline percentage into a business case without local evidence. [F28](sources.md#f28), [F29](sources.md#f29)

Original evidence worksheet:

| Question | Record |
| --- | --- |
| What was studied? | Organization, product/domain, scale, operating model, period |
| How was it measured? | Interviews, survey, operational records, comparison, definitions |
| What changed together? | Staffing, tools, leadership, product scope, market conditions |
| Which results were observed? | Separate perception, measured association, and causal inference |
| What failed or remained hard? | Dependencies, overhead, authority, quality, adoption |
| What can transfer? | A mechanism or diagnostic hypothesis with explicit conditions |

The sources examined do not establish a controlled comparative benefit estimate for the 2026 AI-Native operating model. Official launch claims and design rationale are not substitute empirical outcome evidence.

## Tool and project map

| Project/product | Relevant capability | Qualification | Source |
| --- | --- | --- | --- |
| Azure Boards | Team/backlog/board configuration and reporting | Microsoft mapping still uses older Program/PI vocabulary; map semantics explicitly | [F30](sources.md#f30) |
| OpenProject | Work packages, relations, boards, roadmap/portfolio modeling | Official SAFe guide; inspect actual shipped features and edition, including PI support | [F31](sources.md#f31) |
| OpenProject source | Self-hostable project-management implementation | Repository license reported GPL-3.0; verify selected revision and dependencies before reuse | [F32](sources.md#f32) |
| Microsoft Azure DevOps MCP | Agent access to Azure DevOps functions | MIT repository; connector capability, not an autonomous SAFe decision authority | [F33](sources.md#f33) |
| Apache DevLake | Engineering/delivery data integration and analytics | Apache-2.0 project; complementary measurement, not a complete SAFe implementation | [F34](sources.md#f34) |
| piplanning.io | Commercial PI planning/execution collaboration | Assess fit, integration, and access independently of framework adoption | [F36](sources.md#f36) |
| Jira Align | Commercial strategy-to-delivery coordination | Vendor product supports several frameworks; it does not define current SAFe | [F37](sources.md#f37) |
| DORA guidance | Software delivery performance measurement | Current five-measure model; use service context and precise definitions | [F35](sources.md#f35) |

**Retired:** CoFund and SAFe Collaborate were decommissioned on 2025-11-04. Do not recommend them based on old course notes. Participatory budgeting remains an LPM activity; a retired application is not a retired practice. [F38](sources.md#f38)

No code was imported from these projects into the skills. A source link and license label are not a complete license audit.

## Evaluate fit before integration

Use a small end-to-end scenario before selecting or reconfiguring a system:

1. Model one outcome, investment hypothesis, feature, story, NFR, dependency, and evidence link.
2. Confirm how identity, ownership, hierarchy, nonhierarchical relationships, and history are represented.
3. Verify views for team, ART, portfolio, and solution coordination without duplicating the source records.
4. Demonstrate capacity and dependency changes; inspect whether rollups double-count shared work.
5. Verify what a "done" state means: development completion, integration, release, adoption, or evaluated value.
6. Evaluate permissions, data residency, retention, export, API limits, and recovery using the intended deployment.
7. For agents, separate read/analyze/draft actions from authorized mutations and binding decisions. Use reviewable artifacts and normal account permissions.
8. Preserve the minimal traceability schema if the tool cannot represent a concept directly. Document the mapping and its loss of fidelity.

Do not install infrastructure, connect accounts, import organizational data, or send messages merely because this skill lists a tool. Carry out such work only within the actual user's authorization and environment.

## Combine approaches deliberately

The following is an original responsibility comparison, not an official conformance mapping:

| Approach | Useful contribution | Boundary to preserve |
| --- | --- | --- |
| Team Scrum | Team goals, inspection, adaptation | Does not itself decide enterprise investment or multitrain governance |
| Kanban | Explicit workflow, WIP, service/flow policies | Does not imply removal of necessary alignment or customer feedback |
| Product discovery / Lean experiments | Test demand and consequential assumptions | Delivery completion alone does not validate a hypothesis |
| DevOps / delivery engineering | Integrate, validate, deploy, operate, learn | A pipeline cannot resolve conflicting portfolio authority |
| Team Topologies concepts | Boundaries, service relationships, cognitive load | A design lens, not a mandatory SAFe organization chart |
| OKRs | Express direction and measurable outcomes | Avoid cascading identical metrics or treating a target as causal evidence |
| TOGAF / enterprise architecture practice | Architecture governance and stakeholder concerns | Avoid turning all architecture activity into a prerequisite phase gate |
| ArchiMate / C4 / domain models | Explain selected structure and relationships | Use valid notation for the intended view; SAFe does not require one modeling language |
| ADRs | Preserve consequential choices and rationale | Decision records are selective; not every ticket needs one |
| MBSE / assurance practice | Model, trace, verify, and reason about complex systems | Models and generated reports need validation against the real system |

Use primary documentation and available specialist skills when exact notation, rules, or implementation details matter. Do not invent an official equivalence between SAFe artifacts and another standard's metamodel.

## Read official collateral

Use the official poster and knowledge-base indexes to locate current Core/AI-Native Big Pictures, roadmap posters, discipline views, government variants, white papers, and executive guides. [F03](sources.md#f03), [F04](sources.md#f04)

Choose a collateral item by question: strategy/funding, engineering/assurance, people/change, product/market, government/procurement, or AI transition. Record edition, source status, and whether the actual file/transcript was examined. Older presentations remain useful for historical concepts, but do not establish current naming or event rules.

The research attempted current poster PDF links and presentations resources; several were fetch-restricted. Public index coverage and text excerpts do not amount to a full visual review or complete courseware access. The coverage catalogue records those gaps. Link the originals instead of redistributing protected images or reconstructing licensed training material.
