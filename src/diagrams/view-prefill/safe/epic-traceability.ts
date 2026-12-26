import type { PrefillRecipe } from "../contracts.js";
import { anchor, depth, limits, toggle } from "../parameters.js";
import { contextStages, objectives, teams, work } from "./shared.js";

export const epicTraceability: PrefillRecipe = {
  id: "safe.epic-traceability",
  version: 1,
  systemId: "safe",
  label: "Epic decomposition and outcomes",
  description:
    "Trace explicit epic-to-capability/feature/story decomposition, with optional delivery teams, objectives, prerequisites and risks. Locally created work need not belong to an epic.",
  parameters: [
    anchor("epic", "Epic", ["epic"], "safe"),
    depth,
    toggle(
      "includeObjectives",
      "Include objectives and strategy",
      "Show explicit objective and strategic-theme links.",
    ),
    toggle(
      "includeTeams",
      "Include delivery teams",
      "Show teams explicitly delivering selected work; their other work is excluded.",
    ),
    toggle(
      "includeDependencies",
      "Include direct prerequisites",
      "Add only one dependency hop beyond the decomposition.",
      false,
    ),
    toggle(
      "includeRisks",
      "Include risks and constraints",
      "Add directly attached risks and nonfunctional requirements.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "work",
      from: "epic",
      depth: "depth",
      rules: [{ edges: ["decomposesInto"], direction: "out", from: work, to: work }],
    },
    {
      id: "objectives",
      from: "work",
      when: "includeObjectives",
      rules: [
        {
          edges: ["contributesTo", "alignsTo"],
          direction: "out",
          from: work,
          to: [...objectives, "strategicTheme"],
        },
      ],
    },
    {
      id: "teams",
      from: "work",
      when: "includeTeams",
      rules: [{ edges: ["delivers"], direction: "in", from: work, to: teams }],
    },
    {
      id: "constraints",
      from: "work",
      when: "includeRisks",
      rules: [{ edges: ["constrains"], direction: "in", from: work, to: ["nfr"] }],
    },
    ...contextStages("work"),
  ],
  documentation: [
    { label: "Epic", url: "https://framework.scaledagile.com/epic/" },
    {
      label: "Features and Capabilities",
      url: "https://framework.scaledagile.com/features-and-capabilities/",
    },
  ],
};
