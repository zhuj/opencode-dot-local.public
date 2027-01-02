import { DomainError } from "../contracts.js";
import type { ModelService } from "../service.js";
import { compileSvgExport, svgExportRequestSchema } from "./svg.js";

/** Confirmed host read only. The shared browser compiler handles explicit working snapshots. */
export async function exportModelSvg(
  service: Pick<ModelService, "getModel" | "getModelProfile">,
  modelId: string,
  value: unknown,
  options: { signal?: AbortSignal } = {},
) {
  const input = svgExportRequestSchema.parse(value);
  if (input.snapshot === "working")
    throw new DomainError(
      "SVG_WORKING_CLIENT_ONLY",
      "Working snapshots are exported in the browser with explicit sync metadata. The server reads confirmed snapshots.",
      [],
      400,
    );
  options.signal?.throwIfAborted();
  const snapshot = await service.getModel(modelId);
  options.signal?.throwIfAborted();
  const result = compileSvgExport(snapshot, service.getModelProfile(snapshot.document), input, {
    reportStructreeMarkdownOmissions: true,
  });
  options.signal?.throwIfAborted();
  return result;
}
