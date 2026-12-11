import type { AgentAttachmentDeletion, AgentDiagramAttachment } from "../agent/contracts.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
export const AGENT_ATTACHMENT_CLEANUP_LIMIT = 128;
const STORAGE_BYTES = 64 * 1024;
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value);
const validDigest = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface AgentAttachmentCleanupCandidate {
  id: string;
  /** A discarded draft ID is retained before its host lookup has completed. */
  digest?: string;
  requestId: string;
  createdAt: number;
  attempted: boolean;
}
export interface AgentAttachmentCleanupOptions {
  request: Request;
  /** The existing workspace draft key. Cleanup metadata uses a separate suffix. */
  storageKey(): string;
  referencedIds(): ReadonlySet<string>;
  report(error: unknown): void;
  announce(message: string): void;
  storage?: StorageAccess;
  /** Browser integration adds coordinated per-tab reservations before cleanup is enabled. */
  reservedIds?(): ReadonlySet<string>;
  changed?(): void;
}
export interface AgentAttachmentCleanupResult {
  removed: number;
  alreadyRemoved: number;
  inUse: number;
  protected: number;
  failed: number;
  retained: number;
}

const RESERVATION_TABS = 32,
  RESERVATION_IDS = 384,
  RESERVATION_TOTAL_BYTES = 512 * 1024;
interface ReferenceReservation {
  version: 1;
  tabId: string;
  ownerId: string;
  ids: string[];
}

/**
 * Separate keys prevent one tab's draft save from overwriting another tab's
 * protection. There is no expiry: a crashed tab can conservatively retain
 * references until that tab identity is restored and safely reclaimed.
 */
export class AgentAttachmentReferenceReservations {
  private claimed = false;
  constructor(
    private readonly options: {
      storage: StorageAccess;
      storageKey: string;
      tabId: string;
      ownerId: string;
      referencedIds(): ReadonlySet<string>;
      reclaim?: boolean;
    },
  ) {}
  private prefix() {
    return `${this.options.storageKey}:attachment-references:`;
  }
  private key() {
    return this.prefix() + this.options.tabId;
  }
  private read(raw: string, tabId: string): ReferenceReservation {
    if (raw.length > STORAGE_BYTES)
      throw new Error("A tab excerpt reservation exceeds its size limit.");
    const value: unknown = JSON.parse(raw);
    if (
      !object(value) ||
      value.version !== 1 ||
      value.tabId !== tabId ||
      !validId(tabId) ||
      !validId(value.ownerId) ||
      !Array.isArray(value.ids) ||
      value.ids.length > RESERVATION_IDS ||
      value.ids.some((id) => !validId(id))
    )
      throw new Error("A tab excerpt reservation cannot be read safely. Cleanup is paused.");
    return { version: 1, tabId, ownerId: value.ownerId, ids: [...new Set(value.ids as string[])] };
  }
  private records(): Array<{ key: string; raw: string; value: ReferenceReservation }> {
    const storage = this.options.storage,
      prefix = this.prefix();
    const keys = () => {
      const result: string[] = [];
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key?.startsWith(prefix)) result.push(key);
      }
      return result.sort();
    };
    const first = keys(),
      second = keys();
    if (JSON.stringify(first) !== JSON.stringify(second))
      throw new Error("Open-tab references are changing. Retry cleanup after they settle.");
    if (second.length > RESERVATION_TABS)
      throw new Error("Too many tab excerpt reservations are retained. Cleanup is paused.");
    let bytes = 0;
    return second.flatMap((key) => {
      const raw = storage.getItem(key);
      if (raw === null) return [];
      bytes += raw.length;
      if (bytes > RESERVATION_TOTAL_BYTES)
        throw new Error(
          "Tab excerpt reservations exceed their combined size limit. Cleanup is paused.",
        );
      return [{ key, raw, value: this.read(raw, key.slice(prefix.length)) }];
    });
  }
  sync(): void {
    const { storage, tabId, ownerId } = this.options;
    if (!validId(tabId) || !validId(ownerId))
      throw new Error("A tab excerpt reservation needs a stable browser identity.");
    const records = this.records(),
      existing = records.find((value) => value.key === this.key());
    if (existing && existing.value.ownerId !== ownerId && (this.claimed || !this.options.reclaim))
      throw new Error("Another live page owns this tab excerpt reservation. Cleanup is paused.");
    const ids = [...this.options.referencedIds()].sort();
    if (ids.length > RESERVATION_IDS || ids.some((id) => !validId(id)))
      throw new Error("This tab has too many or invalid excerpt references. Cleanup is paused.");
    const raw = JSON.stringify({ version: 1, tabId, ownerId, ids });
    if (
      (!existing && records.length >= RESERVATION_TABS) ||
      raw.length > STORAGE_BYTES ||
      records.reduce((total, value) => total + value.raw.length, 0) -
        (existing?.raw.length ?? 0) +
        raw.length >
        RESERVATION_TOTAL_BYTES
    )
      throw new Error("The tab excerpt reservation budget is full. Cleanup is paused.");
    // Avoid storage-event feedback between tabs when references have not changed.
    if (existing?.raw !== raw) storage.setItem(this.key(), raw);
    this.claimed = true;
  }
  protectedIds(): ReadonlySet<string> {
    this.sync();
    return new Set(this.records().flatMap((record) => record.value.ids));
  }
  release(): void {
    const raw = this.options.storage.getItem(this.key());
    if (raw !== null && this.read(raw, this.options.tabId).ownerId === this.options.ownerId)
      this.options.storage.removeItem(this.key());
    this.claimed = false;
  }
}

function readCandidates(raw: string | null): AgentAttachmentCleanupCandidate[] {
  if (raw === null) return [];
  if (raw.length > STORAGE_BYTES)
    throw new Error("The saved excerpt cleanup list exceeds its size limit.");
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw new Error("The saved excerpt cleanup list cannot be read.");
  }
  if (
    !object(envelope) ||
    envelope.version !== 1 ||
    !Array.isArray(envelope.candidates) ||
    envelope.candidates.length > AGENT_ATTACHMENT_CLEANUP_LIMIT
  )
    throw new Error("The saved excerpt cleanup list has an unsupported format.");
  const candidates = envelope.candidates.map((value) => {
    if (
      !object(value) ||
      !validId(value.id) ||
      !validId(value.requestId) ||
      (value.digest !== undefined && !validDigest(value.digest)) ||
      typeof value.createdAt !== "number" ||
      !Number.isFinite(value.createdAt) ||
      typeof value.attempted !== "boolean" ||
      (value.attempted && value.digest === undefined)
    )
      throw new Error("A saved excerpt cleanup reference is invalid. Cleanup is paused.");
    return {
      id: value.id,
      ...(typeof value.digest === "string" ? { digest: value.digest } : {}),
      requestId: value.requestId,
      createdAt: value.createdAt,
      attempted: value.attempted,
    };
  });
  if (new Set(candidates.map((value) => value.id)).size !== candidates.length)
    throw new Error("The saved excerpt cleanup list contains conflicting references.");
  return candidates;
}

/** Conservatively protect persisted drafts, including pending requests and older drafts. */
export function readProtectedAgentAttachmentIds(raw: string | null): ReadonlySet<string> {
  const ids = new Set<string>();
  if (raw === null) return ids;
  const invalid = () =>
    new Error("Saved draft references could not be inspected. Excerpt cleanup is paused.");
  if (raw.length > 400_000) throw invalid();
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw invalid();
  }
  if (
    !object(envelope) ||
    envelope.version !== 1 ||
    !Array.isArray(envelope.drafts) ||
    envelope.drafts.length > 40
  )
    throw invalid();
  const add = (values: unknown) => {
    if (values === undefined) return;
    if (!Array.isArray(values) || values.length > 8) throw invalid();
    for (const reference of values) {
      const id =
        typeof reference === "string" ? reference : object(reference) ? reference.id : undefined;
      if (typeof id !== "string" || !id || id.length > 500) throw invalid();
      ids.add(id);
    }
  };
  for (const draft of envelope.drafts) {
    if (!object(draft)) throw invalid();
    add(draft.attachmentIds);
    if (draft.pending !== undefined) {
      if (!object(draft.pending)) throw invalid();
      add(draft.pending.attachments);
    }
    if (draft.historicalAttachments !== undefined) {
      if (!object(draft.historicalAttachments)) throw invalid();
      add(Object.keys(draft.historicalAttachments));
    }
  }
  return ids;
}

/** No timer, constructor, reload, or remember operation dispatches a deletion. */
export class AgentAttachmentCleanupQueue {
  private active = false;
  private disposed = false;
  constructor(private readonly options: AgentAttachmentCleanupOptions) {}
  get busy(): boolean {
    return this.active;
  }
  private storage(): StorageAccess {
    return this.options.storage ?? localStorage;
  }
  private read(key: string): AgentAttachmentCleanupCandidate[] {
    return key ? readCandidates(this.storage().getItem(`${key}:attachment-cleanup`)) : [];
  }
  private save(key: string, candidates: AgentAttachmentCleanupCandidate[]): void {
    const raw = JSON.stringify({ version: 1, candidates });
    if (!key || candidates.length > AGENT_ATTACHMENT_CLEANUP_LIMIT || raw.length > STORAGE_BYTES)
      throw new Error(
        "The excerpt cleanup list is full. Clean the listed excerpts before adding more.",
      );
    this.storage().setItem(`${key}:attachment-cleanup`, raw);
  }
  private protectedIds(key: string): ReadonlySet<string> {
    return new Set([
      ...this.options.referencedIds(),
      ...readProtectedAgentAttachmentIds(this.storage().getItem(key)),
      ...(this.options.reservedIds?.() ?? []),
    ]);
  }
  entries(): AgentAttachmentCleanupCandidate[] {
    return this.read(this.options.storageKey());
  }
  inspect(): { count: number; available: number; protected: number; error?: string } {
    try {
      const key = this.options.storageKey(),
        candidates = this.read(key),
        protectedIds = this.protectedIds(key);
      const protectedCount = candidates.filter((candidate) =>
        protectedIds.has(candidate.id),
      ).length;
      return {
        count: candidates.length,
        available: candidates.length - protectedCount,
        protected: protectedCount,
      };
    } catch (error) {
      return { count: 0, available: 0, protected: 0, error: message(error) };
    }
  }
  private rememberReference(record: { id: string; digest?: string }): boolean {
    if (this.disposed) return false;
    try {
      if (!validId(record.id) || (record.digest !== undefined && !validDigest(record.digest)))
        throw new Error("Only a valid discarded excerpt reference can be queued for cleanup.");
      const key = this.options.storageKey(),
        candidates = this.read(key),
        existing = candidates.find((value) => value.id === record.id);
      if (existing) {
        if (
          existing.digest !== undefined &&
          record.digest !== undefined &&
          existing.digest !== record.digest
        )
          throw new Error(
            "The cleanup reference differs from its original capture. Inspect the saved excerpt before removing it.",
          );
        if (existing.digest === undefined && record.digest !== undefined) {
          existing.digest = record.digest;
          this.save(key, candidates);
          this.options.changed?.();
        }
        return true;
      }
      this.save(key, [
        ...candidates,
        {
          id: record.id,
          digest: record.digest,
          requestId: crypto.randomUUID(),
          createdAt: Date.now(),
          attempted: false,
        },
      ]);
      this.options.changed?.();
      return true;
    } catch (error) {
      this.options.report(
        new Error(
          `Excerpt ${record.id} remains retained on the host; its cleanup reference could not be saved. ${message(error)}`,
        ),
      );
      return false;
    }
  }
  remember(record: Pick<AgentDiagramAttachment, "id" | "digest">): boolean {
    if (!validDigest(record.digest)) {
      this.options.report("Only a verified host excerpt reference can be queued for cleanup.");
      return false;
    }
    return this.rememberReference(record);
  }
  private async resolveReference(
    key: string,
    candidate: AgentAttachmentCleanupCandidate,
  ): Promise<AgentAttachmentCleanupCandidate | undefined> {
    const record = await this.options.request<AgentDiagramAttachment>(
      `/attachments/${encodeURIComponent(candidate.id)}`,
    );
    if (record.id !== candidate.id || record.kind !== "subdiagram" || !validDigest(record.digest))
      throw new Error("The host returned a different or invalid excerpt reference.");
    if (this.disposed || this.options.storageKey() !== key) return;
    const candidates = this.read(key),
      current = candidates.find(
        (value) => value.id === candidate.id && value.requestId === candidate.requestId,
      );
    if (!current) return;
    if (current.digest !== undefined && current.digest !== record.digest)
      throw new Error("The cleanup reference differs from its original capture.");
    current.digest = record.digest;
    this.save(key, candidates);
    return current;
  }
  /** Persist discarded IDs before the first await; a failed host lookup can be retried explicitly after reload. */
  async rememberIds(ids: readonly string[]): Promise<void> {
    if (this.disposed || !ids.length) return;
    if (ids.length > AGENT_ATTACHMENT_CLEANUP_LIMIT || ids.some((id) => !validId(id))) {
      this.options.report("The discarded draft contains invalid excerpt references.");
      return;
    }
    const key = this.options.storageKey(),
      queued = [...new Set(ids)].filter((id) => this.rememberReference({ id }));
    let candidates: AgentAttachmentCleanupCandidate[];
    try {
      candidates = this.read(key).filter(
        (candidate) => queued.includes(candidate.id) && candidate.digest === undefined,
      );
    } catch (error) {
      this.options.report(error);
      return;
    }
    const results = await Promise.allSettled(
      candidates.map(async (candidate) => {
        try {
          await this.resolveReference(key, candidate);
        } catch (error) {
          if (
            error instanceof AgentHttpError &&
            error.status === 410 &&
            error.code === "ATTACHMENT_UNAVAILABLE"
          )
            this.forget(key, candidate);
          else
            throw new Error(
              `Excerpt ${candidate.id} remains queued for explicit cleanup; its capture could not be loaded. ${message(error)}`,
            );
        }
      }),
    );
    for (const result of results)
      if (result.status === "rejected") {
        const error = result.reason;
        this.options.report(error);
      }
    this.options.changed?.();
  }
  private forget(key: string, candidate: AgentAttachmentCleanupCandidate): void {
    // Read again after the request: another tab may have added cleanup candidates.
    this.save(
      key,
      this.read(key).filter(
        (value) => value.id !== candidate.id || value.requestId !== candidate.requestId,
      ),
    );
  }
  async cleanup(): Promise<AgentAttachmentCleanupResult> {
    const result: AgentAttachmentCleanupResult = {
      removed: 0,
      alreadyRemoved: 0,
      inUse: 0,
      protected: 0,
      failed: 0,
      retained: 0,
    };
    if (this.active || this.disposed) return result;
    this.active = true;
    this.options.changed?.();
    const key = this.options.storageKey();
    try {
      // New candidates added during this action await another explicit click.
      const selected = this.read(key);
      for (const candidate of selected) {
        if (this.disposed || key !== this.options.storageKey()) break;
        let candidates = this.read(key),
          current = candidates.find((value) => value.id === candidate.id);
        if (!current) continue;
        if (
          current.requestId !== candidate.requestId ||
          (candidate.digest !== undefined && current.digest !== candidate.digest)
        )
          continue;
        // Re-read live and persisted references immediately before each dispatch.
        if (this.protectedIds(key).has(candidate.id)) {
          result.protected++;
          continue;
        }
        if (current.digest === undefined) {
          try {
            await this.resolveReference(key, current);
          } catch (error) {
            if (
              error instanceof AgentHttpError &&
              error.status === 410 &&
              error.code === "ATTACHMENT_UNAVAILABLE"
            ) {
              this.forget(key, candidate);
              result.alreadyRemoved++;
              continue;
            }
            throw error;
          }
          if (this.disposed || key !== this.options.storageKey()) break;
          candidates = this.read(key);
          current = candidates.find(
            (value) => value.id === candidate.id && value.requestId === candidate.requestId,
          );
          if (!current) continue;
          if (!validDigest(current.digest))
            throw new Error("The excerpt digest remains unconfirmed. Cleanup is paused.");
          // Drafts may have changed while the read-only host lookup was pending.
          if (this.protectedIds(key).has(candidate.id)) {
            result.protected++;
            continue;
          }
        }
        current.attempted = true;
        this.save(key, candidates); // The retry identity must survive before a side effect is dispatched.
        try {
          const receipt = await this.options.request<AgentAttachmentDeletion>(
            `/attachments/${encodeURIComponent(candidate.id)}`,
            { requestId: candidate.requestId, expectedDigest: current.digest },
            "DELETE",
          );
          if (
            receipt.id !== candidate.id ||
            receipt.requestId !== candidate.requestId ||
            receipt.removed !== true
          )
            throw new Error(
              "The excerpt cleanup response is unconfirmed. Its original request identity is retained for retry.",
            );
          this.forget(key, candidate);
          result.removed++;
        } catch (error) {
          if (
            error instanceof AgentHttpError &&
            error.status === 409 &&
            error.code === "ATTACHMENT_IN_USE"
          ) {
            this.forget(key, candidate);
            result.inUse++;
          } else if (
            error instanceof AgentHttpError &&
            error.status === 410 &&
            error.code === "ATTACHMENT_UNAVAILABLE"
          ) {
            this.forget(key, candidate);
            result.alreadyRemoved++;
          } else throw error;
        }
      }
    } catch (error) {
      result.failed++;
      this.options.report(error);
    } finally {
      try {
        result.retained = this.read(key).length;
      } catch {
        result.retained = 0;
      }
      this.active = false;
      this.options.changed?.();
    }
    this.options.announce(
      `Excerpt cleanup: ${result.removed} removed, ${result.alreadyRemoved} already removed, ${result.inUse} retained by accepted runs, ${result.protected} referenced by drafts, ${result.retained} queued for a later cleanup${result.failed ? "; an operation failed or remains unconfirmed" : ""}.`,
    );
    return result;
  }
  dispose(): void {
    this.disposed = true;
  }
}

export function createAgentAttachmentCleanup(options: AgentAttachmentCleanupOptions) {
  const element = document.createElement("section");
  element.className = "agent-attachment-cleanup";
  const action = document.createElement("button");
  action.type = "button";
  action.className = "button secondary compact";
  const status = document.createElement("p");
  status.className = "agent-help";
  status.setAttribute("role", "status");
  element.append(action, status);
  let disposed = false,
    departed = false,
    lastSummary = "",
    reservationWorkspace = "",
    reservationError = "",
    reservationGeneration = 0,
    cachedPage = false;
  let reservation: AgentAttachmentReferenceReservations | undefined,
    releaseLock: (() => void) | undefined,
    reservationReady = false;
  const lifetime = new AbortController();
  function releaseReservation() {
    reservationGeneration++;
    try {
      reservation?.release();
    } catch (error) {
      options.report(error); /* Preserve unreadable reservations rather than guessing ownership. */
    }
    reservation = undefined;
    releaseLock?.();
    releaseLock = undefined;
    reservationWorkspace = "";
    reservationReady = false;
  }
  function reserveReferences(): ReadonlySet<string> {
    if (departed) throw new Error("This page is closing. Excerpt cleanup is paused.");
    const workspace = options.storageKey();
    if (!workspace) return new Set();
    if (reservationWorkspace !== workspace) {
      releaseReservation();
      reservationWorkspace = workspace;
      reservationError = "";
      const generation = reservationGeneration,
        identityKey = `${workspace}:attachment-tab-id`,
        ownerId = crypto.randomUUID();
      // Publish protection synchronously before the asynchronous lock claim.
      // This per-page key is never a reusable session identity: another page
      // cannot reclaim it while its initial lock callback is still pending.
      const provisional = new AgentAttachmentReferenceReservations({
        storage: options.storage ?? localStorage,
        storageKey: workspace,
        tabId: `publishing-${crypto.randomUUID()}`,
        ownerId,
        referencedIds: options.referencedIds,
      });
      reservation = provisional;
      // A duplicated tab may copy sessionStorage. An exclusive Web Lock proves
      // whether this identity can be reclaimed, or needs a fresh tab ID.
      const acquire = async (tabId: string, attempt = 0): Promise<void> => {
        if (!navigator.locks)
          throw new Error(
            "This browser cannot coordinate open-tab excerpt references. Cleanup is unavailable.",
          );
        await navigator.locks.request(
          `dot-local:attachment-tab:${workspace}:${tabId}`,
          { ifAvailable: true },
          async (lock) => {
            if (disposed || generation !== reservationGeneration) return;
            if (!lock) {
              if (attempt >= 3)
                throw new Error(
                  "Open-tab excerpt references could not be coordinated. Cleanup is paused.",
                );
              const fresh = crypto.randomUUID();
              sessionStorage.setItem(identityKey, fresh);
              await acquire(fresh, attempt + 1);
              return;
            }
            const claimed = new AgentAttachmentReferenceReservations({
              storage: options.storage ?? localStorage,
              storageKey: workspace,
              tabId,
              ownerId,
              referencedIds: options.referencedIds,
              reclaim: true,
            });
            claimed.sync(); // Publish the claimed record before removing temporary protection.
            reservation = claimed;
            provisional.release();
            reservationReady = true;
            const released = new Promise<void>((resolve) => {
              releaseLock = resolve;
            });
            render();
            await released;
          },
        );
      };
      try {
        provisional.sync();
        const stored = sessionStorage.getItem(identityKey),
          tabId =
            validId(stored) && !stored.startsWith("publishing-") ? stored : crypto.randomUUID();
        sessionStorage.setItem(identityKey, tabId);
        void acquire(tabId).catch((error) => {
          if (!disposed && generation === reservationGeneration) {
            reservationReady = false;
            reservationError = message(error);
            render();
          }
        });
      } catch (error) {
        reservationError = message(error);
      }
    }
    const protectedIds = reservation?.protectedIds();
    if (reservationError) throw new Error(reservationError);
    if (!reservationReady || !protectedIds)
      throw new Error("Coordinating open-tab excerpt references before cleanup…");
    return protectedIds;
  }
  const queue = new AgentAttachmentCleanupQueue({
    ...options,
    reservedIds: reserveReferences,
    changed() {
      options.changed?.();
      render();
    },
    announce(value) {
      lastSummary = value;
      options.announce(value);
      render();
    },
  });
  function render() {
    if (disposed || departed) return;
    const value = queue.inspect();
    element.hidden = !value.count && !value.error && !lastSummary;
    action.textContent = queue.busy
      ? "Cleaning abandoned excerpts…"
      : `Clean abandoned excerpts (${value.available})`;
    action.disabled = queue.busy || !value.available || !!value.error;
    status.textContent =
      value.error ??
      (lastSummary ||
        (value.protected
          ? `${value.protected} queued excerpts are still referenced by a draft or pending submission.`
          : "Remove only excerpts discarded from drafts. Accepted-run history is checked by the host."));
  }
  action.addEventListener(
    "click",
    () => {
      void queue.cleanup();
    },
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "storage",
    (event) => {
      const key = options.storageKey();
      if (
        event.key === key ||
        event.key === `${key}:attachment-cleanup` ||
        event.key?.startsWith(`${key}:attachment-references:`) ||
        event.key === null
      )
        render();
    },
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "pagehide",
    (event) => {
      cachedPage = event.persisted;
      if (!cachedPage) {
        departed = true;
        releaseReservation();
      }
    },
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "pageshow",
    () => {
      cachedPage = false;
      departed = false;
      render();
    },
    { signal: lifetime.signal },
  );
  render();
  return {
    element,
    render,
    remember(record: Pick<AgentDiagramAttachment, "id" | "digest">) {
      return queue.remember(record);
    },
    rememberIds(ids: readonly string[]) {
      return queue.rememberIds(ids);
    },
    dispose() {
      disposed = true;
      lifetime.abort();
      if (!cachedPage) releaseReservation();
      queue.dispose();
      element.remove();
    },
  };
}
