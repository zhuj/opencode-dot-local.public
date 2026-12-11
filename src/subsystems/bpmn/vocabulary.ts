import type {
  DocumentationLink,
  NotationEdge,
  NotationNode,
  NotationVocabulary,
  PropertySpec,
} from "../base/notation.ts";

export const BPMN_SYSTEM_ID = "bpmn";

function specification(section: string, page: number): DocumentationLink[] {
  return [
    {
      label: `OMG BPMN 2.0.2 · ${section}`,
      url: `https://www.omg.org/spec/BPMN/2.0.2/PDF#page=${page + 30}`,
    },
  ];
}

export const processDocs = specification("§10 Process", 143);
export const poolDocs = specification("§9.3 Pools and participants", 111);
const laneDocs = specification("§10.8 Lanes", 304);
const taskDocs = specification("§10.3 Activities", 149);
const eventDocs = specification("§10.5 Events", 232);
const gatewayDocs = specification("§10.6 Gateways", 286);
export const dataDocs = specification("§10.4 Items and data", 202);
const messageDocs = specification("§8.4.11 Message", 91);
const artifactDocs = specification("§8.4.1 Artifacts", 64);
const sequenceDocs = specification("§8.4.13 Sequence flow", 95);
const messageFlowDocs = specification("§9.4 Message flow", 119);
const dataAssociationDocs = specification("§10.4.1 Data association", 220);

function field(
  type: "string" | "boolean",
  label: string,
  description: string,
  documentation: DocumentationLink[],
): PropertySpec {
  return { type, label, description, documentation };
}

function choices(
  label: string,
  description: string,
  options: string[],
  defaultValue: string,
  documentation: DocumentationLink[],
): PropertySpec {
  return { type: "enum", label, description, options, default: defaultValue, documentation };
}

const scope = {
  processId: field(
    "string",
    "Process ID",
    "ID of the Process or Sub-Process that directly contains this element.",
    processDocs,
  ),
  participantId: field(
    "string",
    "Participant ID",
    "ID of the Participant (Pool) responsible for this element.",
    poolDocs,
  ),
};
const laneId = field(
  "string",
  "Lane ID",
  "ID of the Lane responsible for this flow element.",
  laneDocs,
);
const flowScope = { ...scope, laneId };
const messageId = field(
  "string",
  "Message ID",
  "ID of the BPMN Message that describes the exchanged payload.",
  messageDocs,
);
const activityFields = {
  ...flowScope,
  loopKind: choices(
    "Loop characteristics",
    "Describe repetition for this activity. Multi-instance runs repeat for a collection of items.",
    ["none", "standard", "multi-instance-parallel", "multi-instance-sequential"],
    "none",
    taskDocs,
  ),
};
const eventFields = { ...flowScope, messageId };
const eventKind = (label: string, description: string, options: string[], defaultValue: string) =>
  choices(label, description, options, defaultValue, eventDocs);

const nodeTypes = [
  {
    id: "process",
    label: "Process",
    documentation: processDocs,
    description: "A named process scope for activities, events, gateways and their sequence flows.",
    properties: {
      purpose: field(
        "string",
        "Process purpose",
        "What the work in this process is intended to accomplish.",
        processDocs,
      ),
    },
  },
  {
    id: "participant",
    label: "Participant / Pool",
    documentation: poolDocs,
    description:
      "A business entity or role in a collaboration. The pool can show its own process or represent an external participant.",
    properties: {
      processId: field(
        "string",
        "Process ID",
        "ID of the top-level Process represented in this pool. An external pool can leave this blank.",
        poolDocs,
      ),
    },
  },
  {
    id: "lane",
    label: "Lane",
    documentation: laneDocs,
    description:
      "A partition of a process used to group flow elements by responsibility or another category.",
    properties: {
      ...scope,
      responsibility: field(
        "string",
        "Responsibility",
        "Team, role or category that this lane represents.",
        laneDocs,
      ),
    },
  },
  {
    id: "start-event",
    label: "Start Event",
    documentation: eventDocs,
    description: "Starts a process path. A named trigger can identify the event that starts it.",
    properties: {
      ...eventFields,
      eventKind: eventKind(
        "Start trigger",
        "The trigger that begins this process, or none for an untyped start.",
        ["none", "message", "timer", "conditional", "signal", "multiple", "parallel-multiple"],
        "none",
      ),
    },
  },
  {
    id: "intermediate-catch-event",
    label: "Intermediate Catch Event",
    documentation: eventDocs,
    description:
      "Waits for an event before the flow continues, such as a received message or an elapsed timer.",
    properties: {
      ...eventFields,
      eventKind: eventKind(
        "Catch trigger",
        "The event that the process waits for at this point.",
        ["message", "timer", "conditional", "signal", "multiple", "parallel-multiple"],
        "timer",
      ),
    },
  },
  {
    id: "intermediate-throw-event",
    label: "Intermediate Throw Event",
    documentation: eventDocs,
    description:
      "Produces an event while a process path is running. An untyped throw can mark a point of interest.",
    properties: {
      ...eventFields,
      eventKind: eventKind(
        "Thrown event",
        "The action this event performs, or none for a named point in the flow.",
        ["none", "message", "escalation", "compensation", "signal", "multiple"],
        "none",
      ),
    },
  },
  {
    id: "boundary-event",
    label: "Boundary Event",
    documentation: eventDocs,
    description:
      "Catches a trigger while an attached activity is running and can start an exception or additional path.",
    properties: {
      ...eventFields,
      eventKind: eventKind(
        "Boundary trigger",
        "The occurrence to watch for while the attached activity runs.",
        [
          "timer",
          "message",
          "error",
          "escalation",
          "conditional",
          "signal",
          "multiple",
          "parallel-multiple",
        ],
        "timer",
      ),
      activityId: field(
        "string",
        "Attached activity ID",
        "ID of the Task, Sub-Process or Call Activity on whose boundary this event belongs.",
        eventDocs,
      ),
      interrupting: {
        ...field(
          "boolean",
          "Interrupts activity",
          "When selected, this event stops its attached activity. Error triggers always interrupt.",
          eventDocs,
        ),
        default: true,
      },
    },
  },
  {
    id: "end-event",
    label: "End Event",
    documentation: eventDocs,
    description:
      "Ends a process path. An optional result describes what the event produces or how it ends the scope.",
    properties: {
      ...eventFields,
      eventKind: eventKind(
        "End result",
        "The outcome when this path ends, or none for ordinary completion.",
        [
          "none",
          "message",
          "escalation",
          "error",
          "compensation",
          "signal",
          "terminate",
          "multiple",
        ],
        "none",
      ),
    },
  },
  {
    id: "task",
    label: "Task",
    documentation: taskDocs,
    description: "An activity represented as one step at this level of process detail.",
    properties: {
      ...activityFields,
      taskKind: choices(
        "Task kind",
        "Classify the work as generic, human, automated or message-oriented.",
        ["generic", "user", "manual", "service", "script", "business-rule", "send", "receive"],
        "generic",
        taskDocs,
      ),
    },
  },
  {
    id: "sub-process",
    label: "Sub-Process",
    documentation: taskDocs,
    description: "An activity whose internal flow has its own scope within the enclosing process.",
    properties: activityFields,
  },
  {
    id: "call-activity",
    label: "Call Activity",
    documentation: taskDocs,
    description:
      "An activity that invokes reusable work. Use the called process field to point to a reusable Process in the model.",
    properties: {
      ...activityFields,
      calledProcessId: field(
        "string",
        "Called process ID",
        "ID of the reusable top-level BPMN Process this activity invokes.",
        taskDocs,
      ),
    },
  },
  {
    id: "exclusive-gateway",
    label: "Exclusive Gateway",
    documentation: gatewayDocs,
    description:
      "Chooses one outgoing path or merges alternate incoming paths without synchronization.",
    properties: flowScope,
  },
  {
    id: "inclusive-gateway",
    label: "Inclusive Gateway",
    documentation: gatewayDocs,
    description:
      "Takes each eligible outgoing path or joins the incoming paths that were activated.",
    properties: flowScope,
  },
  {
    id: "parallel-gateway",
    label: "Parallel Gateway",
    documentation: gatewayDocs,
    description: "Starts all outgoing paths or waits for each incoming path before continuing.",
    properties: flowScope,
  },
  {
    id: "event-based-gateway",
    label: "Event-Based Gateway",
    documentation: gatewayDocs,
    description:
      "Waits on alternative events or Receive Tasks and continues on the path whose trigger occurs first.",
    properties: flowScope,
  },
  {
    id: "complex-gateway",
    label: "Complex Gateway",
    documentation: gatewayDocs,
    description: "Routes or synchronizes paths using a specified activation condition.",
    properties: {
      ...flowScope,
      activationCondition: field(
        "string",
        "Activation condition",
        "Describe when the incoming paths enable this gateway.",
        gatewayDocs,
      ),
    },
  },
  {
    id: "data-object",
    label: "Data Object",
    documentation: dataDocs,
    description: "Information available within a process, such as an order or approval record.",
    properties: {
      ...scope,
      state: field(
        "string",
        "State",
        "Condition of the information at this point, such as approved.",
        dataDocs,
      ),
      collection: field(
        "boolean",
        "Collection",
        "Indicates that this data object represents a set of items.",
        dataDocs,
      ),
    },
  },
  {
    id: "data-store",
    label: "Data Store",
    documentation: dataDocs,
    description: "Information storage that can persist beyond the life of a process instance.",
    properties: {
      reference: field(
        "string",
        "Storage reference",
        "Name or identifier of the persistent store.",
        dataDocs,
      ),
    },
  },
  {
    id: "message",
    label: "Message",
    documentation: messageDocs,
    description:
      "The contents of a communication between participants. Use its ID on a Message Flow or Message Event.",
    properties: {
      payload: field(
        "string",
        "Payload description",
        "Describe the information carried by the message and any meaningful format.",
        messageDocs,
      ),
    },
  },
  {
    id: "text-annotation",
    label: "Text Annotation",
    documentation: artifactDocs,
    description:
      "A note for readers of the model that can be attached to another element by an Association.",
    properties: {
      text: field(
        "string",
        "Annotation text",
        "Additional context or explanation for the reader.",
        artifactDocs,
      ),
    },
  },
  {
    id: "group",
    label: "Group",
    documentation: artifactDocs,
    description: "A visual grouping of related elements for reading or analysis.",
    properties: {
      category: field(
        "string",
        "Category",
        "Shared category that explains why the elements are grouped.",
        artifactDocs,
      ),
    },
  },
] as const satisfies NotationNode[];

export const bpmnActivityIds = ["task", "sub-process", "call-activity"];
const referenceTargets = {
  processId: ["process", "sub-process"],
  participantId: ["participant"],
  laneId: ["lane"],
  activityId: bpmnActivityIds,
  calledProcessId: ["process"],
  messageId: ["message"],
};
export type BpmnReferenceField = keyof typeof referenceTargets;
export const bpmnReferenceFields = Object.keys(referenceTargets) as BpmnReferenceField[];

/** Local BPMN entity types eligible for a reference field in the inspector or model. */
export function bpmnReferenceTargetTypes(
  key: string,
  ownerType: string,
): readonly string[] | undefined {
  if (key === "processId" && ownerType === "participant") return ["process"];
  if (Object.hasOwn(referenceTargets, key)) return referenceTargets[key as BpmnReferenceField];
}

const gateways = [
  "exclusive-gateway",
  "inclusive-gateway",
  "parallel-gateway",
  "event-based-gateway",
  "complex-gateway",
];
const events = [
  "start-event",
  "intermediate-catch-event",
  "intermediate-throw-event",
  "boundary-event",
  "end-event",
];
export const flowNodes = [...events, ...bpmnActivityIds, ...gateways];
export const dataNodes = ["data-object", "data-store"];
const annotatedElements = nodeTypes.map((type) => type.id).filter((id) => id !== "text-annotation");
const eventGatewayTargets = new Set(["intermediate-catch-event", "task"]);
const sequenceSources = flowNodes.filter((id) => id !== "end-event");
const sequenceTargets = flowNodes.filter((id) => id !== "start-event" && id !== "boundary-event");

export const bpmnVocabulary = {
  id: BPMN_SYSTEM_ID,
  version: "1.0.0",
  label: "BPMN",
  description:
    "Describe business processes, event paths, collaboration between participants, and data exchanged during work.",
  nodeTypes,
  edgeTypes: [
    {
      id: "sequence-flow",
      label: "Sequence Flow",
      allowSelf: true,
      allowParallel: true,
      description:
        "Directs the order of flow between activities, events and gateways in a single process scope.",
      documentation: sequenceDocs,
      sources: sequenceSources,
      targets: sequenceTargets,
      connections: sequenceSources.flatMap((source) =>
        sequenceTargets
          .filter((target) => source !== "event-based-gateway" || eventGatewayTargets.has(target))
          .map((target) => ({ source, target })),
      ),
      properties: {
        condition: field(
          "string",
          "Condition",
          "Describe when to take this flow. Apply a condition to an activity or an Exclusive, Inclusive, or Complex Gateway.",
          sequenceDocs,
        ),
        defaultFlow: {
          ...field(
            "boolean",
            "Default flow",
            "Use the flow when no other outgoing condition is met. An eligible source can have one default flow.",
            sequenceDocs,
          ),
          default: false,
        },
      },
    },
    {
      id: "message-flow",
      label: "Message Flow",
      allowParallel: true,
      description:
        "Shows communication from a sending activity, event or pool to a receiver in another participant.",
      documentation: messageFlowDocs,
      sources: ["participant", ...bpmnActivityIds, "intermediate-throw-event", "end-event"],
      targets: [
        "participant",
        ...bpmnActivityIds,
        "start-event",
        "intermediate-catch-event",
        "boundary-event",
      ],
      properties: { messageId },
    },
    {
      id: "association",
      label: "Association",
      description: "Associates a Text Annotation with the BPMN element it explains.",
      documentation: artifactDocs,
      sources: ["text-annotation"],
      targets: annotatedElements,
    },
    {
      id: "data-input-association",
      label: "Data Input Association",
      documentation: dataAssociationDocs,
      description:
        "Identifies data read by an activity or supplied as the payload of a throwing event.",
      sources: dataNodes,
      targets: [...bpmnActivityIds, "intermediate-throw-event", "end-event"],
    },
    {
      id: "data-output-association",
      label: "Data Output Association",
      documentation: dataAssociationDocs,
      description: "Identifies data written by an activity or made available by a catching event.",
      sources: [...bpmnActivityIds, "start-event", "intermediate-catch-event", "boundary-event"],
      targets: dataNodes,
    },
  ] as const satisfies NotationEdge[],
  constraints: [],
} satisfies NotationVocabulary;
