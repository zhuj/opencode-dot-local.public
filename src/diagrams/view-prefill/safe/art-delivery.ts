import type { PrefillRecipe } from "../contracts.js";
import { anchor, limits, toggle } from "../parameters.js";
import {
  backlogRules,
  contextStages,
  deliveryRules,
  intervals,
  objectiveRules,
  teams,
  trains,
} from "./shared.js";

export const artDelivery: PrefillRecipe = {
  id: "safe.art-delivery",
  version: 1,
  systemId: "safe",
  label: "ART organization and delivery",
  description:
    "An ART, its recorded teams, ART/team backlogs and work, objectives and planning intervals. Does not recursively expand neighboring trains.",
  parameters: [
    anchor("art", "Agile Release Train", trains, "safe"),
    toggle(
      "includeTeams",
      "Include teams and their work",
      "Include teams explicitly organized by this ART.",
    ),
    toggle(
      "includeObjectives",
      "Include objectives and outcomes",
      "Include objectives directly linked to the ART, its teams or work.",
    ),
    toggle(
      "includePlanning",
      "Include planning intervals",
      "Include directly scheduled PIs; their unrelated work is not expanded.",
    ),
    toggle(
      "includeDependencies",
      "Include direct prerequisites",
      "Expose one hop of dependencies from included work.",
      false,
    ),
    toggle(
      "includeRisks",
      "Include risks",
      "Include risks explicitly attached to included work or teams.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "teams",
      from: "art",
      when: "includeTeams",
      rules: [
        { edges: ["organizes"], direction: "out", from: trains, to: teams },
        { edges: ["dot-local:rel-safe_team-art"], direction: "in", from: trains, to: teams },
      ],
    },
    { id: "delivery", from: "teams", rules: deliveryRules },
    { id: "work", from: "delivery", rules: backlogRules },
    { id: "objectives", from: "work", when: "includeObjectives", rules: objectiveRules },
    {
      id: "planning",
      from: "art",
      when: "includePlanning",
      rules: [
        { edges: ["schedules"], direction: "out", from: trains, to: intervals },
        { edges: ["dot-local:rel-safe_pi-art"], direction: "in", from: trains, to: intervals },
      ],
    },
    ...contextStages("work"),
  ],
  documentation: [
    { label: "Agile Release Train", url: "https://framework.scaledagile.com/agile-release-train/" },
    { label: "ART Backlog", url: "https://framework.scaledagile.com/art-backlog/" },
  ],
};
