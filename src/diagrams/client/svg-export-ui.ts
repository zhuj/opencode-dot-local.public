import type { ModelSnapshot, Profile } from "../contracts.js";
import { compileSvgExport } from "../export/svg.js";
import { inlineRenderedSvgImages } from "./rendered-svg-export.js";

export interface BrowserSvgExportContext
  extends NonNullable<Parameters<typeof compileSvgExport>[3]> {
  /** Graph canvases supply the full styled scene; other renderers use their compiler. */
  rendered?: () => Promise<SVGSVGElement>;
  isCurrent?: () => boolean;
}

/** Download the complete logical view; viewport clipping and editor chrome stay out of the image. */
export async function downloadSvgExport(
  snapshot: ModelSnapshot,
  profile: Profile,
  request: Parameters<typeof compileSvgExport>[2],
  context?: BrowserSvgExportContext,
): Promise<string> {
  const result = compileSvgExport(snapshot, profile, request, context);
  const artifact = result.artifacts.find((item) => item.mediaType === "image/svg+xml");
  if (result.completeness === "blocked" || !artifact) {
    throw new Error(
      result.diagnostics.map((item) => item.message).join(" ") ||
        "This view cannot be exported as SVG.",
    );
  }
  if (context?.rendered && result.manifest.view.renderer === "graph") {
    const current = () => {
      if (context.isCurrent && !context.isCurrent())
        throw new Error(
          "The diagram changed while preparing the SVG. Export the current view again.",
        );
    };
    current();
    const rendered = await context.rendered();
    current();
    if (
      rendered.querySelectorAll("[data-node-id]").length !== result.manifest.counts.nodes ||
      rendered.querySelectorAll("[data-edge-id]").length !== result.manifest.counts.edges
    )
      throw new Error(
        "The rendered graph does not match the complete export scope. Wait for the view to settle and export again.",
      );
    await inlineRenderedSvgImages(rendered, result.manifest.limits.bytes);
    current();
    const compiled = new DOMParser().parseFromString(artifact.content, artifact.mediaType);
    const metadata = compiled.querySelector("#dot-local-export-metadata");
    if (!metadata) throw new Error("The SVG export metadata is unavailable.");
    rendered.querySelector("#dot-local-export-metadata")?.remove();
    rendered.prepend(rendered.ownerDocument.importNode(metadata, true));
    artifact.content = new XMLSerializer().serializeToString(rendered);
    result.manifest.files[0].bytes = new TextEncoder().encode(artifact.content).byteLength;
    if (new TextEncoder().encode(JSON.stringify(result)).byteLength > result.manifest.limits.bytes)
      throw new Error(
        "The complete rendered SVG exceeds the export budget. Filter to a smaller logical scope; no partial file was downloaded.",
      );
  }
  const url = URL.createObjectURL(new Blob([artifact.content], { type: artifact.mediaType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = artifact.filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  return artifact.filename;
}
