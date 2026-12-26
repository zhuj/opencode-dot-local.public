import { Schema } from "effect";
import { exportModelMermaid, mermaidCapabilities } from "./export/service.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import { model, record, records } from "./mcp-schemas.ts";

export function registerMermaidTools({ register, diagram }: DiagramToolContext): void {
  register({
    name: "diagram_get_mermaid_capabilities",
    description:
      "Read supported Mermaid targets, pinned runtime/beta capability profiles, scopes, and complete-output budgets. Export is read-only. Server structural checks and browser parser/render verification are reported separately.",
    request: Schema.Struct({}),
    output: Schema.Struct({ capabilities: record }),
    run: () => ({ capabilities: { ...mermaidCapabilities() } }),
  });
  register({
    name: "diagram_export_mermaid",
    description:
      "Export a confirmed model/view/selection/object/relationship/query or estimation/planning scope to Mermaid. Read capabilities first. request.source is discriminated by kind; query accepts expression/resultKind/parameters. representation is auto/flowchart/sequence/class/er/gantt/mindmap/kanban/use-case/swimlane; targetProfileId is portable or local-12.4.1. references is cards/graph-preview-once/document-sections. All files, canonical symbol mappings, fidelity losses, source revisions, complete/partial/blocked status and diagnostics are returned; limits never silently truncate. No source writes, scheduling, task conversion, or external upload occurs.",
    request: Schema.Struct({ ...model, request: Schema.JsonObject }),
    output: Schema.Struct({
      artifacts: records,
      manifest: record,
      diagnostics: records,
      completeness: Schema.Literals(["complete", "partial", "blocked"]),
      verification: record,
    }),
    async run({ modelId, request }, context) {
      const result = await exportModelMermaid(await diagram(), modelId, request, context);
      return {
        ...result,
        artifacts: result.artifacts.map((value) => ({ ...value })),
        manifest: { ...result.manifest },
        diagnostics: result.diagnostics.map((value) => ({ ...value })),
        verification: { ...result.verification },
      };
    },
  });
}
