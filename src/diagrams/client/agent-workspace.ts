import {
  AGENT_ACTIVE_STATES,
  AGENT_TERMINAL_STATES,
  type AgentActivity,
  type AgentAdmissionStatus,
  type AgentAttention,
  type AgentContext,
  type AgentContextPreview,
  type AgentProfileSummary,
  type AgentProjectSkillSet,
  type AgentRun,
  type AgentSession,
  type AgentSkill,
  type AgentTool,
  type AgentToolCatalog,
  type AgentToolInvocation,
} from "../agent/contracts.js";
import type { AgentProposalOverlay } from "../agent/proposal-overlay-contracts.js";
import { createAgentAttachmentCleanup } from "./agent-attachment-cleanup.js";
import {
  type AgentContextReference,
  agentSnapshotCaption,
  createAgentAttachmentsUI,
} from "./agent-attachments-ui.js";
import { createAgentContextInspector } from "./agent-context-inspector.js";
import {
  agentConversationMessages,
  agentRunWorking,
  agentThinkingStatus,
  agentToolProgress,
  createAgentMessagePresentation,
} from "./agent-conversation-ui.js";
import { createAgentDefinitionUI } from "./agent-definition-ui.js";
import { createAgentHistoryUI } from "./agent-history-ui.js";
import { createAgentModelControls } from "./agent-model-ui.js";
import { AGENT_PROMPT_TEMPLATES, composeAgentPromptTemplate } from "./agent-prompt-templates.js";
import { AGENT_PROPOSAL_ATTENTION, createAgentProposalsUI } from "./agent-proposals-ui.js";
import { agentSessionSkillAction } from "./agent-session-skill-action.js";
import { agentSourceLink } from "./agent-source-link.js";
import { createAgentToolForm } from "./agent-tool-form.js";
import {
  type AgentOpenLink,
  agentLinkedOpenFailure,
  createAgentLinkedNavigation,
  readAgentLinkedDetail,
  saveAgentPromptSelection,
} from "./agent-workspace-children.js";
import { createAgentChildrenUI } from "./agent-workspace-children-ui.js";
import { createAgentDock } from "./agent-workspace-layout.js";
import {
  AGENT_DRAFT_LIMIT,
  type AgentDraft,
  type AgentPendingSubmission,
  type AgentVoicePreferences,
  agentDraftAttachmentReferences,
  agentOriginLabel,
  boundAgentDrafts,
  canCaptureAgentViewport,
  DEFAULT_AGENT_VOICE_PREFERENCES,
  hasPendingAgentDraft,
  isAgentAdmissionRejection,
  isValidAgentVoiceLanguage,
  readAgentDrafts,
  readAgentThinkingPreference,
  readAgentVoicePreferences,
  sameAgentOrigin,
} from "./agent-workspace-state.js";
import {
  type AgentBootstrap,
  AgentHttpError,
  createAgentTransport,
} from "./agent-workspace-transport.js";
import {
  AgentVoiceRecorder,
  stripFillerWords,
  type VoiceRecorderState,
  voiceRecordingSupported,
} from "./agent-workspace-voice.js";
import { confirmAction } from "./confirm-dialog.js";
import type { EditorAction } from "./editor-actions.js";
import { markdownElement } from "./markdown-ui.js";
import { PanelCollapseControl } from "./panel-collapse.js";
import type { ViewTreeMenuOpener } from "./view-tree-context-menu.js";
import { flushWorkspaceLayout } from "./workspace-layout.js";

export {
  AGENT_SELECTION_MIME,
  AGENT_VIEW_MIME,
  type AgentContextReference,
} from "./agent-attachments-ui.js";

import "./agent-workspace.css";

type Page = "conversation" | "sessions" | "skills" | "tools" | "settings";
type Filter = "all" | "active" | "queued" | "attention" | "done" | "drafts";
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const result = document.createElement(tag);
  result.textContent = text;
  result.className = className;
  return result;
};
const button = (
  text: string,
  run: () => void | Promise<unknown>,
  className = "button secondary compact",
) => {
  const result = node("button", text, className);
  result.type = "button";
  result.addEventListener("click", () => {
    void run();
  });
  return result;
};
const id = () => crypto.randomUUID();
const label: Record<AgentRun["state"], string> = {
  queued: "Queued",
  starting: "Starting",
  running: "Working",
  waiting_input: "Needs your answer",
  waiting_permission: "Permission required",
  retry_wait: "Waiting to retry",
  stopping: "Stopping",
  completed: "Done",
  failed: "Failed",
  cancelled: "Stopped",
  interrupted: "Interrupted",
  outcome_unknown: "Outcome unknown",
};
const failureStates = new Set(["failed", "interrupted", "outcome_unknown"]);

/**
 * Select the latest non-queued run for one session, independent of snapshot order.
 * A run cancelled before dispatch never executed: the service stamps
 * `cancelled_before_dispatch` and only writes `dispatchIntentAt` in the dispatch
 * commit (`startedAt` merely marks pump pickup), so such a cancellation must not
 * displace the previous executed run. A cancellation after dispatch carries
 * `dispatchIntentAt` and still counts as the latest execution.
 */
export function latestExecutedRun(runs: readonly AgentRun[]): AgentRun | undefined {
  let latest: AgentRun | undefined;
  for (const run of runs) {
    if (run.state === "queued") continue;
    if (run.state === "cancelled" && !run.dispatchIntentAt) continue;
    if (
      !latest ||
      run.turn > latest.turn ||
      (run.turn === latest.turn &&
        (run.createdAt > latest.createdAt ||
          (run.createdAt === latest.createdAt && run.id > latest.id)))
    ) {
      latest = run;
    }
  }
  return latest;
}

const isoTime = (value: string) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : value;
};
const asText = (value: unknown) =>
  typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? "");
const disclosure = (title: string, className: string) => {
  const element = node("details", "", `agent-support-section ${className}`);
  const summary = node("summary"),
    latest = node("span", "", "agent-section-summary");
  const body = node("div", "", "agent-section-body");
  summary.append(node("strong", title), latest);
  element.append(summary, body);
  return { element, summary, latest, body };
};

export interface AgentWorkspaceOptions {
  openContextMenu: ViewTreeMenuOpener;
  getContext(
    flush?: boolean,
    target?: AgentContextReference,
    scope?: "view" | "viewport",
  ): Promise<AgentContext | undefined>;
  canCaptureViewport?(): boolean;
  navigateOrigin(context: AgentContext): void | Promise<void>;
  showProposalOverlay?(overlay: AgentProposalOverlay): void | Promise<void>;
  proposalOverlayGeneration?(): number;
  revealInspector?(): void;
  onError?(message: string): void;
  /** Executes a validated voice-command intent in the editor shell. */
  onVoiceAction?(action: { name: string; args: Record<string, string> }): Promise<boolean>;
}

/** Browser shell only. Runtime ownership and admission survive view navigation on the editor host. */
export function createAgentWorkspace(options: AgentWorkspaceOptions) {
  const lifetime = new AbortController();
  const workspace = document.getElementById("workspace");
  const header = document.querySelector<HTMLElement>(".top-actions");
  let bootstrap: AgentBootstrap | undefined,
    activity: AgentActivity | undefined,
    detail: AgentActivity | undefined;
  let voiceState: VoiceRecorderState = "idle",
    voiceNote = "",
    voiceControlsReady = false,
    voiceCommandSeq = 0,
    voiceCommandPending = false;
  /** Browser voice preferences, read at bootstrap install and replaced wholesale on change. */
  let voicePrefs: AgentVoicePreferences = { ...DEFAULT_AGENT_VOICE_PREFERENCES };
  let dock: ReturnType<typeof createAgentDock> | undefined;
  let page: Page = "conversation",
    filter: Filter = "all",
    selectedSession: string | undefined,
    selectedDraft: string | undefined;
  let context: AgentContext | undefined,
    contextEpoch = 0,
    connected = false,
    disposed = false,
    submitting = false;
  let drafts: AgentDraft[] = [],
    skills: AgentSkill[] = [],
    tools: AgentTool[] = [];
  let draftKey = "",
    lastMessageSession = "",
    composerPresentation = "",
    attentionSignature = "",
    runsSignature = "",
    sessionsSignature = "",
    skillsBusy = false,
    toolsBusy = false,
    skillsProfileId = "",
    profileSignature = "";
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  let templateDialog: HTMLDialogElement | undefined;
  let selectedTool: AgentTool | undefined,
    toolForm: ReturnType<typeof createAgentToolForm> | undefined;
  let toolContext: AgentContext | undefined,
    toolPending:
      | { requestId: string; serverId: string; toolName: string; createdAt: number }
      | undefined;
  let selectedInvocation: string | undefined,
    invocationDetail: AgentToolInvocation | undefined,
    invocationLoading: string | undefined,
    toolSubmitting = false;
  const answers = new Map<string, string>();
  const pendingAnswers = new Map<
    string,
    { requestId: string; version: number; optionId?: string; answer?: unknown }
  >();
  const probingProfiles = new Set<string>();
  const messageNodes = new Map<string, { element: HTMLElement; signature: string }>();

  const entry = button("Agent", () => open("sessions"), "button secondary compact agent-entry");
  entry.hidden = true;
  entry.id = "agent-workspace-open";
  entry.setAttribute("aria-controls", "agent-workspace");
  const entryName = node("span", "Agent"),
    activeCount = node("span", "", "agent-count"),
    queueCount = node("span", "", "agent-count"),
    attentionCount = node("span", "", "agent-count attention"),
    issueCount = node("span", "", "agent-count attention"),
    reviewCount = node("span", "", "agent-count attention");
  entry.replaceChildren(
    entryName,
    activeCount,
    queueCount,
    attentionCount,
    issueCount,
    reviewCount,
  );
  const pane = node("section", "", "agent-workspace");
  pane.id = "agent-workspace";
  pane.hidden = true;
  pane.setAttribute("aria-label", "Agent workspace");
  const announcer = node("div", "", "agent-sr-only");
  announcer.setAttribute("role", "status");
  announcer.setAttribute("aria-live", "polite");
  const rail = node("div", "", "agent-rail");
  // Same collapse chrome as the inspector: header chevron first in the
  // titlebar, and a clickable chevron-plus-label rail toggle while minimized.
  const collapseControl = new PanelCollapseControl({
    label: "Agent",
    controlsId: "agent-workspace",
    onToggle: () => {
      if (!dock) return;
      if (dock.state.minimized) {
        dock.restore();
        collapseControl.headerToggle.focus();
      } else {
        dock.minimize();
        // dock.minimize() synchronously relocates the rail node (its
        // onChange moves it into the common-rail slot); flushing the
        // workspace layout now flips that slot visible in this same task,
        // so focus can land on the rail toggle directly. The flush is
        // harmless in bottom/full placements.
        flushWorkspaceLayout();
        if (!disposed && collapseControl.railToggle.isConnected) collapseControl.railToggle.focus();
      }
    },
  });
  collapseControl.sync(false);
  const railStatus = node("span", "", "agent-rail-status");
  rail.append(collapseControl.railToggle, railStatus);
  const titlebar = node("header", "", "agent-titlebar");
  const title = node("h2", "Agent");
  const placement = node("select");
  placement.setAttribute("aria-label", "Agent dock placement");
  placement.append(new Option("Right", "right"), new Option("Bottom", "bottom"));
  placement.addEventListener("change", () =>
    dock?.place(placement.value === "bottom" ? "bottom" : "right"),
  );
  const expand = button("Full width", () => {
    dock?.expand();
  });
  const close = button(
    "×",
    () => {
      dock?.close();
      entry.focus();
    },
    "icon-button",
  );
  close.setAttribute("aria-label", "Close agent workspace; keep sessions running");
  close.title = "Close agent workspace; keep sessions running";
  titlebar.append(collapseControl.headerToggle, title, placement, expand, close);
  const navigation = node("div", "", "agent-tabs");
  navigation.setAttribute("role", "tablist");
  navigation.setAttribute("aria-label", "Agent workspace pages");
  const tabs = new Map<Page, HTMLButtonElement>(),
    panels = new Map<Page, HTMLElement>();
  for (const [key, name] of [
    ["conversation", "Conversation"],
    ["sessions", "Sessions"],
    ["skills", "Skills"],
    ["tools", "Tools"],
    ["settings", "Settings"],
  ] as const) {
    const tab = button(name, () => selectPage(key), "agent-tab");
    tab.id = `agent-tab-${key}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `agent-panel-${key}`);
    tabs.set(key, tab);
    navigation.append(tab);
    const panel = node("section", "", `agent-page agent-page-${key}`);
    panel.tabIndex = 0;
    panel.id = `agent-panel-${key}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    panels.set(key, panel);
  }
  const connection = node("span", "", "agent-connection");
  connection.setAttribute("role", "status");
  const notice = node("p", "", "agent-notice");
  notice.setAttribute("role", "status");
  notice.hidden = true;
  const retryConnection = button(
    "↻",
    async () => {
      await transport.refresh();
      await transport.refreshSession();
    },
    "icon-button agent-refresh",
  );
  retryConnection.setAttribute("aria-label", "Refresh activity");
  retryConnection.title = "Refresh activity";
  titlebar.insertBefore(connection, placement);
  titlebar.insertBefore(retryConnection, placement);
  const shellHeader = node("div", "", "agent-shell-header");
  shellHeader.append(titlebar, navigation);
  pane.append(rail, shellHeader, notice, ...panels.values(), announcer);

  const conversation = panels.get("conversation")!;
  const conversationHeader = node("div", "", "agent-conversation-heading");
  const conversationTitle = node("h3", "Start a session");
  conversationTitle.tabIndex = -1;
  const origin = node("p", "", "agent-origin");
  const sessionStatus = button(
    "",
    () => {
      const section = attentionSection.element.hidden
        ? executionSection.element
        : attentionSection.element;
      if (section.hidden) return;
      section.open = true;
      section.querySelector("summary")?.focus();
    },
    "agent-state",
  );
  const newButton = button("New session", newSession);
  const conversationActions = node("div", "", "agent-conversation-actions");
  const thinkingControl = node("label", "", "agent-thinking-control");
  const showThinking = node("input");
  showThinking.type = "checkbox";
  showThinking.id = "agent-show-thinking";
  thinkingControl.append(showThinking, document.createTextNode("Show thinking"));
  thinkingControl.title = "Show thinking text shared by the agent, separate from its response.";
  showThinking.addEventListener("change", () => {
    if (bootstrap)
      try {
        localStorage.setItem(
          `model-studio.agent-thinking.v1:${bootstrap.workspaceId}`,
          String(showThinking.checked),
        );
      } catch {
        report("The thinking display preference could not be saved in this browser.");
      }
    renderTranscript();
  });
  const profile = node("select");
  profile.setAttribute("aria-label", "Agent runtime profile");
  profile.addEventListener("change", () => {
    const draft = currentDraft();
    if (draft && !draft.sessionId && !hasPendingAgentDraft(draft)) {
      draft.profileId = profile.value;
      persist();
    }
    renderComposer();
  });
  const headingCopy = node("div", "", "agent-conversation-title");
  headingCopy.append(conversationTitle, sessionStatus);
  conversationActions.append(newButton);
  conversationHeader.append(headingCopy, conversationActions);
  const conversationTop = node("div", "", "agent-conversation-top");
  conversationTop.append(conversationHeader);
  const mismatch = node("div", "", "agent-context-notice");
  mismatch.hidden = true;
  const transcript = node("div", "", "agent-transcript");
  transcript.setAttribute("role", "log");
  transcript.setAttribute("aria-label", "Agent conversation");
  transcript.setAttribute("aria-live", "off");
  transcript.tabIndex = 0;
  const conversationScroll = node("div", "", "agent-conversation-scroll");
  const conversationSupport = node("div", "", "agent-conversation-support");
  const runFailure = node("section", "", "agent-run-failure");
  runFailure.hidden = true;
  runFailure.setAttribute("aria-label", "Turn error");
  conversationScroll.append(transcript, runFailure, conversationSupport);
  const newUpdates = button(
    "New updates ↓",
    () => {
      conversationScroll.scrollTop = conversationScroll.scrollHeight;
      newUpdates.hidden = true;
    },
    "button secondary compact agent-new-updates",
  );
  newUpdates.hidden = true;
  const attentionSection = disclosure("Needs you", "agent-attention-section");
  attentionSection.element.hidden = true;
  const requests = node("div", "", "agent-attention-list");
  attentionSection.body.append(requests);
  const executionSection = disclosure("Execution", "agent-execution-section");
  executionSection.element.hidden = true;
  const runList = node("div", "", "agent-run-list");
  executionSection.body.append(runList);
  runList.addEventListener("focusout", () =>
    queueMicrotask(() => {
      if (!disposed) renderRuns();
    }),
  );
  const form = node("form", "", "agent-composer");
  const composerHead = node("div", "", "agent-composer-heading");
  const promptLabel = node("label", "Ask about the current view");
  promptLabel.htmlFor = "agent-prompt";
  const target = node("span");
  composerHead.append(promptLabel, target);
  const prompt = node("textarea");
  prompt.id = "agent-prompt";
  prompt.rows = 2;
  prompt.maxLength = AGENT_DRAFT_LIMIT;
  prompt.placeholder = "Ask a question or describe a change…";
  const chips = node("div", "", "agent-context-chips");
  const composerActions = node("div", "", "agent-composer-actions");
  const skillButton = button("+ Skill", () => open("skills"));
  const selectionButton = button("+ Diagram", () => attachSelection());
  const viewportButton = button("+ Visible region", async () => {
    try {
      const captured = await options.getContext(false, undefined, "viewport");
      if (captured) await attachSelection(captured);
    } catch (error) {
      report(error);
    }
  });
  const templateButton = button("Templates", () => openTemplates());
  const inspectButton = button("Inspect context", () => contextInspector.open());
  const scope = node("select");
  scope.setAttribute("aria-label", "Prompt context scope");
  const viewScope = new Option("Saved view and selection", "view"),
    viewportScope = new Option("Visible region and filter", "viewport");
  scope.append(viewScope, viewportScope);
  scope.addEventListener("change", () => {
    const draft = currentDraft();
    if (draft && !draft.pending) {
      draft.captureMode = scope.value === "viewport" ? "viewport" : "view";
      persist();
      renderComposer();
    }
  });
  const freshness = node("select");
  freshness.setAttribute("aria-label", "Context freshness");
  freshness.append(
    new Option("Latest at execution", "latest"),
    new Option("Exact submitted revision", "exact"),
  );
  freshness.addEventListener("change", () => {
    const draft = currentDraft();
    if (draft && !draft.pending) {
      draft.context.freshness = freshness.value === "exact" ? "exact" : "latest";
      persist();
      renderComposer();
    }
  });
  const voiceButton = node("button", "Voice", "button secondary");
  voiceButton.type = "button";
  voiceButton.disabled = true;
  voiceButton.dataset.testid = "agent-voice-toggle";
  const send = node("button", "Send", "button primary");
  send.type = "submit";
  send.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
  composerActions.append(
    skillButton,
    selectionButton,
    viewportButton,
    templateButton,
    inspectButton,
  );
  const primaryActions = node("div", "", "agent-composer-primary");
  primaryActions.append(voiceButton, send);
  const composerInput = node("div", "", "agent-composer-input");
  composerInput.append(prompt, primaryActions);
  const pendingControls = node("div", "", "agent-pending-controls");
  const runtimeControls = node("div", "", "agent-runtime-controls");
  const runtimeLabel = node("label", "Runtime");
  runtimeLabel.htmlFor = "agent-runtime-profile";
  profile.id = "agent-runtime-profile";
  const settingsLink = button("Settings", () => {
    open("settings");
    tabs.get("settings")?.focus();
  });
  settingsLink.setAttribute("aria-label", "Open agent settings");
  runtimeControls.append(runtimeLabel, profile);
  const runtimeModelRow = node("div", "", "agent-runtime-model-row");
  runtimeModelRow.append(runtimeControls);
  const promptOptions = disclosure("Context & options", "agent-prompt-options");
  promptOptions.body.classList.add("agent-prompt-options-body");
  composerActions.append(settingsLink);
  promptOptions.body.append(composerActions, freshness, scope, chips, thinkingControl);
  form.append(composerHead, composerInput, pendingControls, runtimeModelRow, promptOptions.element);
  conversation.append(conversationTop, mismatch, conversationScroll, newUpdates, form);

  const sessionsPanel = panels.get("sessions")!,
    sessionsHeading = node("div", "", "agent-page-heading");
  const sessionsFilter = node("select");
  sessionsFilter.setAttribute("aria-label", "Filter agent sessions");
  for (const [value, name] of [
    ["all", "All work"],
    ["active", "Active"],
    ["queued", "Queued"],
    ["attention", "Needs you"],
    ["done", "Done"],
    ["drafts", "Drafts"],
  ] as const)
    sessionsFilter.append(new Option(name, value));
  sessionsFilter.addEventListener("change", () => {
    filter = sessionsFilter.value as Filter;
    history.setFilter(filter);
    renderSessions();
  });
  sessionsHeading.append(
    node("h3", "Sessions across views"),
    button("New session", newSession),
    sessionsFilter,
  );
  const sessionsList = node("div", "", "agent-session-list");
  sessionsPanel.append(sessionsHeading, sessionsList);
  const skillsPanel = panels.get("skills")!,
    skillSearch = node("input");
  skillSearch.type = "search";
  skillSearch.placeholder = "Search project skills";
  skillSearch.setAttribute("aria-label", "Search project skills");
  const skillList = node("div", "", "agent-catalog");
  const skillTarget = node("p", "", "agent-help");
  skillTarget.hidden = true;
  const skillHeading = node("div", "", "agent-page-heading");
  skillHeading.append(
    node("h3", "Project skills"),
    button("Refresh", () => loadSkills(true)),
    skillSearch,
  );
  const runtimes = node("details", "", "agent-runtimes");
  runtimes.append(node("summary", "Runtime profiles and diagnostics"));
  runtimes.open = true;
  const runtimeList = node("div");
  runtimes.append(
    node(
      "p",
      "Probe explicitly starts the configured local runtime to verify its connection. Configuration and command changes stay on the editor host.",
      "agent-help",
    ),
    runtimeList,
  );
  skillsPanel.append(
    skillHeading,
    skillTarget,
    node(
      "p",
      "Attach discovered skill instructions to your next prompt. Source provenance describes discovery; it does not prove native skill execution or grant tool permissions.",
      "agent-help",
    ),
    skillList,
  );
  skillSearch.addEventListener("input", renderSkills);
  const settingsPanel = panels.get("settings")!,
    settingsHeading = node("div", "", "agent-page-heading");
  settingsHeading.append(node("h3", "Agent settings"));
  const voiceSettings = node("details", "", "agent-runtimes agent-voice-settings");
  voiceSettings.append(node("summary", "Voice dictation"));
  voiceSettings.open = true;
  const voiceProviderList = node("div");
  const voiceDictationControls = node("div", "", "agent-voice-dictation");
  const voiceLanguageLabel = node("label", "Language");
  const voiceLanguage = node("input");
  voiceLanguage.type = "text";
  voiceLanguage.id = "agent-voice-language";
  voiceLanguage.placeholder = "Auto (browser)";
  voiceLanguage.setAttribute("aria-label", "Dictation language");
  voiceLanguageLabel.htmlFor = voiceLanguage.id;
  const voiceLanguageError = node("p", "", "agent-help agent-voice-error");
  voiceLanguageError.hidden = true;
  const voiceLanguageRow = node("div", "", "agent-voice-row");
  voiceLanguageRow.append(voiceLanguageLabel, voiceLanguage);
  const voiceChunkLabel = node("label", "Chunk interval");
  const voiceChunk = node("select");
  voiceChunk.id = "agent-voice-chunk";
  voiceChunk.setAttribute("aria-label", "Dictation chunk interval");
  voiceChunk.append(
    new Option("Off", ""),
    new Option("3 seconds", "3000"),
    new Option("5 seconds", "5000"),
    new Option("10 seconds", "10000"),
  );
  voiceChunkLabel.htmlFor = voiceChunk.id;
  const voiceChunkRow = node("div", "", "agent-voice-row");
  voiceChunkRow.append(voiceChunkLabel, voiceChunk);
  const voiceFillerLabel = node("label", "", "agent-voice-row");
  const voiceFiller = node("input");
  voiceFiller.type = "checkbox";
  voiceFiller.id = "agent-voice-filler";
  voiceFillerLabel.append(voiceFiller, document.createTextNode("Remove filler words (um, uh, er)"));
  const voiceRecognitionList = node("div");
  voiceDictationControls.append(
    node("h3", "Dictation in this browser"),
    voiceLanguageRow,
    voiceLanguageError,
    node(
      "p",
      "Leave empty for Auto (the browser language). A provider with a fixed language configured on the host overrides this choice.",
      "agent-help",
    ),
    voiceChunkRow,
    node(
      "p",
      "How often live text appears while speaking. Off transcribes the whole recording at Stop. Changes apply from the next recording.",
      "agent-help",
    ),
    voiceFillerLabel,
    node(
      "p",
      "Strips standalone filler words from dictated text before it reaches the prompt.",
      "agent-help",
    ),
    node("p", "Dictation mode: Toggle (tap the mic button to start/stop)", "agent-help"),
  );
  voiceSettings.append(
    node(
      "p",
      "Dictation turns speech into prompt text in the composer. Providers and recognition settings live on the editor host; the capture preferences below apply in this browser only.",
      "agent-help",
    ),
    voiceProviderList,
    voiceDictationControls,
    voiceRecognitionList,
  );
  voiceLanguage.addEventListener("change", commitVoiceLanguage);
  voiceLanguage.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitVoiceLanguage();
      voiceLanguage.blur();
    }
  });
  voiceChunk.addEventListener("change", () => {
    const chunkMs = voiceChunk.value === "" ? null : Number(voiceChunk.value);
    if (chunkMs === voicePrefs.chunkMs) return;
    voicePrefs = { ...voicePrefs, chunkMs };
    persistVoicePreferences();
    voiceRecorder.setChunkMs(chunkMs);
    announce(
      chunkMs === null
        ? "Voice chunks off; the whole recording transcribes at Stop from the next recording."
        : `Voice chunk interval set to ${chunkMs / 1000} seconds from the next recording.`,
    );
  });
  voiceFiller.addEventListener("change", () => {
    if (voiceFiller.checked === voicePrefs.stripFillers) return;
    voicePrefs = { ...voicePrefs, stripFillers: voiceFiller.checked };
    persistVoicePreferences();
    announce(
      voiceFiller.checked
        ? "Filler-word cleanup on for new recordings."
        : "Filler-word cleanup off for new recordings.",
    );
  });
  settingsPanel.append(
    settingsHeading,
    node(
      "p",
      "Choose and check agent connections here. Select the runtime and LLM model for a session in Conversation.",
      "agent-help",
    ),
    runtimes,
    voiceSettings,
  );
  const toolsPanel = panels.get("tools")!,
    toolSearch = node("input");
  toolSearch.type = "search";
  toolSearch.placeholder = "Search tools or servers";
  toolSearch.setAttribute("aria-label", "Search MCP tools");
  const toolsHeading = node("div", "", "agent-page-heading");
  toolsHeading.append(
    node("h3", "MCP tools"),
    button("Refresh", () => loadTools(true)),
    toolSearch,
  );
  const toolsNotice = node("p", "", "agent-help");
  const toolRecovery = node("div", "", "agent-tool-recovery");
  toolRecovery.hidden = true;
  const toolList = node("div", "", "agent-catalog"),
    toolDetail = node("div", "", "agent-tool-detail");
  toolDetail.hidden = true;
  toolsPanel.append(toolsHeading, toolsNotice, toolRecovery, toolList, toolDetail);
  toolSearch.addEventListener("input", renderTools);

  const transport = createAgentTransport(
    (snapshot) => {
      activity = snapshot;
      reconcileAdmissions();
      if (toolPending) {
        const accepted = snapshot.toolInvocations.find(
          (value) => value.requestId === toolPending?.requestId,
        );
        if (accepted) {
          toolPending = undefined;
          persistToolPending();
          selectedInvocation = accepted.id;
        }
      }
      if (bootstrap) {
        renderCounts();
        renderSessions();
        renderConversation();
        renderToolResult();
        history.activityChanged();
        const updated = snapshot.toolInvocations.find((value) => value.id === selectedInvocation);
        if (updated && (!invocationDetail || invocationDetail.version !== updated.version))
          void loadToolInvocation(updated.id);
      }
    },
    (value) => {
      connected = value;
      renderConnection();
    },
    report,
    acceptSessionDetail,
  );
  function acceptSessionDetail(sessionId: string, snapshot: AgentActivity) {
    if (
      disposed ||
      sessionId !== selectedSession ||
      snapshot.workspaceId !== bootstrap?.workspaceId ||
      snapshot.sessions[0]?.id !== sessionId ||
      (detail && snapshot.sequence < detail.sequence)
    )
      return;
    const loaded = currentSession();
    detail = history.acceptDetail(snapshot);
    if (
      loaded &&
      !loaded.summary &&
      snapshot.sessions.some((value) => value.id === loaded.id && value.version < loaded.version)
    )
      acceptModelSession(loaded);
    if (!selectedDraft) {
      const session = snapshot.sessions.find((value) => value.id === sessionId && !value.summary);
      if (session) {
        let draft = drafts.find((value) => value.sessionId === sessionId);
        if (!draft) {
          draft = {
            id: id(),
            sessionId,
            profileId: session.profileId,
            context: structuredClone(session.context),
            text: "",
            skillIds: [],
            updatedAt: Date.now(),
          };
          drafts.unshift(draft);
        }
        selectedDraft = draft.id;
        prompt.value = draft.text;
        persist();
        if (page === "skills") renderSkills();
      }
    }
    renderConversation();
  }
  settingsPanel.append(
    createAgentDefinitionUI({
      profiles: () => bootstrap?.profiles ?? [],
      validate: (input) => transport.request("/definitions/validate", input),
    }).element,
  );
  const cleanup = createAgentAttachmentCleanup({
    request: transport.request,
    storageKey: () => draftKey,
    referencedIds: () =>
      new Set(
        drafts.flatMap((draft) => [
          ...(draft.attachmentIds ?? []),
          ...(draft.pending?.attachments ?? []).map((reference) =>
            typeof reference === "string" ? reference : reference.id,
          ),
        ]),
      ),
    report,
    announce,
  });
  const contextInspector = createAgentContextInspector({
    async preview() {
      const draft = currentDraft();
      if (!draft || draft.pending)
        throw new Error("Choose an editable prompt draft to inspect its next context.");
      const references = structuredClone(agentDraftAttachmentReferences(draft)),
        mode = draft.captureMode ?? "view",
        freshness = draft.context.freshness;
      const captured = await options.getContext(true, undefined, mode);
      if (!captured) throw new Error("Open a saved view before inspecting its context.");
      return transport.request<AgentContextPreview>("/context/preview", {
        context: { ...captured, freshness },
        attachments: references,
      });
    },
    navigate: async (value) => {
      await options.navigateOrigin(value);
      await contextChanged();
    },
    report,
  });
  const attachments = createAgentAttachmentsUI({
    request: transport.request,
    resolve: (reference) => options.getContext(true, reference),
    currentContext: () => context,
    draft: () => {
      const draft = currentDraft();
      return draft
        ? {
            id: draft.id,
            ids: draft.attachmentIds ?? [],
            historical: draft.historicalAttachments,
            locked:
              !!draft.pending ||
              submitting ||
              !!currentSession()?.archived ||
              history.isDeleting(draft.sessionId),
          }
        : undefined;
    },
    ensureDraft: newSession,
    changed(draftId, ids, historical) {
      const draft = drafts.find((value) => value.id === draftId);
      if (!draft || draft.pending) return false;
      draft.attachmentIds = ids;
      draft.historicalAttachments =
        historical ??
        Object.fromEntries(
          Object.entries(draft.historicalAttachments ?? {}).filter(([id]) => ids.includes(id)),
        );
      persist();
      renderComposer();
      return true;
    },
    abandoned: (ids) => {
      void cleanup.rememberIds(ids);
    },
    navigate: async (value) => {
      await options.navigateOrigin(value);
      await contextChanged();
    },
    report,
    announce,
    statusChanged: renderComposer,
  });
  promptOptions.body.append(attachments.element, cleanup.element);
  attachments.bindDropTarget(form);
  const history = createAgentHistoryUI({
    request: transport.request,
    visible: () => page === "sessions",
    session: currentSession,
    snapshot: () => detail,
    changed() {
      renderSessions();
      renderConversation();
    },
    storageKey: () => (bootstrap ? `model-studio.agent-deletion.v1:${bootstrap.workspaceId}` : ""),
    blocked(sessionId) {
      return (
        submitting ||
        toolSubmitting ||
        !!toolPending ||
        models.busy ||
        attachments.busy ||
        drafts.some((draft) => draft.sessionId === sessionId && hasPendingAgentDraft(draft)) ||
        !!activity?.runs.some(
          (value) =>
            value.sessionId === sessionId &&
            (AGENT_ACTIVE_STATES.has(value.state) || value.state === "queued"),
        ) ||
        !!activity?.attention.some(
          (value) => value.sessionId === sessionId && value.status === "pending",
        ) ||
        !!activity?.toolInvocations.some(
          (value) =>
            value.sessionId === sessionId &&
            (value.state === "running" || value.state === "queued"),
        ) ||
        !!activity?.proposals?.some(
          (value) => value.sessionId === sessionId && AGENT_PROPOSAL_ATTENTION.has(value.state),
        )
      );
    },
    merged(snapshot, older) {
      const height = conversationScroll.scrollHeight,
        top = conversationScroll.scrollTop;
      detail = snapshot;
      renderConversation();
      if (older) conversationScroll.scrollTop = top + conversationScroll.scrollHeight - height;
    },
    refresh: async () => {
      await transport.refresh();
      await transport.refreshSession();
    },
    deleted(receipt) {
      drafts = drafts.filter((value) => value.sessionId !== receipt.sessionId);
      if (selectedSession === receipt.sessionId) {
        selectedSession = undefined;
        selectedDraft = undefined;
        detail = undefined;
        history.reset();
        transport.selectSession(undefined);
        prompt.value = "";
      }
      if (activity)
        activity = {
          ...activity,
          sessions: activity.sessions.filter((value) => value.id !== receipt.sessionId),
          runs: activity.runs.filter((value) => value.sessionId !== receipt.sessionId),
          messages: activity.messages.filter((value) => value.sessionId !== receipt.sessionId),
          attention: activity.attention.filter((value) => value.sessionId !== receipt.sessionId),
        };
      persist();
      renderConversation();
      renderSessions();
    },
    report,
    announce,
  });
  sessionsPanel.insertBefore(history.controls, sessionsList);
  sessionsPanel.append(history.more);
  history.sessionControls.classList.add("agent-support-section");
  const sessionDetailsSummary = node("span", "", "agent-section-summary");
  history.sessionControls
    .querySelector("summary")!
    .replaceChildren(node("strong", "Session details"), sessionDetailsSummary);
  history.sessionControls.insertBefore(
    origin,
    history.sessionControls.querySelector(".agent-card-actions"),
  );
  history.sessionControls.append(history.deleteButton);
  const proposals = createAgentProposalsUI({
    request: transport.request,
    records: () =>
      (detail?.proposals ?? activity?.proposals ?? []).filter(
        (value) => value.sessionId === selectedSession,
      ),
    namespace: () => bootstrap?.workspaceId ?? "",
    refresh: async () => {
      await transport.refresh();
      await transport.refreshSession();
    },
    navigate: async (value) => {
      await options.navigateOrigin(value);
      await contextChanged();
    },
    showProposalOverlay: options.showProposalOverlay,
    overlayGeneration: options.proposalOverlayGeneration,
    report,
    announce,
  });
  conversationSupport.append(
    attentionSection.element,
    proposals.element,
    executionSection.element,
    history.sessionControls,
  );

  const models = createAgentModelControls({
    request: transport.request,
    session: currentSession,
    draft: currentDraft,
    runs: currentRuns,
    disabled: () => history.isDeleting(currentSession()?.id),
    backgroundDisabled: () =>
      linkedNavigation.pending ||
      (linkedSelection === selectedSession && !!linkedSelection) ||
      !!currentSession()?.parentSessionId ||
      children.backgroundBlocked,
    submitting: () => submitting,
    ensureSession: ensureModelSession,
    accept: acceptModelSession,
    persist,
    changed() {
      renderConversation();
      renderSessions();
    },
    report,
    announce,
    refresh: async () => {
      await transport.refresh();
      await transport.refreshSession();
    },
  });
  let linkedSelection: string | undefined;
  let parentReturn: { parentId: string; childId: string; restore(): void } | undefined;
  const readLinked = (id: string) =>
    readAgentLinkedDetail(transport.request, bootstrap?.workspaceId ?? "", id);
  const linkedNavigation = createAgentLinkedNavigation(async (id) => {
    const snapshot = await readLinked(id);
    if (snapshot.sequence < (activity?.sequence ?? -1))
      throw new Error("Conversation changed while opening.");
    return snapshot;
  });
  const drawerVisible = () => !disposed && !!dock?.state.open && !dock.state.minimized;
  const childStorageKey = () =>
    bootstrap ? `model-studio.agent-child-starts.v1:${bootstrap.workspaceId}` : "";
  const children = createAgentChildrenUI({
    request: transport.request,
    readDetail: readLinked,
    getContext: (flush) => options.getContext(flush),
    state: () => ({
      session: currentSession(),
      detail,
      context,
      activitySequence: activity?.sequence ?? -1,
      modelLocked: models.locked || history.isDeleting(selectedSession),
      visible: drawerVisible() && page === "conversation",
    }),
    runtimeLabel: (id) => bootstrap?.profiles.find((profile) => profile.id === id)?.label ?? id,
    storageKey: childStorageKey,
    generation: () => linkedNavigation.generation,
    open: openLinked,
    sessions: () => {
      selectPage("sessions");
      tabs.get("sessions")?.focus();
    },
    focusRecoveryFallback: () => tabs.get(page)?.focus(),
    announce,
    labels: label,
  });
  conversationTop.append(children.line);
  conversationSupport.insertBefore(children.related, history.sessionControls);
  pane.insertBefore(children.recovery, conversation);
  runtimeModelRow.append(models.element);
  window.addEventListener(
    "storage",
    (event) => {
      const key = childStorageKey();
      if (key && (event.key === key || event.key === null)) children.restore();
    },
    { signal: lifetime.signal },
  );

  function acceptModelSession(session: AgentSession) {
    const latest = (values: AgentSession[]) =>
      values.map((value) =>
        value.id === session.id && value.version <= session.version ? session : value,
      );
    if (activity)
      activity = {
        ...activity,
        sessions: activity.sessions.some((value) => value.id === session.id)
          ? latest(activity.sessions)
          : [...activity.sessions, session],
      };
    if (detail?.sessions.some((value) => value.id === session.id))
      detail = { ...detail, sessions: latest(detail.sessions) };
  }
  async function ensureModelSession(draft: AgentDraft): Promise<AgentSession> {
    if (draft.sessionId) {
      const loaded = currentSession();
      if (loaded?.id === draft.sessionId && !loaded.summary) return loaded;
      const snapshot = await transport.request<AgentActivity>(
        `/sessions/${encodeURIComponent(draft.sessionId)}`,
      );
      const session = snapshot.sessions.find((value) => value.id === draft.sessionId);
      if (!session)
        throw new Error(
          "The saved session is unavailable. Open its history before choosing a model.",
        );
      acceptModelSession(session);
      return session;
    }
    const retry = !!draft.sessionPreparation;
    if (!draft.sessionPreparation) {
      draft.sessionPreparation = {
        requestId: id(),
        profileId: draft.profileId,
        title:
          draft.text.trim().split("\n")[0]?.slice(0, 100) ||
          `Session in ${agentOriginLabel(draft.context)}`.slice(0, 100),
        context: structuredClone(draft.context),
      };
      if (!persist()) {
        delete draft.sessionPreparation;
        throw new Error("Save the draft before starting model setup.");
      }
    }
    try {
      const session = await transport.request<AgentSession>("/sessions", draft.sessionPreparation);
      draft.sessionId = session.id;
      delete draft.sessionPreparation;
      persist();
      acceptModelSession(session);
      if (selectedDraft === draft.id) {
        selectedSession = session.id;
        detail = undefined;
        history.reset();
        transport.selectSession(session.id);
      }
      return session;
    } catch (error) {
      if (
        !retry &&
        error instanceof AgentHttpError &&
        isAgentAdmissionRejection(error.status, error.code)
      ) {
        delete draft.sessionPreparation;
        persist();
      }
      throw error;
    }
  }

  function report(error: unknown, retry?: () => Promise<void>) {
    if (disposed) return;
    const message = error instanceof Error ? error.message : String(error);
    notice.textContent =
      error instanceof AgentHttpError
        ? `${message} (HTTP ${error.status}${error.code ? ` · ${error.code}` : ""})`
        : message;
    notice.hidden = false;
    if (retry)
      notice.append(
        document.createTextNode(" "),
        button("Retry", async () => {
          clearNotice();
          await retry();
        }),
      );
  }
  function announce(message: string) {
    announcer.textContent = message;
  }
  function clearNotice() {
    notice.hidden = true;
    notice.textContent = "";
  }
  function currentSession(): AgentSession | undefined {
    return (
      detail?.sessions.find((value) => value.id === selectedSession) ??
      activity?.sessions.find((value) => value.id === selectedSession) ??
      (selectedSession ? history.findSession(selectedSession) : undefined)
    );
  }
  function currentDraft(): AgentDraft | undefined {
    return drafts.find((value) => value.id === selectedDraft);
  }
  function currentRuns(): AgentRun[] {
    return (detail?.runs ?? activity?.runs ?? [])
      .filter((run) => run.sessionId === selectedSession)
      .sort((a, b) => a.turn - b.turn);
  }
  function currentRun(): AgentRun | undefined {
    const runs = currentRuns();
    return (
      runs.find((run) => AGENT_ACTIVE_STATES.has(run.state)) ??
      runs.find((run) => run.state === "queued") ??
      runs.at(-1)
    );
  }
  function persist(): boolean {
    if (!draftKey || disposed) return false;
    cleanup.render();
    const selected = currentDraft();
    if (selected) selected.updatedAt = Date.now();
    const bounded = boundAgentDrafts(drafts);
    if (
      (selected && !bounded.some((value) => value.id === selected.id)) ||
      drafts.some(
        (value) => hasPendingAgentDraft(value) && !bounded.some((kept) => kept.id === value.id),
      )
    ) {
      report(
        "Draft storage is full. Resolve pending submissions or remove an older draft; the current text remains in memory.",
      );
      return false;
    }
    try {
      localStorage.setItem(draftKey, JSON.stringify({ version: 1, drafts: bounded }));
      drafts = bounded;
      cleanup.render();
      return true;
    } catch {
      report(
        "This browser could not save drafts. Keep this page open until the request is accepted.",
      );
      return false;
    }
  }
  function saveText() {
    const draft = currentDraft();
    if (draft && !draft.pending) {
      draft.text = prompt.value;
      draft.updatedAt = Date.now();
      clearTimeout(draftTimer);
      draftTimer = setTimeout(persist, 250);
    }
  }
  function flushDraft() {
    clearTimeout(draftTimer);
    saveText();
    clearTimeout(draftTimer);
    persist();
  }

  async function contextChanged() {
    const epoch = ++contextEpoch;
    try {
      const next = await options.getContext(false);
      if (disposed || epoch !== contextEpoch) return;
      context = next;
      renderOrigin();
      renderComposer();
      children.render();
    } catch {
      /* A busy editor can temporarily have no capturable view. */
    }
  }
  async function newSession() {
    if (!bootstrap || disposed) return;
    linkedNavigation.invalidate();
    children.closeDialog();
    const intent = linkedNavigation.generation;
    flushDraft();
    clearNotice();
    try {
      const captured = await options.getContext(false);
      if (disposed || intent !== linkedNavigation.generation) return;
      linkedSelection = undefined;
      if (!captured) throw new Error("Open a view before starting an agent session.");
      const chosen =
        bootstrap.profiles.find((value) => value.id === profile.value && value.available) ??
        bootstrap.profiles.find((value) => value.available);
      if (!chosen) {
        selectPage("settings");
        runtimes.open = true;
        throw new Error(
          "Probe a configured runtime before starting a session. Open Agent settings to check the connection.",
        );
      }
      const draft: AgentDraft = {
        id: id(),
        profileId: chosen.id,
        context: structuredClone(captured),
        text: "",
        skillIds: [],
        updatedAt: Date.now(),
      };
      drafts.unshift(draft);
      selectedDraft = draft.id;
      selectedSession = undefined;
      detail = undefined;
      history.reset();
      transport.selectSession(undefined);
      persist();
      prompt.value = draft.text;
      dock?.open();
      selectPage("conversation", false);
      renderConversation();
      renderSessions();
      prompt.focus();
    } catch (error) {
      if (disposed || intent !== linkedNavigation.generation) return;
      report(error);
      dock?.open();
    }
  }
  function selectSession(sessionId: string, confirmed?: (session: AgentSession) => void) {
    const candidate =
      activity?.sessions.find((value) => value.id === sessionId) ?? history.findSession(sessionId);
    if (confirmed || !candidate || candidate.parentSessionId) {
      return openLinked(sessionId, {
        confirmed,
        trigger:
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : conversationTitle,
      });
    }
    linkedNavigation.invalidate();
    children.closeDialog();
    if (linkedSelection !== sessionId) linkedSelection = undefined;
    commitSession(sessionId);
  }
  function commitSession(sessionId: string, snapshot?: AgentActivity) {
    flushDraft();
    clearNotice();
    voiceCommandSeq++;
    selectedSession = sessionId;
    detail = undefined;
    history.reset();
    const draft = drafts.find((value) => value.sessionId === sessionId);
    selectedDraft = draft?.id;
    prompt.value = draft?.text ?? "";
    persist();
    transport.selectSession(sessionId);
    dock?.open();
    selectPage("conversation", false);
    if (snapshot) acceptSessionDetail(sessionId, snapshot);
    else renderConversation();
  }
  async function openLinked(sessionId: string, link: AgentOpenLink) {
    const source = selectedSession,
      sourcePage = page;
    const current = () => drawerVisible() && selectedSession === source && page === sourcePage;
    if (!current()) return;
    announce("Opening conversation…");
    await linkedNavigation.open(sessionId, {
      current,
      accept(snapshot) {
        const session = snapshot.sessions[0];
        if (!session || (link.parentId && session.parentSessionId !== link.parentId)) {
          report("This conversation could not be verified as a linked subagent.");
          return;
        }
        const returning =
          link.back &&
          parentReturn &&
          parentReturn.childId === source &&
          parentReturn.parentId === sessionId
            ? parentReturn
            : undefined;
        if (source && link.parentId === source) {
          const caret = saveAgentPromptSelection(prompt);
          const { open: optionsOpen } = promptOptions.element;
          const listOpen = children.related.open;
          const { scrollTop } = form;
          parentReturn = {
            parentId: source,
            childId: sessionId,
            restore() {
              promptOptions.element.open = optionsOpen;
              children.related.open = listOpen;
              caret();
              form.scrollTop = scrollTop;
              if (link.trigger.isConnected && !link.trigger.closest("[hidden]"))
                link.trigger.focus();
              else children.focusReturn();
            },
          };
        }
        linkedSelection = sessionId;
        commitSession(sessionId, snapshot);
        if (returning) {
          parentReturn = undefined;
          returning.restore();
        } else if (link.confirmed && selectedSession === session.id && page === "conversation") {
          link.confirmed(session);
        } else conversationTitle.focus();
      },
      async reject(error, stillCurrent) {
        switch (agentLinkedOpenFailure(error, link)) {
          case "retired":
            try {
              if ((await link.retired?.(stillCurrent)) && stillCurrent())
                announce("This subagent’s history was removed.");
            } catch {
              if (stillCurrent())
                report(
                  "This subagent’s history was removed, but this browser could not update the saved start.",
                );
            }
            return;
          case "parent-unavailable":
            link.unavailable?.();
            announce("Parent conversation is unavailable.");
            return;
          case "retry":
            report(
              "Could not open the conversation. Try again.",
              link.confirmed ? undefined : () => openLinked(sessionId, link),
            );
        }
      },
    });
  }
  function selectDraft(draft: AgentDraft) {
    linkedNavigation.invalidate();
    children.closeDialog();
    if (linkedSelection !== draft.sessionId) linkedSelection = undefined;
    flushDraft();
    clearNotice();
    selectedDraft = draft.id;
    selectedSession = draft.sessionId;
    prompt.value = draft.text;
    voiceCommandSeq += 1;
    renderVoiceControls();
    detail = undefined;
    history.reset();
    transport.selectSession(selectedSession);
    dock?.open();
    selectPage("conversation", false);
    renderConversation();
  }
  function selectPage(next: Page, save = true) {
    if (save || next !== page) {
      linkedNavigation.invalidate();
      children.closeDialog();
    }
    if (next !== "sessions") closeSessionMenu?.();
    if (save) flushDraft();
    page = next;
    for (const [key, tab] of tabs) {
      tab.setAttribute("aria-selected", String(key === next));
      tab.tabIndex = key === next ? 0 : -1;
      panels.get(key)!.hidden = key !== next;
    }
    if (next === "conversation") form.scrollTop = 0;
    if (next === "sessions") {
      history.show();
      renderSessions();
    }
    if (next === "skills") {
      const session = currentSession();
      skillTarget.textContent = session ? `Attach to the next prompt in ${session.title}` : "";
      skillTarget.hidden = !session;
      void loadSkills();
    }
    if (next === "tools") void loadTools();
    if (next === "settings") {
      renderProfiles();
      renderVoice();
    }
  }
  function open(next: Page = "conversation") {
    if (!bootstrap) return;
    dock?.open();
    selectPage(next);
    void contextChanged();
    if (next === "conversation" && !selectedSession && !selectedDraft) {
      const recent = activity?.sessions
        .filter((session) => !session.archived)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      if (recent) selectSession(recent.id);
      else void newSession();
    }
  }

  function renderCounts() {
    if (!bootstrap) return;
    const counts = activity?.counts ?? { active: 0, queued: 0, attention: 0, directActive: 0 };
    activeCount.textContent = `Active ${counts.active}/${activity?.limits.maxActiveRuns ?? bootstrap.limits.maxActiveRuns}`;
    const runsBySession = new Map<string, AgentRun[]>();
    for (const run of activity?.runs ?? []) {
      const runs = runsBySession.get(run.sessionId);
      if (runs) runs.push(run);
      else runsBySession.set(run.sessionId, [run]);
    }
    let issues = 0;
    for (const runs of runsBySession.values()) {
      const latest = latestExecutedRun(runs);
      if (latest && failureStates.has(latest.state)) issues++;
    }
    queueCount.textContent = `Queued ${counts.queued}`;
    attentionCount.textContent = `Requests ${counts.attention}`;
    attentionCount.hidden = counts.attention === 0;
    issueCount.textContent = `Issues ${issues}`;
    issueCount.hidden = issues === 0;
    const reviews =
      activity?.counts.proposals ??
      activity?.proposals?.filter((value) => AGENT_PROPOSAL_ATTENTION.has(value.state)).length ??
      0;
    reviewCount.textContent = `Reviews ${reviews}`;
    reviewCount.hidden = !reviews;
    const text = `${counts.active} active agent runs, including waiting and stopping; ${counts.queued} admitted prompts queued; ${counts.attention} unanswered requests; ${issues} sessions with failed, interrupted, or unknown outcomes; ${reviews} prepared changes requiring review or reconciliation; ${counts.directActive} direct tool actions active`;
    entry.setAttribute("aria-label", `Open agent sessions: ${text}`);
    entry.title = text;
    const railParts = [
      counts.attention ? `${counts.attention} requests` : "",
      issues ? `${issues} issues` : "",
      reviews ? `${reviews} reviews` : "",
    ].filter(Boolean);
    railStatus.textContent = railParts.join(" · ");
    railStatus.hidden = railParts.length === 0;
  }
  function renderConnection() {
    const status = connected
      ? "Connected to editor host"
      : "Reconnecting to editor host · execution state may be stale";
    pane.dataset.connected = String(connected);
    connection.textContent = connected ? "" : "Reconnecting";
    connection.title = status;
    connection.setAttribute("aria-label", status);
    connection.dataset.connected = String(connected);
  }
  function renderOrigin() {
    const started = currentSession()?.context,
      pending = currentDraft()?.pending;
    const promptContext = pending?.context ?? context;
    origin.textContent = started ? `Session started in ${agentOriginLabel(started)}` : "";
    origin.hidden = !started;
    sessionDetailsSummary.textContent = started
      ? `${agentOriginLabel(started)}${currentSession()?.archived ? " · Archived" : ""}`
      : "";
    target.textContent = promptContext
      ? `${pending ? "Submitted" : "Next prompt"}: ${agentOriginLabel(promptContext)}`
      : "Open a view to send";
    mismatch.replaceChildren();
    mismatch.hidden = !started || !context || sameAgentOrigin(started, context);
    if (!mismatch.hidden && started && context) {
      mismatch.append(
        node(
          "span",
          `Session started in ${agentOriginLabel(started)} · Next prompt uses ${agentOriginLabel(context)}`,
        ),
        button("Open session start", async () => {
          try {
            await options.navigateOrigin(started);
            await contextChanged();
          } catch (error) {
            report(error);
          }
        }),
        button("New session here", newSession),
      );
    }
  }
  function renderComposer() {
    const draft = currentDraft(),
      session = currentSession(),
      run = currentRun();
    const deleting = history.isDeleting(session?.id);
    form.hidden = !draft;
    const available =
      bootstrap?.profiles.some((value) => value.id === draft?.profileId && value.available) ??
      false;
    const viewportAvailable = canCaptureAgentViewport(options.canCaptureViewport);
    if (document.activeElement !== prompt || draft?.pending) prompt.value = draft?.text ?? "";
    prompt.disabled =
      !draft ||
      submitting ||
      !!draft.pending ||
      !!session?.archived ||
      deleting ||
      voiceState !== "idle";
    const profiles = bootstrap?.profiles ?? [],
      signature = JSON.stringify(profiles.map((value) => [value.id, value.label, value.available]));
    if (signature !== profileSignature) {
      profileSignature = signature;
      profile.replaceChildren(
        ...profiles.map(
          (value) =>
            new Option(`${value.label}${value.available ? "" : " · unavailable"}`, value.id),
        ),
      );
    }
    profile.value =
      draft?.profileId ??
      session?.profileId ??
      bootstrap?.profiles.find((value) => value.available)?.id ??
      bootstrap?.profiles[0]?.id ??
      "";
    profile.disabled =
      !!session || (!!draft && hasPendingAgentDraft(draft)) || submitting || models.busy;
    profile.title = `${profile.selectedOptions[0]?.textContent ?? "Runtime"}${session ? " · Start a new session to change runtime." : ""}`;
    freshness.value = draft?.context.freshness ?? "latest";
    freshness.disabled = !draft || !!draft.pending || submitting || deleting;
    scope.value = draft?.captureMode ?? "view";
    scope.disabled = !draft || !!draft.pending || submitting || deleting;
    viewportScope.disabled = !viewportAvailable;
    send.disabled =
      !draft ||
      !available ||
      !context ||
      !!draft.pending ||
      submitting ||
      voiceCommandPending ||
      attachments.busy ||
      !!session?.archived ||
      models.locked ||
      deleting ||
      (draft.captureMode === "viewport" && !viewportAvailable);
    send.title =
      draft?.captureMode === "viewport" && !viewportAvailable
        ? "Open a graph canvas for visible-region capture, or choose Saved view and selection."
        : "Send · Ctrl/Command+Enter";
    send.textContent = submitting
      ? "Saving request…"
      : run && !AGENT_TERMINAL_STATES.has(run.state)
        ? "Queue follow-up"
        : "Send";
    selectionButton.disabled =
      !draft ||
      !!draft.pending ||
      submitting ||
      attachments.busy ||
      !!session?.archived ||
      deleting;
    selectionButton.title =
      (context?.nodeIds?.length ?? 0) + (context?.edgeIds?.length ?? 0)
        ? "Attach a saved excerpt of the current selection"
        : "Attach a saved excerpt of the current view";
    skillButton.disabled =
      !draft || !!draft.pending || submitting || !!session?.archived || deleting;
    templateButton.disabled = skillButton.disabled;
    inspectButton.disabled = skillButton.disabled || attachments.busy;
    viewportButton.disabled = selectionButton.disabled || !viewportAvailable;
    viewportButton.hidden = !options.canCaptureViewport;
    chips.replaceChildren();
    if (draft) {
      const current = draft.pending?.context ?? context;
      const nodes = current?.nodeIds?.length ?? 0,
        edges = current?.edgeIds?.length ?? 0;
      chips.append(
        node(
          "span",
          nodes || edges
            ? `${nodes} selected nodes · ${edges} selected edges`
            : "Current view · no objects selected",
          "agent-chip",
        ),
      );
      if (draft.captureMode === "viewport")
        chips.append(
          node(
            "span",
            viewportAvailable
              ? "Visible region · camera and filter captured at Send"
              : "Visible region needs a graph canvas",
            "agent-chip",
          ),
        );
      for (const skillId of draft.skillIds) {
        const chip = button(
          `${skills.find((skill) => skill.id === skillId)?.name ?? skillId} ×`,
          () => {
            if (draft.pending || submitting || session?.archived) return;
            draft.skillIds = draft.skillIds.filter((value) => value !== skillId);
            persist();
            renderComposer();
          },
          "agent-chip",
        );
        chip.disabled = skillButton.disabled;
        chips.append(chip);
      }
      for (const setId of draft.skillSetIds ?? []) {
        const chip = button(
          `Approved set: ${setId} ×`,
          () => {
            if (draft.pending || submitting || session?.archived) return;
            draft.skillSetIds = draft.skillSetIds?.filter((value) => value !== setId);
            persist();
            renderComposer();
          },
          "agent-chip",
        );
        chip.disabled = skillButton.disabled;
        chips.append(chip);
      }
      const skillCount = draft.skillIds.length + (draft.skillSetIds?.length ?? 0),
        diagramCount = draft.attachmentIds?.length ?? 0;
      promptOptions.latest.textContent = [
        current ? agentOriginLabel(current) : "No view",
        draft.captureMode === "viewport"
          ? viewportAvailable
            ? "Visible region"
            : "Visible region unavailable"
          : `${nodes + edges} selected`,
        ...(skillCount ? [`${skillCount} ${skillCount === 1 ? "skill" : "skills"}`] : []),
        ...(diagramCount ? [`${diagramCount} ${diagramCount === 1 ? "diagram" : "diagrams"}`] : []),
        ...(draft.context.freshness === "exact" ? ["Exact revision"] : []),
      ].join(" · ");
      promptOptions.latest.title = promptOptions.latest.textContent;
    }
    pendingControls.replaceChildren();
    if (draft?.pending)
      pendingControls.append(
        node(
          "p",
          "Request acceptance is not confirmed. The original request ID and context are retained.",
        ),
        button("Check submission", () => submit(true)),
      );
    if (deleting)
      pendingControls.append(
        node(
          "p",
          "Deletion is not confirmed. Use Check deletion above before editing this session.",
        ),
      );
    attachments.render();
    cleanup.render();
    models.render();
    if (voiceControlsReady) renderVoiceControls();
  }
  function renderConversation() {
    if (!bootstrap) return;
    const session = currentSession(),
      draft = currentDraft(),
      run = currentRun();
    conversationTitle.textContent = session?.title ?? (draft ? "New session" : "Start a session");
    conversationTitle.title = conversationTitle.textContent;
    sessionStatus.textContent = run
      ? `${label[run.state]} · Turn ${run.turn}`
      : session?.parentSessionId
        ? "Status unavailable"
        : draft
          ? "Draft · not submitted"
          : "";
    sessionStatus.classList.toggle("agent-working", agentRunWorking(run?.state));
    sessionStatus.dataset.state = run?.state ?? "draft";
    sessionStatus.disabled = !run;
    sessionStatus.title =
      run?.state === "waiting_input" || run?.state === "waiting_permission"
        ? "Show requests that need your response"
        : "Show execution details";
    renderOrigin();
    renderComposer();
    renderTranscript();
    renderAttention();
    proposals.render();
    renderRuns();
    history.renderActions();
    const deletionActions = history.deletionPending ? conversationActions : history.sessionControls;
    if (history.deleteButton.parentElement !== deletionActions)
      deletionActions.append(history.deleteButton);
    children.render();
  }

  function renderTranscript() {
    const key = selectedSession ?? selectedDraft ?? "";
    if (key !== lastMessageSession) {
      form.scrollTop = 0;
      conversationScroll.scrollTop = 0;
      transcript.replaceChildren();
      messageNodes.clear();
      lastMessageSession = key;
      newUpdates.hidden = true;
    }
    const messages = agentConversationMessages(
      detail?.messages ?? activity?.messages ?? [],
      selectedSession,
      showThinking.checked,
    );
    const runsById = new Map(currentRuns().map((run) => [run.id, run]));
    const atBottom =
      conversationScroll.scrollHeight -
        conversationScroll.scrollTop -
        conversationScroll.clientHeight <
      60;
    const oldTop = conversationScroll.scrollTop;
    let changed = false;
    for (const message of messages) {
      let item = messageNodes.get(message.id);
      const run = runsById.get(message.runId);
      // Track the rendered metadata without serializing a captured graph or long
      // tool payload into every message's signature on each streamed update.
      const signature = JSON.stringify([
        message.updatedAt,
        message.text.length,
        message.kind,
        message.complete,
        message.truncated,
        message.toolStatus,
        message.role === "assistant" || message.role === "tool" ? run?.state : undefined,
        run?.summary,
        run?.context,
        run?.attachments?.map((value) => [value.id, value.digest, value.label, value.use]),
        run?.editorSnapshot ? agentSnapshotCaption(run.editorSnapshot) : undefined,
      ]);
      if (item?.signature === signature) continue;
      if (!item) {
        const article = node("article", "", `agent-message agent-message-${message.role}`);
        item = { element: article, signature: "" };
        messageNodes.set(message.id, item);
        transcript.append(article);
      }
      const previousThinking =
        item.element.querySelector<HTMLDetailsElement>(".agent-thinking-details");
      const previousEvent = item.element.querySelector<HTMLDetailsElement>(".agent-event-details");
      const previousContext = item.element.querySelector<HTMLDetailsElement>(
        ".agent-submitted-context",
      );
      const eventMessage = message.role === "tool" || message.role === "system";
      const eventPreview = message.text.replace(/\s+/g, " ").trim().slice(0, 140) || "No text";
      item.signature = signature;
      let body: HTMLElement;
      if (message.kind === "thinking" && previousThinking) {
        // Keep the native disclosure and its focus stable while hidden or expanded text streams.
        const summary = previousThinking.querySelector("summary")!,
          text = `Thinking · ${agentThinkingStatus(message, run)}`;
        if (summary.textContent !== text) summary.textContent = text;
        body = previousThinking.querySelector<HTMLElement>(".agent-thinking-content")!;
        body.replaceChildren();
      } else if (eventMessage && previousEvent) {
        const preview = previousEvent.querySelector<HTMLElement>(".agent-event-preview")!;
        preview.textContent = eventPreview;
        preview.title = eventPreview;
        body = previousEvent.querySelector<HTMLElement>(".agent-event-content")!;
        body.replaceChildren();
      } else {
        item.element.replaceChildren();
        item.element.classList.toggle("agent-message-thinking", message.kind === "thinking");
        item.element.classList.toggle("agent-message-event", eventMessage);
        const presentation = createAgentMessagePresentation(
          message,
          run,
          bootstrap?.profiles.find((value) => value.id === currentSession()?.profileId)?.label,
        );
        item.element.setAttribute("aria-label", presentation.label);
        item.element.append(presentation.avatar, presentation.bubble);
        body = presentation.bubble;
        if (message.kind === "thinking") {
          const disclosure = node("details", "", "agent-thinking-details");
          const summary = node("summary", `Thinking · ${agentThinkingStatus(message, run)}`);
          summary.setAttribute("aria-live", "polite");
          summary.setAttribute("aria-atomic", "true");
          const content = node("div", "", "agent-thinking-content");
          disclosure.append(summary, content);
          body.append(disclosure);
          body = content;
        } else if (eventMessage) {
          const event = node("details", "", "agent-event-details"),
            summary = node("summary");
          const preview = node("span", eventPreview, "agent-event-preview");
          preview.title = eventPreview;
          summary.append(presentation.bubble.querySelector(".agent-message-meta")!, preview);
          const content = node("div", "", "agent-event-content");
          event.append(summary, content);
          body.append(event);
          body = content;
        }
      }
      if (message.role === "tool") {
        const meta = item.element.querySelector<HTMLElement>(".agent-message-meta")!;
        const state =
          meta.querySelector<HTMLElement>(".agent-tool-progress") ??
          node("span", "", "agent-tool-progress");
        const progress = agentToolProgress(message, run);
        state.textContent = progress.label;
        state.classList.toggle("agent-working", progress.working);
        if (!state.parentNode) meta.append(state);
      }
      body.append(
        markdownElement(
          message.text,
          message.kind === "thinking" ? "Agent thinking" : `${message.role} message`,
        ),
      );
      if (message.role === "user" && run) {
        const submitted = previousContext ?? node("details", "", "agent-submitted-context");
        const summary = submitted.querySelector("summary") ?? node("summary");
        summary.textContent = `Context · ${agentOriginLabel(run.context)} · ${run.summary ? "Saved selection" : `${(run.context.nodeIds?.length ?? 0) + (run.context.edgeIds?.length ?? 0)} selected`}`;
        const contents = node("div");
        submitted.replaceChildren(summary, contents);
        body.append(submitted);
        if (run.summary) {
          const load = button("Load submitted context", async () => {
            load.disabled = true;
            await history.loadRun(run.id);
            load.disabled = false;
          });
          contents.append(load);
        } else
          contents.append(
            agentSourceLink(
              "Open submitted view",
              run.context,
              async (value) => {
                await options.navigateOrigin(value);
                await contextChanged();
              },
              report,
            ),
          );
        if (run.editorSnapshot) {
          const caption = agentSnapshotCaption(run.editorSnapshot);
          if (caption) contents.append(node("small", caption, "agent-message-context"));
        }
        for (const attachment of run.attachments ?? [])
          contents.append(
            button(
              `${attachment.use?.policy === "historical" ? "Historical diagram" : "Diagram"}: ${attachment.label}`,
              () => attachments.inspect(attachment),
            ),
          );
      }
      if (message.data !== undefined) {
        const details = node("details", "", "agent-message-details");
        details.append(
          node("summary", "Operation details"),
          node("pre", asText(message.data).slice(0, 64_000)),
        );
        body.append(details);
      }
      const meta = item.element.querySelector(".agent-message-meta")!;
      let previewBadge = meta.querySelector<HTMLElement>(".agent-message-truncated");
      if (message.truncated && !previewBadge) {
        previewBadge = node("span", "Excerpt", "agent-message-truncated");
        previewBadge.title =
          "Some content is omitted. The complete output is in the runtime transcript.";
        previewBadge.setAttribute("aria-label", "Excerpt; some content is omitted.");
        meta.append(previewBadge);
      } else if (!message.truncated) previewBadge?.remove();
      changed = true;
    }
    const ids = new Set(messages.map((message) => message.id));
    for (const [messageId, item] of messageNodes)
      if (!ids.has(messageId)) {
        item.element.remove();
        messageNodes.delete(messageId);
      }
    let empty = transcript.querySelector<HTMLElement>(".agent-transcript-empty");
    if (!messages.length) {
      if (!empty) {
        empty = node("p", "", "agent-transcript-empty agent-help");
        transcript.append(empty);
      }
      empty.textContent = selectedSession
        ? detail?.sessions.some((value) => value.id === selectedSession)
          ? "No messages yet."
          : "Loading the conversation…"
        : "Start a conversation about this view.";
    }
    if (messages.length) empty?.remove();
    transcript.prepend(history.older);
    let cursor = history.older.nextSibling;
    for (const message of messages) {
      const item = messageNodes.get(message.id);
      if (!item) continue;
      if (item.element !== cursor) transcript.insertBefore(item.element, cursor);
      cursor = item.element.nextSibling;
    }
    if (changed) {
      if (atBottom) {
        conversationScroll.scrollTop = conversationScroll.scrollHeight;
        newUpdates.hidden = true;
      } else {
        conversationScroll.scrollTop = oldTop;
        newUpdates.hidden = false;
      }
    }
  }

  async function answer(request: AgentAttention, optionId?: string, answerValue?: unknown) {
    const key = `${request.id}:${request.version}`;
    let pending = pendingAnswers.get(key);
    if (
      pending &&
      (pending.optionId !== optionId ||
        JSON.stringify(pending.answer) !==
          JSON.stringify(optionId === undefined ? (answerValue ?? "") : undefined))
    ) {
      report(
        "The previous answer has an uncertain acknowledgement. Refresh activity before changing that answer.",
      );
      return;
    }
    if (!pending) {
      pending = {
        requestId: id(),
        version: request.version,
        ...(optionId === undefined ? { answer: answerValue ?? "" } : { optionId }),
      };
      pendingAnswers.set(key, pending);
    }
    try {
      await transport.request(`/attention/${encodeURIComponent(request.id)}/answer`, {
        requestId: pending.requestId,
        expectedVersion: pending.version,
        ...(pending.optionId === undefined
          ? { answer: pending.answer }
          : { optionId: pending.optionId }),
      });
      pendingAnswers.delete(key);
      answers.delete(request.id);
      announce("Your response was recorded.");
      await transport.refresh();
      await transport.refreshSession();
    } catch (error) {
      report(error);
    }
  }
  function renderAttention() {
    const pending = (detail?.attention ?? activity?.attention ?? []).filter(
      (item) => item.sessionId === selectedSession && item.status === "pending",
    );
    const latest = [...pending].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    attentionSection.element.hidden = !pending.length;
    attentionSection.element.dataset.attention = String(!!pending.length);
    attentionSection.latest.textContent = latest
      ? `${pending.length} pending · ${latest.kind === "permission" ? "Permission" : "Question"}: ${latest.title}`
      : "";
    attentionSection.latest.title = attentionSection.latest.textContent;
    const signature = `${selectedSession}:${pending.map((item) => `${item.id}:${item.version}`).join("|")}`;
    if (signature === attentionSignature) return;
    attentionSignature = signature;
    requests.replaceChildren();
    for (const item of pending) {
      const card = node("section", "", "agent-attention-card");
      card.append(
        node("h4", item.kind === "permission" ? "Permission required" : "Needs your answer"),
        node("p", item.title),
      );
      if (item.details !== undefined) {
        const details = node("details");
        details.append(
          node("summary", "Request details"),
          node("pre", asText(item.details).slice(0, 64_000)),
        );
        card.append(details);
      }
      const actions = node("div", "", "agent-card-actions");
      if (item.kind === "permission")
        for (const option of item.options)
          actions.append(button(option.name, () => answer(item, option.optionId)));
      if (item.kind === "question") {
        const requestDetails =
          item.details && typeof item.details === "object"
            ? (item.details as Record<string, unknown>)
            : {};
        const schema = requestDetails.requestedSchema;
        if (
          requestDetails.mode === "form" &&
          schema &&
          typeof schema === "object" &&
          !Array.isArray(schema)
        ) {
          const inputForm = createAgentToolForm({
            serverId: "agent",
            name: item.title,
            inputSchema: schema as Record<string, unknown>,
          });
          card.append(inputForm.element);
          actions.append(
            button(
              "Send answer",
              async () => {
                try {
                  await answer(item, undefined, { action: "accept", content: inputForm.read() });
                } catch (error) {
                  report(error);
                }
              },
              "button primary compact",
            ),
          );
        } else
          card.append(
            node(
              "p",
              "This runtime question does not expose a supported form schema.",
              "agent-help",
            ),
          );
        actions.append(
          button("Decline", () => answer(item, undefined, { action: "decline" })),
          button("Cancel question", () => answer(item, undefined, { action: "cancel" })),
        );
      }
      if (!item.options.length && item.kind === "permission")
        card.append(
          node(
            "p",
            "The runtime did not provide permission choices. Check its diagnostic output or stop this run.",
            "agent-help",
          ),
        );
      card.append(actions);
      requests.append(card);
    }
  }

  async function cancelRun(run: AgentRun) {
    try {
      await transport.request(`/runs/${encodeURIComponent(run.id)}/cancel`, {});
      await transport.refresh();
      await transport.refreshSession();
    } catch (error) {
      report(error);
    }
  }
  const retrying = new Set<string>();
  function retryButton(run: AgentRun) {
    const uncertain = !!run.dispatchIntentAt || run.state === "outcome_unknown";
    const control = button(uncertain ? "Review and retry…" : "Retry", async () => {
      if (retrying.has(run.id)) return;
      if (
        uncertain &&
        !(await confirmAction({
          title: "Retry uncertain turn",
          message: `Turn ${run.turn} may already have performed work. After checking the native conversation, retry the same prompt in this session?`,
          confirmLabel: "Retry turn",
        }))
      )
        return;
      retrying.add(run.id);
      control.disabled = true;
      try {
        const next = await transport.request<AgentRun>(
          `/runs/${encodeURIComponent(run.id)}/retry`,
          { acknowledgeUnknown: uncertain },
        );
        announce(`Turn ${next.turn} accepted.${next.reason ? ` ${next.reason}` : ""}`);
        await transport.refresh();
        await transport.refreshSession();
      } catch (error) {
        report(error);
      } finally {
        retrying.delete(run.id);
        control.disabled = false;
      }
    });
    control.disabled =
      retrying.has(run.id) || !!currentSession()?.archived || history.isDeleting(run.sessionId);
    control.title =
      "Retry the original prompt, diagram and attachments with this session’s current model preference.";
    return control;
  }

  let failureSignature = "";
  function renderFailure(runs: AgentRun[], session?: AgentSession) {
    const failed = latestExecutedRun(runs);
    const signature = JSON.stringify([
      session?.id,
      session?.archived,
      history.isDeleting(session?.id),
      failed?.id,
      failed?.version,
      !!detail,
      failed && runs.some((attempt) => attempt.retryOf === failed.id),
    ]);
    if (signature === failureSignature) return;
    failureSignature = signature;
    runFailure.replaceChildren();
    runFailure.hidden = true;
    if (!failed || !failureStates.has(failed.state)) return;
    runFailure.hidden = false;
    const title = node("strong", `Turn ${failed.turn} · ${label[failed.state]}`);
    runFailure.append(
      title,
      node("p", failed.error || failed.reason || "The host recorded no further error details."),
    );
    const phase =
      failed.dispatchIntentAt || failed.state === "outcome_unknown"
        ? "Prompt dispatch began. Check the native conversation for completed work."
        : "The prompt was not dispatched.";
    runFailure.append(node("small", [phase, failed.errorCode].filter(Boolean).join(" · ")));
    if (detail && !failed.summary && !runs.some((attempt) => attempt.retryOf === failed.id))
      runFailure.append(retryButton(failed));
  }

  function renderRuns() {
    const runs = currentRuns(),
      latest = runs.at(-1),
      session = currentSession();
    renderFailure(runs, session);
    const queued = runs.filter((value) => value.state === "queued").length,
      active = runs.filter((value) => AGENT_ACTIVE_STATES.has(value.state)).length;
    executionSection.element.hidden = !runs.length && !session?.holdQueue;
    const latestExecuted = latestExecutedRun(runs);
    executionSection.element.dataset.attention = String(
      !!session?.holdQueue || (!!latestExecuted && failureStates.has(latestExecuted.state)),
    );
    executionSection.latest.textContent = [
      latest ? `Latest: ${label[latest.state]} · Turn ${latest.turn}` : "No executions",
      ...(active ? [`${active} active`] : []),
      ...(queued ? [`${queued} queued${session?.holdQueue ? " · held" : ""}`] : []),
      ...(latest ? [latest.prompt.replace(/\s+/g, " ").slice(0, 100)] : []),
    ].join(" · ");
    executionSection.latest.title = executionSection.latest.textContent;
    const signature = JSON.stringify([
      selectedSession,
      !!detail,
      session?.version,
      history.isDeleting(session?.id),
      runs.map((value) => [value.id, value.version, value.state]),
    ]);
    const focused = runList.contains(document.activeElement);
    if (focused || runsSignature === signature) return; // Preserve in-progress queue edits and disclosure state across streaming updates.
    runsSignature = signature;
    const expanded = new Set(
      [...runList.querySelectorAll<HTMLDetailsElement>(".agent-run[open]")].map(
        (value) => value.dataset.runId,
      ),
    );
    runList.replaceChildren();
    if (!detail?.sessions.some((value) => value.id === selectedSession && !value.summary)) return;
    if (session?.holdQueue)
      runList.append(
        node("p", "Queued follow-ups are held for this session.", "agent-help"),
        button("Continue queue", async () => {
          const current = currentSession();
          if (current?.id !== session.id || !current.holdQueue) return;
          try {
            await transport.request(
              `/sessions/${encodeURIComponent(current.id)}`,
              { expectedVersion: current.version, holdQueue: false },
              "PATCH",
            );
            await transport.refresh();
            await transport.refreshSession();
          } catch (error) {
            report(error);
          }
        }),
      );
    for (const run of runs.slice(-20).reverse()) {
      const row = node("details", "", "agent-run");
      row.dataset.runId = run.id;
      row.open = expanded.has(run.id);
      const summary = node(
        "summary",
        `${label[run.state]} · Turn ${run.turn} · ${agentOriginLabel(run.context)} · ${run.prompt.slice(0, 100)}`,
      );
      row.append(summary);
      row.append(
        button("Open submitted view", async () => {
          try {
            await options.navigateOrigin(run.context);
            await contextChanged();
          } catch (error) {
            report(error);
          }
        }),
      );
      if (run.error)
        row.append(node("p", [run.error, run.errorCode].filter(Boolean).join(" · "), "agent-help"));
      if (run.reason && run.reason !== run.error) row.append(node("p", run.reason, "agent-help"));
      if (failureStates.has(run.state) && !runs.some((attempt) => attempt.retryOf === run.id))
        row.append(retryButton(run));
      if (run.state === "queued") {
        const edit = node("textarea");
        edit.rows = 3;
        edit.maxLength = AGENT_DRAFT_LIMIT;
        edit.value = run.prompt;
        edit.setAttribute("aria-label", "Edit queued prompt");
        row.append(
          edit,
          button("Save queued prompt", async () => {
            try {
              await transport.request(
                `/runs/${encodeURIComponent(run.id)}`,
                { expectedVersion: run.version, prompt: edit.value },
                "PATCH",
              );
              await transport.refresh();
              await transport.refreshSession();
            } catch (error) {
              report(error);
            }
          }),
          button("Remove queued prompt", () => cancelRun(run)),
        );
      } else if (AGENT_ACTIVE_STATES.has(run.state) && run.state !== "stopping")
        row.append(button("Stop run", () => cancelRun(run)));
      if (run.state === "outcome_unknown" || run.state === "interrupted")
        row.append(
          node(
            "p",
            "Confirm the outcome before submitting work that could repeat side effects.",
            "agent-help",
          ),
        );
      runList.append(row);
    }
  }

  let closeSessionMenu: (() => void) | undefined;
  function sessionMenuRow(session: AgentSession, row: HTMLButtonElement) {
    const wrapper = node("div", "", "agent-session-list-row");
    const more = node("button", "⋯", "agent-session-more");
    more.type = "button";
    more.dataset.sessionMenuId = session.id;
    more.title = `Actions for ${session.title}`;
    more.setAttribute("aria-label", more.title);
    for (const control of [row, more]) {
      control.setAttribute("aria-haspopup", "menu");
      control.setAttribute("aria-controls", "canvas-context-menu");
    }
    wrapper.append(row, more);
    function restoreTarget() {
      return (
        sessionsList.querySelector<HTMLButtonElement>(
          `[data-session-menu-id="${CSS.escape(session.id)}"]`,
        ) ?? sessionsFilter
      );
    }
    function skillBlock(target: AgentSession) {
      const draft = drafts.find((value) => value.sessionId === target.id);
      return target.archived
        ? "Restore this session to attach skills."
        : history.isDeleting(target.id)
          ? "Deletion is pending."
          : submitting || draft?.pending
            ? "Wait for prompt submission to finish."
            : undefined;
    }
    function actions(target: AgentSession): EditorAction[] {
      const deleteReason = history.deletionBlock(target.id);
      return [
        {
          id: "open",
          label: "Open conversation",
          group: "Session",
          run: () => selectSession(target.id),
        },
        agentSessionSkillAction({
          sessionId: target.id,
          reason: skillBlock(target),
          select: (id, confirmed) =>
            selectSession(id, (selected) => {
              const reason = skillBlock(selected);
              if (reason) announce(reason);
              else confirmed();
            }),
          show() {
            selectPage("skills", false);
            skillSearch.focus();
          },
        }),
        {
          id: "export",
          label: "Export session JSON",
          group: "History",
          run: () => history.exportSession(target),
        },
        {
          id: "delete",
          label: history.isDeleting(target.id) ? "Check deletion…" : "Delete session…",
          group: "History",
          danger: true,
          description: deleteReason,
          disabled: !!deleteReason,
          run: () =>
            history.deleteFromList(target, () => restoreTarget().focus({ preventScroll: true })),
        },
      ];
    }
    function show(event: Event, x: number, y: number) {
      event.preventDefault();
      event.stopPropagation();
      closeSessionMenu?.();
      closeSessionMenu = options.openContextMenu(actions(session), {
        x,
        y,
        returnFocus: more,
        resolveReturnFocus: restoreTarget,
        title: session.title,
        invoke(id) {
          closeSessionMenu = undefined;
          if (
            page !== "sessions" ||
            !sessionsList.querySelector(`[data-session-id="${CSS.escape(session.id)}"]`)
          )
            return;
          // Search is debounced. Resolve the visible row by identity even while a new result page is pending.
          const latest =
            activity?.sessions.find((value) => value.id === session.id) ??
            history.findSession(session.id);
          const target = latest && latest.version >= session.version ? latest : session;
          const action = actions(target).find((value) => value.id === id);
          if (action?.disabled) announce(action.description ?? "This action is unavailable.");
          else if (action) void Promise.resolve(action.run()).catch(report);
        },
      });
    }
    const atButton = (event: Event) => {
      const bounds = more.getBoundingClientRect();
      show(event, bounds.left, bounds.bottom);
    };
    more.addEventListener("click", atButton);
    wrapper.addEventListener("contextmenu", (event) => show(event, event.clientX, event.clientY));
    wrapper.addEventListener("keydown", (event) => {
      if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) atButton(event);
    });
    return wrapper;
  }

  function renderSessions() {
    if (!bootstrap || page !== "sessions") return;
    const stored = history.rows(activity);
    const signature = JSON.stringify([
      selectedSession,
      selectedDraft,
      filter,
      activity?.sequence,
      activity?.truncated,
      submitting,
      attachments.busy,
      bootstrap.profiles.map((value) => [value.id, value.label]),
      stored.sessions.map((value) => [
        value.id,
        value.version,
        value.title,
        value.archived,
        value.updatedAt,
        value.profileId,
        history.isDeleting(value.id),
      ]),
      stored.runs.map((value) => [
        value.id,
        value.sessionId,
        value.version,
        value.state,
        value.turn,
        agentOriginLabel(value.context),
      ]),
      (activity?.attention ?? [])
        .filter((value) => value.status === "pending")
        .map((value) => [value.id, value.sessionId, value.version]),
      (activity?.proposals ?? [])
        .filter((value) => AGENT_PROPOSAL_ATTENTION.has(value.state))
        .map((value) => [
          value.id,
          value.sessionId,
          value.state,
          value.modelId,
          value.prepared.summary.operationCount,
        ]),
      (activity?.toolInvocations ?? []).map((value) => [
        value.id,
        value.state,
        value.input.toolName,
      ]),
      drafts.map((value) => [
        value.id,
        value.sessionId,
        value.text,
        agentOriginLabel(value.context),
        hasPendingAgentDraft(value),
        history.matchesDraft(`${value.text} ${agentOriginLabel(value.context)}`),
      ]),
    ]);
    if (signature === sessionsSignature) return;
    sessionsSignature = signature;
    const focused = sessionsList.querySelector<HTMLElement>(":focus")?.dataset;
    const scrollTop = sessionsList.scrollTop;
    sessionsList.replaceChildren();
    const groups = new Map<string, HTMLElement>();
    const group = (name: string) => {
      let section = groups.get(name);
      if (!section) {
        section = node("section", "", "agent-session-group");
        section.append(node("h4", name));
        groups.set(name, section);
      }
      return section;
    };
    for (const session of stored.sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
      const runs = stored.runs.filter((run) => run.sessionId === session.id);
      const active = runs.find((run) => AGENT_ACTIVE_STATES.has(run.state)),
        queued = runs.filter((run) => run.state === "queued");
      const pending =
        activity?.attention.some(
          (item) => item.sessionId === session.id && item.status === "pending",
        ) ?? false;
      const latest = [...runs].sort((a, b) => b.turn - a.turn)[0];
      const latestExecuted = latestExecutedRun(runs);
      const needs =
        pending ||
        (!!latestExecuted && failureStates.has(latestExecuted.state)) ||
        (activity?.proposals ?? []).some(
          (value) => value.sessionId === session.id && AGENT_PROPOSAL_ATTENTION.has(value.state),
        );
      const name = session.archived
        ? "Archived"
        : needs
          ? "Needs you"
          : active
            ? "Working"
            : queued.length
              ? "Queued"
              : "Done";
      if (
        filter !== "all" &&
        !(
          (filter === "active" && active) ||
          (filter === "queued" && queued.length) ||
          (filter === "attention" && needs) ||
          (filter === "done" && !active && !queued.length && !needs)
        )
      )
        continue;
      const row = button("", () => selectSession(session.id), "agent-session-row");
      row.dataset.sessionId = session.id;
      row.classList.toggle("selected", session.id === selectedSession);
      const state = node(
        "span",
        `${active ? label[active.state] : latest ? label[latest.state] : "No submitted prompts"}${queued.length ? ` · ${queued.length} queued` : ""}`,
        "agent-session-state",
      );
      state.classList.toggle("agent-working", agentRunWorking(active?.state));
      row.append(
        node("strong", session.title),
        state,
        node(
          "small",
          `${latest ? `Last prompt: ${agentOriginLabel(latest.context)}` : `Started in ${agentOriginLabel(session.context)}`} · ${bootstrap.profiles.find((value) => value.id === session.profileId)?.label ?? session.profileId}`,
        ),
        node("small", isoTime(session.updatedAt)),
      );
      group(name).append(sessionMenuRow(session, row));
    }
    if (filter === "all" || filter === "drafts")
      for (const draft of drafts.filter(
        (value) =>
          !value.sessionId &&
          history.matchesDraft(`${value.text} ${agentOriginLabel(value.context)}`) &&
          (value.text.trim() || value.id === selectedDraft || hasPendingAgentDraft(value)),
      )) {
        const row = node("div", "", "agent-draft-row");
        const select = button("", () => selectDraft(draft), "agent-session-row");
        select.dataset.draftId = draft.id;
        select.append(
          node("strong", draft.text.trim().slice(0, 80) || "Unsent draft"),
          node(
            "small",
            `${agentOriginLabel(draft.context)} · ${hasPendingAgentDraft(draft) ? "Setup or acceptance unconfirmed" : "Not submitted"}`,
          ),
        );
        row.append(select);
        if (!hasPendingAgentDraft(draft)) {
          const discard = button(
            "Discard draft",
            () => {
              if (submitting || attachments.busy) return;
              const abandoned = [...(draft.attachmentIds ?? [])];
              drafts = drafts.filter((value) => value.id !== draft.id);
              if (selectedDraft === draft.id) {
                selectedDraft = undefined;
                prompt.value = "";
                renderConversation();
              }
              persist();
              renderSessions();
              void cleanup.rememberIds(abandoned);
            },
            "button secondary compact",
          );
          discard.dataset.draftDiscardId = draft.id;
          discard.disabled = submitting || attachments.busy;
          row.append(discard);
        }
        group("Drafts").append(row);
      }
    for (const name of ["Needs you", "Working", "Queued", "Drafts", "Done", "Archived"])
      if (groups.has(name)) sessionsList.append(groups.get(name)!);
    const reviews = (activity?.proposals ?? []).filter((value) =>
      AGENT_PROPOSAL_ATTENTION.has(value.state),
    );
    if ((filter === "all" || filter === "attention") && reviews.length) {
      const section = node("section", "", "agent-session-group");
      section.append(node("h4", "Prepared changes to review"));
      for (const value of reviews) {
        const review = button(
          `${value.modelId} · ${value.prepared.summary.operationCount} prepared operations · ${value.state}`,
          () => proposals.inspect(value.id),
          "agent-session-row",
        );
        review.dataset.proposalId = value.id;
        section.append(review);
      }
      sessionsList.append(section);
    }
    const calls = activity?.toolInvocations ?? [];
    if (filter === "all" && calls.length) {
      const section = node("section", "", "agent-session-group");
      section.append(node("h4", "Direct tool activity"));
      for (const call of calls.slice(-30).reverse()) {
        const row = button(
          "",
          () => {
            selectedInvocation = call.id;
            invocationDetail = undefined;
            selectPage("tools");
            renderToolResult();
            void loadToolInvocation(call.id);
          },
          "agent-session-row",
        );
        row.dataset.toolInvocationId = call.id;
        const state = node("span", `${call.state} · You`, "agent-session-state");
        state.classList.toggle("agent-working", call.state === "running");
        row.append(node("strong", call.input.toolName), state);
        section.append(row);
      }
      sessionsList.append(section);
    }
    if (!sessionsList.childElementCount)
      sessionsList.append(
        node("p", "No work matches this filter. Start a session from any view.", "agent-help"),
      );
    if (activity?.truncated)
      sessionsList.append(
        node(
          "p",
          "Showing a bounded activity history. Opening a session loads its detailed transcript.",
          "agent-help",
        ),
      );
    sessionsList.scrollTop = scrollTop;
    const focusSelector = focused?.sessionMenuId
      ? `[data-session-menu-id="${CSS.escape(focused.sessionMenuId)}"]`
      : focused?.sessionId
        ? `[data-session-id="${CSS.escape(focused.sessionId)}"]`
        : focused?.draftId
          ? `[data-draft-id="${CSS.escape(focused.draftId)}"]`
          : focused?.draftDiscardId
            ? `[data-draft-discard-id="${CSS.escape(focused.draftDiscardId)}"]`
            : focused?.proposalId
              ? `[data-proposal-id="${CSS.escape(focused.proposalId)}"]`
              : focused?.toolInvocationId
                ? `[data-tool-invocation-id="${CSS.escape(focused.toolInvocationId)}"]`
                : undefined;
    if (focusSelector)
      sessionsList.querySelector<HTMLButtonElement>(focusSelector)?.focus({ preventScroll: true });
  }

  async function attachSelection(reference?: AgentContextReference) {
    if (!bootstrap) return;
    dock?.open();
    selectPage("conversation");
    await attachments.attach(reference);
  }
  function reconcileAdmissions() {
    if (!activity) return;
    let changed = false;
    for (const draft of drafts) {
      if (!draft.pending) continue;
      const run = activity.runs.find((value) => value.requestId === draft.pending?.requestId);
      if (!run) continue;
      draft.sessionId = run.sessionId;
      draft.text = "";
      draft.skillIds = [];
      draft.skillSetIds = [];
      draft.attachmentIds = [];
      draft.historicalAttachments = {};
      delete draft.pending;
      changed = true;
      if (selectedDraft === draft.id && selectedSession !== run.sessionId) {
        selectedSession = run.sessionId;
        detail = undefined;
        transport.selectSession(run.sessionId);
      }
    }
    if (changed) persist();
  }
  async function submit(reconcile = false) {
    const draft = currentDraft();
    if (
      !draft ||
      submitting ||
      attachments.busy ||
      models.locked ||
      !bootstrap ||
      currentSession()?.archived ||
      history.isDeleting(draft.sessionId)
    )
      return;
    flushDraft();
    clearNotice();
    if (!draft.pending && !draft.text.trim()) {
      prompt.focus();
      return;
    }
    const unconfirmedEarlierAttempt = !!draft.pending;
    const submitted = {
      profileId: draft.profileId,
      sessionId: draft.sessionId,
      prompt: draft.text.trim(),
      skills: [...draft.skillIds],
      skillSets: [...(draft.skillSetIds ?? [])],
      attachments: structuredClone(agentDraftAttachmentReferences(draft)),
      freshness: draft.context.freshness,
      captureMode: draft.captureMode ?? ("view" as const),
    };
    let awaitingAdmission = false;
    submitting = true;
    renderComposer();
    try {
      if (reconcile) {
        await transport.refresh();
        if (!draft.pending) {
          announce("The host has accepted the request.");
          return;
        }
        const admission = await transport.request<AgentAdmissionStatus>(
          `/admissions/${encodeURIComponent(draft.pending.requestId)}?operation=run`,
        );
        if (admission.retired) {
          draft.text = "";
          draft.skillIds = [];
          draft.skillSetIds = [];
          draft.attachmentIds = [];
          draft.historicalAttachments = {};
          delete draft.pending;
          delete draft.sessionId;
          if (selectedDraft === draft.id) {
            selectedSession = undefined;
            detail = undefined;
            history.reset();
            transport.selectSession(undefined);
          }
          persist();
          announce(
            "This request was accepted previously and its session history was intentionally deleted. It will not run again.",
          );
          return;
        }
      }
      if (!draft.pending) {
        // The editor freezes the live view and selection synchronously before
        // its first save await. A session's starting view is never a new run's target.
        const captured = await options.getContext(true, undefined, submitted.captureMode);
        if (!captured)
          throw new Error(
            "The editor could not capture a saved context. Resolve pending edits before submitting.",
          );
        const originContext = structuredClone(captured);
        originContext.freshness = submitted.freshness;
        originContext.capturedAt = new Date().toISOString();
        draft.context = structuredClone(originContext);
        draft.pending = {
          requestId: id(),
          sessionRequestId: id(),
          profileId: submitted.profileId,
          ...(submitted.sessionId ? { sessionId: submitted.sessionId } : {}),
          prompt: submitted.prompt,
          context: originContext,
          skills: submitted.skills,
          skillSets: submitted.skillSets,
          attachments: submitted.attachments,
        };
        if (!persist()) {
          delete draft.pending;
          throw new Error(
            "The browser could not retain this submission. Free draft storage before sending so an interrupted request can be reconciled.",
          );
        }
      }
      const pending: AgentPendingSubmission = draft.pending;
      if (!pending.sessionId) {
        awaitingAdmission = true;
        const session = await transport.request<AgentSession>("/sessions", {
          requestId: pending.sessionRequestId,
          profileId: pending.profileId,
          title: pending.prompt.split("\n")[0]?.slice(0, 100),
          context: pending.context,
        });
        awaitingAdmission = false;
        pending.sessionId = session.id;
        draft.sessionId = session.id;
        if (selectedDraft === draft.id) selectedSession = session.id;
        persist();
      }
      awaitingAdmission = true;
      const run = await transport.request<AgentRun>(
        `/sessions/${encodeURIComponent(pending.sessionId)}/runs`,
        {
          requestId: pending.requestId,
          prompt: pending.prompt,
          context: pending.context,
          skills: pending.skills ?? [],
          skillSets: pending.skillSets ?? [],
          attachments: pending.attachments ?? [],
        },
      );
      awaitingAdmission = false;
      draft.sessionId = run.sessionId;
      draft.text = "";
      draft.skillIds = [];
      draft.skillSetIds = [];
      draft.attachmentIds = [];
      draft.historicalAttachments = {};
      delete draft.pending;
      if (selectedDraft === draft.id) {
        prompt.value = "";
        selectedSession = run.sessionId;
        detail = undefined;
        transport.selectSession(run.sessionId);
      }
      persist();
      await transport.refresh();
      announce(`Prompt accepted for ${agentOriginLabel(run.context)}. ${label[run.state]}.`);
    } catch (error) {
      if (
        error instanceof AgentHttpError &&
        /ATTACHMENT.*(?:STALE|CHANGED|OUTDATED)/.test(error.code ?? "")
      )
        attachments.markStale();
      // A definite rejection of a new POST returns an editable draft. A failed
      // reconciliation read or retry cannot disprove an earlier in-flight admission.
      if (
        !unconfirmedEarlierAttempt &&
        awaitingAdmission &&
        error instanceof AgentHttpError &&
        isAgentAdmissionRejection(error.status, error.code)
      ) {
        delete draft.pending;
        persist();
      }
      report(error);
    } finally {
      submitting = false;
      renderConversation();
      renderSessions();
    }
  }

  async function openTemplates() {
    const draft = currentDraft();
    if (!draft || draft.pending || submitting) return;
    const profileId = draft.profileId;
    flushDraft();
    templateDialog?.close();
    const previous = document.activeElement;
    const dialog = node("dialog", "", "agent-template-dialog");
    templateDialog = dialog;
    dialog.setAttribute("aria-label", "Prompt templates");
    const choice = node("select");
    choice.setAttribute("aria-label", "Prompt template");
    choice.append(...AGENT_PROMPT_TEMPLATES.map((value) => new Option(value.label, value.id)));
    const description = node("p", "", "agent-help"),
      preview = node("pre");
    const setChoice = node("select");
    setChoice.setAttribute("aria-label", "Approved project skill set");
    setChoice.append(new Option("No additional skill set", ""));
    setChoice.disabled = true;
    const setDetails = node("p", "Loading approved project skill sets…", "agent-help");
    const feedback = node("p", "", "agent-help");
    feedback.setAttribute("role", "status");
    let sets: AgentProjectSkillSet[] = [],
      catalog: AgentSkill[] = [],
      inserted = false;
    const renderTemplate = () => {
      const template = AGENT_PROMPT_TEMPLATES.find((value) => value.id === choice.value);
      description.textContent = template?.description ?? "";
      preview.textContent = template?.prompt ?? "";
    };
    choice.addEventListener("change", renderTemplate);
    renderTemplate();
    setChoice.addEventListener("change", () => {
      const set = sets.find((value) => value.id === setChoice.value);
      setDetails.textContent = set
        ? `${set.description ?? set.label} · ${set.skills.length} exact skill references; content digests are checked again at Send.`
        : "No additional approved skill set will be attached.";
    });
    const insert = button("Insert template into draft", () => {
      try {
        const owner = drafts.find((value) => value.id === draft.id);
        if (
          !owner ||
          owner.pending ||
          submitting ||
          owner.profileId !== profileId ||
          currentDraft()?.id !== owner.id
        )
          throw new Error(
            "The active draft changed. Close this dialog and choose a template for the current draft.",
          );
        const approved = sets.find((value) => value.id === setChoice.value);
        const existingSetSkills = sets
          .filter((value) => owner.skillSetIds?.includes(value.id))
          .flatMap((value) => value.skills.map((reference) => reference.id));
        const composed = composeAgentPromptTemplate({
          templateId: choice.value,
          draftText: owner.text,
          existingSkillIds: [...new Set([...owner.skillIds, ...existingSetSkills])],
          existingSkillSetIds: owner.skillSetIds,
          ...(approved ? { skillSet: approved } : {}),
          catalog,
        });
        owner.text = composed.text;
        owner.skillSetIds = composed.skillSetIds;
        // Set membership stays separate from manually attached skills so removing
        // a set actually detaches its instructions. The host resolves the union.
        prompt.value = owner.text;
        persist();
        renderComposer();
        inserted = true;
        dialog.close();
        announce("Template inserted into your draft. Review it before sending.");
      } catch (error) {
        feedback.textContent = error instanceof Error ? error.message : String(error);
      }
    });
    dialog.append(
      node("h3", "Prompt templates"),
      node(
        "p",
        "Choose instructions to append to the current draft. Inserting a template does not send a prompt.",
        "agent-help",
      ),
      choice,
      description,
      preview,
      node("label", "Approved project skill set"),
      setChoice,
      setDetails,
      feedback,
      insert,
      button("Close templates", () => dialog.close()),
    );
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (templateDialog === dialog) templateDialog = undefined;
        if (inserted && currentDraft()?.id === draft.id && prompt.isConnected && !prompt.disabled)
          prompt.focus();
        else if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
    const results = await Promise.allSettled([
      transport.request<{ skillSets: AgentProjectSkillSet[] }>("/skill-sets"),
      transport.request<{ skills: AgentSkill[] }>(
        `/skills?profileId=${encodeURIComponent(profileId)}`,
      ),
    ]);
    if (disposed || templateDialog !== dialog) return;
    if (results[0].status === "fulfilled") sets = results[0].value.skillSets;
    if (results[1].status === "fulfilled") catalog = results[1].value.skills;
    if (results.some((result) => result.status === "rejected"))
      setDetails.textContent =
        "Approved skill sets could not be fully verified. Built-in templates remain available without adding a skill set.";
    else {
      setChoice.append(
        ...sets.map(
          (value) => new Option(`${value.label} · ${value.skills.length} skills`, value.id),
        ),
      );
      setChoice.disabled = !sets.length;
      setDetails.textContent = sets.length
        ? "Optional: attach an exact set of project-approved skill instructions."
        : "No approved skill sets are configured. Individual skills remain available in the Skills tab.";
    }
  }

  async function loadSkills(force = false) {
    const profileId = profile.value || bootstrap?.profiles[0]?.id || "";
    if (!bootstrap) return;
    if (skillsBusy) {
      if (skillsProfileId !== profileId)
        skillList.replaceChildren(node("p", "Discovering skills for this runtime…", "agent-help"));
      return;
    }
    if (skills.length && !force && skillsProfileId === profileId) {
      renderSkills();
      return;
    }
    skillsBusy = true;
    skillList.replaceChildren(node("p", "Discovering project skills…", "agent-help"));
    try {
      const response = await transport.request<{ skills: AgentSkill[] }>(
        `/skills?profileId=${encodeURIComponent(profileId)}`,
      );
      if (profile.value === profileId) {
        skills = response.skills;
        skillsProfileId = profileId;
        renderSkills();
      }
    } catch (error) {
      report(error);
      skillList.replaceChildren(
        node("p", "Skill discovery failed. Use Refresh to retry.", "agent-help"),
      );
    } finally {
      skillsBusy = false;
      if (page === "skills" && profile.value !== profileId) void loadSkills();
    }
  }
  function renderProfiles() {
    runtimeList.replaceChildren();
    for (const item of bootstrap?.profiles ?? []) {
      const card = node("article", "", "agent-runtime-card");
      card.append(
        node("h4", `${item.label} · ${item.available ? "Available" : "Unavailable or not probed"}`),
      );
      if (item.error) card.append(node("p", item.error, "agent-help"));
      if (item.version) card.append(node("p", `Version: ${item.version}`, "agent-help"));
      if (item.capabilities || item.fingerprint) {
        const details = node("details");
        details.append(
          node("summary", "Capabilities and binding diagnostics"),
          node(
            "pre",
            asText({
              ...(item.capabilities ? { capabilities: item.capabilities } : {}),
              ...(item.fingerprint ? { fingerprint: item.fingerprint } : {}),
            }).slice(0, 64_000),
          ),
        );
        card.append(details);
      }
      const probe = button(
        probingProfiles.has(item.id) ? "Probing…" : "Probe runtime",
        async () => {
          if (!bootstrap || probingProfiles.has(item.id)) return;
          probingProfiles.add(item.id);
          renderProfiles();
          try {
            const result = await transport.request<AgentProfileSummary>(
              `/profiles/${encodeURIComponent(item.id)}/probe`,
              {},
            );
            bootstrap.profiles = bootstrap.profiles.map((profile) =>
              profile.id === result.id ? result : profile,
            );
            renderComposer();
            announce(
              `${result.label}: ${result.available ? "runtime available" : (result.error ?? "runtime unavailable")}.`,
            );
          } catch (error) {
            report(error);
          } finally {
            probingProfiles.delete(item.id);
            renderProfiles();
            renderVoice();
          }
        },
      );
      probe.disabled = probingProfiles.has(item.id);
      card.append(probe);
      if (item.available)
        card.append(
          button("New session with this runtime", async () => {
            profile.value = item.id;
            await newSession();
          }),
        );
      runtimeList.append(card);
    }
    if (!runtimeList.childElementCount)
      runtimeList.append(
        node(
          "p",
          "No runtime profiles are configured. Add a trusted profile on the editor host.",
          "agent-help",
        ),
      );
  }
  function persistVoicePreferences(): void {
    if (!bootstrap) return;
    try {
      localStorage.setItem(
        `model-studio.agent-voice.v1:${bootstrap.workspaceId}`,
        JSON.stringify(voicePrefs),
      );
    } catch {
      report("Voice preferences could not be saved in this browser.");
    }
  }

  function commitVoiceLanguage(): void {
    const raw = voiceLanguage.value;
    if (!isValidAgentVoiceLanguage(raw)) {
      voiceLanguageError.textContent = `Invalid language "${raw.trim()}". Use a code like "en" or "en-US", or leave it empty for Auto (browser). The previous setting was kept.`;
      voiceLanguageError.hidden = false;
      voiceLanguage.value = voicePrefs.language;
      announce("Voice language was not saved: invalid language tag.");
      return;
    }
    voiceLanguageError.hidden = true;
    voiceLanguageError.textContent = "";
    const language = raw.trim().toLowerCase();
    voiceLanguage.value = language;
    if (language === voicePrefs.language) return;
    voicePrefs = { ...voicePrefs, language };
    persistVoicePreferences();
    voiceRecorder.setLanguage(language || undefined);
    announce(
      language
        ? `Voice dictation language set to ${language}.`
        : "Voice dictation language set to Auto (browser).",
    );
  }

  function renderVoice() {
    const voice = bootstrap?.voiceToText;
    const providers = voice?.providers ?? [];
    const timeoutSeconds = voice?.timeoutMs ? Math.round(voice.timeoutMs / 1000) : undefined;
    voiceProviderList.replaceChildren(node("h3", "Transcription providers"));
    if (!voiceSupported) {
      const banner = node("article", "", "agent-runtime-card agent-voice-unavailable");
      banner.append(
        node("h4", "Voice recording unavailable in this browser"),
        node(
          "p",
          "This browser cannot capture microphone audio, so dictation is unavailable here. Open the editor in a browser with microphone access, or type instead. Host providers are listed below for reference.",
          "agent-help",
        ),
      );
      voiceProviderList.append(banner);
    }
    voiceProviderList.append(
      node(
        "p",
        `${voice?.actionsAvailable ? "Voice commands are available." : "Voice commands are unavailable."}${timeoutSeconds !== undefined ? ` Transcription can take up to ~${timeoutSeconds}s in total.` : ""}`,
        "agent-help",
      ),
    );
    let anyReady = false;
    providers.forEach((provider, index) => {
      const keyMissing = provider.keyConfigured === false;
      anyReady = anyReady || (provider.available && !keyMissing);
      const state = !provider.available
        ? "Unavailable or disabled on this host"
        : keyMissing
          ? "Key missing on host — skipped during dictation"
          : "Ready";
      const card = node("article", "", "agent-runtime-card agent-voice-provider");
      card.append(node("h4", `${index + 1}. ${provider.label} · ${state}`));
      card.append(
        node(
          "p",
          provider.kind === "command"
            ? "Runs on this computer — audio is not sent to an online service."
            : `Online service — audio may be sent to ${provider.label} if an earlier provider is unavailable.`,
          "agent-help",
        ),
      );
      if (keyMissing)
        card.append(
          node(
            "p",
            "This provider is skipped during dictation until its key is set in the editor host environment.",
            "agent-help",
          ),
        );
      const badges = node("div", "", "agent-voice-badges");
      const badge = (text: string) => badges.append(node("span", text, "agent-voice-badge"));
      if (provider.capabilities === undefined || provider.capabilities.includes("transcribe"))
        badge("Transcribes");
      if (provider.actions === true) badge("Understands commands");
      if (provider.kind !== "command") {
        if (provider.keyConfigured === true) badge("Key configured");
        else if (provider.keyConfigured === false) badge("No key on host");
      }
      if (badges.childElementCount) card.append(badges);
      voiceProviderList.append(card);
    });
    if (!anyReady) {
      const guide = node("article", "", "agent-runtime-card agent-voice-guide");
      guide.append(node("h4", "Set up a transcription provider on the host"));
      guide.append(
        node(
          "p",
          "Add a voiceToText providers list to the editor host configuration (or pass --voice-provider when starting the editor), then restart the editor. Provider configuration cannot be changed from this browser.",
          "agent-help",
        ),
        node(
          "p",
          'On this computer: a "command" provider running the whisper.cpp wrapper (scripts/voice-to-text/whisper-cpp.sh) with the model file passed through its environment, for example env: { "WHISPER_MODEL": "/path/to/ggml-small.bin" }.',
          "agent-help",
        ),
        node(
          "p",
          'Online service: an "http" provider whose apiKeyEnv names a host environment variable holding the service key. The key is read on the host only and never reaches this browser.',
          "agent-help",
        ),
        node(
          "p",
          "Model files and GPU flags belong to the provider command on the host; the editor downloads no models. Restart the editor after changing host voice configuration.",
          "agent-help",
        ),
      );
      voiceProviderList.append(guide);
    }
    if (document.activeElement !== voiceLanguage) voiceLanguage.value = voicePrefs.language;
    voiceChunk.value = voicePrefs.chunkMs === null ? "" : String(voicePrefs.chunkMs);
    voiceFiller.checked = voicePrefs.stripFillers;
    voiceRecognitionList.replaceChildren(node("h3", "Recognition settings"));
    const recognitionRow = (text: string) => {
      const row = node("div", "", "agent-voice-recognition-row");
      row.append(
        node("span", text),
        node("span", "Host setting — restart required", "agent-voice-tag"),
      );
      voiceRecognitionList.append(row);
    };
    recognitionRow(`Voice commands: ${voice?.actionsAvailable ? "available" : "unavailable"}`);
    recognitionRow(
      'Sound markers: non-speech sounds stay in transcripts as {{{...}}} only when the host runs with --voice-modifiers (or "modifiers": true); otherwise only spoken words are transcribed.',
    );
    recognitionRow(
      "Custom vocabulary: provider prompt text in the host voice configuration biases recognition toward your project terms and names.",
    );
    recognitionRow(
      timeoutSeconds !== undefined
        ? `Total transcription timeout: up to ~${timeoutSeconds}s across providers`
        : "Total transcription timeout: not reported by the host",
    );
    recognitionRow("Recording length: recordings stop automatically after 5 minutes");
  }

  function renderSkills() {
    const query = skillSearch.value.trim().toLowerCase();
    skillList.replaceChildren();
    if (skillsProfileId !== profile.value) {
      skillList.append(node("p", "Discovering skills for this runtime…", "agent-help"));
      return;
    }
    const catalogProfile = skillsProfileId;
    for (const skill of skills.filter((value) =>
      `${value.name} ${value.description ?? ""}`.toLowerCase().includes(query),
    )) {
      const card = node("article", "", "agent-catalog-card");
      card.append(
        node("h4", skill.name),
        node("p", skill.description ?? ""),
        node(
          "small",
          `${skill.source ?? "Project skill"}${skill.status ? ` · ${skill.status}` : ""}`,
        ),
      );
      card.append(
        button("Inspect source", async () => {
          try {
            const full = await transport.request<AgentSkill>(
              `/skills/${encodeURIComponent(skill.id)}?profileId=${encodeURIComponent(catalogProfile)}`,
            );
            showDocument(full.name, full.content ?? "No source content was returned.", [
              `Skill ID: ${full.id}`,
              `Source: ${full.source ?? "Not reported"}`,
              `Discovery status: ${full.status ?? "Not reported"}`,
              ...(full.digest ? [`Content digest: ${full.digest}`] : []),
              ...(full.fingerprint ? [`Source fingerprint: ${full.fingerprint}`] : []),
              ...(full.runtimeId ? [`Runtime: ${full.runtimeId}`] : []),
              "Attaching includes these instructions in the next prompt; native skill execution is not verified.",
            ]);
          } catch (error) {
            report(error);
          }
        }),
      );
      const attach = button("Attach to next prompt", async () => {
        if (submitting || currentSession()?.archived || history.isDeleting(selectedSession)) return;
        if (selectedSession && !currentDraft()) {
          report("Wait for the session to load before attaching a skill.");
          return;
        }
        if (!currentDraft()) await newSession();
        const draft = currentDraft();
        if (!draft || draft.pending || submitting) return;
        if (draft.profileId !== catalogProfile) {
          report("Choose this skill from the catalog for the session’s runtime profile.");
          return;
        }
        if (!draft.skillIds.includes(skill.id)) {
          if (draft.skillIds.length >= 8) {
            report("A prompt can attach up to eight skills. Remove one before attaching another.");
            return;
          }
          draft.skillIds.push(skill.id);
        }
        persist();
        selectPage("conversation");
        renderComposer();
        prompt.focus();
      });
      attach.disabled =
        (!!selectedSession && !currentDraft()) ||
        !!currentSession()?.archived ||
        history.isDeleting(selectedSession);
      card.append(attach);
      skillList.append(card);
    }
    if (!skillList.childElementCount)
      skillList.append(
        node(
          "p",
          query
            ? "No skills match your search."
            : "No project skills were discovered for this profile.",
          "agent-help",
        ),
      );
  }
  function showDocument(titleText: string, content: string, metadata: string[] = []) {
    const dialog = node("dialog", "", "agent-document-dialog");
    const previous = document.activeElement;
    dialog.append(
      node("h3", titleText),
      ...metadata.map((value) => node("p", value, "agent-help")),
      markdownElement(content, titleText),
      button("Close", () => dialog.close()),
    );
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
  }
  async function loadTools(force = false) {
    if (!bootstrap || toolsBusy || (tools.length && !force)) {
      renderTools();
      return;
    }
    toolsBusy = true;
    toolsNotice.textContent = "Discovering configured MCP tools…";
    try {
      const catalog = await transport.request<AgentToolCatalog>("/tools");
      tools = catalog.tools;
      toolsNotice.textContent = `${catalog.complete ? "Configured tool catalog." : "Partial catalog; some configured servers are unavailable."}${catalog.errors?.length ? ` ${catalog.errors.join(" ")}` : ""} Direct calls run as you and can have side effects.`;
      renderTools();
    } catch (error) {
      report(error);
      toolsNotice.textContent = "Tool discovery failed. Use Refresh to retry.";
    } finally {
      toolsBusy = false;
    }
  }
  function renderTools() {
    const query = toolSearch.value.trim().toLowerCase();
    toolList.replaceChildren();
    for (const tool of tools.filter((value) =>
      `${value.serverId} ${value.name} ${value.description ?? ""}`.toLowerCase().includes(query),
    )) {
      const card = node("article", "", "agent-catalog-card");
      card.append(
        node("h4", tool.name),
        node("small", `${tool.serverName ?? tool.serverId} · ${tool.status ?? "ready"}`),
        node("p", tool.description ?? ""),
      );
      const direct = button("Run directly…", () => chooseTool(tool));
      direct.disabled = !!tool.status && tool.status !== "ready";
      card.append(
        direct,
        button("Ask agent to use", async () => {
          if (!currentDraft()) await newSession();
          const draft = currentDraft();
          if (!draft || draft.pending) return;
          draft.text =
            `${draft.text}${draft.text ? "\n" : ""}Use ${tool.serverId}/${tool.name} for this task: `.slice(
              0,
              AGENT_DRAFT_LIMIT,
            );
          persist();
          selectPage("conversation");
          renderComposer();
          prompt.focus();
        }),
      );
      toolList.append(card);
    }
    if (!toolList.childElementCount)
      toolList.append(
        node(
          "p",
          query
            ? "No tools match your search."
            : "No MCP tools are available. Check the editor agent configuration.",
          "agent-help",
        ),
      );
  }
  async function chooseTool(tool: AgentTool) {
    if (toolSubmitting || toolPending) {
      report(
        "A direct tool submission is awaiting acknowledgement. Check its receipt before starting another.",
      );
      return;
    }
    try {
      toolContext = await options.getContext(false);
    } catch {
      toolContext = undefined;
    }
    selectedTool = tool;
    selectedInvocation = undefined;
    invocationDetail = undefined;
    toolForm = createAgentToolForm(tool);
    toolList.hidden = true;
    toolDetail.hidden = false;
    toolDetail.replaceChildren();
    toolDetail.append(
      button("← Tool catalog", () => {
        toolDetail.hidden = true;
        toolList.hidden = false;
      }),
      node("h4", `${tool.serverId} / ${tool.name}`),
      node(
        "p",
        toolContext
          ? `Target: ${agentOriginLabel(toolContext)}. This target stays fixed while this form is open.`
          : "No view context attached.",
        "agent-help",
      ),
      toolForm.element,
      button("Run tool", invokeTool, "button primary compact"),
    );
  }
  function persistToolPending(): boolean {
    if (!draftKey) return false;
    try {
      if (toolPending)
        localStorage.setItem(`${draftKey}:tool-submission`, JSON.stringify(toolPending));
      else localStorage.removeItem(`${draftKey}:tool-submission`);
      return true;
    } catch {
      report(
        "This browser could not retain the direct tool request ID. Free local draft storage before invoking a tool.",
      );
      return false;
    } finally {
      renderToolRecovery();
    }
  }
  function renderToolRecovery() {
    toolRecovery.hidden = !toolPending;
    toolRecovery.replaceChildren();
    if (!toolPending) return;
    toolRecovery.append(
      node(
        "p",
        `Acceptance of ${toolPending.serverId}/${toolPending.toolName} is unconfirmed. Check its receipt before another direct call; no automatic retry will run.`,
        "agent-help",
      ),
      button("Check tool submission", async () => {
        const requestId = toolPending?.requestId;
        await transport.refresh();
        const found = activity?.toolInvocations.find((value) => value.requestId === requestId);
        if (found) {
          toolPending = undefined;
          persistToolPending();
          selectedInvocation = found.id;
          renderToolResult(found);
          void loadToolInvocation(found.id);
        } else
          report(
            "No receipt is present in the loaded activity. Inspect the host/runtime before repeating a possible side effect.",
          );
      }),
      button("I verified the outcome", () => {
        toolPending = undefined;
        persistToolPending();
        clearNotice();
        announce(
          "The unconfirmed tool receipt was acknowledged. Any new tool action needs a separate explicit submission.",
        );
      }),
    );
  }
  async function invokeTool() {
    if (!selectedTool || !toolForm || toolPending || toolSubmitting) return;
    const tool = selectedTool,
      form = toolForm,
      attached = toolContext ? structuredClone(toolContext) : undefined;
    toolSubmitting = true;
    clearNotice();
    try {
      const argumentsValue = form.read();
      const captured = attached ? await options.getContext(true, attached) : undefined;
      if (attached && !captured)
        throw new Error(
          "The editor could not capture a saved context. Resolve pending edits before invoking a tool.",
        );
      if (attached && sameAgentOrigin(attached, captured)) {
        attached.revision = captured!.revision;
        attached.checksum = captured!.checksum;
        attached.capturedAt = new Date().toISOString();
      }
      const requestId = id();
      const body = {
        requestId,
        serverId: tool.serverId,
        toolName: tool.name,
        arguments: argumentsValue,
        ...(attached ? { context: attached } : {}),
      };
      toolPending = {
        requestId,
        serverId: tool.serverId,
        toolName: tool.name,
        createdAt: Date.now(),
      };
      if (!persistToolPending()) {
        toolPending = undefined;
        throw new Error(
          "The tool was not invoked because its request ID could not be retained in this browser.",
        );
      }
      const invocation = await transport.request<AgentToolInvocation>("/tool-invocations", body);
      toolPending = undefined;
      persistToolPending();
      selectedInvocation = invocation.id;
      invocationDetail = invocation;
      await transport.refresh();
      renderToolResult(invocation);
      announce("Direct tool action accepted.");
    } catch (error) {
      if (
        error instanceof AgentHttpError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429
      ) {
        toolPending = undefined;
        persistToolPending();
      }
      report(error);
      renderToolRecovery();
    } finally {
      toolSubmitting = false;
    }
  }
  async function loadToolInvocation(invocationId: string) {
    if (invocationLoading === invocationId || disposed) return;
    invocationLoading = invocationId;
    try {
      const value = await transport.request<AgentToolInvocation>(
        `/tool-invocations/${encodeURIComponent(invocationId)}`,
      );
      if (selectedInvocation === invocationId) {
        invocationDetail = value;
        renderToolResult(value);
      }
    } catch (error) {
      if (selectedInvocation === invocationId) report(error);
    } finally {
      if (invocationLoading === invocationId) invocationLoading = undefined;
    }
  }
  function renderToolResult(value?: AgentToolInvocation) {
    const detail =
      value ?? (invocationDetail?.id === selectedInvocation ? invocationDetail : undefined);
    const summary = activity?.toolInvocations.find((item) => item.id === selectedInvocation);
    const invocation = summary && (!detail || summary.version > detail.version) ? summary : detail;
    if (!invocation || page !== "tools") return;
    toolList.hidden = true;
    toolDetail.hidden = false;
    const heading = node("h4", `${invocation.input.toolName} · ${invocation.state}`);
    heading.classList.toggle("agent-working", invocation.state === "running");
    toolDetail.replaceChildren(
      button("← Tool catalog", () => {
        selectedInvocation = undefined;
        invocationDetail = undefined;
        toolDetail.hidden = true;
        toolList.hidden = false;
      }),
      heading,
      node(
        "p",
        `Initiated by you${invocation.context ? ` · ${agentOriginLabel(invocation.context)}` : ""} · ${isoTime(invocation.createdAt)}`,
        "agent-help",
      ),
    );
    if (invocation.error) toolDetail.append(node("p", invocation.error, "agent-notice"));
    if (invocation.result !== undefined)
      toolDetail.append(
        node("pre", asText(invocation.result).slice(0, 150_000), "agent-tool-result"),
      );
    if (invocation.truncated)
      toolDetail.append(node("p", "The host retained a bounded result preview.", "agent-help"));
    if (invocation.state === "outcome_unknown")
      toolDetail.append(
        node(
          "p",
          "The outcome is unknown. Check the tool’s system before repeating this action.",
          "agent-help",
        ),
      );
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submit();
  });
  prompt.addEventListener("input", saveText);
  prompt.addEventListener("keydown", (event) => {
    if (!event.isComposing && (event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void submit();
    }
  });
  navigation.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const ordered = [...tabs.entries()],
      index = ordered.findIndex(([, tab]) => tab === document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? ordered.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : ordered.length - 1)) % ordered.length;
    const targetTab = ordered[next];
    if (targetTab) {
      selectPage(targetTab[0]);
      targetTab[1].focus();
    }
  });
  window.addEventListener(
    "pagehide",
    (event) => {
      flushDraft();
      if (!event.persisted) transport.dispose();
    },
    { signal: lifetime.signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) flushDraft();
      else {
        void transport.refresh();
        void transport.refreshSession();
      }
    },
    { signal: lifetime.signal },
  );
  const voiceSupported = voiceRecordingSupported();
  const voiceBar = node("div", "", "agent-voice-bar");
  voiceBar.hidden = true;
  const voiceStatus = node("span", "", "agent-voice-status");
  voiceStatus.setAttribute("role", "status");
  const voiceMeter = node("div", "", "agent-voice-meter");
  voiceMeter.setAttribute("role", "meter");
  voiceMeter.setAttribute("aria-label", "Microphone level");
  voiceMeter.setAttribute("aria-valuemin", "0");
  voiceMeter.setAttribute("aria-valuemax", "100");
  const voiceMeterFill = node("div", "", "agent-voice-meter-fill");
  voiceMeter.append(voiceMeterFill);
  const voiceElapsed = node("span", "", "agent-voice-elapsed");
  const voicePause = node("button", "Pause", "button secondary compact");
  voicePause.type = "button";
  const voiceStop = node("button", "Stop", "button secondary compact");
  voiceStop.type = "button";
  const voiceCancel = node("button", "Cancel", "button secondary compact");
  voiceCancel.type = "button";
  voiceBar.append(voiceStatus, voiceMeter, voiceElapsed, voicePause, voiceStop, voiceCancel);
  const voiceNoteElement = node("p", "", "agent-voice-note");
  voiceNoteElement.hidden = true;
  form.insertBefore(voiceBar, composerInput);
  form.insertBefore(voiceNoteElement, composerInput);

  function renderVoiceControls(): void {
    const busy = voiceState !== "idle";
    const recording = voiceState === "recording" || voiceState === "paused";
    const configured = bootstrap?.voiceToText?.available ?? false;
    const draft = currentDraft();
    const draftEditable = !!draft && !draft.pending && !submitting && !currentSession()?.archived;
    const cloudLabels = (bootstrap?.voiceToText?.providers ?? [])
      .filter((provider) => provider.kind !== "command")
      .map((provider) => provider.label);
    voiceBar.hidden = !busy;
    voiceButton.disabled =
      voiceState === "requesting" ||
      voiceState === "transcribing" ||
      !voiceSupported ||
      !configured ||
      (!recording && !draftEditable);
    voiceButton.textContent = recording ? "Stop" : "Voice";
    voiceButton.title = !voiceSupported
      ? "Voice dictation is not supported in this browser"
      : !configured
        ? "Set up voice input in Settings → Voice"
        : `Dictate into the prompt (Ctrl+Shift+V / Cmd+Shift+V).${
            cloudLabels.length
              ? ` Audio may be sent to ${cloudLabels.join(", ")} if an earlier provider is unavailable.`
              : ""
          }`;
    voiceButton.setAttribute("aria-label", voiceButton.title);
    voiceStatus.textContent =
      voiceState === "requesting"
        ? "Requesting microphone…"
        : voiceState === "recording"
          ? "Listening…"
          : voiceState === "paused"
            ? "Paused"
            : voiceState === "transcribing"
              ? "Transcribing…"
              : "";
    voicePause.textContent = voiceState === "paused" ? "Resume" : "Pause";
    voicePause.hidden = !recording;
    voiceStop.hidden = !recording;
    voiceNoteElement.hidden = !voiceNote;
    voiceNoteElement.textContent = voiceNote;
  }

  let dictationContext:
    | {
        draftId: string;
        text: string;
        start: number;
        end: number;
        modelId: string;
        viewId: string;
        stripFillers: boolean;
      }
    | undefined;

  function externalAttemptsNote(attemptedExternalLabels: string[], successLabel?: string): string {
    const earlier =
      successLabel === undefined
        ? attemptedExternalLabels
        : attemptedExternalLabels.filter((label) => label !== successLabel);
    return earlier.length ? ` (sent to ${earlier.join(", ")} during fallback)` : "";
  }

  /**
   * Clean one raw dictated text at its insertion point. Chunked dictation
   * cleans each live chunk here and the cleaned text is what liveSpan
   * tracks, so the final assembled transcript reuses already-cleaned
   * chunks; whole-clip dictation cleans once in stageTranscript.
   * stripFillerWords is idempotent, so the appendLiveChunk fallback into
   * stageTranscript cannot double-strip. The preference is snapshotted
   * in dictationContext at recording start.
   */
  function cleanDictatedText(text: string): string {
    const clean = text.trim();
    return (dictationContext?.stripFillers ?? voicePrefs.stripFillers)
      ? stripFillerWords(clean)
      : clean;
  }

  async function stageTranscript(
    text: string,
    providerLabel: string,
    attemptedExternalLabels: string[],
  ): Promise<{ start: number; end: number } | undefined> {
    const clean = cleanDictatedText(text);
    if (!clean) return undefined;
    const draft = currentDraft();
    const ctx = dictationContext;
    const fallback = async (lead: string) => {
      try {
        await navigator.clipboard.writeText(clean);
        voiceNote = `${lead} — copied to the clipboard instead.${externalAttemptsNote(attemptedExternalLabels)}`;
      } catch {
        voiceNote = `${lead}. The transcript is shown here for manual copy: ${clean}${externalAttemptsNote(attemptedExternalLabels)}`;
      }
      renderVoiceControls();
    };
    if (!ctx || !draft || draft.id !== ctx.draftId || draft.pending || prompt.value !== ctx.text) {
      await fallback("Draft changed while dictating, so it was not inserted");
      return undefined;
    }
    const before = ctx.text.slice(0, ctx.start);
    const prefix = before && !/\s/.test(before.charAt(before.length - 1)) ? " " : "";
    const insertedLength = ctx.text.length - (ctx.end - ctx.start) + prefix.length + clean.length;
    if (insertedLength > AGENT_DRAFT_LIMIT) {
      await fallback(
        `Transcript exceeds the draft limit (${insertedLength} of ${AGENT_DRAFT_LIMIT} characters)`,
      );
      return undefined;
    }
    prompt.value = before + prefix + clean + ctx.text.slice(ctx.end);
    const caret = ctx.start + prefix.length + clean.length;
    prompt.focus();
    prompt.setSelectionRange?.(caret, caret);
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
    voiceNote = `Transcribed · ${providerLabel}${externalAttemptsNote(attemptedExternalLabels, providerLabel)}`;
    renderVoiceControls();
    return { start: ctx.start + prefix.length, end: ctx.start + prefix.length + clean.length };
  }

  let liveSpan: { start: number; end: number } | undefined;

  function appendLiveChunk(text: string): void {
    const clean = cleanDictatedText(text);
    if (!clean) return;
    const draft = currentDraft();
    const ctx = dictationContext;
    if (!ctx || !draft || draft.id !== ctx.draftId || draft.pending || prompt.value !== ctx.text) {
      void stageTranscript(text, "", []);
      return;
    }
    const replaceStart = liveSpan ? liveSpan.end : ctx.start;
    const replaceEnd = liveSpan ? liveSpan.end : ctx.end;
    const before = prompt.value.slice(0, replaceStart);
    const prefix = before && !/\s/.test(before.charAt(before.length - 1)) ? " " : "";
    const total = prompt.value.length - (replaceEnd - replaceStart) + prefix.length + clean.length;
    if (total > AGENT_DRAFT_LIMIT) {
      const dictated =
        `${liveSpan ? prompt.value.slice(liveSpan.start, liveSpan.end) : ""}${prefix}${clean}`.trim();
      cancelVoice();
      void (async () => {
        try {
          await navigator.clipboard.writeText(dictated);
          voiceNote = `Transcript exceeds the draft limit (${total} of ${AGENT_DRAFT_LIMIT} characters) — dictated text copied to the clipboard instead.`;
        } catch {
          voiceNote = `Transcript exceeds the draft limit (${total} of ${AGENT_DRAFT_LIMIT} characters). Dictated text: ${dictated}`;
        }
        renderVoiceControls();
      })();
      return;
    }
    prompt.value = before + prefix + clean + prompt.value.slice(replaceEnd);
    const end = replaceStart + prefix.length + clean.length;
    liveSpan = { start: liveSpan?.start ?? replaceStart, end };
    ctx.text = prompt.value;
    ctx.end = end;
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function cancelVoice(): void {
    const span = liveSpan;
    const ctx = dictationContext;
    voiceCommandSeq += 1;
    voiceRecorder.cancel();
    liveSpan = undefined;
    dictationContext = undefined;
    if (span && ctx && currentDraft()?.id === ctx.draftId && prompt.value === ctx.text) {
      prompt.value = prompt.value.slice(0, span.start) + prompt.value.slice(span.end);
      ctx.text = prompt.value;
      ctx.end = span.start;
      prompt.dispatchEvent(new Event("input", { bubbles: true }));
    }
    voiceNote = "Recording discarded.";
    renderVoiceControls();
  }

  function removeSpan(span: { start: number; end: number }): void {
    prompt.value = prompt.value.slice(0, span.start) + prompt.value.slice(span.end);
    prompt.setSelectionRange?.(span.start, span.start);
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function describeVoiceAction(action: { name: string; args: Record<string, string> }): string {
    if (action.name === "export_svg") return "Exported SVG";
    if (action.name === "navigate")
      return `Opened ${action.args.viewName ?? action.args.modelName ?? "view"}`;
    if (action.name === "search") return `Searching for "${action.args.query}"`;
    if (action.name === "export_mermaid")
      return action.args.viewName
        ? `Opened Mermaid export for ${action.args.viewName}`
        : "Opened Mermaid export";
    if (action.name === "zoom_in") return "Zoomed in";
    if (action.name === "zoom_out") return "Zoomed out";
    if (action.name === "zoom_fit") return "Fit view to the canvas";
    if (action.name === "open_panel") return `Opened ${action.args.panel} panel`;
    if (action.name === "layout_view") return "Applied layout";
    if (action.name === "set_layout_direction")
      return `Applied layout direction: ${action.args.direction}`;
    if (action.name === "find_next") return "Next find result";
    if (action.name === "find_previous") return "Previous find result";
    if (action.name === "find_clear") return "Cleared find query";
    if (action.name === "select") {
      const { name, type } = action.args;
      const label = name ? `nodes named "${name}"` : "nodes";
      return type ? `Selected ${label} of type ${type}` : `Selected ${label}`;
    }
    if (action.name === "find_view")
      return action.args.elementName
        ? `Opened a view containing "${action.args.elementName}"`
        : `Opened ${action.args.viewName ?? "the matching view"}`;
    return `Executed ${action.name}`;
  }

  function toggleVoice(): void {
    if (voiceState === "idle") {
      const draft = currentDraft();
      if (!draft || draft.pending || submitting) {
        voiceNote = "Open an editable draft before dictating.";
        renderVoiceControls();
        return;
      }
      liveSpan = undefined;
      voiceCommandSeq += 1;
      dictationContext = {
        draftId: draft.id,
        text: prompt.value,
        start: prompt.selectionStart ?? prompt.value.length,
        end: prompt.selectionEnd ?? prompt.value.length,
        modelId: draft.context.modelId,
        viewId: draft.context.viewId,
        stripFillers: voicePrefs.stripFillers,
      };
    }
    void voiceRecorder.toggle();
  }

  const voiceRecorder = new AgentVoiceRecorder(
    transport,
    {
      onState(state) {
        voiceState = state;
        if (state === "recording") voiceNote = "";
        renderVoiceControls();
        renderComposer();
      },
      onLevel(level) {
        const percent = Math.round(level * 100);
        voiceMeterFill.style.width = `${percent}%`;
        voiceMeter.setAttribute("aria-valuenow", String(percent));
      },
      onElapsed(seconds) {
        voiceElapsed.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      },
      onChunkText(text) {
        appendLiveChunk(text);
      },
      onChunkError(message) {
        voiceNote = message;
        renderVoiceControls();
      },
      onTranscript(text, providerLabel, attemptedExternalLabels, recognitionComplete) {
        void (async () => {
          const seq = ++voiceCommandSeq;
          const ctx = dictationContext;
          const hadLiveSpan = !!liveSpan;
          const span =
            liveSpan ?? (await stageTranscript(text, providerLabel, attemptedExternalLabels));
          liveSpan = undefined;
          dictationContext = undefined;
          const draftAfter = currentDraft();
          const expectedValue = prompt.value;
          const stillCurrent = () =>
            seq === voiceCommandSeq &&
            !!draftAfter &&
            currentDraft()?.id === draftAfter.id &&
            currentDraft()?.context.modelId === ctx?.modelId &&
            currentDraft()?.context.viewId === ctx?.viewId &&
            prompt.value === expectedValue;
          const transcribedNote = (extraAttempts: string[] = []) => {
            const attempted = [...new Set([...attemptedExternalLabels, ...extraAttempts])];
            return `Transcribed · ${providerLabel}${externalAttemptsNote(attempted, providerLabel)}`;
          };
          if (!recognitionComplete) {
            voiceNote = `${voiceNote ? `${voiceNote} ` : ""}Partial dictation staged for editing — command detection skipped.`;
            renderVoiceControls();
            return;
          }
          if (!bootstrap?.voiceToText?.actionsAvailable) {
            if (hadLiveSpan) voiceNote = transcribedNote();
            renderVoiceControls();
            return;
          }
          voiceCommandPending = true;
          renderComposer();
          try {
            const interpreted = await transport.interpretCommand(text);
            if (interpreted.action && stillCurrent()) {
              const handled = await options.onVoiceAction?.(interpreted.action).catch(() => false);
              if (handled) {
                if (span && stillCurrent()) removeSpan(span);
                voiceNote = `${describeVoiceAction(interpreted.action)} · via ${interpreted.provider}${externalAttemptsNote(interpreted.attemptedProviders, interpreted.provider)}`;
                renderVoiceControls();
                return;
              }
            }
            voiceNote = transcribedNote(interpreted.attemptedProviders);
          } catch {
            // Interpretation is best-effort: the staged transcript remains
            // the prompt either way.
            voiceNote = transcribedNote();
          } finally {
            voiceCommandPending = false;
            renderComposer();
          }
          renderVoiceControls();
        })();
      },
      onError(message) {
        dictationContext = undefined;
        liveSpan = undefined;
        voiceNote = message;
        renderVoiceControls();
      },
    },
    { chunkMs: 3_000 },
  );
  voiceButton.addEventListener("click", toggleVoice);
  voicePause.addEventListener("click", () =>
    voiceState === "paused" ? voiceRecorder.resume() : voiceRecorder.pause(),
  );
  voiceStop.addEventListener("click", toggleVoice);
  voiceCancel.addEventListener("click", cancelVoice);
  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && voiceState !== "idle") {
      event.preventDefault();
      cancelVoice();
      return;
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      event.shiftKey &&
      event.key.toLowerCase() === "v" &&
      !voiceButton.disabled
    ) {
      event.preventDefault();
      toggleVoice();
    }
  });
  window.addEventListener(
    "pagehide",
    (event) => {
      if (!event.persisted) voiceRecorder.cancel();
    },
    { signal: lifetime.signal },
  );
  renderVoiceControls();
  voiceControlsReady = true;

  const install = (config: AgentBootstrap) => {
    if (disposed || !workspace || !header) return;
    bootstrap = config;
    draftKey = `model-studio.agent-drafts.v1:${config.workspaceId}`;
    children.restore();
    try {
      drafts = readAgentDrafts(localStorage.getItem(draftKey));
    } catch {
      drafts = [];
    }
    try {
      showThinking.checked = readAgentThinkingPreference(
        localStorage.getItem(`model-studio.agent-thinking.v1:${config.workspaceId}`),
      );
    } catch {
      showThinking.checked = false;
    }
    try {
      voicePrefs = readAgentVoicePreferences(
        localStorage.getItem(`model-studio.agent-voice.v1:${config.workspaceId}`),
      );
    } catch {
      voicePrefs = { ...DEFAULT_AGENT_VOICE_PREFERENCES };
    }
    voiceRecorder.setChunkMs(voicePrefs.chunkMs);
    voiceRecorder.setLanguage(voicePrefs.language || undefined);
    history.restorePending();
    try {
      const raw = localStorage.getItem(`${draftKey}:tool-submission`);
      const pending: unknown = raw && raw.length < 4000 ? JSON.parse(raw) : undefined;
      if (
        pending &&
        typeof pending === "object" &&
        "requestId" in pending &&
        typeof pending.requestId === "string" &&
        "serverId" in pending &&
        typeof pending.serverId === "string" &&
        "toolName" in pending &&
        typeof pending.toolName === "string" &&
        "createdAt" in pending &&
        typeof pending.createdAt === "number"
      )
        toolPending = pending as typeof toolPending;
    } catch {
      /* Ignore invalid local metadata; it is never an invocation authority. */
    }
    header.append(entry);
    entry.hidden = false;
    dock = createAgentDock({
      workspace,
      pane,
      storageKey: `model-studio.agent-layout.v1:${config.workspaceId}`,
      onChange(state, compact) {
        const presentation = `${pane.dataset.dock}:${pane.dataset.full}:${state.open}:${state.minimized}`;
        if (composerPresentation !== presentation) {
          composerPresentation = presentation;
          form.scrollTop = 0;
        }
        if (state.minimized || !state.open) {
          linkedNavigation.invalidate();
          children.closeDialog();
          cancelVoice();
        }
        // Right-open minimized: the rail node lives in the common right rail;
        // bottom/compact/full keep it inside the pane. Moving a focused
        // rail toggle must not drop keyboard focus.
        const inRightRail =
          state.minimized &&
          pane.dataset.dock === "right" &&
          pane.dataset.full !== "true" &&
          !compact;
        const railSlot = document.getElementById("right-panel-rail-agent");
        const railHome = inRightRail ? railSlot : pane;
        if (railHome && rail.parentElement !== railHome) {
          const hadFocus = rail.contains(document.activeElement);
          if (inRightRail) railSlot?.append(rail);
          else pane.insertBefore(rail, shellHeader);
          if (hadFocus) collapseControl.railToggle.focus({ preventScroll: true });
        }
        rail.hidden = !state.minimized;
        shellHeader.hidden = state.minimized;
        for (const [key, panel] of panels) panel.hidden = state.minimized || key !== page;
        placement.value = pane.dataset.dock === "bottom" ? "bottom" : "right";
        placement.hidden = compact;
        // In compact layouts the pane is already full-screen, so the width
        // toggle is hidden entirely; the × close button is the sole exit.
        expand.hidden = compact;
        expand.dataset.mode = state.expanded ? "restore" : "expand";
        expand.textContent = state.expanded ? "Restore width" : "Full width";
        const expandLabel = state.expanded
          ? "Restore agent to docked width"
          : "Expand agent to full width";
        expand.setAttribute("aria-label", expandLabel);
        expand.title = expandLabel;
        collapseControl.sync(state.minimized);
        entry.setAttribute("aria-expanded", String(state.open && !state.minimized));
      },
    });
    selectPage("conversation");
    renderVoiceControls();
    renderCounts();
    renderConnection();
    renderConversation();
    renderProfiles();
    renderVoice();
    renderToolRecovery();
    void contextChanged();
    reconcileAdmissions();
  };
  // A cancelled or rejected bootstrap code leaves an explicit in-page
  // retry instead of no entry point at all (DIA-01).
  const connectButton = button("Connect agent", async () => {
    connectButton.disabled = true;
    try {
      const config = await transport.start();
      if (config && !disposed) {
        connectButton.remove();
        install(config);
      } else connectButton.disabled = false;
    } catch (error) {
      connectButton.disabled = false;
      if (!disposed) options.onError?.(error instanceof Error ? error.message : String(error));
    }
  });
  const showConnectButton = () => {
    // The settings panel lives in the detached workspace pane until the
    // dock mounts it at install time, so the retry control belongs on
    // the always-mounted header where it can actually be clicked.
    if (!disposed && !bootstrap && header && !connectButton.isConnected)
      header.append(connectButton);
  };
  const ready =
    workspace && header
      ? transport
          .start()
          .then((config) => {
            if (!config) {
              showConnectButton();
              return;
            }
            install(config);
          })
          .catch((error) => {
            showConnectButton();
            if (!disposed)
              options.onError?.(error instanceof Error ? error.message : String(error));
          })
      : Promise.resolve();

  return {
    ready,
    open,
    newSession,
    attachSelection,
    contextChanged,
    actions(): EditorAction[] {
      return bootstrap
        ? [
            {
              id: "agent-new-session",
              label: "New agent session for this view",
              group: "Agent",
              run: newSession,
            },
            {
              id: "agent-conversation",
              label: "Open agent conversation",
              group: "Agent",
              run: () => open("conversation"),
            },
            {
              id: "agent-sessions",
              label: "Show agent sessions and queue",
              group: "Agent",
              run: () => open("sessions"),
            },
            {
              id: "agent-skills",
              label: "Browse project skills",
              group: "Agent",
              run: () => open("skills"),
            },
            {
              id: "agent-tools",
              label: "Browse and run MCP tools",
              group: "Agent",
              run: () => open("tools"),
            },
            {
              id: "agent-settings",
              label: "Configure and diagnose agent connections",
              group: "Agent",
              run: () => open("settings"),
            },
          ]
        : [];
    },
    dispose() {
      closeSessionMenu?.();
      flushDraft();
      disposed = true;
      linkedNavigation.invalidate();
      children.dispose();
      clearTimeout(draftTimer);
      lifetime.abort();
      voiceRecorder.cancel();
      transport.dispose();
      templateDialog?.close();
      contextInspector.dispose();
      cleanup.dispose();
      attachments.dispose();
      history.dispose();
      proposals.dispose();
      models.dispose();
      collapseControl.dispose();
      // The rail node may live in the common right rail; pane removal in
      // dock.dispose() would otherwise leave it behind.
      rail.remove();
      dock?.dispose();
      entry.remove();
    },
  };
}
