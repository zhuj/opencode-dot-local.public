/** The URL is the durable navigation state, including occurrence selection. */
export interface EditorRoute {
    modelId?: string;
    viewId?: string;
    selection: string[];
    intent?: "reference";
}
export type RouteHistoryMode = "push" | "replace";
export declare function navigationSelection(ids: readonly string[]): string[];
export declare function readEditorRoute(location: string | URL): EditorRoute;
export declare function editorRouteUrl(location: string | URL, route: EditorRoute): URL;
interface NavigationBrowser {
    location: Pick<Location, "href">;
    history: Pick<History, "state" | "pushState" | "replaceState">;
}
/** Repeated render/selection notifications must not consume Back/Forward entries. */
export declare function rememberEditorRoute(browser: NavigationBrowser, route: EditorRoute, mode: RouteHistoryMode): boolean;
export {};
