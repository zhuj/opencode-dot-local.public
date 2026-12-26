import type { ModelService } from "../service.js";
/** Confirmed host read only. The shared browser compiler handles explicit working snapshots. */
export declare function exportModelSvg(service: Pick<ModelService, "getModel" | "getModelProfile">, modelId: string, value: unknown, options?: {
    signal?: AbortSignal;
}): Promise<import("./svg.js").SvgExportResult>;
