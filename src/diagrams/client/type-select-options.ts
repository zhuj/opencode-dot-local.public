import type { TypeOrigin } from "../contracts.js";

interface NamedType extends TypeOrigin {
  id: string;
  label: string;
  description?: string;
}
export interface TypeSelectOptions {
  kind: "node" | "edge" | "view";
  prefix?: string;
  fallbackSystemLabel?: string;
}
export interface TypeChoiceGroup {
  path: [string, string];
  types: NamedType[];
}
const kindLabels = { node: "Nodes", edge: "Relationships", view: "Views" } as const;

/** Catalog hierarchy is kind → subsystem → title, not inferred type inheritance. */
export function typeChoiceGroups(
  types: readonly NamedType[],
  options: TypeSelectOptions,
): TypeChoiceGroup[] {
  const groups = new Map<string, TypeChoiceGroup>();
  for (const type of types) {
    const system = type.systemLabel ?? type.systemId ?? options.fallbackSystemLabel ?? "Shared";
    const key = type.systemId ?? system;
    let group = groups.get(key);
    if (!group) {
      group = { path: [kindLabels[options.kind], system], types: [] };
      groups.set(key, group);
    }
    group.types.push(type);
  }
  return [...groups.values()]
    .sort((a, b) => a.path[1].localeCompare(b.path[1]))
    .map((group) => ({
      ...group,
      types: group.types.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id)),
    }));
}

/** Native groups remain useful without enhancement; IDs and original type titles are preserved. */
export function typeSelectOptions(
  types: readonly NamedType[],
  options: TypeSelectOptions,
): HTMLOptGroupElement[] {
  return typeChoiceGroups(types, options).map(({ path, types: children }) => {
    const group = document.createElement("optgroup");
    group.label = path.join(" › ");
    group.dataset.optionPath = JSON.stringify(path);
    const titleKey = (title: string) => title.normalize("NFC").toLowerCase();
    const counts = new Map<string, number>();
    for (const type of children)
      counts.set(titleKey(type.label), (counts.get(titleKey(type.label)) ?? 0) + 1);
    for (const type of children) {
      const ambiguous = (counts.get(titleKey(type.label)) ?? 0) > 1;
      const option = new Option(
        `${type.label} · ${path[1]}${ambiguous ? ` · ${type.id}` : ""}`,
        `${options.prefix ?? ""}${type.id}`,
      );
      option.dataset.optionTitle = type.label;
      if (ambiguous) option.dataset.optionDetail = type.id;
      option.title = `${path.join(" › ")} › ${type.label}${type.description ? `\n${type.description}` : ""}`;
      group.append(option);
    }
    return group;
  });
}
