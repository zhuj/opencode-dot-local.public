import {
  AGENT_ACTIVE_STATES,
  type AgentActivity,
  type AgentHistoryPage,
  type AgentRun,
  type AgentSession,
  type AgentSessionDeletion,
  type AgentSessionExport,
  type AgentSessionSearch,
} from "../agent/contracts.js";
import {
  AgentDeletionReviewError,
  type AgentPendingSessionDeletion,
  agentDeletionNeedsReview,
  deleteAgentSessionHistory,
  prepareAgentSessionDeletion,
  readAgentSessionDeletion,
} from "./agent-history-deletion.js";

type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
type Historical = {
  id: string;
  version?: number;
  updatedAt?: string;
  createdAt?: string;
  summary?: boolean;
};
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = "") => {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = className;
  return element;
};
const button = (text: string, action: () => void | Promise<void>) => {
  const element = node("button", text, "button secondary compact");
  element.type = "button";
  element.addEventListener("click", () => {
    void action();
  });
  return element;
};

/** Older pages are not snapshots: overlap never replaces a newer record or a full prompt with a preview. */
export function mergeAgentHistory<T extends Historical>(existing: T[], incoming: T[]): T[] {
  const values = new Map(existing.map((value) => [value.id, value]));
  for (const next of incoming) {
    const previous = values.get(next.id);
    if (
      previous &&
      ((previous.version ?? 0) > (next.version ?? 0) ||
        ((previous.version ?? 0) === (next.version ?? 0) &&
          (previous.updatedAt ?? "") > (next.updatedAt ?? "")))
    )
      continue;
    if (previous && !previous.summary && next.summary) {
      const merged = { ...previous, ...next, summary: false };
      const original = previous as Historical & Record<string, unknown>;
      for (const key of ["context", "prompt", "submittedPrompt"] as const)
        if (key in original) Object.assign(merged, { [key]: original[key] });
      values.set(next.id, merged);
    } else values.set(next.id, next);
  }
  return [...values.values()].sort(
    (a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id),
  );
}

export function createAgentHistoryUI(options: {
  request: Request;
  visible(): boolean;
  session(): AgentSession | undefined;
  snapshot(): AgentActivity | undefined;
  storageKey(): string;
  blocked(sessionId: string): boolean;
  changed(): void;
  merged(snapshot: AgentActivity, older: boolean): void;
  refresh(): Promise<void>;
  deleted(receipt: AgentSessionDeletion): void;
  report(error: unknown): void;
  announce(message: string): void;
}) {
  const controls = node("div", "", "agent-history-search");
  const search = node("input");
  search.type = "search";
  search.maxLength = 128;
  search.placeholder = "Search session titles, views, or runtimes";
  search.setAttribute("aria-label", "Search session history");
  const archive = node("select");
  archive.setAttribute("aria-label", "Session history scope");
  archive.append(
    new Option("Current sessions", "exclude"),
    new Option("Archived sessions", "only"),
    new Option("All history", "all"),
  );
  const searchStatus = node("span", "", "agent-help");
  searchStatus.setAttribute("role", "status");
  controls.append(search, archive, searchStatus);
  const more = button("Load more sessions", () => searchSessions(true));
  more.classList.add("agent-history-more");
  more.hidden = true;
  const sessionControls = node("details", "", "agent-session-actions");
  sessionControls.append(node("summary", "Session history"));
  const actions = node("div", "", "agent-card-actions");
  sessionControls.append(actions);
  const deleteButton = button("Delete session…", () => {
    const session = options.session();
    if (!deleteButton.disabled && (pendingDeletion || session))
      confirmDelete(session, pendingDeletion);
  });
  deleteButton.classList.add("agent-delete-session");
  deleteButton.hidden = true;
  const older = button("Load older conversation", loadOlder);
  older.classList.add("agent-history-older");
  older.hidden = true;
  let result: AgentSessionSearch | undefined,
    filter = "",
    searchEpoch = 0,
    searchBusy = false,
    searchTimer: ReturnType<typeof setTimeout> | undefined;
  let history: AgentActivity | undefined,
    loadedOlder = false,
    historyBusy = false,
    historyLimit = false,
    historyEpoch = 0;
  let nextCursor: string | undefined,
    hasMore = false,
    disposed = false,
    actionSignature = "",
    actionBusy = false;
  let pendingDeletion: AgentPendingSessionDeletion | undefined,
    deletionDialog: HTMLDialogElement | undefined;
  const deletedSessionIds = new Set<string>();
  const pendingWrites = new Map<string, string>();
  function requestId(key: string) {
    let value = pendingWrites.get(key);
    if (!value) {
      value = crypto.randomUUID();
      pendingWrites.set(key, value);
    }
    return value;
  }
  async function searchSessions(append = false) {
    if (disposed || filter === "drafts" || (append && (searchBusy || !result?.nextCursor))) return;
    const epoch = ++searchEpoch;
    searchBusy = true;
    searchStatus.textContent = "Searching history…";
    more.disabled = true;
    const status = (
      { active: "working", attention: "needs_attention", queued: "queued", done: "done" } as Record<
        string,
        string
      >
    )[filter];
    const query = new URLSearchParams({
      search: search.value.trim(),
      archived: archive.value,
      limit: "50",
    });
    if (status) query.set("status", status);
    if (append && result?.nextCursor) query.set("cursor", result.nextCursor);
    try {
      const value = await options.request<AgentSessionSearch>(`/sessions/search?${query}`);
      if (disposed || epoch !== searchEpoch) return;
      result =
        append && result
          ? {
              ...value,
              sessions: mergeAgentHistory(result.sessions, value.sessions),
              latestRuns: mergeAgentHistory(result.latestRuns, value.latestRuns),
            }
          : value;
      searchStatus.textContent = `${result.sessions.length} sessions${result.hasMore ? " · more available" : ""}`;
      more.hidden = !result.hasMore;
      options.changed();
    } catch (error) {
      if (epoch === searchEpoch) {
        searchStatus.textContent = "History search unavailable.";
        options.report(error);
      }
    } finally {
      if (epoch === searchEpoch) {
        searchBusy = false;
        more.disabled = false;
      }
    }
  }
  function scheduleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (filter === "drafts") options.changed();
      else void searchSessions();
    }, 200);
  }
  search.addEventListener("input", scheduleSearch);
  archive.addEventListener("change", scheduleSearch);
  function rows(activity?: AgentActivity) {
    const live = new Map(activity?.sessions.map((value) => [value.id, value]));
    let source = result?.sessions ?? activity?.sessions ?? [];
    if (
      result &&
      !search.value.trim() &&
      archive.value !== "only" &&
      (!filter || filter === "all")
    ) {
      const active = new Set([
        ...(activity?.runs ?? [])
          .filter((value) => AGENT_ACTIVE_STATES.has(value.state) || value.state === "queued")
          .map((value) => value.sessionId),
        ...(activity?.attention ?? [])
          .filter((value) => value.status === "pending")
          .map((value) => value.sessionId),
        ...(activity?.proposals ?? [])
          .filter((value) => ["pending", "applying", "outcome_unknown"].includes(value.state))
          .map((value) => value.sessionId),
      ]);
      source = mergeAgentHistory(
        source,
        (activity?.sessions ?? []).filter((value) => active.has(value.id)),
      );
    }
    const sessions = source
      .map((value) => {
        const newer = live.get(value.id);
        return newer && newer.version >= value.version ? { ...value, ...newer } : value;
      })
      .filter(
        (value) =>
          !deletedSessionIds.has(value.id) &&
          (archive.value === "all" || (archive.value === "only") === value.archived),
      );
    return { sessions, runs: mergeAgentHistory(result?.latestRuns ?? [], activity?.runs ?? []) };
  }
  function acceptDetail(snapshot: AgentActivity): AgentActivity {
    const sessionId = snapshot.sessions[0]?.id;
    if (!sessionId || sessionId !== history?.sessions[0]?.id) {
      historyEpoch++;
      history = undefined;
      loadedOlder = false;
      historyLimit = false;
    }
    if (loadedOlder && history) history = mergeDetail(history, snapshot);
    else {
      history = snapshot;
      nextCursor = snapshot.history?.nextCursor;
      hasMore = snapshot.history?.hasMore ?? false;
    }
    renderOlder();
    return history;
  }
  function mergeDetail(
    previous: AgentActivity,
    next: Pick<
      AgentActivity,
      "messages" | "runs" | "attention" | "toolInvocations" | "proposals" | "sequence"
    > &
      Partial<
        Pick<
          AgentActivity,
          "sessions" | "counts" | "limits" | "childStartEligible" | "parentAvailable"
        >
      >,
  ): AgentActivity {
    return {
      ...previous,
      sequence: Math.max(previous.sequence, next.sequence),
      ...(next.sessions
        ? {
            sessions: next.sessions,
            childStartEligible: next.childStartEligible,
            parentAvailable: next.parentAvailable,
          }
        : {}),
      ...(next.counts ? { counts: next.counts } : {}),
      ...(next.limits ? { limits: next.limits } : {}),
      messages: mergeAgentHistory(previous.messages, next.messages),
      runs: mergeAgentHistory(previous.runs, next.runs),
      attention: mergeAgentHistory(previous.attention, next.attention),
      toolInvocations: mergeAgentHistory(previous.toolInvocations, next.toolInvocations),
      proposals: mergeAgentHistory(previous.proposals ?? [], next.proposals ?? []),
      history: { hasMore, nextCursor },
    };
  }
  function renderOlder() {
    older.hidden = !hasMore;
    older.disabled = historyBusy || historyLimit;
    older.textContent = historyBusy
      ? "Loading older conversation…"
      : historyLimit
        ? "Display limit reached · export for complete history"
        : "Load older conversation";
  }
  async function loadOlder() {
    const selected = options.session();
    if (!selected || !history || !nextCursor || historyBusy || historyLimit) return;
    const epoch = historyEpoch,
      cursor = nextCursor;
    historyBusy = true;
    renderOlder();
    try {
      const page = await options.request<AgentHistoryPage>(
        `/sessions/${encodeURIComponent(selected.id)}/history?before=${encodeURIComponent(cursor)}&limit=100`,
      );
      if (disposed || epoch !== historyEpoch || options.session()?.id !== selected.id || !history)
        return;
      const merged = mergeDetail(history, page);
      if (merged.messages.length > 1000 || JSON.stringify(merged).length > 12_000_000) {
        historyLimit = true;
        options.announce(
          "The displayed history reached its limit. Export this session for complete records.",
        );
        return;
      }
      loadedOlder = true;
      hasMore = page.hasMore;
      nextCursor = page.nextCursor;
      history = { ...merged, history: { hasMore, nextCursor } };
      options.merged(history, true);
    } catch (error) {
      if (!disposed && epoch === historyEpoch) options.report(error);
    } finally {
      if (!disposed && epoch === historyEpoch) {
        historyBusy = false;
        renderOlder();
      }
    }
  }
  function blocked(sessionId: string, snapshot?: AgentActivity) {
    return (
      options.blocked(sessionId) ||
      snapshot?.runs.some(
        (value) =>
          value.sessionId === sessionId &&
          (AGENT_ACTIVE_STATES.has(value.state) || value.state === "queued"),
      ) ||
      snapshot?.attention.some(
        (value) => value.sessionId === sessionId && value.status === "pending",
      ) ||
      snapshot?.toolInvocations.some(
        (value) =>
          value.sessionId === sessionId && (value.state === "running" || value.state === "queued"),
      ) ||
      snapshot?.proposals?.some(
        (value) =>
          value.sessionId === sessionId &&
          ["pending", "applying", "outcome_unknown"].includes(value.state),
      )
    );
  }
  async function exportSession(session: Pick<AgentSession, "id" | "title">) {
    try {
      const data = await options.request<AgentSessionExport>(
        `/sessions/${encodeURIComponent(session.id)}/export`,
      );
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const download = node("a");
      download.href = url;
      download.download = `agent-session-${session.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
      document.body.append(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      options.announce(`Exported ${session.title}.`);
    } catch (error) {
      options.report(error);
    }
  }
  function persistDeletion(value: AgentPendingSessionDeletion) {
    const key = options.storageKey();
    if (!key) throw new Error("Wait for the workspace to load before deleting a session.");
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      throw new Error(
        "This browser could not save the deletion request for recovery. Free local storage before trying again.",
      );
    }
    pendingDeletion = value;
  }
  function clearDeletion() {
    pendingDeletion = undefined;
    try {
      localStorage.removeItem(options.storageKey());
    } catch {
      options.report("This browser could not clear the session deletion recovery reminder.");
    }
  }
  function removeCachedSession(sessionId: string) {
    deletedSessionIds.add(sessionId);
    searchEpoch++;
    searchBusy = false;
    clearTimeout(searchTimer);
    if (result)
      result = {
        ...result,
        sessions: result.sessions.filter((value) => value.id !== sessionId),
        latestRuns: result.latestRuns.filter((value) => value.sessionId !== sessionId),
      };
    if (history?.sessions.some((value) => value.id === sessionId)) {
      historyEpoch++;
      history = undefined;
      loadedOlder = false;
      hasMore = false;
      nextCursor = undefined;
      historyLimit = false;
      renderOlder();
    }
  }
  function confirmDelete(
    session?: AgentSession,
    recovery?: AgentPendingSessionDeletion,
    row?: { snapshot?: AgentActivity; restoreFocus(): void },
  ) {
    if (deletionDialog?.open || (!session && !recovery)) return;
    const target = recovery
      ? {
          id: recovery.sessionId,
          title: recovery.title,
          version: recovery.sessionVersion,
          archived: recovery.archived,
        }
      : {
          id: session!.id,
          title: session!.title,
          version: session!.version,
          archived: session!.archived,
        };
    let pending = recovery,
      reviewRequired = false;
    const dialog = node("dialog", "", "agent-history-dialog agent-session-delete-dialog"),
      previous = document.activeElement;
    deletionDialog = dialog;
    const heading = node("h3", recovery ? "Check session deletion" : "Delete session?");
    heading.id = "agent-delete-heading";
    dialog.setAttribute("aria-labelledby", heading.id);
    const exact = node("p", target.title, "agent-history-exact");
    exact.id = "agent-delete-title";
    const explanation = node(
      "p",
      "This permanently removes this session’s local conversation history and its unsent draft in this browser. Applied diagram and source changes remain. Export the session first if you want to keep its conversation.",
    );
    explanation.id = "agent-delete-explanation";
    dialog.setAttribute("aria-describedby", `${exact.id} ${explanation.id}`);
    const archiveExplanation = node(
      "p",
      recovery?.phase === "delete" && !target.archived
        ? "Archiving was confirmed. Retry will check this session’s deletion."
        : target.archived
          ? "This archived session will be deleted."
          : "The session will be archived first, then deleted. Active or pending work must be resolved before deletion.",
    );
    const state = node(
      "p",
      recovery
        ? "A previously confirmed deletion has not been acknowledged. Retry checks the same request and continues it only if the reviewed session is still unchanged."
        : "",
      "agent-help",
    );
    state.setAttribute("role", "status");
    const cancel = button(recovery ? "Close" : "Cancel", () => dialog.close());
    const exportButton = button("Export session JSON", () => exportSession(target));
    const remove = button(recovery ? "Retry deletion" : "Delete session", async () => {
      if (actionBusy || reviewRequired) return;
      actionBusy = true;
      remove.disabled = true;
      cancel.disabled = true;
      exportButton.disabled = true;
      try {
        if (!pending) {
          // A list action targets its own row, even when another conversation is open.
          const snapshot = row ? row.snapshot : options.snapshot();
          const latest = snapshot?.sessions.find((value) => value.id === target.id);
          if (disposed) return;
          if (
            !latest ||
            latest.id !== target.id ||
            latest.version !== target.version ||
            latest.archived !== target.archived ||
            latest.summary
          )
            throw new AgentDeletionReviewError();
          if (blocked(target.id, snapshot)) throw new AgentDeletionReviewError();
          const candidate = prepareAgentSessionDeletion(target);
          persistDeletion(candidate);
          pending = candidate;
        }
        state.textContent =
          pending.phase === "archive"
            ? "Archiving and deleting this session…"
            : "Checking and deleting this session…";
        renderActions();
        options.changed();
        const receipt = await deleteAgentSessionHistory(pending, options.request, persistDeletion);
        clearDeletion();
        removeCachedSession(receipt.sessionId);
        options.deleted(receipt);
        dialog.close();
        options.announce(`Deleted ${target.title}. Applied diagram and source changes remain.`);
        await searchSessions();
        await options.refresh();
      } catch (error) {
        reviewRequired = agentDeletionNeedsReview(error);
        if (reviewRequired) {
          if (pending) clearDeletion();
          pending = undefined;
          void options.refresh();
        }
        state.textContent = `${error instanceof Error ? error.message : String(error)}${
          reviewRequired
            ? " Close this dialog and review the session before trying again."
            : pending
              ? " The result is unconfirmed. Retry checks the same deletion request; closing this dialog does not undo a request already accepted by the host."
              : ""
        }`;
      } finally {
        actionBusy = false;
        remove.disabled = reviewRequired;
        remove.textContent = pending ? "Retry deletion" : "Delete session";
        cancel.disabled = false;
        cancel.textContent = pending || reviewRequired ? "Close" : "Cancel";
        exportButton.disabled = false;
        renderActions();
        options.changed();
      }
    });
    remove.classList.add("agent-danger");
    dialog.append(
      heading,
      exact,
      explanation,
      archiveExplanation,
      state,
      exportButton,
      cancel,
      remove,
    );
    dialog.addEventListener("cancel", (event) => {
      if (actionBusy) event.preventDefault();
    });
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (deletionDialog === dialog) deletionDialog = undefined;
        if (!disposed && row) row.restoreFocus();
        else if (
          !disposed &&
          previous instanceof HTMLElement &&
          previous.isConnected &&
          !previous.hidden &&
          !previous.hasAttribute("disabled")
        )
          previous.focus();
        else if (!disposed)
          deleteButton.parentElement
            ?.querySelector<HTMLButtonElement>("button:not([hidden]):not(:disabled)")
            ?.focus();
      },
      { once: true },
    );
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  }
  function renderActions() {
    const session = options.session(),
      snapshot = options.snapshot(),
      busy = session && blocked(session.id, snapshot);
    sessionControls.hidden = !session;
    deleteButton.hidden = !session && !pendingDeletion;
    deleteButton.textContent = pendingDeletion ? "Check deletion…" : "Delete session…";
    deleteButton.disabled =
      actionBusy || (!pendingDeletion && (!snapshot || !!session?.summary || !!busy));
    deleteButton.title = pendingDeletion
      ? `Check the previously confirmed deletion of ${pendingDeletion.title}.`
      : busy
        ? "Resolve active, queued, and pending work before deleting this session."
        : !snapshot || session?.summary
          ? "Loading this session’s current state…"
          : "Delete this session’s local conversation history.";
    const signature = JSON.stringify([
      session?.id,
      session?.version,
      session?.archived,
      session?.summary,
      !!snapshot,
      busy,
      actionBusy,
      pendingDeletion?.sessionId,
    ]);
    if (signature === actionSignature) return;
    actionSignature = signature;
    actions.replaceChildren();
    if (!session) return;
    const archiveButton = button(
      session.archived ? "Restore session" : "Archive session",
      async () => {
        if (actionBusy) return;
        actionBusy = true;
        renderActions();
        const key = `archive:${session.id}:${session.version}:${!session.archived}`;
        try {
          await options.request<AgentSession>(
            `/sessions/${encodeURIComponent(session.id)}`,
            {
              requestId: requestId(key),
              expectedVersion: session.version,
              archived: !session.archived,
            },
            "PATCH",
          );
          pendingWrites.delete(key);
          await options.refresh();
          await searchSessions();
          options.announce(`${session.archived ? "Restored" : "Archived"} ${session.title}.`);
        } catch (error) {
          options.report(error);
        } finally {
          actionBusy = false;
          renderActions();
        }
      },
    );
    archiveButton.disabled =
      actionBusy ||
      !!pendingDeletion ||
      !snapshot ||
      !!session.summary ||
      (!session.archived && !!busy);
    actions.append(
      archiveButton,
      button("Export session JSON", () => exportSession(session)),
    );
    if (session.archived) {
      actions.append(
        node(
          "small",
          "Archived sessions stay readable. Restore this session to send another prompt.",
        ),
      );
    } else if (busy)
      actions.append(
        node(
          "small",
          "Resolve or stop active, queued, and pending proposal work before archiving.",
        ),
      );
  }
  return {
    controls,
    more,
    sessionControls,
    deleteButton,
    older,
    rows,
    acceptDetail,
    renderActions,
    get deletionPending() {
      return !!pendingDeletion;
    },
    exportSession,
    deletionBlock(sessionId: string) {
      if (actionBusy) return "A history action is in progress.";
      if (pendingDeletion)
        return pendingDeletion.sessionId === sessionId
          ? undefined
          : "Resolve the previous deletion first.";
      if (blocked(sessionId, options.snapshot()))
        return "Resolve active, queued, and pending work first.";
    },
    async deleteFromList(session: AgentSession, restoreFocus: () => void) {
      if (this.deletionBlock(session.id)) return;
      if (pendingDeletion) {
        confirmDelete(session, pendingDeletion, { restoreFocus });
        return;
      }
      actionBusy = true;
      renderActions();
      options.announce("Checking session history…");
      try {
        // List previews truncate titles and omit pending work. Confirm against the full targeted record.
        const snapshot = await options.request<AgentActivity>(
          `/sessions/${encodeURIComponent(session.id)}`,
        );
        if (disposed || !options.visible()) return;
        const full = snapshot.sessions.find((value) => value.id === session.id && !value.summary);
        if (!full || blocked(session.id, snapshot)) throw new AgentDeletionReviewError();
        confirmDelete(full, undefined, { snapshot, restoreFocus });
      } catch (error) {
        options.report(error);
      } finally {
        actionBusy = false;
        renderActions();
      }
    },
    isDeleting(sessionId?: string) {
      return !!sessionId && pendingDeletion?.sessionId === sessionId;
    },
    restorePending() {
      try {
        pendingDeletion = readAgentSessionDeletion(localStorage.getItem(options.storageKey()));
      } catch {
        pendingDeletion = undefined;
      }
      renderActions();
    },
    async loadRun(runId: string) {
      const selected = options.session(),
        epoch = historyEpoch;
      if (!selected || !history) return;
      try {
        const run = await options.request<AgentRun>(`/runs/${encodeURIComponent(runId)}`);
        if (disposed || epoch !== historyEpoch || run.sessionId !== selected.id || !history) return;
        const next = { ...history, runs: mergeAgentHistory(history.runs, [run]) };
        if (JSON.stringify(next).length > 12_000_000)
          throw new Error(
            "The displayed history reached its limit. Export this session to inspect the complete submitted contexts.",
          );
        loadedOlder = true;
        history = next;
        options.merged(history, false);
      } catch (error) {
        options.report(error);
      }
    },
    findSession(id: string) {
      return result?.sessions.find((value) => value.id === id);
    },
    matchesDraft(text: string) {
      return (
        archive.value !== "only" &&
        text.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())
      );
    },
    setFilter(value: string) {
      filter = value;
      result = undefined;
      more.hidden = true;
      if (filter === "drafts")
        searchStatus.textContent = "Unsubmitted drafts are stored in this browser.";
      options.changed();
      void searchSessions();
    },
    show() {
      if (!result) void searchSessions();
    },
    activityChanged() {
      if (options.visible() && result && !searchBusy && !result.hasMore) scheduleSearch();
    },
    reset() {
      historyEpoch++;
      historyBusy = false;
      history = undefined;
      loadedOlder = false;
      hasMore = false;
      nextCursor = undefined;
      historyLimit = false;
      renderOlder();
    },
    dispose() {
      disposed = true;
      searchEpoch++;
      historyEpoch++;
      clearTimeout(searchTimer);
      deletionDialog?.close();
    },
  };
}
