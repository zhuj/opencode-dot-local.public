import type { LayoutDirection } from "../../../contracts.js";
import type { LayoutGroups } from "../../../layout-groups.js";
import type { LayoutFinding } from "../../../layout-review.js";
import type { TypedLayoutContext } from "../../../typed-layout/contracts.js";
export declare function reviewPeers(context: TypedLayoutContext, geometry: {
    groups: LayoutGroups;
    direction: LayoutDirection;
}, add: (severity: LayoutFinding["severity"], code: string, message: string, ...targets: string[]) => void): void;
/** Suggest a preview, not a promise that the surrounding geometry allows it. */
export declare function suggestFixes(context: TypedLayoutContext, findings: LayoutFinding[], fixed: ReadonlySet<string>): void;
