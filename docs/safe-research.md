# SAFe research and design rationale

Research checked on 2026-11-25. The framework and tooling sections describe
published guidance and observed implementations. The repository mapping is a
design recommendation. Use the repository's subsystem and editor documentation
to confirm what the current build exposes.

## Core and AI-Native SAFe

Scaled Agile publishes Core SAFe and AI-Native SAFe side by side. Both organize
teams around value and use recurring Planning Intervals (PIs). Core PI Planning
aligns the Agile Release Train (ART) around a shared mission and produces team
PI objectives and an ART planning board showing feature delivery dates and
dependencies. At the end of the PI, Inspect and Adapt produces actionable
improvements that the ART can take into the next planning interval.
[Framework](https://framework.scaledagile.com/#ai-native-safe) ·
[PI Planning](https://framework.scaledagile.com/pi-planning) ·
[Inspect and Adapt](https://framework.scaledagile.com/inspect-and-adapt/)

AI-Native SAFe shifts the cadence toward continuous adaptation against measurable
outcomes. A one-day PI Outcome Planning event establishes PI and team outcomes
and identifies key milestones. A two-hour Sense and Respond event each iteration
brings together feedback, the system demo, and adjustments. The outcome tree
links portfolio, ART, and team outcomes across annual and PI horizons. Keep
key results and their observations linked to the work expected to influence
them. Delivery evidence and measured customer or business results answer
different questions.
[PI Outcome Planning](https://framework.scaledagile.com/ain-safe-pi-outcome-planning) ·
[Sense and Respond](https://framework.scaledagile.com/ain-safe-sense-and-respond/) ·
[ART Outcomes](https://framework.scaledagile.com/ain-safe-art-outcomes)

The AI Innovation Pipeline uses experiments and prototypes to generate learning,
and features and enablers to deliver value. Its reusable components include
workflows, embedded policies, evidence, and shared platforms. In dot-local,
agents can assemble context, identify missing links, draft outcomes and plans,
and summarize evidence for review. Record the source, metric, and date when
reporting results. Keep commitment, risk acceptance, and interpretation of
results with the responsible people.
[AI Innovation Pipeline](https://framework.scaledagile.com/ain-safe-ai-innovation-pipeline) ·
[Intent, Specifications, and Context](https://framework.scaledagile.com/ain-safe-intent-specifications-context) ·
[AI-Native SAFe](https://framework.scaledagile.com/ai-empowered-agility/)

## Mapping to dot-local

The repository model adds planning context to the existing object graph. A
portfolio, value stream, ART, and team establish ownership and scope. PIs and
iterations capture cadence. An objective can represent a Core PI objective or
an AI-Native outcome or key result, with hierarchy and evidence links. A risk
captures uncertainty and its disposition. An assignment places a canonical
feature or work item into a plan. An optional capability groups work that
spans ARTs. Scaled Agile sizes features for delivery by one ART within a PI
and allows them to originate directly in an ART or from larger work.
[Features and Capabilities](https://framework.scaledagile.com/features-and-capabilities/) ·
[Epics](https://framework.scaledagile.com/epic)

Use existing project and goal records for strategic context, feature records
for planned functionality, and work items and tasks for execution. Keep
execution status and dependency edges on their canonical records. Reference
existing queues, decisions, evidence, and tests where they explain an
assignment or outcome. A board can then derive its plan from assignment,
cadence, and dependency links. Keep capabilities and iterations optional. The
current ART model requires a project, development value stream, and portfolio;
the subsystem guide documents that starting hierarchy. When evaluating an improvement,
link the finding and supporting evidence to the existing backlog item that
owns the follow-up.

### Decision and measurement fields

- **WSJF** ranks comparable candidates by `(user and business value + time
  criticality + risk reduction or opportunity enablement) / job size`.
  Record the inputs, their scale, and whether an estimate is missing. Require
  a positive size and derive scores from current estimates. Use the ranking
  to inform sequencing alongside capacity and dependency constraints.
  [Weighted Shortest Job First](https://framework.scaledagile.com/wsjf)
- **ROAM** is a decision about a risk. Resolved means the concern has been
  addressed. Owned assigns a person to handle it. Accepted records an
  acknowledged risk. Mitigated records a plan to reduce the impact. An
  untriaged risk can await a disposition. Capture an owner or mitigation
  action when the disposition calls for one.
  [ART Risk Board](https://help.piplanning.io/en/articles/248212-art-risk-board)
- **Core PI objectives** express business or technical intent and link to
  supporting work. Mark each objective as committed or uncommitted. An
  uncommitted objective can still be planned when delivery depends on an
  uncertain condition. Store planned business value separately from the
  actual value assessed by Business Owners after delivery. If reporting flow
  predictability, piplanning.io divides scored actual value from committed
  and achieved uncommitted objectives by planned value for committed
  objectives. Display an undefined result when the denominator is zero and
  identify partial scoring.
  [Writing PI Objectives](https://scaledagile.com/blog/your-guide-to-writing-great-iteration-and-pi-objectives/) ·
  [Flow Predictability](https://help.piplanning.io/en/articles/636636-metrics-flow-predictability-graph)
- **AI-Native key results** can retain a baseline, target, dated observations,
  and evidence. Keep their measurements separate from Core business-value
  scores and WSJF estimates.
  [Outcome-Driven Product Development](https://framework.scaledagile.com/ain-safe-outcome-driven-product-development-in-ai-native-safe/)

## Tool and workflow precedents

| Precedent | What it shows | Scope for dot-local |
| --- | --- | --- |
| Scaled Agile [piplanning.io](https://piplanning.io/) | PI planning with feature dates, dependency objects, and a risk board. | A reference for a local board. |
| Microsoft [Azure Boards SAFe guide](https://learn.microsoft.com/en-us/azure/devops/boards/plans/safe-configure-boards) and [Azure DevOps MCP](https://github.com/microsoft/azure-devops-mcp) | A documented SAFe configuration using teams, work items, and backlogs, with agent access through MCP. | An optional connector when Azure Boards already owns the work. |
| Atlassian [Align](https://www.atlassian.com/software/jira-align) and [Atlassian MCP](https://github.com/atlassian/atlassian-mcp-server) | Align shows plans, risks, and dependencies across teams and portfolios. Atlassian MCP lists Jira and Confluence tools. | An adapter can use Jira work items and Confluence context. Verify Align-specific access independently. |
| [Linear MCP](https://linear.app/docs/mcp) | Agent access to Linear issues, projects, and planning context. | Another optional source of canonical work records. Define field mappings when a project adopts it. |
| ByBren [SAFe Agentic Workflow](https://github.com/bybren-llc/safe-agentic-workflow) | Community skills and PI templates that combine SAFe with AWS AI-DLC. | A reference for packaging focused agent guidance. Scaled Agile publishes its AI-Native guidance separately. |
| Radware [Software Factory Journey](https://www.radware.com/blog/posts/software-factory-journey-at-radware-ams/) | A reported SAFe deployment using slash commands, Jira MCP, and human design review. | A precedent for a short entry point that loads context and leaves decisions with their owners. |
| OpenCode [skills](https://opencode.ai/docs/skills/), [commands](https://opencode.ai/docs/commands/), and [MCP servers](https://opencode.ai/docs/mcp-servers/) | OpenCode supports reusable skills, project commands, and local or remote MCP servers. | Use the repository's skill and editor conventions. Keep remote services optional and verify client version before suggesting configuration. |

The sources reviewed provided verified general-purpose work-management MCP
servers. A Scaled Agile first-party SAFe-specific MCP server was unverified.

## Optional extensions in priority order

1. Build a dedicated PI workspace and objective readout from the implemented
   `safe_pi_board` projection. Show the
   direction of dependencies, unresolved risks, commitment, and supporting
   evidence. Link directly to the editable canonical records.
2. Add dated outcome observations and a Sense and Respond view using the
   existing evidence store. Capture adjustments as reviewed proposals with a
   link to the record that owns follow-up.
3. Add an optional import or read-only overlay for the external tracker a team
   already uses. Use stable external IDs, preserve provenance, and review
   field ownership and conflict handling before enabling write-back.
4. Add capacity, cross-ART capabilities, and portfolio rollups as planning
   decisions begin to depend on them. Keep the single-ART workflow usable
   with a small set of records.
