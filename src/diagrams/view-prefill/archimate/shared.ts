import type { DocumentationLink } from "../../contracts.js";
import type { PrefillStage } from "../contracts.js";

export const behavior = ["event", "process", "function"];
export const spine = [...behavior, "andJunction", "orJunction"];
export const performers = [
  "businessActor",
  "collaboration",
  "applicationComponent",
  "node",
  "device",
  "systemSoftware",
  "equipment",
  "facility",
];
export const information = ["businessObject", "dataObject", "artifact", "material"];
export const archimateSources: readonly DocumentationLink[] = [
  {
    label: "The Open Group: ArchiMate",
    url: "https://www.opengroup.org/archimate-forum/archimate-overview",
  },
  {
    label: "ArchiMate 101: views and viewpoints",
    url: "https://archimate-community.pages.opengroup.org/workgroups/archimate-101/",
  },
];

/** ArchiMate 4 assigns active structure to roles, then roles to behavior. */
export function performerStages(from: string): PrefillStage[] {
  return [
    {
      id: "roles",
      from,
      when: "includePerformers",
      rules: [{ edges: ["assignment"], direction: "in", from: behavior, to: ["role"] }],
    },
    {
      id: "performers",
      from: "roles",
      when: "includePerformers",
      rules: [{ edges: ["assignment"], direction: "in", from: ["role"], to: performers }],
    },
  ];
}
