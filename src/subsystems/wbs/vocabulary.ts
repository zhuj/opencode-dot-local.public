import type {
  DocumentationLink,
  NotationEdge,
  NotationNode,
  NotationVocabulary,
  PropertySpec,
} from "../base/notation.ts";

const nasaHandbook: DocumentationLink = {
  label: "NASA Work Breakdown Structure Handbook",
  url: "https://ntrs.nasa.gov/citations/20250006071",
};
const pmiStandard: DocumentationLink = {
  label: "PMI Practice Standard for Work Breakdown Structures",
  url: "https://www.pmi.org/standards/work-breakdown-structures-third-edition",
};
const pmiLifecycle: DocumentationLink = {
  label: "PMI guidance on WBS and the project lifecycle",
  url: "https://www.pmi.org/learning/library/applying-work-breakdown-structure-project-lifecycle-6979",
};
const evmDefinitions: DocumentationLink = {
  label: "U.S. Department of Defense earned value management definitions",
  url: "https://www.acq.osd.mil/asda/dpc/api/ipm/evm-definitions.html",
};
export const scopeDocs = [nasaHandbook, pmiStandard];
export const controlDocs = [evmDefinitions, nasaHandbook];

function field(
  type: "string" | "number",
  label: string,
  description: string,
  documentation = scopeDocs,
): PropertySpec {
  return { type, label, description, documentation };
}

const dictionaryFields = {
  wbsCode: field(
    "string",
    "WBS code",
    "A reference code for this element, such as 1.2.3. Record the code used in your project.",
  ),
  scope: field(
    "string",
    "Scope statement",
    "Describe the work or result included in this element and any important exclusions.",
  ),
  owner: field(
    "string",
    "Responsible owner",
    "The role, person or organizational unit accountable for this element.",
  ),
};
const budgetFields = {
  budgetAmount: {
    ...field(
      "number",
      "Budget amount",
      "The planned budget in the currency identified for this element.",
      controlDocs,
    ),
    minimum: 0,
  },
  budgetCurrency: field(
    "string",
    "Budget currency",
    "Currency code for the budget amount, such as USD.",
    controlDocs,
  ),
};
const completionCriteria = field(
  "string",
  "Completion criteria",
  "Evidence or conditions that establish when the work is complete.",
);
const plannedWindow = field(
  "string",
  "Planned window",
  "Expected delivery or execution period, such as 2027 Q1.",
);

const nodeTypes = [
  {
    id: "project",
    label: "Project",
    documentation: scopeDocs,
    description:
      "The root for a project’s scope. Its descendants organize the work required to deliver the project results.",
    properties: {
      ...dictionaryFields,
      objective: field(
        "string",
        "Project objective",
        "The outcome the total scope is intended to achieve.",
      ),
    },
  },
  {
    id: "phase",
    label: "Phase",
    documentation: [pmiLifecycle, pmiStandard],
    description:
      "A lifecycle segment that groups the deliverables or packages for a stage of the project.",
    properties: { ...dictionaryFields, plannedWindow },
  },
  {
    id: "deliverable",
    label: "Deliverable",
    documentation: scopeDocs,
    description:
      "A verifiable product, service or result that can be subdivided into smaller deliverables or managed packages.",
    properties: { ...dictionaryFields, completionCriteria },
  },
  {
    id: "control-account",
    label: "Control Account",
    documentation: controlDocs,
    description:
      "A management point where an organization takes responsibility for scope, schedule and budget across its packages.",
    properties: { ...dictionaryFields, ...budgetFields, plannedWindow },
  },
  {
    id: "work-package",
    label: "Work Package",
    documentation: scopeDocs,
    description:
      "A leaf of the hierarchy where specific work can be assigned, estimated and measured.",
    properties: {
      ...dictionaryFields,
      ...budgetFields,
      completionCriteria,
      plannedWindow,
      effortHours: {
        ...field(
          "number",
          "Estimated effort (hours)",
          "Estimated labor hours to complete this work package.",
          controlDocs,
        ),
        minimum: 0,
        unit: "h",
      },
      status: {
        type: "enum",
        label: "Status",
        options: ["planned", "in-progress", "complete"],
        default: "planned",
        description: "The current progress state recorded for the work package.",
        documentation: scopeDocs,
      },
    },
  },
  {
    id: "planning-package",
    label: "Planning Package",
    documentation: controlDocs,
    description:
      "Identifiable future work in a control account that still needs to be developed into detailed work packages.",
    properties: { ...dictionaryFields, ...budgetFields, plannedWindow },
  },
] as const satisfies NotationNode[];

const connections = [
  { source: "project", targets: ["phase", "deliverable", "control-account", "work-package"] },
  { source: "phase", targets: ["phase", "deliverable", "control-account", "work-package"] },
  { source: "deliverable", targets: ["deliverable", "control-account", "work-package"] },
  { source: "control-account", targets: ["work-package", "planning-package"] },
];

export const wbsVocabulary = {
  id: "wbs",
  version: "1.0.0",
  label: "Work Breakdown Structure",
  description:
    "Organize project scope into deliverables, control accounts and packages using a parent-to-child hierarchy.",
  nodeTypes,
  edgeTypes: [
    {
      id: "decomposes",
      label: "Decomposes",
      maxIncoming: 1,
      description:
        "Connects a scope element to a child containing part of its work. Each child has at most one parent.",
      documentation: [nasaHandbook, pmiLifecycle],
      sources: connections.map((rule) => rule.source),
      targets: [...new Set(connections.flatMap((rule) => rule.targets))],
      connections: connections.flatMap(({ source, targets }) =>
        targets.map((target) => ({ source, target })),
      ),
    },
  ] as const satisfies NotationEdge[],
  constraints: [{ kind: "forest", edgeTypes: ["decomposes"] }],
} satisfies NotationVocabulary;
