import type { ModelSnapshot, Profile } from "../contracts.js";
import { compileSvgExport } from "../export/svg.js";
export interface BrowserSvgExportContext extends NonNullable<Parameters<typeof compileSvgExport>[3]> {
    /** Graph canvases supply the full styled scene; other renderers use their compiler. */
    rendered?: () => Promise<SVGSVGElement>;
    isCurrent?: () => boolean;
}
/** Download the complete logical view; viewport clipping and editor chrome stay out of the image. */
export declare function downloadSvgExport(snapshot: ModelSnapshot, profile: Profile, request: Parameters<typeof compileSvgExport>[2], context?: BrowserSvgExportContext): Promise<string>;
