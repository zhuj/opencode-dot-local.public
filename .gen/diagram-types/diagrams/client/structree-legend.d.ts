import type { Profile } from "../contracts.js";
import "./structree-legend.css";
/** Optional notation reference; never changes the view or consumes canvas space. */
export declare class StructreeLegend {
    private signature;
    render(profile?: Profile): void;
}
