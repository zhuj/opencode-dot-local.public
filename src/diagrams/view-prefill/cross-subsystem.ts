import { archimateVocabulary } from "../../subsystems/archimate/vocabulary.ts";
import type { PrefillRecipe, PrefillRule } from "./contracts.js";
import { anchor, limits, toggle } from "./parameters.js";

const rule = (
  edges: readonly string[],
  direction: "in" | "out" | "both" = "both",
  to: readonly string[] = ["*"],
): PrefillRule => ({ edges, direction, to });
const work = ["integration:implements", "integration:changes", "integration:produces"];
const implementation = ["integration:implements"];
// Gap subjects are explicit design objects. Containers, migration work, gateways,
// junctions and view pointers remain available through the ordinary context queries.
const designCandidates = [
  ...archimateVocabulary.nodeTypes
    .filter(
      (type) =>
        ![
          "grouping",
          "andJunction",
          "orJunction",
          "workPackage",
          "deliverable",
          "plateau",
          "gap",
        ].includes(type.id),
    )
    .map((type) => `archimate4:${type.id}`),
  "bpmn:process",
  "bpmn:task",
  "bpmn:sub-process",
  "bpmn:call-activity",
  "bpmn:data-object",
  "bpmn:data-store",
  "dfd:process",
  "dfd:external-entity",
  "dfd:data-store",
  "structree:entity",
  "structree:interface",
  "structree:contract",
  "structree:scenario",
  "use-case:use-case",
  "data-type:*",
  "class:*",
  "er:*",
  "sequence:interaction",
  "sequence:lifeline",
  "sequence:interaction-use",
  "universal:relation",
];
const evidence = ["integration:verifies", "integration:supports", "integration:refutes"];
const views = [
  "integration:uses-design-view",
  "integration:documented-by",
  "integration:explains",
  "integration:compares",
];
const schedule = [
  "planning:schedules",
  "planning:contains",
  "planning:precedes",
  "planning:requires",
  "planning:relates",
];
const sizing = ["integration:estimates", "integration:allocated-to", "estimation:parent-of"];
const mappings = ["integration:corresponds-to", "integration:refines", "integration:represents"];
const decisions = ["integration:governed-by", "integration:constrains"];
const specifications: readonly [string, string, readonly string[], string][] = [
  [
    "trace.design-to-work",
    "Design to implementation work",
    work,
    "Recorded work intent and explicit change scope.",
  ],
  [
    "trace.implementation-gaps",
    "Recorded native implementation mapping gaps",
    work,
    "Checks native work_item implementation intent in the full loaded model before display filters. Change scope and intended products are not implementation mappings. No recorded match is not a completion or accepted-coverage verdict.",
  ],
  [
    "trace.work-design-context",
    "Work design and acceptance context",
    [...work, ...views, ...decisions, ...evidence],
    "Work intent, decisions, design context and declared verification.",
  ],
  [
    "trace.requirement-to-outcome",
    "Requirement to delivery and outcomes",
    ["integration:addresses-requirement", ...work, ...evidence, "integration:contributes-to"],
    "Recorded trace paths do not infer transitive implementation.",
  ],
  [
    "trace.integration-delivery",
    "Integration delivery and verification",
    [...work, ...evidence, ...decisions],
    "Select a relationship object to keep the exact backing edge as scope.",
  ],
  [
    "trace.design-change-impact",
    "Design change review scope",
    [...work, ...sizing, ...evidence, ...views, ...decisions],
    "Candidate review scope; this query does not decide whether a linked object needs a change.",
  ],
  [
    "trace.retirement-readiness",
    "Retirement review context",
    [...work, ...evidence, ...schedule, ...mappings],
    "Recorded replacement, work and evidence context. No automatic readiness conclusion.",
  ],
  [
    "planning.unscheduled-design-work",
    "Design work and recorded schedules",
    [...work, ...schedule],
    "Show authored work and schedule links. Missing dates remain unscheduled, never zero-duration.",
  ],
  [
    "planning.design-roadmap",
    "Architecture delivery roadmap",
    [...work, ...schedule],
    "Roadmap uses authored planning dates. Story points are not converted to days.",
  ],
  [
    "planning.cross-scope-sync",
    "Cross-scope synchronization commitments",
    schedule,
    "Scope, prerequisite and synchronization links; owner acceptance stays revision-bound.",
  ],
  [
    "planning.conflicts",
    "Schedule constraint review",
    schedule,
    "Inspect recorded windows and dependency types; use Planning validation for conflict findings.",
  ],
  [
    "planning.team-commitment",
    "Team and PI commitment context",
    ["safe:*", ...schedule, ...work],
    "Explicit assignments and planning windows only.",
  ],
  [
    "estimation.design-scope",
    "Design scope estimates",
    sizing,
    "Canonical estimation items linked to explicit scope.",
  ],
  [
    "estimation.missing-or-stale",
    "Estimate coverage review",
    sizing,
    "Read declared sizing scope and review revisions; unknown estimates are never zero.",
  ],
  [
    "estimation.by-component-role",
    "Estimates by component and role",
    sizing,
    "Deduplicate contribution identities before totals or role allocations.",
  ],
  [
    "estimation.alternatives",
    "Estimate alternatives comparison",
    [...sizing, ...mappings],
    "Compare explicit scope mappings and authored units.",
  ],
  [
    "delivery.work-board",
    "Work board for design scope",
    [...work, "integration:queued-in", "integration:requires-to-finish"],
    "Reuses canonical work items and their native workflow state.",
  ],
  [
    "delivery.wbs-dictionary",
    "WBS delivery dictionary",
    ["wbs:*", ...work, ...sizing, ...evidence],
    "Scope hierarchy remains separate from execution and estimate ownership.",
  ],
  [
    "verification.design-evidence",
    "Design verification evidence",
    evidence,
    "Verification intent and evidence links are distinct from an observed pass or acceptance.",
  ],
  [
    "verification.interface-contracts",
    "Interfaces, flows and contract verification",
    [...mappings, ...evidence, "integration:addresses-requirement"],
    "Keep interface, flow, contract and test identities distinct.",
  ],
  [
    "knowledge.decision-register",
    "Decisions governing selected scope",
    [...decisions, ...views],
    "Decision scope, state and recorded revision applicability.",
  ],
  [
    "knowledge.claim-review",
    "Claim review context",
    ["integration:supports", "integration:refutes", ...decisions],
    "Inspect assertion review state; current does not imply accepted.",
  ],
  [
    "outcomes.delivery-evidence",
    "Delivery and observed outcomes",
    ["integration:contributes-to", ...work, ...evidence, "safe:*"],
    "Links are not measurements. Missing observations remain unknown.",
  ],
  [
    "views.project-hub",
    "Project view hub",
    views,
    "Stable view pointers and typed usage bindings; no content copying.",
  ],
  [
    "views.reference-integrity",
    "View-reference readiness",
    views,
    "Resolve missing, incompatible and stale references separately from unavailable sources.",
  ],
  [
    "views.object-usage",
    "Canonical object and relationship usage",
    ["*"],
    "Bounded one-hop exact identity usage in this model.",
  ],
  [
    "views.scope-difference",
    "View comparison context",
    ["integration:compares", ...views],
    "Open model/view evolution for exact baseline deltas; the query only selects recorded comparison context.",
  ],
  [
    "models.correspondence-review",
    "Cross-notation correspondence review",
    mappings,
    "Correspondence never merges identities or creates transitive equivalence.",
  ],
  [
    "models.boundary-data",
    "Boundary data and assurance",
    [...mappings, ...evidence, "dfd:data-flow", "bpmn:message-flow", "integration:constrains"],
    "Cross-boundary information and declared assurance.",
  ],
  [
    "ownership.responsibility",
    "Design and delivery responsibility",
    [...work, ...evidence, "archimate4:assignment", "safe:*"],
    "Only explicit responsibility links count; palette placement and geometric containment are not ownership.",
  ],
];

/** Ordinary bounded prefill descriptors: the existing reviewed query/save machinery owns execution. */
export const crossSubsystemRecipes: readonly PrefillRecipe[] = specifications
  .map<PrefillRecipe>(([id, label, edges, description]) => ({
    id,
    version: 1,
    systemId: "any",
    label,
    description,
    parameters: [
      anchor(
        "focus",
        id === "trace.implementation-gaps" ? "Selected design object" : "Selected canonical object",
        id === "trace.implementation-gaps" ? designCandidates : ["*"],
        "any",
      ),
      {
        id: "depth",
        kind: "integer",
        label: "Trace depth",
        description: "Bound the declared path; shared contexts are not recursively expanded.",
        default: id === "views.object-usage" ? 1 : 2,
        min: 1,
        max: 4,
      },
      toggle(
        "includeViewContext",
        "Include direct view references",
        "Add directly linked explanatory views without following their members.",
        true,
      ),
      ...limits,
    ],
    stages: [
      {
        id: "trace",
        from: "focus",
        depth: "depth",
        rules: [rule(edges)],
        ...(id === "trace.implementation-gaps"
          ? {
              missingLinks: {
                parameter: "question",
                cases: [
                  {
                    value: "gaps",
                    nodeTypes: designCandidates,
                    rules: [rule(implementation, "in", ["progress:work_item"])],
                  },
                ],
              },
            }
          : {}),
      },
      {
        id: "viewContext",
        from: "trace",
        when: "includeViewContext",
        rules: [rule(views, "both", ["universal:view"])],
      },
    ],
    documentation: [
      {
        label: "Cross-subsystem modeling",
        url: "https://github.com/zhuj/opencode-dot-local/tree/main/docs/proposals/cross-subsystem-relations-and-views",
      },
    ],
  }))
  .map((recipe) =>
    recipe.id === "trace.implementation-gaps"
      ? {
          ...recipe,
          parameters: [
            ...recipe.parameters,
            {
              id: "question",
              kind: "enum" as const,
              label: "Mapping question",
              description:
                "Checks recorded native implementation intent, independently of lifecycle, acceptance and output filters.",
              default: "gaps",
              options: [
                { value: "gaps", label: "No recorded native implementation mapping" },
                { value: "all", label: "All selected context" },
              ],
            },
          ],
        }
      : recipe,
  );
