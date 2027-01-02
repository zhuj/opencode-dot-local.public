import type { IncomingMessage, ServerResponse } from "node:http";
import { DomainError } from "../contracts.js";
import { identifierSchema } from "../profiles.js";
import { projectView } from "../projections.js";
import type { ModelService } from "../service.js";
import { type ReferencedTargetRenderer, renderReferencedTarget } from "../svg-preview.js";

/** Read-only snapshot endpoint for cross-model embeds. Nested references stay cards. */
export async function viewPreviewApi(
  service: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  renderTarget: ReferencedTargetRenderer = renderReferencedTarget,
): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/models\/([^/]+)\/view-preview$/);
  if (!match) return false;
  if ((request.method ?? "GET") !== "GET") {
    response.setHeader("Allow", "GET");
    throw new DomainError("METHOD_NOT_ALLOWED", "View previews use GET.", [], 405);
  }
  let modelId: string;
  try {
    modelId = decodeURIComponent(match[1]);
  } catch {
    throw new DomainError("INVALID_ID", "Invalid model ID.", [], 400);
  }
  identifierSchema.parse(modelId);
  const viewId = url.searchParams.get("viewId") ?? "@all";
  if (viewId !== "@all") identifierSchema.parse(viewId);
  if (
    [...url.searchParams.keys()].some(
      (key) => !["viewId", "refresh"].includes(key) || url.searchParams.getAll(key).length !== 1,
    )
  )
    throw new DomainError("INVALID_INPUT", "Invalid preview parameters.", [], 400);
  const unavailable = (reason: "target-missing" | "preview-failed"): true => {
    const missing = reason === "target-missing";
    response.writeHead(200, {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      "X-Preview-State": "unavailable",
      "X-Preview-Reason": reason,
    });
    response.end(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 120" role="img"><title>' +
        (missing ? "Referenced view unavailable" : "Referenced view preview unavailable") +
        "</title>" +
        '<text x="20" y="52" font-family="system-ui" font-size="15" fill="#475569">' +
        (missing ? "Target view is unavailable" : "Preview unavailable") +
        "</text>" +
        '<text x="20" y="80" font-family="system-ui" font-size="12" fill="#64748b">' +
        (missing
          ? "Open the reference to inspect its address."
          : "Open referenced view to inspect its contents.") +
        "</text></svg>",
    );
    return true;
  };
  let snapshot: Awaited<ReturnType<typeof service.getModel>>;
  try {
    snapshot = await service.getModel(modelId);
  } catch (error) {
    // A JSON 404 is invisible inside <image>. Other read/access failures retain
    // their real HTTP error instead of being recast as a missing target.
    if (!(error instanceof DomainError) || error.status !== 404) throw error;
    return unavailable("target-missing");
  }
  if (viewId !== "@all" && !Object.hasOwn(snapshot.document.views, viewId))
    return unavailable("target-missing");
  let profile: ReturnType<typeof service.getModelProfile>;
  try {
    profile = service.getModelProfile(snapshot.document);
  } catch (error) {
    if (!(error instanceof DomainError) || error.status !== 404) throw error;
    return unavailable("preview-failed");
  }
  let rendered: ReturnType<typeof renderTarget>, href: string;
  try {
    const view = projectView(snapshot.document, profile, viewId);
    rendered = renderTarget(snapshot, profile, view, 64 * 1024);
    href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`;
  } catch {
    return unavailable("preview-failed");
  }
  const caption =
    (rendered.renderer === "graph-fallback" ? "Graph projection · " : "") +
    "Revision " +
    snapshot.document.revision +
    (rendered.omittedNodes || rendered.omittedEdges
      ? ` · ${rendered.omittedNodes} nodes / ${rendered.omittedEdges} links omitted`
      : "");
  const preview =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 480" role="img"><title>Read-only target view</title>' +
    '<image x="0" y="0" width="720" height="456" preserveAspectRatio="xMidYMid meet" href="' +
    href +
    '"/>' +
    '<text x="8" y="475" font-family="system-ui" font-size="12" fill="#64748b">' +
    caption +
    "</text></svg>";
  response.writeHead(200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    "X-Preview-State": "ready",
    "X-Preview-Renderer": rendered.renderer,
    "X-Preview-Revision": String(snapshot.document.revision),
    "X-Preview-Checksum": snapshot.checksum,
    "X-Preview-Omitted-Nodes": String(rendered.omittedNodes),
    "X-Preview-Omitted-Edges": String(rendered.omittedEdges),
  });
  response.end(preview);
  return true;
}
