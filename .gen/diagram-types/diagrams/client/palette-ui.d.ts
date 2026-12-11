import type { Profile } from "../contracts.js";
import { type HelpContent } from "../type-help.js";
import "./palette-ui.css";
export interface PaletteState {
    query: string;
    system: string;
    group: string;
    expanded: Map<string, boolean>;
}
interface PaletteContext {
    profile: Profile;
    viewTypeId?: string;
    enabled: boolean;
    supportsSourceObjects?: boolean;
    activeTool?: {
        kind: "node" | "edge";
        type: string;
    };
    connectionType?: string;
    state: PaletteState;
    activate(kind: "node" | "edge", id: string): void;
    auto(): void;
}
export declare const AUTO_EDGE_HELP: HelpContent;
/** Palette visibility and expansion are session state; they never change model membership. */
export declare function renderTypePalette(host: HTMLElement, ctx: PaletteContext): void;
export {};
