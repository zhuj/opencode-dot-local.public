import { AGENT_SELECTION_MIME, type AgentContextReference } from "./agent-attachments-ui.js";

/** An explicit copy gesture leaves the canvas's existing move/resize gestures intact. */
export function createAgentSelectionDrag(options: {
  anchor: HTMLElement;
  enabled(): boolean;
  reference(): AgentContextReference | undefined;
  attach(reference: AgentContextReference): void | Promise<void>;
  reveal(): void;
}) {
  const button = document.createElement("button"),
    lifetime = new AbortController();
  button.type = "button";
  button.id = "agent-attach-selection";
  button.className = "button secondary compact";
  button.setAttribute("aria-label", "Attach selection to agent");
  button.title =
    "Drag the selected nodes and edges into an agent request, or click to attach them.";
  options.anchor.insertAdjacentElement("afterend", button);
  const selected = () => {
    const reference = options.reference();
    return reference && (reference.nodeIds?.length ?? 0) + (reference.edgeIds?.length ?? 0)
      ? reference
      : undefined;
  };
  button.addEventListener(
    "click",
    () => {
      const reference = selected();
      if (reference && options.enabled()) void options.attach(structuredClone(reference));
    },
    { signal: lifetime.signal },
  );
  button.addEventListener(
    "dragstart",
    (event) => {
      const reference = selected();
      if (!reference || !options.enabled() || !event.dataTransfer) {
        event.preventDefault();
        return;
      }
      // Capture identity at drag start. A later selection/navigation cannot retarget this payload.
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData(AGENT_SELECTION_MIME, JSON.stringify(reference));
      options.reveal();
    },
    { signal: lifetime.signal },
  );
  function refresh() {
    const reference = selected(),
      count = (reference?.nodeIds?.length ?? 0) + (reference?.edgeIds?.length ?? 0);
    button.hidden = !options.enabled();
    button.disabled = !reference;
    button.draggable = !!reference && options.enabled();
    button.textContent = count ? `Attach selection (${count})` : "Attach selection";
  }
  refresh();
  return {
    refresh,
    dispose() {
      lifetime.abort();
      button.remove();
    },
  };
}
