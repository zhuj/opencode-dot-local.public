import { createContext as bpmnContext } from "../../subsystems/bpmn/model-context.js";
import { createModelingContext } from "../../subsystems/data-type/modeling-context.js";
import { buildEstimationExport } from "../../subsystems/estimation/model.js";
import {
  buildPlanningExport,
  shiftPlanningDate,
} from "../../subsystems/progress/planning/model.js";
import { buildSequenceOrder, sequenceMessageEvents } from "../../subsystems/sequence/model.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import type {
  BoardIR,
  ExportDiagnostic,
  ExportEdge,
  ExportGroup,
  ExportNode,
  GraphIR,
  HierarchyIR,
  InteractionIR,
  InteractionStep,
  MermaidExportRequest,
  MermaidIR,
  MermaidTarget,
  RecordMember,
  RecordsIR,
  ScheduleIR,
} from "./contracts.js";
import { diagnostic } from "./scope.js";
import { compare, exportSymbol, identifierText } from "./symbols.js";

export interface AdaptedExport {
  target: MermaidTarget;
  ir: MermaidIR;
  diagnostics: ExportDiagnostic[];
  companion?: unknown;
  extraGraphs?: { name: string; graph: GraphIR }[];
}
const ordinal = (node: ExportNode): number =>
  Number(node.properties.ordinal ?? node.properties.displayOrder ?? 0);
const sortedNodes = (nodes: ExportNode[]) =>
  [...nodes].sort((a, b) => ordinal(a) - ordinal(b) || compare(a.id, b.id));
const endNode = (graph: GraphIR, symbol: string) =>
  graph.nodes.find((node) => node.symbol === symbol);
const edgeType = (edge: ExportEdge, system: string, ...kinds: string[]) =>
  edge.system === system && kinds.includes(edge.kind);
const nodeType = (node: ExportNode, system: string, ...kinds: string[]) =>
  node.system === system && (!kinds.length || kinds.includes(node.kind));

export function recommendedTarget(
  graph: GraphIR,
  snapshot: ModelSnapshot,
  profile: Profile,
  request: MermaidExportRequest,
): MermaidTarget {
  if (request.source.kind === "planning") return "gantt";
  if (request.source.kind === "estimation") return "mindmap";
  const viewId = "viewId" in request.source ? request.source.viewId : undefined;
  const type = viewId
    ? profile.viewTypes?.find((type) => type.id === snapshot.document.views[viewId]?.viewTypeId)
    : undefined;
  if (type?.renderer === "planning") return "gantt";
  if (type?.renderer === "estimation") return "mindmap";
  const families = new Set(
    graph.nodes
      .filter((node) => !node.boundary && node.system !== "universal")
      .map((node) => node.system),
  );
  if (families.size === 1) {
    const system = [...families][0];
    if (system === "use-case") return "use-case";
    if (system === "sequence") return "sequence";
    if (system === "er") return "er";
    if (system === "class" || system === "data-type") return "class";
    if (["mindmap", "wbs", "estimation"].includes(system)) return "mindmap";
    if (system === "bpmn") return "swimlane";
  }
  if (
    families.has("class") &&
    [...families].every((family) => family === "class" || family === "data-type")
  )
    return "class";
  return "flowchart";
}

function hierarchy(graph: GraphIR): HierarchyIR | undefined {
  const incoming = new Map<string, number>(),
    children: Record<string, string[]> = {};
  for (const node of graph.nodes) children[node.symbol] = [];
  for (const edge of graph.edges) {
    if (
      !["parent-of", "contains", "decomposes", "decomposition", "has-child", "child"].includes(
        edge.kind,
      )
    )
      return;
    if (edge.source === edge.target || (incoming.get(edge.target) ?? 0) > 0) return;
    incoming.set(edge.target, 1);
    children[edge.source]?.push(edge.target);
  }
  const roots = graph.nodes.filter((node) => !incoming.has(node.symbol)).map((node) => node.symbol);
  const seen = new Set<string>(),
    pending = [...roots];
  while (pending.length) {
    const id = pending.pop()!;
    if (seen.has(id)) return;
    seen.add(id);
    pending.push(...(children[id] ?? []));
  }
  if (seen.size !== graph.nodes.length) return;
  for (const list of Object.values(children))
    list.sort((a, b) => ordinal(endNode(graph, a)!) - ordinal(endNode(graph, b)!) || compare(a, b));
  return { kind: "hierarchy", nodes: graph.nodes, edges: graph.edges, roots, children };
}

function recordIR(
  graph: GraphIR,
  target: "class" | "er",
  diagnostics: ExportDiagnostic[],
): RecordsIR | undefined {
  const roots = graph.nodes.filter((node) =>
    target === "er"
      ? nodeType(node, "er", "entity")
      : nodeType(node, "class", "classifier") ||
        nodeType(node, "data-type", "scalar", "record", "enum", "alias", "collection", "union"),
  );
  if (!roots.length) return;
  const membershipKinds =
    target === "er"
      ? ["owns-attribute"]
      : ["owns-property", "owns-operation", "has-field", "has-value", "has-variant"];
  const typed = (id: string) => {
    const edge = graph.edges.find(
      (edge) =>
        edge.sourceRecord.sourceId === id &&
        [
          "property-type",
          "parameter-type",
          "attribute-type",
          "field-type",
          "variant-type",
        ].includes(edge.kind),
    );
    return edge ? (endNode(graph, edge.target)?.label ?? "unknown") : "unknown";
  };
  const represented = new Set(roots.map((node) => node.id));
  const records = roots.map((node) => {
    const owned = sortedNodes(
      graph.edges
        .filter(
          (edge) => edge.sourceRecord.sourceId === node.id && membershipKinds.includes(edge.kind),
        )
        .flatMap((edge) => {
          const child = endNode(graph, edge.target);
          return child ? [child] : [];
        }),
    );
    const members: RecordMember[] = owned.map((child) => {
      represented.add(child.id);
      let signature: string | undefined;
      if (child.kind === "operation") {
        const parameters = sortedNodes(
          graph.edges
            .filter(
              (edge) =>
                edgeType(edge, "class", "has-parameter") && edge.sourceRecord.sourceId === child.id,
            )
            .flatMap((edge) => {
              const p = endNode(graph, edge.target);
              return p ? [p] : [];
            }),
        );
        parameters.forEach((parameter) => represented.add(parameter.id));
        const returnType = parameters.find(
          (parameter) => parameter.properties.direction === "return",
        );
        signature = `${identifierText(child.label)}(${parameters
          .filter((parameter) => parameter !== returnType)
          .map(
            (parameter) =>
              `${identifierText(parameter.label)} ${identifierText(typed(parameter.id))}`,
          )
          .join(", ")})${returnType ? ` ${identifierText(typed(returnType.id))}` : ""}`;
      }
      const propertyName = identifierText(child.label);
      if (propertyName !== child.label)
        diagnostics.push(
          diagnostic(
            "MEMBER_LABEL_ENCODED",
            "A member name uses a grammar-safe token; its original label and identity remain in the companion.",
            [child.id],
            "info",
            "presentation",
          ),
        );
      let key: RecordMember["key"];
      if (target === "er") {
        const keyMember = graph.edges.find(
          (edge) =>
            edgeType(edge, "er", "key-member-attribute") && edge.sourceRecord.targetId === child.id,
        );
        const keyParent =
          keyMember &&
          graph.edges.find(
            (edge) =>
              edgeType(edge, "er", "has-key-member") &&
              edge.sourceRecord.targetId === keyMember.sourceRecord.sourceId,
          );
        const keyNode = keyParent && endNode(graph, keyParent.source);
        if (keyNode)
          key =
            keyNode.properties.kind === "primary"
              ? "PK"
              : keyNode.properties.kind === "unique"
                ? "UK"
                : undefined;
        if (
          graph.edges.some(
            (edge) =>
              edgeType(edge, "er", "source-attribute") && edge.sourceRecord.targetId === child.id,
          )
        )
          key ??= "FK";
      }
      return {
        id: child.id,
        name: propertyName,
        type: identifierText(
          child.kind === "enum-value"
            ? String(child.properties.literal ?? child.label)
            : typed(child.id),
        ),
        ...(signature ? { signature } : {}),
        ...(key ? { key } : {}),
      };
    });
    return { node, members };
  });
  const rootIds = new Set(roots.map((node) => node.id));
  const edges = graph.edges.filter(
    (edge) =>
      rootIds.has(edge.sourceRecord.sourceId) &&
      rootIds.has(edge.sourceRecord.targetId) &&
      (target === "er"
        ? edgeType(edge, "er", "relationship")
        : edgeType(edge, "class", "generalizes", "realizes", "association") ||
          edgeType(edge, "data-type", "alias-of", "item-type", "key-type", "value-type")),
  );
  const omitted = graph.nodes.filter((node) => !represented.has(node.id));
  if (omitted.length)
    diagnostics.push(
      diagnostic(
        "UNSUPPORTED_SEMANTICS",
        "Additional type/key/member structures are retained in the source companion but not drawn as independent records.",
        omitted.map((node) => node.id),
        "warning",
        "structure",
      ),
    );
  diagnostics.push(
    diagnostic(
      "UNSUPPORTED_SEMANTICS",
      "The record diagram is a supported structural projection. Full member constraints, composite-key grouping, defaults, provenance, and owner validation remain in the companion.",
      roots.map((node) => node.id),
      "warning",
      "semantic-facts",
    ),
  );
  return { kind: "records", records, edges };
}

function interactionIR(
  graph: GraphIR,
  snapshot: ModelSnapshot,
  profile: Profile,
  diagnostics: ExportDiagnostic[],
): InteractionIR | undefined {
  const participants = sortedNodes(
    graph.nodes.filter((node) => nodeType(node, "sequence", "lifeline")),
  );
  if (!participants.length) return;
  const messages = graph.edges.filter((edge) => edgeType(edge, "sequence", "message"));
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const context = createModelingContext(snapshot.document, profile);
  const eventRefs = new Map<string, { send: string; receive: string }>();
  const interactions = graph.nodes.filter((node) => nodeType(node, "sequence", "interaction"));
  if (interactions.length > 1) return;
  const sourceOrder = buildSequenceOrder(snapshot.document, profile, interactions[0]?.id);
  if (sourceOrder.cyclic.length) return;
  const parents = new Map<string, string>();
  for (const edge of graph.edges.filter((edge) =>
    edgeType(edge, "sequence", "contains", "has-operand"),
  )) {
    if (parents.has(edge.sourceRecord.targetId)) return;
    parents.set(edge.sourceRecord.targetId, edge.sourceRecord.sourceId);
  }
  const messageByEvent = new Map<string, string>();
  const grouped = new Map<string, ExportEdge[]>();
  for (const message of messages) {
    const resolved = sequenceMessageEvents(context, message.sourceRecord);
    const send = resolved.send?.id ?? "",
      receive = resolved.receive?.id ?? "";
    if (
      !nodes.has(send) ||
      !nodes.has(receive) ||
      messageByEvent.has(send) ||
      messageByEvent.has(receive)
    )
      return;
    eventRefs.set(message.id, { send, receive });
    const sourceScope = parents.get(send) ?? "",
      targetScope = parents.get(receive) ?? "";
    if (sourceScope !== targetScope) return;
    messageByEvent.set(send, message.id);
    messageByEvent.set(receive, message.id);
    const rows = grouped.get(sourceScope) ?? [];
    rows.push(message);
    grouped.set(sourceScope, rows);
  }
  const precedes = sourceOrder.links;
  const steps: InteractionStep[] = [];
  const emitted = new Set<string>();
  let valid = true,
    linearized = false;
  const emitScope = (scope: string, ancestors: Set<string>) => {
    if (ancestors.has(scope)) {
      valid = false;
      return;
    }
    const nextAncestors = new Set([...ancestors, scope]);
    const localMessages = grouped.get(scope) ?? [];
    const fragments = graph.nodes.filter(
      (node) => nodeType(node, "sequence", "fragment") && (parents.get(node.id) ?? "") === scope,
    );
    const items = [
      ...localMessages.map((message) => ({
        id: message.id,
        message,
        fragment: undefined as ExportNode | undefined,
        order: Number(nodes.get(eventRefs.get(message.id)!.send)?.properties.displayOrder ?? 0),
      })),
      ...fragments.map((fragment) => ({
        id: fragment.id,
        message: undefined as ExportEdge | undefined,
        fragment,
        order: ordinal(fragment),
      })),
    ];
    const itemIds = new Set(items.map((item) => item.id));
    const memberItem = (event: string): string | undefined => {
      const direct = messageByEvent.get(event);
      if (direct && itemIds.has(direct)) return direct;
      let current = event;
      const seen = new Set<string>();
      while (parents.has(current) && !seen.has(current)) {
        seen.add(current);
        current = parents.get(current)!;
        if (itemIds.has(current)) return current;
      }
      return;
    };
    const deps = new Map(items.map((item) => [item.id, new Set<string>()]));
    for (const edge of precedes) {
      const a = memberItem(edge.sourceId),
        b = memberItem(edge.targetId);
      if (a && b && a !== b) deps.get(b)!.add(a);
    }
    const todo = [...items];
    while (todo.length) {
      const available = todo
        .filter((item) => !deps.get(item.id)?.size)
        .sort((a, b) => a.order - b.order || compare(a.id, b.id));
      if (!available.length) {
        valid = false;
        return;
      }
      if (available.length > 1) linearized = true;
      const item = available[0];
      todo.splice(todo.indexOf(item), 1);
      for (const set of deps.values()) set.delete(item.id);
      if (item.message) {
        emitted.add(item.id);
        steps.push({
          kind: "message",
          id: item.id,
          source: item.message.source,
          target: item.message.target,
          text: item.message.label,
          messageKind: String(item.message.properties.messageKind ?? "sync-call"),
        });
      } else if (item.fragment) {
        const fragment = item.fragment,
          operator = String(fragment.properties.operator ?? "");
        if (!["alt", "opt", "loop", "par", "critical", "ref"].includes(operator)) {
          valid = false;
          return;
        }
        if (operator === "ref") {
          steps.push({
            kind: "note",
            id: fragment.id,
            text: `Referenced interaction: ${String(fragment.properties.referencedInteractionRef ?? fragment.label)}`,
          });
          continue;
        }
        const operands = sortedNodes(
          graph.nodes.filter(
            (node) => nodeType(node, "sequence", "operand") && parents.get(node.id) === fragment.id,
          ),
        );
        if (
          !operands.length ||
          (["opt", "loop", "critical"].includes(operator) && operands.length !== 1)
        ) {
          valid = false;
          return;
        }
        operands.forEach((operand, index) => {
          steps.push({
            kind: index ? "branch" : "open",
            id: operand.id,
            operator,
            text: String(operand.properties.guard ?? fragment.label),
          });
          emitScope(operand.id, nextAncestors);
        });
        steps.push({ kind: "close", id: fragment.id, text: "" });
      }
    }
  };
  emitScope(interactions[0]?.id ?? "", new Set());
  if (!valid || emitted.size !== messages.length) return;
  if (linearized)
    diagnostics.push(
      diagnostic(
        "PARTIAL_ORDER_LINEARIZED",
        "Independent or unordered messages use a deterministic textual order. This adds no source precedence assertion; authored par/alt fragments remain explicit.",
        messages.map((message) => message.id),
        "warning",
        "structure",
      ),
    );
  const executions = graph.nodes.filter((node) => nodeType(node, "sequence", "execution"));
  if (executions.length)
    diagnostics.push(
      diagnostic(
        "UNSUPPORTED_SEMANTICS",
        "Execution spans are retained in the source companion; this emitter does not infer activation timing.",
        executions.map((node) => node.id),
        "warning",
        "semantic-facts",
      ),
    );
  return { kind: "interaction", participants, steps };
}

function laneGroups(
  graph: GraphIR,
  snapshot: ModelSnapshot,
  profile: Profile,
  request: MermaidExportRequest,
  diagnostics: ExportDiagnostic[],
): ExportGroup[] {
  let assignments: { id: string; label: string; nodeIds: string[] }[] = [];
  if (request.lanes) assignments = request.lanes;
  else if (request.laneBy === "status" || request.laneBy === "team") {
    const map = new Map<string, string[]>();
    for (const node of graph.nodes) {
      const key = String(node.properties[request.laneBy] ?? "Unassigned");
      const list = map.get(key) ?? [];
      list.push(node.id);
      map.set(key, list);
    }
    assignments = [...map]
      .sort(([a], [b]) => compare(a, b))
      .map(([label, nodeIds]) => ({ id: label, label, nodeIds }));
  } else {
    const context = bpmnContext(snapshot.document, profile);
    const map = new Map<string, string[]>();
    for (const node of graph.nodes.filter(
      (node) =>
        node.system === "bpmn" && !["participant", "lane", "process", "group"].includes(node.kind),
    )) {
      const scope = context.scopes.get(node.id);
      const lane =
        request.laneBy === "lane" && typeof node.properties.laneId === "string"
          ? node.properties.laneId
          : scope?.participantId;
      const key = context.ambiguousParticipants.has(node.id)
        ? "Ambiguous pool"
        : (lane ?? "Unassigned");
      const list = map.get(key) ?? [];
      list.push(node.id);
      map.set(key, list);
    }
    assignments = [...map]
      .sort(([a], [b]) => compare(a, b))
      .map(([id, nodeIds]) => ({
        id,
        label: snapshot.document.entities[id]?.label ?? id,
        nodeIds,
      }));
    diagnostics.push(
      diagnostic(
        "NESTED_LANE_LEVEL_PROJECTED",
        `Native lanes show the ${request.laneBy === "lane" ? "lane when explicitly assigned, otherwise effective pool" : "effective pool"} dimension. Other scope levels remain in the source companion.`,
        [],
        "info",
        "structure",
      ),
    );
  }
  const assigned = new Set<string>();
  const originalAppearances = [...graph.nodes];
  const groups: ExportGroup[] = [];
  for (const assignment of assignments) {
    const members: string[] = [];
    for (const id of assignment.nodeIds) {
      const appearances = originalAppearances.filter((node) => node.id === id);
      for (const node of appearances) {
        if (assigned.has(node.symbol)) {
          if (request.occurrences === "preserve") {
            const occurrenceId = `${node.occurrenceId ?? "canonical"}:lane:${assignment.id}`;
            const alias = {
              ...node,
              occurrenceId,
              symbol: exportSymbol(node.modelId, "node", node.id, occurrenceId),
            };
            if (!graph.nodes.some((existing) => existing.symbol === alias.symbol))
              graph.nodes.push(alias);
            members.push(alias.symbol);
            diagnostics.push(
              diagnostic(
                "OCCURRENCE_ALIAS_REQUIRED",
                "A separate diagram appearance preserves another lane membership of the same canonical object.",
                [id],
                "info",
                "structure",
              ),
            );
          } else
            diagnostics.push(
              diagnostic(
                "MULTIPLE_LANES_PER_SOURCE",
                "This object belongs to several lanes; the first declared lane is drawn and other memberships are retained in the manifest. Choose preserve appearances to draw each membership.",
                [id],
                "warning",
                "structure",
              ),
            );
        } else {
          members.push(node.symbol);
          assigned.add(node.symbol);
        }
      }
    }
    groups.push({
      id: exportSymbol(snapshot.document.id, "lane", assignment.id),
      label: assignment.label,
      members,
      sourceId: assignment.id,
    });
  }
  const remaining = graph.nodes
    .filter(
      (node) =>
        !assigned.has(node.symbol) && !groups.some((group) => group.members.includes(node.symbol)),
    )
    .map((node) => node.symbol);
  if (remaining.length)
    groups.push({
      id: exportSymbol(snapshot.document.id, "lane", "context"),
      label: "Context / unassigned",
      members: remaining,
    });
  return groups;
}

export function adaptMermaid(
  graph: GraphIR,
  target: MermaidTarget,
  snapshot: ModelSnapshot,
  profile: Profile,
  request: MermaidExportRequest,
): AdaptedExport {
  graph = structuredClone(graph);
  const diagnostics: ExportDiagnostic[] = [];
  let companion: unknown;
  if (graph.nodes.some((node) => node.system === "estimation")) {
    const estimation = buildEstimationExport(
      snapshot,
      profile,
      request.source.kind === "estimation" && request.source.rootId
        ? { rootId: request.source.rootId }
        : {},
    );
    const ids = new Set(graph.nodes.map((node) => node.id));
    companion =
      request.source.kind === "estimation"
        ? estimation
        : {
            schema: estimation.schema,
            schemaVersion: estimation.schemaVersion,
            model: estimation.model,
            unit: estimation.unit,
            policy: estimation.policy,
            scope: {
              selectedNodeIds: [...ids].sort(compare),
              rollupBasis:
                "source-owned semantic descendants; labels are not recomputed from visible appearances",
            },
            rows: estimation.rows.filter((row) => ids.has(row.id)),
            calculation: {
              formula: estimation.calculation.formula,
              unit: estimation.calculation.unit,
              rollups: Object.fromEntries(
                [...ids].flatMap((id) =>
                  estimation.calculation.rollups[id]
                    ? [[id, estimation.calculation.rollups[id]]]
                    : [],
                ),
              ),
            },
          };
    for (const node of graph.nodes) {
      const row = estimation.rows.find((row) => row.id === node.id);
      if (!row) continue;
      const input = row.isContribution
        ? ` O/M/P ${row.optimistic ?? "?"}/${row.mostLikely ?? "?"}/${row.pessimistic ?? "?"} SP`
        : "";
      const rollup = row.rollup.total
        ? ` subtree ${row.rollup.total.weighted} SP`
        : row.rollup.knownSubtotal && row.rollup.estimatedCount > 0
          ? ` total unknown; known subtotal ${row.rollup.knownSubtotal.weighted} SP (${row.rollup.status})`
          : ` ${row.rollup.status}; total unknown`;
      node.label += `${input}${rollup}`;
    }
    diagnostics.push(
      diagnostic(
        "ESTIMATION_OWNER_CALCULATION",
        "Estimate labels use the source-owned distinct-contribution calculation over semantic descendants, including hidden descendants; appearances are never summed and SP is never converted to time.",
        [],
        "info",
      ),
    );
  }
  if (target === "flowchart") return { target, ir: graph, diagnostics, companion };
  if (target === "mindmap") {
    const ir = hierarchy(graph);
    if (ir) return { target, ir, diagnostics, companion };
  } else if (target === "class" || target === "er") {
    const ir = recordIR(graph, target, diagnostics);
    if (ir) return { target, ir, diagnostics, companion };
  } else if (target === "sequence") {
    const ir = interactionIR(graph, snapshot, profile, diagnostics);
    if (ir) return { target, ir, diagnostics, companion };
  } else if (target === "gantt") {
    const planning = buildPlanningExport(
      snapshot,
      profile,
      request.source.kind === "planning" && request.source.scopeId
        ? { scopeId: request.source.scopeId }
        : {},
    );
    const ids = new Set(graph.nodes.map((node) => node.id));
    const rows = planning.rows.filter((row) => ids.has(row.id)),
      dated = rows.filter((row) => row.startDate && row.finishDate),
      undated = rows.filter((row) => !row.startDate || !row.finishDate);
    companion =
      request.source.kind === "planning"
        ? planning
        : {
            schemaVersion: planning.schemaVersion,
            model: planning.model,
            semantics: planning.semantics,
            rows,
            links: planning.links.filter(
              (link) =>
                (ids.has(link.sourceId) && ids.has(link.targetId)) ||
                rows.some((row) => row.scheduleId === link.id),
            ),
            scope: {
              selectedNodeIds: [...ids].sort(compare),
              dateBasis: "existing source-owned schedule windows; no scheduling or SP conversion",
            },
            diagnostics: planning.diagnostics.filter((item) =>
              item.elementIds.some((id) => ids.has(id)),
            ),
          };
    if (planning.valid && dated.length) {
      const ir: ScheduleIR = {
        kind: "schedule",
        rows: dated.map((row) => ({
          id: row.id,
          symbol: graph.nodes.find((node) => node.id === row.id)!.symbol,
          label: row.label,
          section: row.parentId
            ? (snapshot.document.entities[row.parentId]?.label ?? "Schedule")
            : "Schedule",
          start: row.startDate!,
          finish:
            row.kind === "milestone" || row.kind === "syncpoint"
              ? row.finishDate!
              : shiftPlanningDate(row.finishDate!, 1),
          milestone: row.kind === "milestone" || row.kind === "syncpoint",
        })),
      };
      if (planning.links.some((edge) => edge.kind === "precedes" || edge.kind === "requires"))
        diagnostics.push(
          diagnostic(
            "UNSUPPORTED_CALENDAR_CONSTRAINT",
            "Gantt preserves authored date windows (inclusive finish converted to an exclusive target end). FS/SS/FF/SF, lag, gates, and resource constraints remain in the companion; Mermaid does not re-solve the schedule.",
            planning.links
              .filter((edge) => edge.kind === "precedes" || edge.kind === "requires")
              .map((edge) => edge.id),
            "warning",
            "semantic-facts",
          ),
        );
      const unscheduledIds = new Set(undated.map((row) => row.id));
      const omitted = graph.nodes.filter((node) => !dated.some((row) => row.id === node.id));
      if (omitted.length)
        diagnostics.push(
          diagnostic(
            "UNSCHEDULED_WORK",
            `${undated.length} planning rows have no complete date window; other contextual nodes are not Gantt rows. They remain in a separate context diagram without invented dates.`,
            omitted.map((node) => node.id),
            "warning",
            "presentation",
          ),
        );
      const extraGraphs = omitted.length
        ? [
            {
              name: unscheduledIds.size ? "unscheduled-and-context" : "schedule-context",
              graph: {
                kind: "graph" as const,
                nodes: omitted,
                edges: graph.edges.filter(
                  (edge) =>
                    omitted.some((node) => node.symbol === edge.source) &&
                    omitted.some((node) => node.symbol === edge.target),
                ),
                groups: [],
              },
            },
          ]
        : [];
      return { target, ir, diagnostics, companion, extraGraphs };
    }
  } else if (target === "swimlane" || target === "kanban") {
    const groups = laneGroups(
      graph,
      snapshot,
      profile,
      target === "kanban" && !request.laneBy ? { ...request, laneBy: "status" } : request,
      diagnostics,
    );
    if (groups.length) {
      if (target === "swimlane") {
        graph.groups = groups;
        diagnostics.push(
          diagnostic(
            "UNSUPPORTED_SEMANTICS",
            "Swimlanes show declared responsibility and typed flow labels; this is not full BPMN exchange or execution semantics.",
            [],
            "warning",
            "semantic-facts",
          ),
        );
        return { target, ir: graph, diagnostics, companion };
      }
      const ir: BoardIR = { kind: "board", columns: groups, nodes: graph.nodes };
      if (graph.edges.length)
        diagnostics.push(
          diagnostic(
            "UNSUPPORTED_SEMANTICS",
            "The board draws memberships; relationships remain in the source companion rather than becoming lifecycle transitions.",
            graph.edges.map((edge) => edge.id),
            "warning",
            "structure",
          ),
        );
      return { target, ir, diagnostics, companion };
    }
  } else if (
    target === "use-case" &&
    graph.nodes.some((node) => nodeType(node, "use-case", "use-case"))
  ) {
    const validNodes = graph.nodes.every((node) => node.system === "use-case");
    const validEdges = graph.edges.every(
      (edge) =>
        edge.system === "use-case" &&
        ["participates-in", "in-scope", "includes", "extends", "generalizes"].includes(edge.kind),
    );
    if (validNodes && validEdges) return { target, ir: graph, diagnostics, companion };
  }
  diagnostics.push(
    diagnostic(
      "UNSUPPORTED_SEMANTICS",
      `The selected scope cannot be represented safely as ${target}; a complete typed flowchart is provided. No order, dates, ownership, or endpoint types were invented.`,
      [],
      "warning",
      "structure",
    ),
  );
  return { target: "flowchart", ir: graph, diagnostics, companion };
}
