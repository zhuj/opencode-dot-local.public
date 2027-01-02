import { Schema } from "effect";
import type { DiagramToolContext } from "./mcp-context.ts";
import { model, record, revision, revisionOf, viewId } from "./mcp-schemas.ts";
import { projectView } from "./projections.js";
import { renderViewSvg } from "./svg-preview.js";

export function registerDiagramViewResolver({ register, readModel }: DiagramToolContext): void {
  register({
    name: "diagram_resolve_view",
    description:
      "Resolve stable modelId/viewId without a filesystem path. Text returns a bounded summary and the same reference. format:svg includes a bounded SVG resource using stored geometry and shared editor notation; omissions are explicit. Rendering is separate from model validation and architecture review. No layout or source writes.",
    request: Schema.Struct({
      ...model,
      viewId,
      format: Schema.optionalKey(Schema.Literals(["text", "svg"])),
      maxBytes: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 4096, maximum: 1048576 })),
      ),
    }),
    output: Schema.Struct({ ...revision, reference: record, summary: record, preview: record }),
    budget: (args) => ({
      maxBytes: args.maxBytes ?? (args.format === "svg" ? 262144 : 16384),
      arrays: [["summary", "nodes"]],
    }),
    async run({ modelId, viewId, format = "text", maxBytes }) {
      const { snapshot, document, profile } = await readModel(modelId);
      const view = projectView(document, profile, viewId);
      const reference = {
        modelId,
        viewId,
        uri: `dot-local://models/${encodeURIComponent(modelId)}/views/${encodeURIComponent(viewId)}`,
        resolve: { tool: "diagram_resolve_view", arguments: { modelId, viewId } },
      };
      const nodes = Object.values(view.nodes);
      const summary = {
        name: view.name,
        virtual: view.all,
        nodeCount: nodes.length,
        edgeCount: Object.keys(view.edges).length,
        hiddenNodeCount: view.hiddenNodeCount,
        hiddenEdgeCount: view.hiddenEdgeCount,
        nodes: nodes.slice(0, 20).map((node) => ({
          occurrenceId: node.id,
          entityId: node.entityId,
          label: document.entities[node.entityId]?.label,
          type: document.entities[node.entityId]?.type,
        })),
        omittedNodeSummaries: Math.max(0, nodes.length - 20),
      };
      if (format === "text")
        return {
          ...revisionOf(snapshot),
          reference,
          summary,
          preview: {
            status: "not-requested",
            modelValidation: "not-checked",
            architectureReview: "not-checked",
          },
        };
      const rendered = renderViewSvg(
        snapshot,
        profile,
        view,
        Math.max(512, Math.floor((maxBytes ?? 262144) / 3) - 2048),
      );
      const { svg, ...counts } = rendered;
      return {
        ...revisionOf(snapshot),
        reference,
        summary,
        svg,
        preview: {
          status: rendered.omittedNodes || rendered.omittedEdges ? "rendered-partial" : "rendered",
          ...counts,
          mimeType: "image/svg+xml",
          sourceRevision: snapshot.document.revision,
          sourceChecksum: snapshot.checksum,
          modelValidation: "not-checked",
          architectureReview: "not-checked",
        },
      };
    },
    present(result) {
      const { svg, ...data } = (result.structuredContent ?? {}) as Record<string, unknown>;
      if (typeof svg !== "string") return result;
      const reference = data.reference as { uri: string };
      return {
        ...result,
        structuredContent: data,
        content: [
          { type: "text", text: JSON.stringify(data) },
          {
            type: "resource",
            resource: {
              uri: `${reference.uri}?revision=${data.revision}&checksum=${data.checksum}`,
              mimeType: "image/svg+xml",
              text: svg,
            },
          },
        ],
      };
    },
  });
}
