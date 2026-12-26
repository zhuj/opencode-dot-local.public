import type { PrefillRecipe } from "../contracts.js";
import { anchor, limits, toggle } from "../parameters.js";
import {
  backlogRules,
  contextStages,
  deliveryRules,
  objectiveRules,
  teams,
  trains,
} from "./shared.js";

export const teamDelivery: PrefillRecipe = {
  id: "safe.team-delivery",
  version: 1,
  systemId: "safe",
  label: "Team delivery and context",
  description:
    "A team, its own backlog and assigned work, objectives, direct prerequisites and risks. Parent ART context never expands into sibling teams.",
  parameters: [
    anchor("team", "Team", teams, "safe"),
    toggle(
      "includeParent",
      "Include parent ART",
      "Show the team’s directly recorded ART without expanding its other teams.",
    ),
    toggle(
      "includeObjectives",
      "Include objectives and outcomes",
      "Include directly linked team or work objectives.",
    ),
    toggle(
      "includeDependencies",
      "Include direct prerequisites",
      "Add one hop of explicit work dependencies.",
      false,
    ),
    toggle(
      "includeRisks",
      "Include risks",
      "Add risks explicitly linked to the selected team or work.",
    ),
    ...limits,
  ],
  stages: [
    { id: "delivery", from: "team", rules: deliveryRules },
    { id: "work", from: "delivery", rules: backlogRules },
    { id: "objectives", from: "work", when: "includeObjectives", rules: objectiveRules },
    {
      id: "parent",
      from: "team",
      when: "includeParent",
      rules: [
        { edges: ["organizes"], direction: "in", from: teams, to: trains },
        { edges: ["dot-local:rel-safe_team-art"], direction: "out", from: teams, to: trains },
      ],
    },
    ...contextStages("work"),
  ],
  documentation: [
    { label: "Agile Teams", url: "https://framework.scaledagile.com/agile-teams/" },
    { label: "Team Backlog", url: "https://framework.scaledagile.com/team-backlog/" },
  ],
};
