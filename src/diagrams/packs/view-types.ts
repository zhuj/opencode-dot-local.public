import type { Profile, ViewType } from "../contracts.js";

export const ALL_VIEW_ID = "@all";
export const GENERAL_VIEW_TYPE_ID = "general";

function preset(profile: Profile, id: string, label: string, groups: string[]): ViewType {
  const nodeTypes = profile.nodeTypes
    .filter((type) => type.group && groups.includes(type.group))
    .map((type) => type.id);
  const allowed = new Set(nodeTypes);
  const edgeTypes = profile.edgeTypes
    .filter((type) =>
      type.connections
        ? type.connections.some((pair) => allowed.has(pair.source) && allowed.has(pair.target))
        : type.sources.some((source) => allowed.has(source)) &&
          type.targets.some((target) => allowed.has(target)),
    )
    .map((type) => type.id);
  return {
    id,
    label,
    description: `Editor preset for ${groups.join(", ")}.`,
    nodeTypes,
    edgeTypes,
  };
}

/** Purpose-specific editor conventions using the installed ArchiMate 4 vocabulary,
 * not a claim that these selections are normative standard viewpoints. */
function archimatePreset(
  profile: Profile,
  config: Pick<ViewType, "id" | "label" | "description" | "group">,
  nodes: string,
  relations: string,
): ViewType {
  const requestedNodes = new Set(nodes.split(" "));
  const requestedEdges = new Set(relations.split(" "));
  const nodeTypes = profile.nodeTypes
    .filter((type) => requestedNodes.has(type.id))
    .map((type) => type.id);
  const allowed = new Set(nodeTypes);
  const edgeTypes = profile.edgeTypes
    .filter(
      (type) =>
        requestedEdges.has(type.id) &&
        (type.connections
          ? type.connections.some((pair) => allowed.has(pair.source) && allowed.has(pair.target))
          : type.sources.some((source) => allowed.has(source)) &&
            type.targets.some((target) => allowed.has(target))),
    )
    .map((type) => type.id);
  return {
    ...config,
    nodeTypes,
    edgeTypes,
    documentation: [
      { label: "ArchiMate 4 vocabulary", url: "https://publications.opengroup.org/c260" },
      {
        label: "Viewpoint design guidance",
        url: "https://archimate-community.pages.opengroup.org/workgroups/archimate-101/",
      },
    ],
  };
}

export function archimateViewTypes(profile: Profile): ViewType[] {
  const domains = [
    ["business", "Business", "Business"],
    ["application", "Application", "Application"],
    ["technology", "Technology", "Technology"],
    ["motivation", "Motivation", "Motivation"],
    ["strategy", "Strategy", "Strategy"],
    ["implementation", "Implementation and migration", "Implementation and Migration"],
  ].map(([id, label, group]) => preset(profile, id, label, [group, "Common", "Junctions"]));
  return [
    ...domains,
    archimatePreset(
      profile,
      {
        id: "organization",
        label: "Business organization",
        group: "Business and behavior",
        description:
          "Show organizational structure, roles, collaborations, and locations around a business actor.",
      },
      "businessActor businessInterface role collaboration location grouping",
      "composition aggregation assignment serving specialization association",
    ),
    archimatePreset(
      profile,
      {
        id: "process",
        label: "Event and process context",
        group: "Business and behavior",
        description:
          "Follow an event or process with its performers, information, and realized services.",
      },
      "event process function service role collaboration businessActor businessInterface businessObject location grouping andJunction orJunction",
      "composition aggregation assignment realization serving access triggering flow association",
    ),
    archimatePreset(
      profile,
      {
        id: "service-realization",
        label: "Service realization",
        group: "Business and behavior",
        description:
          "Trace a service to the behavior, people, applications, and information that realize it.",
      },
      "service process function event role collaboration businessActor businessInterface businessObject applicationComponent applicationInterface dataObject grouping andJunction orJunction",
      "composition aggregation assignment realization serving access triggering flow association",
    ),
    archimatePreset(
      profile,
      {
        id: "application-usage",
        label: "Application usage",
        group: "Application support",
        description:
          "Connect business behavior to supporting application services, components, interfaces, and information.",
      },
      "businessActor role collaboration process function event service businessObject applicationComponent applicationInterface dataObject grouping andJunction orJunction",
      "composition aggregation assignment realization serving access triggering flow association",
    ),
    archimatePreset(
      profile,
      {
        id: "application-cooperation",
        label: "Application cooperation",
        group: "Application support",
        description:
          "Explain application cooperation through services, behavior, interfaces, and information exchange.",
      },
      "applicationComponent applicationInterface dataObject role service process function event collaboration location grouping andJunction orJunction",
      "composition aggregation assignment realization serving access triggering flow specialization association",
    ),
    archimatePreset(
      profile,
      {
        id: "technology-usage",
        label: "Technology usage",
        group: "Technology support",
        description:
          "Show the runtime infrastructure and technology services supporting application behavior.",
      },
      "applicationComponent applicationInterface role service process function event collaboration node device systemSoftware technologyInterface communicationNetwork path artifact location grouping andJunction orJunction",
      "composition aggregation assignment realization serving access triggering flow association",
    ),
    archimatePreset(
      profile,
      {
        id: "deployment",
        label: "Application deployment",
        group: "Technology support",
        description:
          "Trace application components through implementation artifacts to their runtime nodes and infrastructure.",
      },
      "applicationComponent applicationInterface artifact node device systemSoftware technologyInterface communicationNetwork path role service process function location grouping andJunction orJunction",
      "composition aggregation assignment realization serving access flow association",
    ),
    archimatePreset(
      profile,
      {
        id: "capability-realization",
        label: "Capability realization",
        group: "Strategy realization",
        description:
          "Connect a capability to its decomposition, resources, implementing behavior, and intended outcomes.",
      },
      "capability resource valueStream courseOfAction outcome role collaboration process function service businessActor applicationComponent node grouping",
      "composition aggregation assignment realization serving influence association",
    ),
  ];
}

export function safeViewTypes(profile: Profile, aiNative = false): ViewType[] {
  const types = [
    preset(profile, "work", "Work and delivery", [
      "Backlogs and work",
      "Delivery organization",
      "Delivery and flow",
      "Roles and responsibilities",
    ]),
    preset(profile, "planning", "Planning and dependencies", [
      "Cadence and planning",
      "Delivery organization",
      "Backlogs and work",
      "Value streams and products",
      "Objectives and measures",
    ]),
  ];
  if (aiNative)
    types.push(
      preset(profile, "ai-outcomes", "AI-Native outcomes and evidence", [
        "AI-Native outcomes",
        "AI-Native discovery and evidence",
        "AI-Native planning and delivery",
        "Backlogs and work",
        "Objectives and measures",
      ]),
      preset(profile, "ai-governance", "AI workflows and governance", [
        "AI-Native planning and delivery",
        "AI grounding",
        "AI Innovation Pipeline",
        "AI governance and assurance",
      ]),
    );
  return types;
}
