import type { PrefillRule, PrefillStage } from "../contracts.js";

export const teams = ["agileTeam", "aiNativeTeam", "dot-local:safe_team"];
export const trains = ["art", "aiNativeArt", "dot-local:safe_art"];
export const intervals = ["pi", "dot-local:safe_pi"];
export const objectives = [
  "piObjective",
  "objective",
  "iterationGoal",
  "artOutcome",
  "teamOutcome",
  "piOutcome",
  "dot-local:safe_objective",
];
export const work = [
  "epic",
  "capability",
  "feature",
  "story",
  "enabler",
  "defect",
  "improvementAction",
  "experiment",
  "aiPrototype",
  "minimumViableProduct",
  "structree:feature",
  "progress:work_item",
  "dot-local:safe_capability",
];
export const risks = ["risk", "aiRisk", "dot-local:safe_risk"];

export const deliveryRules: readonly PrefillRule[] = [
  { edges: ["delivers"], direction: "out", from: teams, to: work },
  {
    edges: ["managesBacklog"],
    direction: "out",
    from: [...teams, ...trains],
    to: ["teamBacklog", "artBacklog"],
  },
  {
    edges: ["dot-local:rel-safe_assignment-team"],
    direction: "in",
    from: teams,
    to: ["dot-local:safe_assignment"],
  },
];
export const backlogRules: readonly PrefillRule[] = [
  { edges: ["tracks"], direction: "out", from: ["teamBacklog", "artBacklog"], to: work },
  {
    edges: ["dot-local:rel-safe_assignment-feature", "dot-local:rel-safe_assignment-workItem"],
    direction: "out",
    from: ["dot-local:safe_assignment"],
    to: work,
  },
];
export const objectiveRules: readonly PrefillRule[] = [
  { edges: ["plans", "setsOutcome", "contributesTo"], direction: "out", to: objectives },
  {
    edges: [
      "dot-local:rel-safe_objective-team",
      "dot-local:rel-safe_objective-art",
      "dot-local:rel-safe_objective-pi",
    ],
    direction: "in",
    to: objectives,
  },
  { edges: ["dot-local:rel-safe_assignment-objectives"], direction: "out", to: objectives },
];

export function contextStages(from: string): PrefillStage[] {
  return [
    {
      id: "dependencies",
      from,
      when: "includeDependencies",
      rules: [
        {
          edges: ["dependsOn", "progress:rel-work_item-dependsOn"],
          direction: "out",
          from: work,
          to: [...work, "milestone"],
        },
      ],
    },
    {
      id: "risks",
      from,
      when: "includeRisks",
      rules: [
        { edges: ["threatens"], direction: "in", to: risks },
        {
          edges: ["dot-local:rel-safe_risk-team", "dot-local:rel-safe_risk-pi"],
          direction: "in",
          to: risks,
        },
      ],
    },
  ];
}
