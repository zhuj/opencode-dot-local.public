import DOMPurify from "dompurify";
import { recordMermaidVerification } from "../export/compiler.js";
import type { MermaidExportResult } from "../export/contracts.js";
import { byteLength, jsonText } from "../export/symbols.js";

let sequence = 0;
let runtime: Promise<typeof import("mermaid")["default"]> | undefined;
let pending: Promise<unknown> = Promise.resolve();
export function loadMermaidRuntime() {
  return (runtime ??= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      maxTextSize: 1_048_576,
      maxEdges: 4_000,
      deterministicIds: true,
      fontFamily: "system-ui, sans-serif",
    });
    return mermaid;
  }));
}

/** Serialized because Mermaid has process-global parser/render state; no external service receives content. */
export function renderMermaidExport(
  input: MermaidExportResult,
  signal?: AbortSignal,
): Promise<{ result: MermaidExportResult; previews: Map<string, string> }> {
  const task = pending.then(async () => {
    const previews = new Map<string, string>();
    if (input.completeness === "blocked") return { result: input, previews };
    const mermaid = await loadMermaidRuntime();
    signal?.throwIfAborted();
    let result = input;
    const diagrams = input.artifacts.filter((artifact) => artifact.target);
    try {
      for (const artifact of diagrams) {
        signal?.throwIfAborted();
        await mermaid.parse(artifact.content);
      }
    } catch (error) {
      if (signal?.aborted) throw error;
      return {
        result: recordMermaidVerification(
          input,
          "failed",
          false,
          error instanceof Error ? error.message : String(error),
          "12.4.1",
        ),
        previews,
      };
    }
    result = recordMermaidVerification(input, "passed", false, undefined, "12.4.1");
    try {
      for (const artifact of diagrams) {
        signal?.throwIfAborted();
        const host = document.createElement("div");
        host.className = "mermaid-export-render-host";
        host.style.cssText =
          "position:fixed;left:-100000px;top:0;width:1600px;visibility:hidden;pointer-events:none;";
        document.body.append(host);
        try {
          const rendered = await mermaid.render(
            `mermaid-export-${++sequence}`,
            artifact.content,
            host,
          );
          if (byteLength(rendered.svg) > 8_388_608)
            throw new Error("Rendered SVG exceeds 8 MiB; narrow the preview scope.");
          const safe = DOMPurify.sanitize(rendered.svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            FORBID_TAGS: ["script", "foreignObject"],
            FORBID_ATTR: ["onclick", "onload"],
          });
          previews.set(artifact.filename, safe);
        } finally {
          host.remove();
        }
      }
      result = recordMermaidVerification(result, "passed", true, undefined, "12.4.1");
    } catch (error) {
      if (signal?.aborted) throw error;
      result = structuredClone(result);
      result.verification.render = "failed";
      result.manifest.verification = result.verification;
      result.diagnostics.push({
        code: "PREVIEW_RENDER_FAILED",
        severity: "warning",
        message: `Syntax parsed, but preview rendering failed: ${error instanceof Error ? error.message : String(error)}`,
        elementIds: [],
        axis: "presentation",
      });
      result.manifest.diagnostics = result.diagnostics;
      const manifest = result.artifacts.find((artifact) => artifact.filename === "manifest.json");
      if (manifest) manifest.content = jsonText(result.manifest);
    }
    signal?.throwIfAborted();
    return { result, previews };
  });
  pending = task.catch(() => undefined);
  return task;
}

export function mermaidPreviewDocument(svg: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:12px;font-family:system-ui,sans-serif;background:white;color:#182330}svg{max-width:100%;height:auto}</style></head><body>${svg}</body></html>`;
}
