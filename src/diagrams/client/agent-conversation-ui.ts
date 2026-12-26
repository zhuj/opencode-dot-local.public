import {
  AGENT_ACTIVE_STATES,
  type AgentMessage,
  type AgentRun,
  readAgentToolCallStatus,
} from "../agent/contracts.js";

const icons: Record<AgentMessage["role"], string> = {
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-2a8 8 0 0 1 16 0v2",
  assistant: "M12 3v3M5 6h14v14H5zM8 11h1M15 11h1M9 16h6M2 10v6M22 10v6",
  system: "M3 4h18v13H3zM8 21h8M12 17v4M7 8h4M7 12h10",
  tool: "M14 5a5 5 0 0 0-6 6L2 17l5 5 6-6a5 5 0 0 0 6-6l-4 3-4-4z",
};

/** A display preference never changes the protocol history or the ordinary assistant response. */
export function agentConversationMessages(
  messages: AgentMessage[],
  sessionId: string | undefined,
  showThinking: boolean,
): AgentMessage[] {
  return messages.filter(
    (message) => message.sessionId === sessionId && (showThinking || message.kind !== "thinking"),
  );
}

export function agentThinkingStatus(message: AgentMessage, run?: AgentRun): string {
  if (message.complete) return "Complete";
  if (!run || !AGENT_ACTIVE_STATES.has(run.state)) return "Partial";
  if (run.state === "waiting_input") return "Waiting for your answer";
  if (run.state === "waiting_permission") return "Waiting for permission";
  return run.state === "stopping" ? "Stopping…" : "Streaming…";
}

export function agentRunWorking(state?: AgentRun["state"]): boolean {
  return state === "starting" || state === "running" || state === "stopping";
}

export function agentToolProgress(message: AgentMessage, run?: AgentRun) {
  const status = message.toolStatus ?? readAgentToolCallStatus(message.data);
  if (status === "failed") return { label: "Failed", working: false };
  if (status === "completed" || message.complete) return { label: "Finished", working: false };
  if (!run || !AGENT_ACTIVE_STATES.has(run.state))
    return { label: "Outcome unconfirmed", working: false };
  if (status === "pending") return { label: "Pending", working: false };
  if (run.state === "waiting_permission")
    return { label: "Waiting for permission", working: false };
  if (run.state === "waiting_input") return { label: "Waiting for your answer", working: false };
  if (run.state === "retry_wait") return { label: "Waiting to retry", working: false };
  return {
    label: run.state === "stopping" ? "Stopping" : "Running",
    working: agentRunWorking(run.state),
  };
}

/** Sender and message purpose remain readable independently of color or alignment. */
export function createAgentMessagePresentation(
  message: AgentMessage,
  run?: AgentRun,
  runtimeLabel?: string,
) {
  const author =
    message.role === "user"
      ? "You"
      : message.role === "assistant"
        ? runtimeLabel
          ? `Agent · ${runtimeLabel}`
          : "Agent"
        : message.role === "tool"
          ? "Tool"
          : "Editor";
  const purpose =
    message.kind === "thinking"
      ? "Thinking"
      : message.role === "user"
        ? "Request"
        : message.role === "assistant"
          ? "Response"
          : message.role === "tool"
            ? "Tool activity"
            : "Session event";
  const avatar = document.createElement("span");
  avatar.className = "agent-message-avatar";
  avatar.setAttribute("aria-hidden", "true");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", icons[message.role]);
  svg.append(path);
  avatar.append(svg);
  const bubble = document.createElement("div");
  bubble.className = "agent-message-bubble";
  const meta = document.createElement("header");
  meta.className = "agent-message-meta";
  const name = document.createElement("strong");
  name.textContent = author;
  const kind = document.createElement("span");
  kind.className = "agent-message-kind";
  kind.textContent = `${purpose}${run ? ` · Turn ${run.turn}` : ""}`;
  const time = document.createElement("time"),
    date = new Date(message.createdAt);
  if (Number.isFinite(date.getTime())) {
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    time.title = date.toLocaleString();
  } else time.textContent = message.createdAt;
  meta.append(name, kind, time);
  bubble.append(meta);
  if (message.role === "assistant" && message.kind !== "thinking" && !message.complete) {
    const state = document.createElement("span");
    state.className = "agent-message-progress";
    state.textContent =
      run && AGENT_ACTIVE_STATES.has(run.state)
        ? run.state === "waiting_input"
          ? "Waiting for your answer"
          : run.state === "waiting_permission"
            ? "Waiting for permission"
            : run.state === "stopping"
              ? "Stopping…"
              : "Receiving response…"
        : "Partial response";
    state.classList.toggle("agent-working", agentRunWorking(run?.state));
    meta.append(state);
  }
  return { avatar, bubble, label: `${author}: ${purpose}${run ? `, turn ${run.turn}` : ""}` };
}
