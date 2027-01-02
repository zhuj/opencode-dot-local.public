import { AGENT_ACTIVE_STATES, type AgentRun, type AgentSession } from "../agent/contracts.js";
import {
  type AgentDraft,
  type AgentPendingModelChange,
  isAgentAdmissionRejection,
} from "./agent-workspace-state.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

const BACKGROUND_RECHECK_MS = 5 * 60_000;
const BACKGROUND_TICK_MS = 60_000;
const BACKGROUND_RETRY_MS = 60_000;

type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
};

/** Choices come from the connected agent. A model change never sends a prompt. */
export function createAgentModelControls(options: {
  request: Request;
  session(): AgentSession | undefined;
  draft(): AgentDraft | undefined;
  runs(): AgentRun[];
  disabled?(): boolean;
  backgroundDisabled?(): boolean;
  submitting?(): boolean;
  ensureSession(draft: AgentDraft): Promise<AgentSession>;
  accept(session: AgentSession): void;
  persist(): boolean;
  changed(): void;
  refresh(): Promise<void>;
  report(error: unknown): void;
  announce(message: string): void;
}) {
  const element = node("div", "", "agent-model-controls");
  const label = node("label", "Model", "agent-model-label");
  label.htmlFor = "agent-llm-model";
  const select = node("select");
  select.id = "agent-llm-model";
  select.setAttribute("aria-label", "LLM model");
  select.setAttribute("aria-describedby", "agent-model-help");
  const variantLabel = node("label", "Variant", "agent-variant-label");
  variantLabel.htmlFor = "agent-llm-variant";
  const variantSelect = node("select");
  variantSelect.id = "agent-llm-variant";
  variantSelect.setAttribute("aria-label", "LLM model variant");
  variantSelect.setAttribute("aria-describedby", "agent-model-help");
  const load = node("button", "↻", "button secondary compact agent-model-refresh");
  load.type = "button";
  load.setAttribute("aria-label", "Load models");
  const help = node("small", "", "agent-model-help agent-sr-only");
  help.id = "agent-model-help";
  help.setAttribute("role", "status");
  element.append(label, select, variantLabel, variantSelect, load, help);
  let busy = false,
    disposed = false,
    signature = "",
    variantSignature = "";
  // Let already-cached choices render without immediately competing for the session.
  let lastCheck = Date.now(),
    retryAfter = 0,
    backgroundChecking = false;

  function missingModelSelection(session?: AgentSession) {
    return (
      !!session?.modelSelection &&
      session.modelOptions !== undefined &&
      !session.modelOptions?.models.some((model) => model.id === session.modelSelection?.modelId)
    );
  }
  function missingVariantSelection(session?: AgentSession) {
    const preference = session?.modelSelection;
    return (
      preference?.variantId !== undefined &&
      session?.modelOptions !== undefined &&
      (session.modelOptions?.currentModelId !== preference.modelId ||
        !session.modelOptions?.variant?.variants.some(
          (variant) => variant.id === preference.variantId,
        ))
    );
  }
  function hasWork() {
    return options
      .runs()
      .some((value) => AGENT_ACTIVE_STATES.has(value.state) || value.state === "queued");
  }
  async function checkModelsInBackground() {
    const session = options.session(),
      draft = options.draft(),
      now = Date.now();
    if (
      disposed ||
      backgroundChecking ||
      busy ||
      !element.isConnected ||
      element.closest("[hidden]") ||
      !session ||
      session.archived ||
      session.summary ||
      options.disabled?.() ||
      options.backgroundDisabled?.() ||
      options.submitting?.() ||
      draft?.pending ||
      draft?.pendingModel ||
      draft?.sessionPreparation ||
      now < retryAfter ||
      (session.modelOptions !== undefined && now - lastCheck < BACKGROUND_RECHECK_MS) ||
      hasWork()
    )
      return;
    backgroundChecking = true;
    try {
      const updated = await options.request<AgentSession>(
        `/sessions/${encodeURIComponent(session.id)}/models`,
        { requestId: crypto.randomUUID(), expectedVersion: session.version },
        "POST",
      );
      if (!disposed) {
        lastCheck = Date.now();
        options.accept(updated);
        options.changed();
      }
    } catch {
      // A session may change before the host admits discovery. Leave foreground state alone.
      retryAfter = Date.now() + BACKGROUND_RETRY_MS;
    } finally {
      backgroundChecking = false;
    }
  }

  function render() {
    const session = options.session(),
      draft = options.draft(),
      pending = draft?.pendingModel,
      submitting = !!options.submitting?.();
    const advertised = session?.modelOptions,
      models = advertised?.models ?? [];
    const value = session?.modelSelection?.modelId ?? advertised?.currentModelId;
    const matchingModel = advertised?.currentModelId === value;
    const variant = matchingModel ? advertised?.variant : undefined,
      variants = variant?.variants ?? [];
    const variantValue = session?.modelSelection?.variantId ?? variant?.currentVariantId;
    const missingModel = missingModelSelection(session),
      missingVariant = missingVariantSelection(session);
    const clearVariant =
      missingVariant && !missingModel && !!models.some((model) => model.id === value);
    const next = JSON.stringify([advertised === null, models, value]);
    if (signature !== next) {
      signature = next;
      select.replaceChildren();
      if (!models.length)
        select.append(
          new Option(advertised === null ? "Chosen by the runtime" : "Load available models", ""),
        );
      else {
        if (!models.some((model) => model.id === value))
          select.append(
            new Option(value ? `Unavailable: ${value}` : "Runtime default", value ?? ""),
          );
        const groups = new Map<string, HTMLOptGroupElement>();
        for (const model of models) {
          const option = new Option(model.name, model.id);
          option.title = model.description ?? model.id;
          if (model.group) {
            let group = groups.get(model.group);
            if (!group) {
              group = node("optgroup");
              group.label = model.group;
              groups.set(model.group, group);
              select.append(group);
            }
            group.append(option);
          } else select.append(option);
        }
      }
    }
    // The native control changes before the request is accepted. Always render
    // confirmed state, including a rejected request with an unchanged catalog.
    select.value = models.length ? (value ?? "") : "";
    const nextVariant = JSON.stringify([
      advertised === undefined,
      matchingModel,
      variant,
      variantValue,
      clearVariant,
    ]);
    if (variantSignature !== nextVariant) {
      variantSignature = nextVariant;
      variantSelect.replaceChildren();
      if (clearVariant) variantSelect.append(new Option("Clear saved variant", ""));
      if (variantValue && !variants.some((item) => item.id === variantValue))
        variantSelect.append(new Option(`Unavailable: ${variantValue}`, variantValue));
      if (variants.length && !variantValue && !clearVariant)
        variantSelect.append(new Option("Chosen by the runtime", ""));
      if (!variants.length && !clearVariant)
        variantSelect.append(
          new Option(
            advertised === undefined
              ? "Load models"
              : !matchingModel
                ? "Refresh models"
                : "Runtime default",
            "",
          ),
        );
      const groups = new Map<string, HTMLOptGroupElement>();
      for (const item of variants) {
        const option = new Option(item.name, item.id);
        option.title = item.description ?? item.id;
        if (item.group) {
          let group = groups.get(item.group);
          if (!group) {
            group = node("optgroup");
            group.label = item.group;
            groups.set(item.group, group);
            variantSelect.append(group);
          }
          group.append(option);
        } else variantSelect.append(option);
      }
    }
    variantSelect.value = variantValue ?? "";
    const locked =
      busy ||
      submitting ||
      options.disabled?.() ||
      !!draft?.pending ||
      !!draft?.sessionPreparation ||
      !!pending ||
      !!session?.archived ||
      !!session?.summary ||
      hasWork();
    select.disabled = !draft || locked || !models.length;
    variantSelect.disabled =
      !draft || locked || missingModel || (!variants.length && !clearVariant);
    load.disabled =
      !draft ||
      busy ||
      submitting ||
      !!options.disabled?.() ||
      !!draft.pending ||
      !!session?.archived ||
      !!session?.summary ||
      hasWork();
    const loadLabel = busy
      ? "Updating model choices…"
      : pending || draft?.sessionPreparation
        ? "Check model setup"
        : advertised === undefined
          ? "Load models"
          : "Refresh models";
    load.textContent =
      !busy && (pending || draft?.sessionPreparation) ? loadLabel : busy ? "…" : "↻";
    load.setAttribute("aria-label", loadLabel);
    const description = options.disabled?.()
      ? "Check the pending session deletion before changing its model."
      : submitting
        ? "Saving this request. Wait for acceptance before changing the model."
        : busy
          ? "Updating the choices for the next prompt."
          : pending || draft?.sessionPreparation
            ? "Model setup is not confirmed. Check it before sending; your draft is saved."
            : session?.archived
              ? "Restore this session to change its model."
              : hasWork()
                ? "Finish or stop active and queued requests before changing the model."
                : missingModel
                  ? "The saved model is no longer offered. Choose an available model or start a new session before sending."
                  : missingVariant
                    ? "The saved variant is no longer offered for this model. Choose an available variant or clear the saved variant before sending."
                    : advertised === null
                      ? "This agent does not offer model selection. It chooses the model itself."
                      : !models.length
                        ? "Load models before your first message. This opens a session without sending your draft."
                        : session?.modelSelection
                          ? `Next request: ${models.find((model) => model.id === value)?.name ?? value}${variantValue ? ` · ${variants.find((item) => item.id === variantValue)?.name ?? variantValue}` : ""}.`
                          : `Runtime default${value ? `: ${models.find((model) => model.id === value)?.name ?? value}` : ""}. Choose a model for your next request.`;
    const attention = options.disabled?.()
      ? "Check session deletion."
      : busy
        ? ""
        : pending || draft?.sessionPreparation
          ? "Model setup unconfirmed."
          : missingModel
            ? "Choose an available model."
            : missingVariant
              ? "Choose an available variant."
              : "";
    help.textContent = attention || description;
    help.dataset.attention = String(!!attention);
    help.classList.toggle("agent-sr-only", !attention);
    help.title = description;
    load.title = `${loadLabel}. ${load.disabled ? description : "Connect to this agent to load its advertised models. This does not send your draft."}`;
    select.title = [
      models.find((model) => model.id === value)?.name,
      models.find((model) => model.id === value)?.description,
      description,
    ]
      .filter(Boolean)
      .join(" · ");
    const variantDescription =
      locked || missingModel || missingVariant
        ? description
        : advertised === undefined
          ? "Load models to discover the agent’s variants."
          : !matchingModel
            ? "Refresh models to discover variants for the selected model."
            : !variants.length
              ? "This model does not advertise variant choices. The runtime chooses its configuration."
              : `Choose ${variant?.name || "a variant"} for the next request. Changing it does not send your draft.`;
    variantSelect.title = [
      variants.find((item) => item.id === variantValue)?.name,
      variants.find((item) => item.id === variantValue)?.description,
      variantDescription,
    ]
      .filter(Boolean)
      .join(" · ");
    void checkModelsInBackground();
  }

  async function perform(choice?: { modelId: string; variantId?: string }) {
    const draft = options.draft();
    if (
      !draft ||
      busy ||
      options.submitting?.() ||
      options.disabled?.() ||
      draft.pending ||
      options.session()?.archived ||
      options.session()?.summary ||
      hasWork()
    )
      return;
    const retry = !!draft.pendingModel;
    const previouslyLoaded = options.session()?.modelOptions !== undefined;
    busy = true;
    options.changed();
    render();
    let submitted = false;
    try {
      const session = await options.ensureSession(draft);
      if (
        !choice &&
        !draft.pendingModel &&
        !previouslyLoaded &&
        session.modelOptions !== undefined
      ) {
        lastCheck = Date.now();
        options.accept(session);
        options.announce("Model choices loaded from the integration cache.");
        return;
      }
      if (!draft.pendingModel) {
        draft.pendingModel = {
          kind: choice === undefined ? "discover" : "configure",
          requestId: crypto.randomUUID(),
          sessionId: session.id,
          expectedVersion: session.version,
          ...choice,
        };
        if (!options.persist()) {
          delete draft.pendingModel;
          throw new Error("Save the draft before changing its model.");
        }
      }
      const pending: AgentPendingModelChange = draft.pendingModel;
      submitted = true;
      const updated = await options.request<AgentSession>(
        `/sessions/${encodeURIComponent(pending.sessionId)}${pending.kind === "select" ? "" : "/models"}`,
        {
          requestId: pending.requestId,
          expectedVersion: pending.expectedVersion,
          ...(pending.kind === "discover" ? {} : { modelId: pending.modelId }),
          ...(pending.kind === "configure" && pending.variantId !== undefined
            ? { variantId: pending.variantId }
            : {}),
        },
        pending.kind === "select" ? "PATCH" : "POST",
      );
      delete draft.pendingModel;
      options.persist();
      if (pending.kind === "discover") lastCheck = Date.now();
      options.accept(updated);
      options.announce(
        pending.kind === "discover"
          ? updated.modelOptions?.models.length
            ? "Available models loaded. Your draft has not been sent."
            : "The agent does not offer model selection."
          : pending.kind === "configure" && pending.variantId !== undefined
            ? "Model variant saved for the next request."
            : "Model preference saved for the next request.",
      );
    } catch (error) {
      // The host checks the receipt and in-flight operation before checking the
      // version. A stale version on replay therefore settles an uncertain write.
      if (
        submitted &&
        error instanceof AgentHttpError &&
        isAgentAdmissionRejection(error.status, error.code) &&
        (!retry || (error.status === 409 && error.code === "SESSION_CHANGED"))
      ) {
        delete draft.pendingModel;
        options.persist();
      }
      if (!disposed) {
        options.report(error);
        void options.refresh();
      }
    } finally {
      busy = false;
      if (!disposed) {
        options.changed();
        render();
      }
    }
  }
  load.addEventListener("click", () => {
    void perform();
  });
  select.addEventListener("change", () => {
    if (!select.disabled && select.value) void perform({ modelId: select.value });
  });
  variantSelect.addEventListener("change", () => {
    const session = options.session(),
      modelId = session?.modelSelection?.modelId ?? session?.modelOptions?.currentModelId;
    if (!variantSelect.disabled && modelId)
      void perform({ modelId, ...(variantSelect.value ? { variantId: variantSelect.value } : {}) });
  });
  const recheckTimer = setInterval(() => void checkModelsInBackground(), BACKGROUND_TICK_MS);
  return {
    element,
    render,
    get busy() {
      return busy;
    },
    get locked() {
      const draft = options.draft();
      return (
        busy ||
        !!draft?.pendingModel ||
        !!draft?.sessionPreparation ||
        missingModelSelection(options.session()) ||
        missingVariantSelection(options.session())
      );
    },
    dispose() {
      disposed = true;
      clearInterval(recheckTimer);
    },
  };
}
