import { Schema } from "effect";
import { SVG_EXPORT_LIMITS, SVG_EXPORT_MAX_BYTES, svgCapabilities } from "./export/svg.js";
import { exportModelSvg } from "./export/svg-service.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import { model, record, records } from "./mcp-schemas.ts";

export function registerSvgTools({ register, diagram }: DiagramToolContext): void {
  register({
    name: "diagram_get_svg_capabilities",
    description:
      "Read supported SVG view renderers, occurrence scopes and complete-output limits. Export is read-only and does not arrange, refresh or save a model.",
    request: Schema.Struct({}),
    output: Schema.Struct({ capabilities: record }),
    run: () => ({ capabilities: { ...svgCapabilities() } }),
  });
  register({
    name: "diagram_export_svg",
    description: `Export a confirmed view as a complete, self-contained SVG file using its saved geometry and shared editor notation. request requires viewId (ordinary view or @all), with optional nodeIds/edgeIds selecting occurrence IDs, display (subsystem/structree/structree-with-slots and slotOverrides), and limits (nodes≤${SVG_EXPORT_LIMITS.nodes}, edges≤${SVG_EXPORT_LIMITS.edges}, bytes4096–${SVG_EXPORT_MAX_BYTES}). Native modeling views use their shared derived scene. Unsupported native renderers and exceeded limits return blocked with no truncated artifact. Browser working snapshots are exported separately with sync metadata. Returns filename/mediaType/content artifacts, source revision/checksum manifest and diagnostics. No source writes, layout, refresh or upload.`,
    request: Schema.Struct({ ...model, request: Schema.JsonObject }),
    output: Schema.Struct({
      artifacts: records,
      manifest: record,
      diagnostics: records,
      completeness: Schema.Literals(["complete", "blocked"]),
    }),
    async run({ modelId, request }, context) {
      const result = await exportModelSvg(await diagram(), modelId, request, context);
      return {
        ...result,
        artifacts: result.artifacts.map((value) => ({ ...value })),
        manifest: { ...result.manifest },
        diagnostics: result.diagnostics.map((value) => ({ ...value })),
      };
    },
  });
}
