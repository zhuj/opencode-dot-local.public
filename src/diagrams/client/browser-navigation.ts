/** The URL is the durable navigation state, including occurrence selection. */
export interface EditorRoute {
  modelId?: string;
  viewId?: string;
  selection: string[];
  intent?: "reference";
}

export type RouteHistoryMode = "push" | "replace";

export function navigationSelection(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id) => /^(node|edge):.+$/s.test(id)))].sort();
}

export function readEditorRoute(location: string | URL): EditorRoute {
  const params = new URL(location).searchParams;
  return {
    modelId: params.get("model") || undefined,
    viewId: params.get("view") || undefined,
    selection: navigationSelection(params.getAll("select")),
    ...(params.get("intent") === "reference" ? { intent: "reference" as const } : {}),
  };
}

export function editorRouteUrl(location: string | URL, route: EditorRoute): URL {
  const url = new URL(location);
  for (const key of ["model", "view", "select", "intent"]) url.searchParams.delete(key);
  if (route.modelId) {
    url.searchParams.set("model", route.modelId);
    if (route.viewId) url.searchParams.set("view", route.viewId);
    for (const key of navigationSelection(route.selection)) url.searchParams.append("select", key);
    if (route.intent) url.searchParams.set("intent", route.intent);
  }
  return url;
}

interface NavigationBrowser {
  location: Pick<Location, "href">;
  history: Pick<History, "state" | "pushState" | "replaceState">;
}

/** Repeated render/selection notifications must not consume Back/Forward entries. */
export function rememberEditorRoute(
  browser: NavigationBrowser,
  route: EditorRoute,
  mode: RouteHistoryMode,
): boolean {
  const url = editorRouteUrl(browser.location.href, route);
  if (url.href === browser.location.href) return false;
  if (mode === "replace") browser.history.replaceState(browser.history.state, "", url);
  else browser.history.pushState(browser.history.state, "", url);
  return true;
}
