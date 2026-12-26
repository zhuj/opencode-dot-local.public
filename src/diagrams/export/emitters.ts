import type {
  ExportEdge,
  ExportNode,
  GraphIR,
  MermaidExportRequest,
  MermaidIR,
  MermaidTarget,
  RecordsIR,
} from "./contracts.js";
import { compare, quoted, textLine } from "./symbols.js";

const nodeLabel = (node: ExportNode, request: MermaidExportRequest) => {
  const fields = request.includeProperties
    ? Object.entries(node.properties)
        .sort(([a], [b]) => compare(a, b))
        .map(([key, value]) => `${key}=${String(value)}`)
    : [];
  return `${node.boundary ? "[boundary] " : ""}${node.label} · ${node.type}${fields.length ? ` · ${fields.join(" · ")}` : ""}`;
};
const edgeLabel = (edge: ExportEdge, request: MermaidExportRequest) =>
  `${edge.label} · ${edge.type}${edge.sourceRecord.assertion ? ` · review=${edge.sourceRecord.assertion.reviewState ?? "unreviewed"}${edge.sourceRecord.assertion.qualifiers?.length ? " · qualified statement" : ""}` : ""}${
    request.includeProperties
      ? Object.entries(edge.properties)
          .sort(([a], [b]) => compare(a, b))
          .map(([key, value]) => ` · ${key}=${String(value)}`)
          .join("")
      : ""
  }`;

function graphLines(
  graph: GraphIR,
  target: "flowchart" | "swimlane",
  request: MermaidExportRequest,
): string[] {
  const lines = [
    `${target === "swimlane" ? "swimlane-beta" : "flowchart"} ${request.direction ?? "TB"}`,
  ];
  const bySymbol = new Map(graph.nodes.map((node) => [node.symbol, node]));
  const declared = new Set<string>();
  for (const group of graph.groups) {
    lines.push(`  subgraph ${group.id}[${quoted(group.label)}]`);
    for (const symbol of group.members) {
      const node = bySymbol.get(symbol);
      if (node && !declared.has(symbol)) {
        lines.push(`    ${node.symbol}[${quoted(nodeLabel(node, request))}]`);
        declared.add(symbol);
      }
    }
    lines.push("  end");
  }
  for (const node of graph.nodes)
    if (!declared.has(node.symbol))
      lines.push(`  ${node.symbol}[${quoted(nodeLabel(node, request))}]`);
  for (const edge of graph.edges)
    lines.push(`  ${edge.source} -->|${quoted(edgeLabel(edge, request))}| ${edge.target}`);
  if (!graph.nodes.length)
    lines.push(
      `  export_empty[${quoted(request.source.kind === "query-result" && request.source.complete === false ? "Incomplete query observation; results unknown" : "Empty declared scope")}]`,
    );
  return lines;
}

function useCaseLines(graph: GraphIR, request: MermaidExportRequest): string[] {
  const lines = ["usecase-beta", `  direction ${request.direction ?? "TB"}`];
  const members = new Set<string>();
  const declare = (node: ExportNode, indent: string) =>
    `${indent}${node.kind === "actor" ? "actor " : ""}${node.symbol}(${quoted(node.label)})`;
  for (const boundary of graph.nodes.filter((node) => node.kind === "system-boundary")) {
    lines.push(`  systemBoundary ${boundary.symbol}[${quoted(boundary.label)}]`);
    for (const edge of graph.edges.filter(
      (edge) => edge.kind === "in-scope" && edge.target === boundary.symbol,
    )) {
      const node = graph.nodes.find((node) => node.symbol === edge.source);
      if (node) {
        lines.push(declare(node, "    "));
        members.add(node.symbol);
      }
    }
    lines.push("  end");
    members.add(boundary.symbol);
  }
  for (const node of graph.nodes) if (!members.has(node.symbol)) lines.push(declare(node, "  "));
  for (const edge of graph.edges) {
    if (edge.kind === "in-scope") continue;
    const operator =
      edge.kind === "includes"
        ? "..> : include"
        : edge.kind === "extends"
          ? "..> : extend"
          : edge.kind === "generalizes"
            ? "--|>"
            : "-->";
    lines.push(`  ${edge.source} ${operator} ${edge.target}`);
  }
  return lines;
}

function classLines(ir: RecordsIR, request: MermaidExportRequest): string[] {
  const lines = ["classDiagram", `  direction ${request.direction ?? "TB"}`];
  for (const record of ir.records) {
    lines.push(`  class ${record.node.symbol}[${quoted(record.node.label)}]`);
    if (record.node.properties.classifierKind === "interface")
      lines.push(`  <<interface>> ${record.node.symbol}`);
    if (record.node.kind === "enum") lines.push(`  <<enumeration>> ${record.node.symbol}`);
    if (record.members.length) {
      lines.push(`  class ${record.node.symbol} {`);
      for (const member of record.members)
        lines.push(`    ${member.signature ?? `${member.type} ${member.name}`}`);
      lines.push("  }");
    }
  }
  for (const edge of ir.edges) {
    let operator =
      edge.kind === "generalizes"
        ? "--|>"
        : edge.kind === "realizes"
          ? "..|>"
          : edge.kind === "association"
            ? "--"
            : "..>";
    const aggregation = edge.properties.aggregation,
      end = edge.properties.aggregateEnd;
    if (edge.kind === "association" && (aggregation === "shared" || aggregation === "composite")) {
      const marker = aggregation === "composite" ? "*" : "o";
      operator = end === "target" ? `--${marker}` : `${marker}--`;
    }
    lines.push(`  ${edge.source} ${operator} ${edge.target} : ${textLine(edge.label)}`);
  }
  return lines;
}

function cardinality(lower: unknown, upper: unknown, side: "left" | "right"): string {
  const many = upper !== "1" && upper !== 1,
    optional = lower === 0 || lower === undefined;
  if (side === "left") return many ? (optional ? "}o" : "}|") : optional ? "|o" : "||";
  return many ? (optional ? "o{" : "|{") : optional ? "o|" : "||";
}
function erLines(ir: RecordsIR): string[] {
  const lines = ["erDiagram"];
  for (const record of ir.records) {
    lines.push(`  ${record.node.symbol}[${quoted(record.node.label)}] {`);
    for (const member of record.members)
      lines.push(`    ${member.type} ${member.name}${member.key ? ` ${member.key}` : ""}`);
    lines.push("  }");
  }
  for (const edge of ir.edges)
    lines.push(
      `  ${edge.source} ${cardinality(edge.properties.sourceLower, edge.properties.sourceUpper, "left")}${edge.properties.identifying ? "--" : ".."}${cardinality(edge.properties.targetLower, edge.properties.targetUpper, "right")} ${edge.target} : ${quoted(edge.label)}`,
    );
  return lines;
}

/** Only typed IR produces syntax. User labels never become directives, identifiers, callbacks, or markup. */
export function emitMermaid(
  ir: MermaidIR,
  target: MermaidTarget,
  request: MermaidExportRequest,
): string {
  let lines: string[];
  if (ir.kind === "graph")
    lines =
      target === "use-case"
        ? useCaseLines(ir, request)
        : graphLines(ir, target === "swimlane" ? "swimlane" : "flowchart", request);
  else if (ir.kind === "records") lines = target === "er" ? erLines(ir) : classLines(ir, request);
  else if (ir.kind === "hierarchy") {
    lines = ["mindmap"];
    const byId = new Map(ir.nodes.map((node) => [node.symbol, node]));
    const walk = (id: string, depth: number) => {
      const node = byId.get(id)!;
      lines.push(`${"  ".repeat(depth)}${id}[${quoted(nodeLabel(node, request))}]`);
      for (const child of ir.children[id] ?? []) walk(child, depth + 1);
    };
    if (ir.roots.length === 1) walk(ir.roots[0], 1);
    else {
      lines.push('  export_scope["Exported forest; shared sources"]');
      for (const root of ir.roots) walk(root, 2);
    }
  } else if (ir.kind === "interaction") {
    lines = ["sequenceDiagram"];
    for (const node of ir.participants)
      lines.push(`  participant ${node.symbol} as ${textLine(node.label)}`);
    for (const step of ir.steps) {
      if (step.kind === "message")
        lines.push(
          `  ${step.source}${step.messageKind === "reply" ? "-->>" : step.messageKind?.startsWith("async") ? "-)" : "->>"}${step.target}: ${textLine(step.text)}`,
        );
      else if (step.kind === "open") lines.push(`  ${step.operator} ${textLine(step.text)}`);
      else if (step.kind === "branch")
        lines.push(`  ${step.operator === "par" ? "and" : "else"} ${textLine(step.text)}`);
      else if (step.kind === "close") lines.push("  end");
      else if (ir.participants[0])
        lines.push(`  Note over ${ir.participants[0].symbol}: ${textLine(step.text)}`);
    }
  } else if (ir.kind === "schedule") {
    lines = ["gantt", "  dateFormat YYYY-MM-DD", "  axisFormat %Y-%m-%d"];
    let section: string | undefined;
    for (const row of ir.rows) {
      if (section !== row.section) {
        section = row.section;
        lines.push(`  section ${textLine(section)}`);
      }
      lines.push(
        `  ${textLine(row.label)} :${row.milestone ? "milestone, " : ""}${row.symbol}, ${row.start}, ${row.milestone ? "0d" : row.finish}`,
      );
    }
  } else {
    lines = ["kanban"];
    const nodes = new Map(ir.nodes.map((node) => [node.symbol, node]));
    for (const column of ir.columns) {
      lines.push(`  ${column.id}[${quoted(column.label)}]`);
      for (const symbol of column.members) {
        const node = nodes.get(symbol);
        if (node) lines.push(`    ${symbol}[${quoted(nodeLabel(node, request))}]`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

export function validateGeneratedSource(source: string): string[] {
  const failures: string[] = [];
  if (/^\s*(?:click\s|%%\{|---\s*$|link\s|links\s)/m.test(source))
    failures.push("Executable links/configuration are not part of generated export syntax.");
  if (/<\s*(?:script|iframe|img|foreignObject)\b/i.test(source))
    failures.push("Raw markup is not permitted in generated export labels.");
  if (
    !/^(?:flowchart|sequenceDiagram|classDiagram|erDiagram|gantt|mindmap|kanban|usecase-beta|swimlane-beta)\b/.test(
      source,
    )
  )
    failures.push("A supported diagram declaration is required.");
  return failures;
}
