import { createContext as createBpmnContext } from "../../subsystems/bpmn/model-context.ts";
import {
  createModelingContext,
  type ModelingContext,
  type ModelingNode,
} from "../../subsystems/data-type/modeling-context.ts";
import type { EmbeddedContent, EmbeddedContentContext } from "./contracts.js";
import { ContentBuilder, entityLabel, label, text } from "./helpers.js";

/** Member-only and tiny notation elements deliberately keep their compact representation. */
export const MODELING_EMBEDDED_KINDS: Readonly<Record<string, readonly string[]>> = {
  class: ["classifier", "operation", "property"],
  "data-type": ["record", "enum", "union", "scalar", "collection", "alias"],
  er: ["entity", "foreign-key", "key", "attribute"],
  "use-case": ["use-case", "system-boundary", "actor"],
  dfd: ["process", "data-store", "external-entity"],
  bpmn: [
    "process",
    "call-activity",
    "text-annotation",
    "message",
    "task",
    "sub-process",
    "data-object",
    "data-store",
    "lane",
    "participant",
    "exclusive-gateway",
    "inclusive-gateway",
    "complex-gateway",
  ],
  sequence: ["interaction", "fragment", "lifeline", "execution"],
};

const join = (values: readonly string[], maximum = 8): string =>
  values.slice(0, maximum).join(", ") +
  (values.length > maximum ? ` … +${values.length - maximum} more` : "");
const name = (node: ModelingNode): string => node.label || node.id;

/** Canonical model joins are independent of current view membership and geometry. */
class ModelReader {
  readonly model: ModelingContext;
  readonly body = new ContentBuilder();
  private readonly notices = new Set<string>();
  constructor(readonly context: EmbeddedContentContext) {
    this.model = createModelingContext(context.document, context.profile);
  }
  value(node: ModelingNode, key: string): unknown {
    return this.model.property(node, key);
  }
  word(node: ModelingNode, key: string): string {
    return text(this.value(node, key));
  }
  facts(title: string, node: ModelingNode, fields: readonly string[]): void {
    this.body.facts(
      title,
      fields.map((key) => [label(key), this.value(node, key)]),
    );
  }
  members(owner: ModelingNode, relation: string): ModelingNode[] {
    const links = this.model.outgoing(owner.id, relation);
    const missing = links.filter((edge) => !this.context.document.entities[edge.targetId]);
    if (missing.length)
      this.notices.add(
        `${missing.length} ${relation.split(":")[1]} member reference(s) are unavailable.`,
      );
    return [
      ...new Map(this.model.children(owner.id, relation).map((item) => [item.id, item])).values(),
    ].sort(
      (a, b) =>
        this.model.number(a, "ordinal") - this.model.number(b, "ordinal") ||
        a.id.localeCompare(b.id),
    );
  }
  slot(node: ModelingNode, relation: string): string {
    const links = this.model.outgoing(node.id, relation);
    if (!links.length) return "Unspecified";
    const values = links.map((edge) => entityLabel(this.context, edge.targetId));
    if (links.length > 1) {
      this.notices.add(
        `Multiple ${relation.split(":")[1]} targets are recorded for ${name(node)}.`,
      );
      return `Ambiguous: ${join(values)}`;
    }
    return values[0]!;
  }
  linkedNames(node: ModelingNode, relation: string, direction: "in" | "out" = "out"): string {
    return join(
      (direction === "out"
        ? this.model.outgoing(node.id, relation)
        : this.model.incoming(node.id, relation)
      ).map((edge) =>
        entityLabel(this.context, direction === "out" ? edge.targetId : edge.sourceId),
      ),
    );
  }
  reference(node: ModelingNode, key: string, allowed?: readonly string[]): string {
    const value = this.word(node, key);
    if (!value) return "";
    const target = this.model.reference(
      node,
      key,
      allowed ?? [...new Set(this.model.nodes.map((item) => this.model.canonical(item)))],
    );
    return target ? name(target) : `${value} (unavailable)`;
  }
  multiplicity(node: ModelingNode): string {
    const lower = this.word(node, "lower"),
      upper = this.word(node, "upper");
    return lower || upper ? `${lower || "?"}..${upper || "?"}` : "";
  }
  flags(node: ModelingNode, fields: readonly string[]): string {
    return fields
      .filter((key) => this.value(node, key) === true)
      .map(label)
      .join(", ");
  }
  finish(): EmbeddedContent {
    for (const diagnostic of this.model.diagnostics) this.notices.add(diagnostic.message);
    for (const message of [...this.notices].slice(0, 8)) this.body.notice(message);
    if (this.notices.size > 8)
      this.body.notice(
        `${this.notices.size - 8} more reference issues are available in the source.`,
      );
    return this.body.build();
  }
}

function parameterSignature(read: ModelReader, parameter: ModelingNode): string {
  const direction = read.word(parameter, "direction");
  const multiplicity = read.multiplicity(parameter);
  const initial = read.word(parameter, "defaultExpression");
  return (
    `${direction && direction !== "in" ? `${direction} ` : ""}${name(parameter)}: ${read.slot(parameter, "class:parameter-type")}` +
    (multiplicity && multiplicity !== "1..1" ? ` [${multiplicity}]` : "") +
    (read.value(parameter, "nullable") === true ? " nullable" : "") +
    (initial ? ` = ${initial}` : "")
  );
}

function operationSignature(read: ModelReader, operation: ModelingNode): string {
  const parameters = read.members(operation, "class:has-parameter");
  const inputs = parameters.filter((item) => read.word(item, "direction") !== "return");
  const returns = parameters.filter((item) => read.word(item, "direction") === "return");
  return (
    `${name(operation)}(${join(inputs.map((parameter) => parameterSignature(read, parameter)))})` +
    (returns.length
      ? ` → ${join(
          returns.map(
            (parameter) =>
              read.slot(parameter, "class:parameter-type") +
              (read.multiplicity(parameter) !== "1..1"
                ? ` [${read.multiplicity(parameter)}]`
                : "") +
              (read.value(parameter, "nullable") === true ? " nullable" : ""),
          ),
        )}`
      : "")
  );
}

function classContent(read: ModelReader): void {
  const { entity, kind } = read.context,
    body = read.body;
  if (kind === "classifier") {
    read.facts("Classifier", entity, ["classifierKind", "namespace", "abstract"]);
    body.table(
      "Properties",
      ["Visibility", "Name", "Type", "Multiplicity", "Flags", "Default"],
      read
        .members(entity, "class:owns-property")
        .map((property) => [
          read.word(property, "visibility"),
          name(property),
          read.slot(property, "class:property-type"),
          read.multiplicity(property),
          read.flags(property, ["readOnly", "static", "nullable"]),
          read.word(property, "defaultExpression"),
        ]),
    );
    body.table(
      "Operations",
      ["Visibility", "Signature", "Flags"],
      read
        .members(entity, "class:owns-operation")
        .map((operation) => [
          read.word(operation, "visibility"),
          operationSignature(read, operation),
          read.flags(operation, ["static", "abstract", "query"]),
        ]),
    );
    body.facts(
      "Inheritance",
      [
        ["Base classifiers", read.linkedNames(entity, "class:generalizes")],
        ["Realized interfaces", read.linkedNames(entity, "class:realizes")],
      ],
      "linked",
    );
  } else if (kind === "operation") {
    body.facts("Signature", [["Operation", operationSignature(read, entity)]], "linked");
    read.facts("Operation", entity, ["visibility", "static", "abstract", "query"]);
    body.table(
      "Parameters and return",
      ["Direction", "Name", "Type", "Multiplicity", "Nullable", "Default"],
      read
        .members(entity, "class:has-parameter")
        .map((parameter) => [
          read.word(parameter, "direction"),
          name(parameter),
          read.slot(parameter, "class:parameter-type"),
          read.multiplicity(parameter),
          read.value(parameter, "nullable"),
          read.word(parameter, "defaultExpression"),
        ]),
    );
  } else {
    body.facts("Property type", [["Type", read.slot(entity, "class:property-type")]], "linked");
    body.facts("Property", [
      ["Visibility", read.word(entity, "visibility")],
      ["Multiplicity", read.multiplicity(entity)],
      ["Nullable", read.value(entity, "nullable")],
      ["Read only", read.value(entity, "readOnly")],
      ["Static", read.value(entity, "static")],
      ["Default expression", read.word(entity, "defaultExpression")],
    ]);
  }
  body.markdown("Description", entity.properties.description);
}

function dataTypeContent(read: ModelReader): void {
  const { entity, kind } = read.context,
    body = read.body;
  if (kind === "record") {
    read.facts("Record", entity, ["namespace", "contractVersion", "openness"]);
    body.table(
      "Fields",
      ["Name", "Wire name", "Type", "Required", "Nullable", "Read only"],
      read
        .members(entity, "data-type:has-field")
        .map((field) => [
          name(field),
          read.word(field, "wireName") === name(field) ? "" : read.word(field, "wireName"),
          read.slot(field, "data-type:field-type"),
          read.value(field, "required"),
          read.value(field, "nullable"),
          read.value(field, "readOnly"),
        ]),
    );
  } else if (kind === "enum") {
    read.facts("Enumeration", entity, ["literalDomain"]);
    body.table(
      "Values",
      ["Name", "Literal", "Kind"],
      read
        .members(entity, "data-type:has-value")
        .map((value) => [
          name(value),
          read.word(value, "literal"),
          read.word(value, "literalKind"),
        ]),
    );
  } else if (kind === "union") {
    read.facts("Union", entity, ["unionKind", "discriminator"]);
    body.table(
      "Variants",
      ["Name", "Tag", "Type"],
      read
        .members(entity, "data-type:has-variant")
        .map((variant) => [
          name(variant),
          read.word(variant, "tagValue"),
          read.slot(variant, "data-type:variant-type"),
        ]),
    );
  } else if (kind === "scalar") {
    read.facts("Scalar and constraints", entity, [
      "scalarKind",
      "unit",
      "formatHint",
      "minimum",
      "maximum",
      "minLength",
      "maxLength",
      "pattern",
    ]);
  } else if (kind === "collection") {
    read.facts("Collection", entity, ["collectionKind", "minItems", "maxItems"]);
    body.facts(
      "Types",
      read.word(entity, "collectionKind") === "map"
        ? [
            ["Key", read.slot(entity, "data-type:key-type")],
            ["Value", read.slot(entity, "data-type:value-type")],
          ]
        : [["Item", read.slot(entity, "data-type:item-type")]],
      "linked",
    );
  } else {
    body.facts("Target", [["Type", read.slot(entity, "data-type:alias-of")]], "linked");
    read.facts("Alias", entity, ["opaque"]);
  }
  body.markdown("Description", entity.properties.description);
}

function keyAttributes(read: ModelReader, key: ModelingNode): string {
  return join(
    read
      .members(key, "er:has-key-member")
      .map((member) => read.slot(member, "er:key-member-attribute")),
  );
}
function attributeKeys(read: ModelReader, attribute: ModelingNode): string {
  const result = new Set<string>();
  for (const link of read.model.incoming(attribute.id, "er:key-member-attribute")) {
    for (const owner of read.model.incoming(link.sourceId, "er:has-key-member")) {
      const key = read.context.document.entities[owner.sourceId];
      if (key) result.add(`${read.word(key, "kind") || "Key"}: ${name(key)}`);
    }
  }
  for (const link of read.model.incoming(attribute.id, "er:source-attribute")) {
    for (const owner of read.model.incoming(link.sourceId, "er:has-foreign-key-member"))
      result.add(`FK: ${entityLabel(read.context, owner.sourceId)}`);
  }
  return join([...result]);
}
function foreignTarget(read: ModelReader, foreignKey: ModelingNode): string {
  const links = read.model.outgoing(foreignKey.id, "er:references-key");
  if (links.length !== 1) return read.slot(foreignKey, "er:references-key");
  const key = read.context.document.entities[links[0]!.targetId];
  if (!key) return read.slot(foreignKey, "er:references-key");
  const owners = read.linkedNames(key, "er:owns-key", "in");
  return `${owners ? `${owners} / ` : ""}${name(key)}`;
}
function foreignMappings(read: ModelReader, foreignKey: ModelingNode): string[][] {
  return read.members(foreignKey, "er:has-foreign-key-member").map((member) => {
    const targets = read.model.outgoing(member.id, "er:target-key-member");
    const targetMember =
      targets.length === 1 ? read.context.document.entities[targets[0]!.targetId] : undefined;
    const target = targetMember
      ? read.slot(targetMember, "er:key-member-attribute")
      : read.slot(member, "er:target-key-member");
    return [read.slot(member, "er:source-attribute"), target];
  });
}
function erContent(read: ModelReader): void {
  const { entity, kind } = read.context,
    body = read.body;
  if (kind === "entity") {
    read.facts("Entity", entity, ["namespace", "modelLevel", "storageFamily"]);
    body.table(
      "Attributes",
      ["Name", "Type", "Nullable", "Storage hint", "Default", "Keys"],
      read
        .members(entity, "er:owns-attribute")
        .map((attribute) => [
          name(attribute),
          read.slot(attribute, "er:attribute-type"),
          read.value(attribute, "nullable"),
          read.word(attribute, "storageTypeHint"),
          read.word(attribute, "defaultExpression"),
          attributeKeys(read, attribute),
        ]),
    );
    body.table(
      "Keys",
      ["Name", "Kind", "Attributes"],
      read
        .members(entity, "er:owns-key")
        .map((key) => [name(key), read.word(key, "kind"), keyAttributes(read, key)]),
    );
    body.table(
      "Foreign keys",
      ["Name", "Target", "Mappings", "On delete", "On update"],
      read
        .members(entity, "er:owns-foreign-key")
        .map((key) => [
          name(key),
          foreignTarget(read, key),
          join(foreignMappings(read, key).map((row) => row.join(" → "))),
          read.word(key, "onDelete"),
          read.word(key, "onUpdate"),
        ]),
    );
  } else if (kind === "foreign-key") {
    body.facts(
      "Reference",
      [
        ["Owner", read.linkedNames(entity, "er:owns-foreign-key", "in")],
        ["Target", foreignTarget(read, entity)],
      ],
      "linked",
    );
    body.table(
      "Attribute mappings",
      ["Source attribute", "Target attribute"],
      foreignMappings(read, entity),
    );
    read.facts("Actions", entity, ["onDelete", "onUpdate"]);
  } else if (kind === "key") {
    read.facts("Key", entity, ["kind"]);
    body.table(
      "Attributes",
      ["Attribute"],
      read
        .members(entity, "er:has-key-member")
        .map((member) => [read.slot(member, "er:key-member-attribute")]),
    );
  } else {
    body.facts("Type", [["Logical type", read.slot(entity, "er:attribute-type")]], "linked");
    read.facts("Attribute", entity, ["storageTypeHint", "nullable", "defaultExpression"]);
    body.facts("Key participation", [["Keys", attributeKeys(read, entity)]], "calculated");
  }
  body.markdown("Description", entity.properties.description);
}

function useCaseContent(read: ModelReader): void {
  const { entity, kind } = read.context,
    body = read.body;
  if (kind === "use-case") {
    body.markdown("Goal", entity.properties.goal);
    const rank = (role: string) => ["primary", "supporting", "other"].indexOf(role);
    const participants = read.model
      .incoming(entity.id, "use-case:participates-in")
      .sort(
        (a, b) =>
          rank(read.word(a, "role")) - rank(read.word(b, "role")) || a.id.localeCompare(b.id),
      );
    body.table(
      "Actors",
      ["Role", "Actor"],
      participants.map((edge) => [
        read.word(edge, "role"),
        entityLabel(read.context, edge.sourceId),
      ]),
    );
    read.facts("Use case", entity, ["level"]);
    body
      .markdown("Precondition", entity.properties.precondition)
      .markdown("Success condition", entity.properties.successCondition)
      .markdown("Description", entity.properties.description);
    body.facts(
      "Included behavior",
      [["Includes", read.linkedNames(entity, "use-case:includes")]],
      "linked",
    );
    body.table(
      "Extensions",
      ["Direction", "Use case", "Condition", "Location"],
      [
        ...read.model
          .outgoing(entity.id, "use-case:extends")
          .map((edge) => [
            "Extends",
            entityLabel(read.context, edge.targetId),
            edge.properties.condition,
            edge.properties.locationHint,
          ]),
        ...read.model
          .incoming(entity.id, "use-case:extends")
          .map((edge) => [
            "Extended by",
            entityLabel(read.context, edge.sourceId),
            edge.properties.condition,
            edge.properties.locationHint,
          ]),
      ],
    );
  } else if (kind === "system-boundary") {
    body.markdown("Scope", entity.properties.scopeStatement);
    body.facts("Subject", [["Represents", read.reference(entity, "subjectRef")]], "linked");
    body.table(
      "Use cases",
      ["Use case", "Goal"],
      read.model
        .incoming(entity.id, "use-case:in-scope")
        .map((edge) => [
          entityLabel(read.context, edge.sourceId),
          read.context.document.entities[edge.sourceId]?.properties.goal,
        ]),
    );
    body.markdown("Description", entity.properties.description);
  } else {
    read.facts("Actor", entity, ["roleKind"]);
    body.markdown("Description", entity.properties.description);
    body.table(
      "Participation",
      ["Role", "Use case"],
      read.model
        .outgoing(entity.id, "use-case:participates-in")
        .map((edge) => [read.word(edge, "role"), entityLabel(read.context, edge.targetId)]),
    );
  }
}

function dfdContent(read: ModelReader): void {
  const { entity, kind } = read.context,
    body = read.body;
  read.facts("Reference", entity, ["reference"]);
  if (kind === "process") body.markdown("Purpose", entity.properties.purpose);
  else if (kind === "data-store") body.markdown("Contents", entity.properties.contents);
  else body.markdown("Role", entity.properties.role);
  const rows = [
    ...read.model
      .incoming(entity.id, "dfd:data-flow")
      .map((edge) => [
        "Incoming",
        entityLabel(read.context, edge.sourceId),
        edge.properties.data,
        edge.properties.format,
        edge.properties.description,
      ]),
    ...read.model
      .outgoing(entity.id, "dfd:data-flow")
      .map((edge) => [
        "Outgoing",
        entityLabel(read.context, edge.targetId),
        edge.properties.data,
        edge.properties.format,
        edge.properties.description,
      ]),
  ];
  body.table("Data exchanged", ["Direction", "Endpoint", "Data", "Format", "Description"], rows);
}

function bpmnContent(read: ModelReader): void {
  const { context } = read,
    { entity, kind } = context,
    body = read.body;
  const diagnostics: { message: string; elementIds: string[] }[] = [];
  const scope = createBpmnContext(context.document, context.profile, (issue) =>
    diagnostics.push(issue),
  );
  const references = scope.references.get(entity.id) ?? {},
    resolved = scope.scopes.get(entity.id);
  const reference = (key: "processId" | "participantId" | "laneId" | "calledProcessId"): string => {
    const id =
      key === "participantId"
        ? resolved?.participantId
        : key === "processId"
          ? resolved?.processId
          : references[key];
    if (id) return entityLabel(context, id);
    const authored = text(entity.properties[key]);
    return authored ? `${authored} (unavailable)` : "";
  };
  const effectiveLane = (id: string): string | undefined => {
    const visited = new Set<string>();
    let current: string | undefined = id;
    while (current && !visited.has(current)) {
      visited.add(current);
      const refs = scope.references.get(current);
      if (refs?.laneId) return refs.laneId;
      current = refs?.activityId;
    }
    return;
  };
  const memberRows = (ownerId: string, ownerKind: string) =>
    [...scope.entities.values()]
      .filter(
        (candidate) =>
          candidate.id !== ownerId &&
          scope.kind(candidate) !== "participant" &&
          (ownerKind === "participant"
            ? scope.scopes.get(candidate.id)?.participantId === ownerId
            : ownerKind === "lane"
              ? effectiveLane(candidate.id) === ownerId
              : scope.scopes.get(candidate.id)?.processId === ownerId),
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((candidate) => [entityLabel(context, candidate.id), label(scope.kind(candidate))]);
  if (kind === "text-annotation") {
    body.markdown("Annotation", entity.properties.text);
    return;
  }
  if (kind === "process")
    body
      .markdown("Purpose", entity.properties.purpose)
      .table("Members", ["Member", "Type"], memberRows(entity.id, kind));
  if (kind === "call-activity") {
    body.facts("Called process", [["Process", reference("calledProcessId")]], "linked");
    const called =
      references.calledProcessId && context.document.entities[references.calledProcessId];
    if (called) body.markdown("Called process purpose", called.properties.purpose);
  }
  if (["task", "sub-process", "call-activity"].includes(kind))
    read.facts("Activity", entity, kind === "task" ? ["taskKind", "loopKind"] : ["loopKind"]);
  if (kind === "lane") body.markdown("Responsibility", entity.properties.responsibility);
  if (kind === "participant") {
    const processId = references.processId,
      process = processId && context.document.entities[processId];
    body.facts("Process", [["Process", reference("processId")]], "linked");
    if (process) body.markdown("Process purpose", process.properties.purpose);
  }
  if (["lane", "participant", "sub-process"].includes(kind))
    body.table("Members", ["Member", "Type"], memberRows(entity.id, kind));
  if (kind === "message") {
    body.markdown("Payload", entity.properties.payload);
    body.table(
      "Message flows",
      ["From", "To", "Message"],
      scope.relationships
        .filter(
          (edge) =>
            edge.kind === "message-flow" && edge.relationship.properties.messageId === entity.id,
        )
        .map((edge) => [
          entityLabel(context, edge.source.id),
          entityLabel(context, edge.target.id),
          context.document.relationships[edge.relationship.id]?.label ?? "",
        ]),
    );
  }
  if (kind === "data-object") read.facts("Data object", entity, ["state", "collection"]);
  if (kind === "data-store") read.facts("Data store", entity, ["reference"]);
  if (kind.endsWith("-gateway")) {
    read.facts("Gateway", entity, ["activationCondition"]);
    body.table(
      "Outgoing branches",
      ["Target", "Condition", "Default"],
      read.model
        .outgoing(entity.id, "bpmn:sequence-flow")
        .map((edge) => [
          entityLabel(context, edge.targetId),
          edge.properties.condition,
          read.value(edge, "defaultFlow"),
        ]),
    );
  }
  if (["task", "sub-process", "call-activity"].includes(kind)) {
    body.table(
      "Data inputs",
      ["Data"],
      read.model
        .incoming(entity.id, "bpmn:data-input-association")
        .map((edge) => [entityLabel(context, edge.sourceId)]),
    );
    body.table(
      "Data outputs",
      ["Data"],
      read.model
        .outgoing(entity.id, "bpmn:data-output-association")
        .map((edge) => [entityLabel(context, edge.targetId)]),
    );
  } else if (kind === "data-object" || kind === "data-store") {
    body.table(
      "Usage",
      ["Usage", "Activity"],
      [
        ...read.model
          .outgoing(entity.id, "bpmn:data-input-association")
          .map((edge) => ["Read by", entityLabel(context, edge.targetId)]),
        ...read.model
          .incoming(entity.id, "bpmn:data-output-association")
          .map((edge) => ["Written by", entityLabel(context, edge.sourceId)]),
      ],
    );
  }
  if (kind !== "process" && kind !== "message" && kind !== "data-store") {
    body.facts(
      "Scope",
      [
        ["Process", kind === "participant" ? "" : reference("processId")],
        [
          "Participant",
          kind === "participant"
            ? ""
            : scope.ambiguousParticipants.has(entity.id)
              ? "Ambiguous"
              : reference("participantId"),
        ],
        ["Lane", reference("laneId")],
      ],
      "linked",
    );
    const lane = references.laneId && context.document.entities[references.laneId];
    if (lane) body.markdown("Lane responsibility", lane.properties.responsibility);
  }
  for (const diagnostic of diagnostics
    .filter((issue) => issue.elementIds.includes(entity.id))
    .slice(0, 4))
    body.notice(diagnostic.message);
}

function sequenceContent(read: ModelReader): void {
  const { entity, kind } = read.context,
    body = read.body;
  if (kind === "interaction") {
    read.facts("Interaction", entity, ["scenarioScope", "completeness"]);
    body.markdown("Description", entity.properties.description);
    body.table(
      "Participants",
      ["Lifeline", "Role", "Represents", "Classifier"],
      read
        .members(entity, "sequence:has-lifeline")
        .map((lifeline) => [
          name(lifeline),
          read.word(lifeline, "roleName"),
          read.linkedNames(lifeline, "sequence:represents"),
          read.linkedNames(lifeline, "sequence:typed-by"),
        ]),
    );
  } else if (kind === "fragment") {
    read.facts("Fragment", entity, ["operator"]);
    if (read.word(entity, "operator") === "loop")
      read.facts("Loop", entity, ["minIterations", "maxIterations"]);
    if (read.word(entity, "operator") === "ref")
      body.facts(
        "Reference",
        [
          [
            "Interaction",
            read.reference(entity, "referencedInteractionRef", ["sequence:interaction"]),
          ],
        ],
        "linked",
      );
    body.table(
      "Operands",
      ["Operand", "Guard", "Description"],
      read
        .members(entity, "sequence:has-operand")
        .map((operand) => [
          name(operand),
          read.word(operand, "guard"),
          read.word(operand, "description"),
        ]),
    );
    body.markdown("Description", entity.properties.description);
  } else if (kind === "lifeline") {
    read.facts("Lifeline", entity, ["roleName"]);
    body.facts(
      "References",
      [
        ["Represents", read.linkedNames(entity, "sequence:represents")],
        ["Classifier", read.linkedNames(entity, "sequence:typed-by")],
      ],
      "linked",
    );
    body.markdown("Description", entity.properties.description);
  } else {
    body.facts(
      "Execution",
      [
        ["Operation", read.linkedNames(entity, "sequence:executes")],
        ["Lifeline", read.slot(entity, "sequence:execution-on")],
        ["Start event", read.slot(entity, "sequence:starts-at")],
        ["Finish event", read.slot(entity, "sequence:finishes-at")],
      ],
      "linked",
    );
    body.markdown("Description", entity.properties.description);
  }
}

export function modelingEmbeddedContent(
  context: EmbeddedContentContext,
): EmbeddedContent | undefined {
  if (
    !MODELING_EMBEDDED_KINDS[context.system]?.includes(context.kind) ||
    context.type.sourceKind === "dot-local"
  )
    return;
  const read = new ModelReader(context);
  switch (context.system) {
    case "class":
      classContent(read);
      break;
    case "data-type":
      dataTypeContent(read);
      break;
    case "er":
      erContent(read);
      break;
    case "use-case":
      useCaseContent(read);
      break;
    case "dfd":
      dfdContent(read);
      break;
    case "bpmn":
      bpmnContent(read);
      break;
    case "sequence":
      sequenceContent(read);
      break;
  }
  return read.finish();
}
