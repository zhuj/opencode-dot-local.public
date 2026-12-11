import type { AgentActivity, AgentEvent, AgentProfileSummary } from "../agent/contracts.js";

export interface AgentBootstrap {
  enabled: boolean;
  token: string | null;
  workspaceId: string;
  profiles: AgentProfileSummary[];
  limits: AgentActivity["limits"];
  /** Session-token expiry (epoch ms) when the host reports token lifetimes. */
  tokenExpiresAt?: number | null;
  /** Session-token lifetime in milliseconds when the host reports it. */
  tokenLifetimeMs?: number;
  /** Masked voice-provider discovery when the host has voice configured. */
  voiceToText?: {
    available: boolean;
    timeoutMs?: number | null;
    actionsAvailable?: boolean;
    providers: {
      label: string;
      kind: "command" | "http" | "omni-http";
      available: boolean;
      keyConfigured?: boolean;
      capabilities?: string[];
      actions?: boolean;
    }[];
  };
}

const TOKEN_STORAGE_KEY = "dot-local.agent-workspace-token";

interface StoredAgentToken {
  token: string;
  expiresAt: number;
  lifetimeMs: number;
  workspaceId: string;
}

function tokenStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function readStoredToken(): StoredAgentToken | undefined {
  let raw: string | null;
  try {
    raw = tokenStorage()?.getItem(TOKEN_STORAGE_KEY) ?? null;
  } catch {
    return undefined;
  }
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<StoredAgentToken>;
    if (
      typeof value.token !== "string" ||
      !value.token ||
      typeof value.expiresAt !== "number" ||
      typeof value.lifetimeMs !== "number" ||
      !(value.lifetimeMs > 0) ||
      typeof value.workspaceId !== "string"
    )
      return undefined;
    return {
      token: value.token,
      expiresAt: value.expiresAt,
      lifetimeMs: value.lifetimeMs,
      workspaceId: value.workspaceId,
    };
  } catch {
    return undefined;
  }
}

let bootstrapDialogSequence = 0;
let activeBootstrapEnd: ((code: string | undefined) => void) | undefined;

/** DIA-06: settle a pending bootstrap prompt without sending anything. */
function cancelActiveBootstrapPrompt(): void {
  activeBootstrapEnd?.(undefined);
}

/**
 * In-page replacement for the native prompt: resolves the entered code, or
 * undefined on Cancel/Esc/backdrop (and for an empty submission once the
 * caller trims it). `feedback` carries the previous rejected attempt back
 * into a fresh dialog so the retry loop stays in the transport.
 */
function defaultBootstrapPrompt(feedback?: string): Promise<string | undefined> {
  if (typeof document === "undefined") return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const prior = document.activeElement;
    const sequence = ++bootstrapDialogSequence;
    const titleId = `agent-bootstrap-title-${sequence}`;
    const inputId = `agent-bootstrap-code-${sequence}`;
    const helpId = `agent-bootstrap-help-${sequence}`;
    const errorId = `agent-bootstrap-error-${sequence}`;
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-labelledby", titleId);
    const form = document.createElement("form");
    const title = document.createElement("h2");
    title.id = titleId;
    title.textContent = "Connect agent";
    const help = document.createElement("p");
    help.id = helpId;
    help.className = "form-help";
    help.textContent = "Paste the agent bootstrap code printed by the editor host:";
    const label = document.createElement("label");
    label.htmlFor = inputId;
    label.textContent = "Agent bootstrap code";
    const input = document.createElement("input");
    input.id = inputId;
    input.setAttribute("aria-describedby", `${helpId} ${errorId}`);
    input.dataset.testid = "agent-bootstrap-code";
    input.type = "password";
    input.name = "bootstrapCode";
    input.autocomplete = "off";
    input.spellcheck = false;
    const error = document.createElement("p");
    error.id = errorId;
    error.className = "form-help";
    error.style.color = "var(--edit-danger)";
    error.setAttribute("role", "alert");
    error.dataset.testid = "agent-bootstrap-error";
    error.hidden = !feedback;
    if (feedback) error.textContent = feedback;
    const actions = document.createElement("div");
    actions.className = "dialog-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "button secondary";
    cancel.textContent = "Cancel";
    cancel.dataset.testid = "agent-bootstrap-cancel";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "button primary";
    submit.textContent = "Connect agent";
    submit.dataset.testid = "agent-bootstrap-submit";
    actions.append(cancel, submit);
    form.append(title, help, label, input, error, actions);
    dialog.append(form);
    let finished = false;
    const end = (code: string | undefined) => {
      if (finished) return;
      finished = true;
      if (activeBootstrapEnd === end) activeBootstrapEnd = undefined;
      try {
        dialog.close();
        dialog.remove();
        if ((prior instanceof HTMLElement || prior instanceof SVGElement) && prior.isConnected)
          prior.focus({ preventScroll: true });
      } catch {
        /* DIA-08: teardown failures must still settle the promise. */
      } finally {
        resolve(code);
      }
    };
    activeBootstrapEnd = end;
    cancel.addEventListener("click", () => end(undefined));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!input.value.trim()) {
        error.textContent = "Enter the bootstrap code printed by the editor host, or cancel.";
        error.hidden = false;
        input.focus();
        return;
      }
      end(input.value);
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      end(undefined);
    });
    dialog.addEventListener("close", () => end(undefined));
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) end(undefined);
    });
    try {
      (document.body ?? document.documentElement).append(dialog);
      dialog.showModal();
      input.focus();
      input.select();
    } catch {
      end(undefined);
    }
  });
}

export class AgentHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "AgentHttpError";
  }
}

export function createAgentTransport(
  onSnapshot: (activity: AgentActivity) => void,
  onConnection: (connected: boolean) => void,
  onError: (error: unknown, retry: () => Promise<void>) => void,
  onSession: (sessionId: string, activity: AgentActivity) => void,
  promptBootstrapCode: (feedback?: string) => Promise<string | undefined> = defaultBootstrapPrompt,
) {
  const lifetime = new AbortController();
  let token = "",
    disposed = false;
  let tokenMeta: Omit<StoredAgentToken, "token"> | undefined;
  let voiceTimeoutMs = 180_000;
  let renewalTimer: ReturnType<typeof setTimeout> | undefined;
  let renewing: Promise<void> | undefined;
  let refreshing: Promise<void> | undefined,
    refreshAgain = false;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let eventsTimer: ReturnType<typeof setTimeout> | undefined,
    reconnectDelay = 1000,
    streamCursor = -1;
  let selectedSession: string | undefined,
    sessionEpoch = 0,
    sessionBusy = false,
    sessionAgain = false;
  let sessionTimer: ReturnType<typeof setTimeout> | undefined;
  let sequence = -1;

  async function request<T>(
    path: string,
    body?: unknown,
    method = body === undefined ? "GET" : "POST",
    timeoutMs = 30_000,
  ): Promise<T> {
    const requestLifetime = new AbortController(),
      abort = () => requestLifetime.abort();
    lifetime.signal.addEventListener("abort", abort, { once: true });
    if (lifetime.signal.aborted) abort();
    const timeout = setTimeout(abort, timeoutMs);
    try {
      const response = await fetch(`/api/agent${path}`, {
        method,
        credentials: "same-origin",
        signal: requestLifetime.signal,
        headers: {
          "X-Diagram-Client": "1",
          ...(token ? { "X-Agent-Token": token } : {}),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data: unknown = await response.json().catch(() => undefined);
      if (!response.ok) {
        const record =
          data && typeof data === "object"
            ? (data as { error?: { message?: unknown; code?: unknown } | string })
            : undefined;
        const error = record?.error;
        throw new AgentHttpError(
          typeof error === "string"
            ? error
            : typeof error?.message === "string"
              ? error.message
              : `Agent request failed (${response.status}).`,
          response.status,
          typeof error === "object" && typeof error?.code === "string" ? error.code : undefined,
        );
      }
      if (data === undefined)
        throw new AgentHttpError("The agent host returned an invalid response.", 502);
      return data as T;
    } catch (error) {
      if (requestLifetime.signal.aborted && !lifetime.signal.aborted)
        throw new AgentHttpError("Timed out waiting for the editor agent host.", 408);
      throw error;
    } finally {
      clearTimeout(timeout);
      lifetime.signal.removeEventListener("abort", abort);
    }
  }

  function clearStoredToken(expected?: string): void {
    try {
      const store = tokenStorage();
      if (!store) return;
      if (expected && readStoredToken()?.token !== expected) return;
      store.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Storage is a persistence convenience; in-memory auth continues.
    }
  }

  /** Install a host-issued token, persist it locally, and (re)arm renewal. */
  function applyBootstrap(
    next: Pick<
      AgentBootstrap,
      "token" | "tokenExpiresAt" | "tokenLifetimeMs" | "workspaceId" | "voiceToText"
    >,
  ): boolean {
    if (typeof next.token !== "string" || !next.token) return false;
    token = next.token;
    if (typeof next.voiceToText?.timeoutMs === "number" && next.voiceToText.timeoutMs > 0)
      voiceTimeoutMs = next.voiceToText.timeoutMs;
    if (
      typeof next.tokenExpiresAt === "number" &&
      typeof next.tokenLifetimeMs === "number" &&
      next.tokenLifetimeMs > 0
    ) {
      tokenMeta = {
        expiresAt: next.tokenExpiresAt,
        lifetimeMs: next.tokenLifetimeMs,
        workspaceId: next.workspaceId,
      };
      try {
        tokenStorage()?.setItem(
          TOKEN_STORAGE_KEY,
          JSON.stringify({ token, ...tokenMeta } satisfies StoredAgentToken),
        );
      } catch {
        // Renewal still works in-memory when persistence is unavailable.
      }
    } else {
      tokenMeta = undefined;
    }
    scheduleRenewal();
    return true;
  }

  function loadStoredToken(): void {
    const stored = readStoredToken();
    if (!stored) return;
    if (stored.expiresAt <= Date.now()) {
      // Obsolete keys are never presented; the user enters a new code.
      clearStoredToken(stored.token);
      return;
    }
    token = stored.token;
    tokenMeta = {
      expiresAt: stored.expiresAt,
      lifetimeMs: stored.lifetimeMs,
      workspaceId: stored.workspaceId,
    };
  }

  function scheduleRenewal(): void {
    if (renewalTimer) {
      clearTimeout(renewalTimer);
      renewalTimer = undefined;
    }
    if (disposed || !tokenMeta) return;
    renewalTimer = setTimeout(
      () => {
        renewalTimer = undefined;
        void renewTick();
      },
      Math.max(1, tokenMeta.lifetimeMs * 0.05),
    );
  }

  async function renewTick(): Promise<void> {
    if (disposed) return;
    const meta = tokenMeta;
    // No token (or none with a reported lifetime): skip until the user
    // enters a new bootstrap code, which re-arms this loop via applyBootstrap.
    if (!meta || !token) return;
    const now = Date.now();
    if (now >= meta.expiresAt) {
      // Obsolete: stop trying. The next rejected request surfaces the
      // bootstrap prompt, and renewal resumes after a fresh exchange.
      const stale = token;
      tokenMeta = undefined;
      clearStoredToken(stale);
      return;
    }
    const issuedAt = meta.expiresAt - meta.lifetimeMs;
    if ((now - issuedAt) / meta.lifetimeMs > 0.75) {
      renewing ??= (async () => {
        try {
          const renewed = await request<AgentBootstrap>("/bootstrap/renew", {}, "POST");
          if (!disposed && renewed?.enabled) applyBootstrap(renewed);
        } catch {
          // Wait and renew again on the next cycle while the token is valid.
        } finally {
          renewing = undefined;
        }
      })();
      await renewing;
    }
    if (!disposed) scheduleRenewal();
  }

  function accept(activity: AgentActivity) {
    if (
      disposed ||
      !activity ||
      !Number.isSafeInteger(activity.sequence) ||
      !Array.isArray(activity.sessions) ||
      !Array.isArray(activity.runs) ||
      !Array.isArray(activity.messages) ||
      !Array.isArray(activity.attention) ||
      !Array.isArray(activity.toolInvocations) ||
      !activity.counts
    )
      return;
    if (activity.sequence < sequence) return;
    sequence = activity.sequence;
    onSnapshot(activity);
  }

  function refresh(): Promise<void> {
    if (disposed) return Promise.resolve();
    if (refreshing) {
      refreshAgain = true;
      return refreshing;
    }
    refreshing = request<AgentActivity>("/activity")
      .then((activity) => {
        accept(activity);
      })
      .catch((error) => {
        if (!disposed) onError(error, refresh);
      })
      .finally(() => {
        refreshing = undefined;
        if (refreshAgain && !disposed) {
          refreshAgain = false;
          scheduleRefresh();
        }
      });
    return refreshing;
  }

  function scheduleRefresh() {
    if (refreshTimer || disposed) return;
    refreshTimer = setTimeout(
      () => {
        refreshTimer = undefined;
        void refresh();
      },
      document.hidden ? 1500 : 500,
    );
  }

  async function refreshSession() {
    if (!selectedSession || disposed) return;
    if (sessionBusy) {
      sessionAgain = true;
      return;
    }
    const id = selectedSession,
      epoch = sessionEpoch;
    sessionBusy = true;
    try {
      const activity = await request<AgentActivity>(`/sessions/${encodeURIComponent(id)}`);
      if (!disposed && epoch === sessionEpoch && id === selectedSession) onSession(id, activity);
    } catch (error) {
      if (!disposed && epoch === sessionEpoch) onError(error, refreshSession);
    } finally {
      sessionBusy = false;
      if (sessionAgain && !disposed) {
        sessionAgain = false;
        scheduleSession();
      }
    }
  }
  function scheduleSession() {
    if (sessionTimer || disposed || !selectedSession) return;
    sessionTimer = setTimeout(
      () => {
        sessionTimer = undefined;
        void refreshSession();
      },
      document.hidden ? 1500 : 400,
    );
  }

  function dispatchFrame(frame: string): void {
    let eventName = "",
      data = "";
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice("event:".length).trim();
      else if (line.startsWith("data:"))
        data += `${data === "" ? "" : "\n"}${line.slice("data:".length).trim()}`;
      else if (line.startsWith("id:")) {
        const cursor = Number(line.slice("id:".length).trim());
        if (Number.isSafeInteger(cursor) && cursor > streamCursor) streamCursor = cursor;
      }
    }
    if (eventName === "snapshot") {
      try {
        accept(JSON.parse(data) as AgentActivity);
        scheduleSession();
      } catch {
        scheduleRefresh();
      }
    } else if (eventName === "agent") {
      try {
        const update = JSON.parse(data) as AgentEvent;
        if (Number.isSafeInteger(update.sequence) && update.sequence > sequence) {
          if (update.type !== "message.changed") scheduleRefresh();
          if (!update.sessionId || update.sessionId === selectedSession) scheduleSession();
        }
      } catch {
        scheduleRefresh();
      }
    }
  }

  // Header-authenticated fetch streaming replaces EventSource, which
  // cannot send the session token header (and must not put it in the URL).
  // EOF or transient failure reconnects with bounded backoff and resumes
  // from the last seen event cursor (the server replays or snapshots).
  function scheduleReconnect(): void {
    if (disposed || eventsTimer) return;
    const delay = reconnectDelay;
    reconnectDelay = Math.min(reconnectDelay * 2, 5000);
    eventsTimer = setTimeout(() => {
      eventsTimer = undefined;
      void streamEvents();
    }, delay);
  }

  async function streamEvents(): Promise<void> {
    if (disposed) return;
    try {
      const headers: Record<string, string> = { "X-Diagram-Client": "1", "X-Agent-Token": token };
      if (streamCursor >= 0) headers["Last-Event-ID"] = String(streamCursor);
      const response = await fetch("/api/agent/events", {
        headers,
        credentials: "same-origin",
        signal: lifetime.signal,
      });
      if (response.status === 403) {
        // The session credential was rejected: do not loop resending it.
        // Re-authenticate out-of-band; a cancelled prompt stops retrying.
        if (disposed) return;
        onConnection(false);
        clearStoredToken(token);
        token = "";
        tokenMeta = undefined;
        const exchanged = await exchangeBootstrapCode().catch(() => undefined);
        if (exchanged && !disposed) {
          void streamEvents();
          return;
        }
        if (!disposed) {
          // No automatic prompting loop: surface a user-driven Retry
          // (the workspace report notice with this callback).
          const retry = async () => {
            const again = await exchangeBootstrapCode().catch(() => undefined);
            if (again && !disposed) {
              void streamEvents();
              return;
            }
            // The notice carrying Retry was cleared before this callback
            // ran; restore it so a cancelled attempt stays user-retryable
            // without any automatic re-prompt.
            if (!disposed)
              onError(
                new AgentHttpError(
                  "Agent connection was rejected or cancelled. Use Retry to enter a new bootstrap code.",
                  403,
                ),
                retry,
              );
          };
          onError(
            new AgentHttpError(
              "Agent connection was rejected or cancelled. Use Retry to enter a new bootstrap code.",
              403,
            ),
            retry,
          );
        }
        return;
      }
      if (!response.ok || !response.body) {
        if (!disposed) {
          onConnection(false);
          scheduleReconnect();
        }
        return;
      }
      reconnectDelay = 1000;
      onConnection(true);
      void refresh();
      void refreshSession();
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        buffer += decoder.decode(next.value, { stream: true });
        let separator = buffer.indexOf("\n\n");
        while (separator >= 0) {
          dispatchFrame(buffer.slice(0, separator));
          buffer = buffer.slice(separator + 2);
          separator = buffer.indexOf("\n\n");
        }
        if (disposed) return;
      }
      if (!disposed) {
        onConnection(false);
        scheduleReconnect();
      }
    } catch {
      if (!disposed) {
        onConnection(false);
        scheduleReconnect();
      }
    }
  }

  let exchanging: Promise<AgentBootstrap | undefined> | undefined;
  async function exchangeBootstrapCode(): Promise<AgentBootstrap | undefined> {
    // DIA-06: overlapping callers (start vs stream-403) share one exchange.
    if (exchanging) return exchanging;
    exchanging = exchangeBootstrapCodeOnce().finally(() => {
      exchanging = undefined;
    });
    return exchanging;
  }

  async function exchangeBootstrapCodeOnce(): Promise<AgentBootstrap | undefined> {
    let feedback: string | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = ((await promptBootstrapCode(feedback).catch(() => undefined)) ?? "").trim();
      if (!code) return undefined;
      try {
        const exchanged = await request<AgentBootstrap>("/bootstrap", { code });
        if (
          !exchanged.enabled ||
          typeof exchanged.token !== "string" ||
          !exchanged.token ||
          typeof exchanged.workspaceId !== "string" ||
          !Array.isArray(exchanged.profiles)
        )
          throw new Error("The agent host returned invalid configuration.");
        applyBootstrap(exchanged);
        return exchanged;
      } catch (error) {
        if (error instanceof AgentHttpError && error.status === 403 && attempt < 2) {
          feedback = `That bootstrap code was rejected (attempt ${attempt + 1} of 3). Enter a new code, or cancel.`;
          continue;
        }
        throw error;
      }
    }
    return undefined;
  }

  async function transcribeAudio(
    audio: Blob,
    options: { language?: string; signal?: AbortSignal } = {},
  ): Promise<{ text: string; provider: string; attemptedProviders: string[] }> {
    const requestLifetime = new AbortController(),
      abort = () => requestLifetime.abort();
    lifetime.signal.addEventListener("abort", abort, { once: true });
    options.signal?.addEventListener("abort", abort, { once: true });
    if (lifetime.signal.aborted || options.signal?.aborted) abort();
    const timeout = setTimeout(abort, voiceTimeoutMs);
    try {
      const query = options.language ? `?lang=${encodeURIComponent(options.language)}` : "";
      const response = await fetch(`/api/agent/voice/transcribe${query}`, {
        method: "POST",
        credentials: "same-origin",
        signal: requestLifetime.signal,
        headers: {
          "X-Diagram-Client": "1",
          ...(token ? { "X-Agent-Token": token } : {}),
          "Content-Type": audio.type || "audio/webm",
        },
        body: audio,
      });
      const data: unknown = await response.json().catch(() => undefined);
      if (!response.ok) {
        const record =
          data && typeof data === "object"
            ? (data as { error?: { message?: unknown; code?: unknown } })
            : undefined;
        throw new AgentHttpError(
          typeof record?.error?.message === "string"
            ? record.error.message
            : `Voice transcription failed (${response.status}).`,
          response.status,
          typeof record?.error?.code === "string" ? record.error.code : undefined,
        );
      }
      const result = data as { text?: unknown; provider?: unknown; attemptedProviders?: unknown };
      if (typeof result.text !== "string" || !result.text)
        throw new AgentHttpError("The voice provider returned no text.", 502);
      return {
        text: result.text,
        provider: typeof result.provider === "string" ? result.provider : "",
        attemptedProviders: Array.isArray(result.attemptedProviders)
          ? result.attemptedProviders.filter((label): label is string => typeof label === "string")
          : [],
      };
    } catch (error) {
      if (requestLifetime.signal.aborted && !options.signal?.aborted && !lifetime.signal.aborted)
        throw new AgentHttpError("Timed out waiting for the voice provider.", 408);
      throw error;
    } finally {
      clearTimeout(timeout);
      lifetime.signal.removeEventListener("abort", abort);
      options.signal?.removeEventListener("abort", abort);
    }
  }

  async function interpretCommand(transcript: string): Promise<{
    action: { name: string; args: Record<string, string> } | null;
    provider: string;
    attemptedProviders: string[];
  }> {
    const data = await request<{
      action: { name: string; args: Record<string, string> } | null;
      provider?: unknown;
      attemptedProviders?: unknown;
    }>("/voice/command", { transcript }, "POST", voiceTimeoutMs);
    return {
      action: data.action,
      provider: typeof data.provider === "string" ? data.provider : "",
      attemptedProviders: Array.isArray(data.attemptedProviders)
        ? data.attemptedProviders.filter((label): label is string => typeof label === "string")
        : [],
    };
  }

  return {
    request,
    transcribeAudio,
    interpretCommand,
    refresh,
    refreshSession,
    selectSession(id: string | undefined) {
      selectedSession = id;
      sessionEpoch++;
      clearTimeout(sessionTimer);
      sessionTimer = undefined;
      void refreshSession();
    },
    async start(): Promise<AgentBootstrap | undefined> {
      loadStoredToken();
      let bootstrap: AgentBootstrap;
      try {
        bootstrap = await request<AgentBootstrap>("/config");
      } catch (error) {
        if (error instanceof AgentHttpError && error.status === 404) return undefined;
        throw error;
      }
      if (!bootstrap.enabled) return undefined;
      if (typeof bootstrap.workspaceId !== "string" || !Array.isArray(bootstrap.profiles))
        throw new Error("The agent host returned invalid configuration.");
      if (tokenMeta && tokenMeta.workspaceId !== bootstrap.workspaceId) {
        // Stored token belongs to a different workspace; never present it.
        clearStoredToken(token);
        token = "";
        tokenMeta = undefined;
      }
      if (typeof bootstrap.token !== "string" || !bootstrap.token) {
        if (token) {
          clearStoredToken(token);
          token = "";
          tokenMeta = undefined;
        }
        // The host no longer hands the session token to unauthenticated
        // callers: exchange the out-of-band bootstrap code for it (DIA-01).
        // A mistyped code re-prompts (bounded) instead of leaving the
        // workspace with no retry path.
        const exchanged = await exchangeBootstrapCode();
        if (!exchanged) return undefined;
        bootstrap = exchanged;
      }
      applyBootstrap(bootstrap);
      if (tokenMeta) scheduleRenewal();
      await refresh();
      if (disposed) return undefined;
      void streamEvents();
      return bootstrap;
    },
    dispose() {
      disposed = true;
      cancelActiveBootstrapPrompt();
      lifetime.abort();
      clearTimeout(refreshTimer);
      clearTimeout(sessionTimer);
      if (renewalTimer) clearTimeout(renewalTimer);
      if (eventsTimer) clearTimeout(eventsTimer);
    },
  };
}
