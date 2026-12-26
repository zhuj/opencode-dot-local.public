import { describe, expect, test } from "bun:test";
import {
  matchingSelectOptions,
  type NamedSelectOption,
  optionNameMatches,
} from "../client/select-option-model.js";
import { typeChoiceGroups } from "../client/type-select-options.js";

describe("dropdown names and type hierarchy", () => {
  test("finds a case-insensitive substring of a name, including non-Latin names", () => {
    expect(optionNameMatches("Application component", "  PLICAT  ")).toBe(true);
    expect(optionNameMatches("Системный компонент", "КОМПОН")).toBe(true);
    expect(optionNameMatches("Café", "cafe\u0301")).toBe(true);
    expect(optionNameMatches("Application", "app component")).toBe(false);
    expect(optionNameMatches("Application", "")).toBe(true);
  });

  test("search does not match IDs or ancestors and preserves duplicate-name context", () => {
    const choices: NamedSelectOption[] = [
      { index: 0, value: "secret-id", title: "Task", path: ["Nodes", "Planning"], disabled: false },
      { index: 1, value: "other", title: "Task", path: ["Nodes", "Process"], disabled: false },
      {
        index: 2,
        value: "application",
        title: "Component",
        path: ["Nodes", "Architecture"],
        disabled: false,
      },
    ];
    expect(matchingSelectOptions(choices, "secret")).toEqual([]);
    expect(matchingSelectOptions(choices, "planning")).toEqual([]);
    expect(matchingSelectOptions(choices, "TASK")).toEqual(choices.slice(0, 2));
    expect(matchingSelectOptions(choices, "")).toEqual(choices);
  });

  test("groups by kind then subsystem and sorts by title without inventing inheritance", () => {
    const types = [
      { id: "safe:z", label: "Zeta", systemId: "safe", systemLabel: "SAFe", group: "Team" },
      {
        id: "archimate:component",
        label: "Component",
        systemId: "archimate",
        systemLabel: "ArchiMate",
        group: "Application",
      },
      { id: "safe:a", label: "Alpha", systemId: "safe", systemLabel: "SAFe", group: "Portfolio" },
      { id: "native", label: "Native" },
    ];
    const groups = typeChoiceGroups(types, { kind: "node", fallbackSystemLabel: "Native system" });
    expect(groups.map((group) => group.path)).toEqual([
      ["Nodes", "ArchiMate"],
      ["Nodes", "Native system"],
      ["Nodes", "SAFe"],
    ]);
    expect(groups[2].types.map((type) => type.id)).toEqual(["safe:a", "safe:z"]);
    expect(types.map((type) => type.id)).toEqual([
      "safe:z",
      "archimate:component",
      "safe:a",
      "native",
    ]);
    expect(typeChoiceGroups([{ id: "rel", label: "Relates" }], { kind: "edge" })[0].path).toEqual([
      "Relationships",
      "Shared",
    ]);
    expect(
      typeChoiceGroups([{ id: "general", label: "General" }], { kind: "view" })[0].path,
    ).toEqual(["Views", "Shared"]);
  });
});
