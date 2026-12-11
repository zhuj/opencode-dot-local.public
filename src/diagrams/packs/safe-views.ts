import type { Profile, ViewType } from "../contracts.js";
import { safeAiProfile, safeCoreProfile } from "./safe.js";
import {
  type SafePublishedProjection,
  safeCoverageManifest,
  safePublishedCompetencies,
  safeSource,
} from "./safe-catalog.js";
import { safeViewTypes } from "./view-types.js";

const legacyViews = [...safeViewTypes(safeCoreProfile), ...safeViewTypes(safeAiProfile, true)];

export const safeLegacyViewAliases: Readonly<Record<string, string>> = {
  "safe-core:work": "work",
  "safe-core:planning": "planning",
  "safe-ai:work": "work",
  "safe-ai:planning": "planning",
  "safe-ai:ai-outcomes": "ai-outcomes",
  "safe-ai:ai-governance": "ai-governance",
};

function nativeProjection(profile: Profile, config: ViewType, ids: Iterable<string>): ViewType {
  const allowed = new Set(ids);
  const edgeTypes = profile.edgeTypes
    .filter((type) =>
      type.connections?.some((pair) => allowed.has(pair.source) && allowed.has(pair.target)),
    )
    .map((type) => type.id);
  return { ...config, nodeTypes: [...allowed], edgeTypes };
}

export function safeUnifiedViewTypes(
  profile: Profile,
  nodeAliases: Readonly<Record<string, string>>,
): ViewType[] {
  function legacyNodes(id: string): string[] {
    return legacyViews
      .filter((view) => view.id === id)
      .flatMap((view) => (view.nodeTypes ?? []).map((node) => nodeAliases[node] ?? node));
  }

  function published(
    entry: SafePublishedProjection,
    group: string,
    related: readonly SafePublishedProjection[] = [],
  ): ViewType {
    return nativeProjection(
      profile,
      {
        id: entry.viewTypeId,
        label: entry.label,
        description: entry.description,
        group,
        documentation: [entry, ...related].map(({ label, url }) => ({ label, url })),
      },
      [...entry.nodeTypes, ...legacyNodes(entry.viewTypeId)],
    );
  }

  const disciplineNames = new Map(
    safeCoverageManifest.disciplines.map((entry) => [entry.id, entry.label]),
  );
  return [
    ...safeCoverageManifest.bigPictures.map((entry) => published(entry, "Big Pictures")),
    ...safeCoverageManifest.disciplines.map((entry) => published(entry, "Disciplines")),
    ...safePublishedCompetencies.map((entry) =>
      published(
        entry,
        entry.disciplines.length > 1
          ? "Shared competencies"
          : `${disciplineNames.get(entry.disciplines[0])} competencies`,
        safeCoverageManifest.disciplines.filter((discipline) =>
          entry.disciplines.includes(discipline.id),
        ),
      ),
    ),
    ...safeCoverageManifest.details.map((entry) =>
      published(
        entry,
        entry.id.endsWith("-configuration")
          ? "SAFe 6.0 configurations"
          : entry.facets.includes("AI-Native")
            ? "AI-Native details"
            : "Core details",
      ),
    ),
    nativeProjection(
      profile,
      {
        id: "work",
        label: "Work and delivery",
        group: "Cross-cutting views",
        description:
          "Connect work items, team and train organization, and how changes are delivered.",
        documentation: [safeSource("SAFe Requirements Model", "safe-requirements-model/")],
      },
      [...legacyNodes("work"), "testCase", "builtInQuality", "release", "safeEvent"],
    ),
    nativeProjection(
      profile,
      {
        id: "planning",
        label: "Planning and dependencies",
        group: "Cross-cutting views",
        description:
          "Show cadence, objectives, planned work, and risks across both operating models.",
        documentation: [
          safeSource("PI Planning", "pi-planning/"),
          safeSource("PI Outcome Planning", "ain-safe-pi-outcome-planning"),
        ],
      },
      [
        ...legacyNodes("planning"),
        "iterationGoal",
        "piOutcomePlanning",
        "piOutcomePlanningBoard",
        "piOutcome",
        "teamOutcome",
        "supplierDeliverable",
        "integrationPlan",
      ],
    ),
  ];
}
