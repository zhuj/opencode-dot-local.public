import type { AgentContext } from "../agent/contracts.js";
import { editorRouteUrl } from "./browser-navigation.js";

/** Keep native copy-link/new-tab behavior while ordinary clicks preserve the live editor. */
export function agentSourceLink(
  text: string,
  context: AgentContext,
  navigate: (context: AgentContext) => void | Promise<void>,
  report: (error: unknown) => void,
) {
  const link = document.createElement("a");
  link.textContent = text;
  link.className = "button secondary compact";
  link.href = editorRouteUrl(location.href, {
    modelId: context.modelId,
    viewId: context.viewId,
    selection: [
      ...(context.nodeIds ?? []).map((id) => `node:${id}`),
      ...(context.edgeIds ?? []).map((id) => `edge:${id}`),
    ],
  }).href;
  link.addEventListener("click", (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    void Promise.resolve()
      .then(() => navigate(context))
      .catch(report);
  });
  return link;
}
