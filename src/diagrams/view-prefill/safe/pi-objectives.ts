import type { PrefillRecipe } from "../contracts.js";
import { anchor, limits, toggle } from "../parameters.js";
import { contextStages, intervals, objectives, teams, trains, work } from "./shared.js";

export const piObjectives: PrefillRecipe = {
  id: "safe.pi-objectives",
  version: 1,
  systemId: "safe",
  label: "PI objectives and planned work",
  description:
    "A planning interval, its objectives, scheduled iterations and explicitly linked work. Objectives remain goals rather than an invented feature hierarchy.",
  parameters: [
    anchor("pi", "Planning interval", intervals, "safe"),
    toggle(
      "includeIterations",
      "Include iterations and their work",
      "Follow only iterations scheduled within this PI.",
    ),
    toggle(
      "includeOwners",
      "Include teams and ART",
      "Include directly recorded ownership of objectives, assignments and the PI.",
    ),
    toggle(
      "includeDependencies",
      "Include direct prerequisites",
      "Show one hop of explicit dependencies from planned work.",
      false,
    ),
    toggle(
      "includeRisks",
      "Include PI and work risks",
      "Include recorded risks for this PI or its planned work.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "planned",
      from: "pi",
      rules: [
        { edges: ["plans"], direction: "out", from: intervals, to: [...objectives, ...work] },
        {
          edges: ["dot-local:rel-safe_objective-pi", "dot-local:rel-safe_assignment-pi"],
          direction: "in",
          from: intervals,
          to: ["dot-local:safe_objective", "dot-local:safe_assignment"],
        },
      ],
    },
    {
      id: "iterations",
      from: "planned",
      when: "includeIterations",
      rules: [
        { edges: ["schedules"], direction: "out", from: intervals, to: ["iteration"] },
        {
          edges: ["dot-local:rel-safe_iteration-pi"],
          direction: "in",
          from: intervals,
          to: ["dot-local:safe_iteration"],
        },
      ],
    },
    {
      id: "work",
      from: "iterations",
      rules: [
        { edges: ["plans"], direction: "out", from: ["iteration"], to: [...work, ...objectives] },
        { edges: ["contributesTo"], direction: "in", from: objectives, to: work },
        {
          edges: [
            "dot-local:rel-safe_objective-features",
            "dot-local:rel-safe_objective-workItems",
            "dot-local:rel-safe_assignment-feature",
            "dot-local:rel-safe_assignment-workItem",
          ],
          direction: "out",
          to: work,
        },
      ],
    },
    {
      id: "owners",
      from: "work",
      when: "includeOwners",
      rules: [
        {
          edges: ["plans", "schedules"],
          direction: "in",
          from: [...objectives, ...intervals],
          to: [...teams, ...trains],
        },
        {
          edges: [
            "dot-local:rel-safe_pi-art",
            "dot-local:rel-safe_objective-team",
            "dot-local:rel-safe_objective-art",
            "dot-local:rel-safe_assignment-team",
          ],
          direction: "out",
          to: [...teams, ...trains],
        },
      ],
    },
    ...contextStages("work"),
  ],
  documentation: [
    { label: "PI Planning", url: "https://framework.scaledagile.com/pi-planning/" },
    { label: "PI Objectives", url: "https://framework.scaledagile.com/pi-objectives/" },
  ],
};
