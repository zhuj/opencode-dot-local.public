import type { ViewType } from "../contracts.js";
import type { HelpContent } from "../type-help.js";
import { typeSelectOptions } from "./type-select-options.js";

/** Group a large preset catalog without changing its stable IDs or saved view type. */
export function viewTypeOptions(
  types: readonly ViewType[],
): (HTMLOptionElement | HTMLOptGroupElement)[] {
  const options = typeSelectOptions(types, { kind: "view" });
  for (const root of options)
    for (const option of root instanceof HTMLOptionElement
      ? [root]
      : ([...root.children] as HTMLOptionElement[])) {
      const type = types.find((type) => type.id === option.value);
      if (type?.purpose || type?.renderer)
        option.dataset.optionDetail = [
          option.dataset.optionDetail,
          type.purpose,
          type.renderer && `${type.renderer} canvas`,
        ]
          .filter(Boolean)
          .join(" · ");
    }
  return options;
}

export function purposeViewChoices(
  types: readonly ViewType[],
): { label: string; typeId?: string; help: string }[] {
  const find = (test: (type: ViewType) => boolean) => types.find(test)?.id;
  return [
    {
      label: "Trace intent",
      typeId: find((type) =>
        /motivation|strategy|requirements|capability/i.test(`${type.id} ${type.label}`),
      ),
      help: "Connect goals, requirements and their realization using an existing viewpoint.",
    },
    {
      label: "Explore dependencies",
      typeId:
        find(
          (type) =>
            type.renderer !== "planning" && /dependenc/i.test(`${type.label} ${type.description}`),
        ) ?? find((type) => type.id === "general"),
      help: "Explore connected shared objects in a graph view.",
    },
    {
      label: "Estimate",
      typeId: find((type) => type.renderer === "estimation" || /estimation/i.test(type.id)),
      help: "Use the existing estimation hierarchy renderer.",
    },
    {
      label: "Schedule",
      typeId: find((type) => type.renderer === "planning" || /planning-timeline/i.test(type.id)),
      help: "Use the existing planning timeline renderer.",
    },
  ];
}

export function viewTypeHelp(type: ViewType | undefined): HelpContent {
  return {
    title: type?.label ?? "View type",
    summary: type?.description ?? "Choose a projection of the shared model.",
    details: [
      ...(type?.purpose ? [`Purpose: ${type.purpose}`] : []),
      ...(type?.renderer
        ? [
            `Representation: ${type.renderer} canvas${type.interaction ? ` · ${type.interaction} interaction` : ""}. This does not change object identity or source ownership.`,
          ]
        : []),
      "A view type filters the kinds of nodes and relationships shown in that view. Switching types retains its stored objects and layout.",
      "General reveals all stored members. All model always shows every model object and relationship.",
      ...(type?.systemId === "safe"
        ? [
            "SAFe Core, AI-Native, discipline and competency views reuse the same catalog. A shared object can appear in several of these views. These presets implement editor filters, not a formal SAFe relationship standard.",
          ]
        : []),
    ],
    links: type?.documentation ?? [
      { label: "Views and shared objects", url: "/assets/modeling-guide.html#views" },
    ],
    badge: type?.group ?? type?.systemLabel,
  };
}
