import type {
  AgentAttachmentReference,
  AgentCaptureScope,
  AgentContext,
} from "../agent/contracts.js";

export const AGENT_DRAFT_LIMIT = 32_000;
export const AGENT_DRAFT_COUNT = 20;
export const AGENT_DRAFT_TOTAL = 200_000;
export const AGENT_DRAFT_AGE = 7 * 24 * 60 * 60 * 1000;

/** Thinking is opt-in; malformed or older browser preferences leave it hidden. */
export function readAgentThinkingPreference(raw: string | null): boolean {
  return raw === "true";
}

/**
 * Workspace-scoped browser preferences for voice dictation. Defaults reproduce
 * the pre-settings behavior exactly: browser language, 3-second live chunks,
 * filler words kept. `chunkMs: null` is the explicit Off (whole-clip) choice.
 */
export interface AgentVoicePreferences {
  readonly language: string;
  readonly chunkMs: number | null;
  readonly stripFillers: boolean;
}

export const DEFAULT_AGENT_VOICE_PREFERENCES: AgentVoicePreferences = {
  language: "",
  chunkMs: 3000,
  stripFillers: false,
};

/** BCP-47-ish tags the host accepts as a transcription language hint. */
export const AGENT_VOICE_LANGUAGE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/;

const AGENT_VOICE_CHUNK_INTERVALS = [3000, 5000, 10000] as const;

/** Empty (after trimming) means Auto: use the browser language per slice. */
export function isValidAgentVoiceLanguage(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return normalized === "" || AGENT_VOICE_LANGUAGE_PATTERN.test(normalized);
}

/**
 * Parse stored voice preferences defensively: every malformed field falls back
 * to its default independently, so one bad value never discards the others.
 */
export function readAgentVoicePreferences(raw: string | null): AgentVoicePreferences {
  if (!raw) return { ...DEFAULT_AGENT_VOICE_PREFERENCES };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return { ...DEFAULT_AGENT_VOICE_PREFERENCES };
    const record = parsed as Record<string, unknown>;
    const language =
      typeof record.language === "string" ? record.language.trim().toLowerCase() : "";
    return {
      language: AGENT_VOICE_LANGUAGE_PATTERN.test(language) ? language : "",
      chunkMs:
        record.chunkMs === null
          ? null
          : typeof record.chunkMs === "number" &&
              AGENT_VOICE_CHUNK_INTERVALS.some((interval) => interval === record.chunkMs)
            ? record.chunkMs
            : DEFAULT_AGENT_VOICE_PREFERENCES.chunkMs,
      stripFillers: record.stripFillers === true,
    };
  } catch {
    return { ...DEFAULT_AGENT_VOICE_PREFERENCES };
  }
}

/** The optional canvas may initialize after session details arrive; its readiness must not block history rendering. */
export function canCaptureAgentViewport(probe?: () => boolean): boolean {
  try {
    return probe?.() ?? false;
  } catch {
    return false;
  }
}

export interface AgentPendingSubmission {
  requestId: string;
  sessionRequestId: string;
  profileId: string;
  sessionId?: string;
  prompt: string;
  context: AgentContext;
  skills?: string[];
  skillSets?: string[];
  attachments?: Array<string | AgentAttachmentReference>;
}

export interface AgentPendingSessionPreparation {
  requestId: string;
  profileId: string;
  title: string;
  context: AgentContext;
}
export interface AgentPendingModelChange {
  kind: "discover" | "select" | "configure";
  requestId: string;
  sessionId: string;
  expectedVersion: number;
  modelId?: string;
  variantId?: string;
}

export interface AgentDraft {
  id: string;
  sessionId?: string;
  profileId: string;
  context: AgentContext;
  text: string;
  skillIds: string[];
  skillSetIds?: string[];
  attachmentIds?: string[];
  /** Explicit acknowledgements of immutable capture digests, never source write guards. */
  historicalAttachments?: Record<string, string>;
  captureMode?: "view" | "viewport";
  updatedAt: number;
  pending?: AgentPendingSubmission;
  /** Session creation for model discovery does not submit the prompt. */
  sessionPreparation?: AgentPendingSessionPreparation;
  /** Retain the exact operation across a lost acknowledgement or reload. */
  pendingModel?: AgentPendingModelChange;
}

/** Only explicit host admission limits establish that a 429 rejected new work. */
export function isAgentAdmissionRejection(status: number, code?: string): boolean {
  if (status === 429)
    return [
      "QUEUE_FULL",
      "AGENT_HISTORY_FULL",
      "SESSION_LIMIT",
      "SESSION_TURN_LIMIT",
      "AGENT_BUSY",
    ].includes(code ?? "");
  return status >= 400 && status < 500 && status !== 408;
}

export function hasPendingAgentDraft(draft: Partial<AgentDraft>): boolean {
  return !!draft.pending || !!draft.sessionPreparation || !!draft.pendingModel;
}

const identifiers = (value: unknown, max: number) =>
  Array.isArray(value) &&
  value.length <= max &&
  value.every((id) => typeof id === "string" && id.length > 0 && id.length <= 500);
export function validAgentCaptureScope(value: unknown): value is AgentCaptureScope {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const scope = value as Partial<AgentCaptureScope>;
  return (
    scope.kind === "viewport" &&
    typeof scope.zoom === "number" &&
    Number.isFinite(scope.zoom) &&
    scope.zoom > 0 &&
    !!scope.bounds &&
    ["x", "y", "width", "height"].every((key) =>
      Number.isFinite(scope.bounds![key as keyof typeof scope.bounds]),
    ) &&
    scope.bounds.width > 0 &&
    scope.bounds.height > 0 &&
    (scope.filter === undefined ||
      (!!scope.filter &&
        identifiers(scope.filter.nodeIds, 1000) &&
        identifiers(scope.filter.edgeIds, 1000) &&
        (scope.filter.label === undefined ||
          (typeof scope.filter.label === "string" && scope.filter.label.length <= 500))))
  );
}
export function validAgentAttachmentReference(
  value: unknown,
): value is string | AgentAttachmentReference {
  if (typeof value === "string") return value.length > 0 && value.length <= 500;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const reference = value as Partial<AgentAttachmentReference>;
  return (
    typeof reference.id === "string" &&
    reference.id.length > 0 &&
    reference.id.length <= 500 &&
    (reference.policy === "current" || reference.policy === "historical") &&
    typeof reference.expectedDigest === "string" &&
    /^[a-f0-9]{64}$/.test(reference.expectedDigest)
  );
}
export function agentDraftAttachmentReferences(
  draft: Pick<AgentDraft, "attachmentIds" | "historicalAttachments">,
): Array<string | AgentAttachmentReference> {
  return (draft.attachmentIds ?? []).map((id) =>
    draft.historicalAttachments && Object.hasOwn(draft.historicalAttachments, id)
      ? { id, policy: "historical", expectedDigest: draft.historicalAttachments[id] }
      : id,
  );
}

export function validAgentContext(value: unknown): value is AgentContext {
  if (!value || typeof value !== "object") return false;
  const context = value as Record<string, unknown>;
  return (
    typeof context.modelId === "string" &&
    context.modelId.length > 0 &&
    context.modelId.length <= 500 &&
    typeof context.viewId === "string" &&
    context.viewId.length > 0 &&
    context.viewId.length <= 500 &&
    typeof context.revision === "number" &&
    Number.isSafeInteger(context.revision) &&
    context.revision >= 0 &&
    typeof context.checksum === "string" &&
    context.checksum.length <= 1000 &&
    typeof context.capturedAt === "string" &&
    Number.isFinite(Date.parse(context.capturedAt)) &&
    (context.freshness === "latest" || context.freshness === "exact") &&
    (context.scope === undefined || validAgentCaptureScope(context.scope)) &&
    (context.viewName === undefined ||
      (typeof context.viewName === "string" && context.viewName.length <= 1000)) &&
    ["nodeIds", "edgeIds"].every(
      (key) =>
        context[key] === undefined ||
        (Array.isArray(context[key]) &&
          (context[key] as unknown[]).length <= 1000 &&
          (context[key] as unknown[]).every((id) => typeof id === "string" && id.length <= 500)),
    )
  );
}

export function readAgentDrafts(raw: string | null, now = Date.now()): AgentDraft[] {
  if (!raw || raw.length > AGENT_DRAFT_TOTAL * 2) return [];
  try {
    const envelope: unknown = JSON.parse(raw);
    if (
      !envelope ||
      typeof envelope !== "object" ||
      !("version" in envelope) ||
      envelope.version !== 1 ||
      !("drafts" in envelope) ||
      !Array.isArray(envelope.drafts)
    )
      return [];
    const drafts: AgentDraft[] = [];
    for (const value of envelope.drafts.slice(0, AGENT_DRAFT_COUNT * 2)) {
      if (!value || typeof value !== "object") continue;
      const draft = value as Partial<AgentDraft>;
      if (
        typeof draft.id !== "string" ||
        draft.id.length > 500 ||
        typeof draft.profileId !== "string" ||
        draft.profileId.length > 500 ||
        !validAgentContext(draft.context) ||
        typeof draft.text !== "string" ||
        draft.text.length > AGENT_DRAFT_LIMIT ||
        !Array.isArray(draft.skillIds) ||
        draft.skillIds.length > 20 ||
        !draft.skillIds.every((id) => typeof id === "string" && id.length <= 500) ||
        (draft.skillSetIds !== undefined && !identifiers(draft.skillSetIds, 16)) ||
        (draft.attachmentIds !== undefined &&
          (!Array.isArray(draft.attachmentIds) ||
            draft.attachmentIds.length > 8 ||
            !draft.attachmentIds.every((id) => typeof id === "string" && id.length <= 500))) ||
        (draft.historicalAttachments !== undefined &&
          (!draft.historicalAttachments ||
            typeof draft.historicalAttachments !== "object" ||
            Array.isArray(draft.historicalAttachments) ||
            Object.entries(draft.historicalAttachments).length > 8 ||
            Object.entries(draft.historicalAttachments).some(
              ([id, digest]) =>
                !draft.attachmentIds?.includes(id) ||
                typeof digest !== "string" ||
                !/^[a-f0-9]{64}$/.test(digest),
            ))) ||
        (draft.captureMode !== undefined && !["view", "viewport"].includes(draft.captureMode)) ||
        typeof draft.updatedAt !== "number" ||
        !Number.isFinite(draft.updatedAt) ||
        (!hasPendingAgentDraft(draft) && draft.updatedAt < now - AGENT_DRAFT_AGE) ||
        draft.updatedAt > now + 60_000 ||
        (draft.sessionId !== undefined && typeof draft.sessionId !== "string")
      )
        continue;
      if (draft.sessionPreparation) {
        const preparation = draft.sessionPreparation;
        if (
          typeof preparation.requestId !== "string" ||
          !preparation.requestId ||
          preparation.requestId.length > 500 ||
          typeof preparation.profileId !== "string" ||
          preparation.profileId !== draft.profileId ||
          typeof preparation.title !== "string" ||
          preparation.title.length > 100 ||
          !validAgentContext(preparation.context)
        )
          continue;
      }
      if (draft.pendingModel) {
        const model = draft.pendingModel;
        if (
          !["discover", "select", "configure"].includes(model.kind) ||
          typeof model.requestId !== "string" ||
          !model.requestId ||
          model.requestId.length > 500 ||
          typeof model.sessionId !== "string" ||
          !model.sessionId ||
          model.sessionId !== draft.sessionId ||
          !Number.isSafeInteger(model.expectedVersion) ||
          model.expectedVersion < 1 ||
          (model.kind !== "discover" &&
            (typeof model.modelId !== "string" ||
              !model.modelId ||
              model.modelId.length > 512 ||
              model.modelId.includes("\0"))) ||
          (model.kind === "discover" && model.modelId !== undefined) ||
          (model.variantId !== undefined &&
            (model.kind !== "configure" ||
              typeof model.variantId !== "string" ||
              !model.variantId ||
              model.variantId.length > 512 ||
              model.variantId.includes("\0")))
        )
          continue;
      }
      if (draft.pending) {
        const pending = draft.pending;
        if (
          typeof pending.requestId !== "string" ||
          pending.requestId.length > 500 ||
          typeof pending.sessionRequestId !== "string" ||
          pending.sessionRequestId.length > 500 ||
          typeof pending.profileId !== "string" ||
          typeof pending.prompt !== "string" ||
          pending.prompt.length > 100_000 ||
          !validAgentContext(pending.context) ||
          (pending.skills !== undefined &&
            (!Array.isArray(pending.skills) ||
              pending.skills.length > 8 ||
              !pending.skills.every(
                (skill) => typeof skill === "string" && skill.length <= 500,
              ))) ||
          (pending.skillSets !== undefined && !identifiers(pending.skillSets, 16)) ||
          (pending.attachments !== undefined &&
            (!Array.isArray(pending.attachments) ||
              pending.attachments.length > 8 ||
              !pending.attachments.every(validAgentAttachmentReference))) ||
          (pending.sessionId !== undefined && typeof pending.sessionId !== "string")
        )
          continue;
      }
      drafts.push(draft as AgentDraft);
    }
    return boundAgentDrafts(drafts, now);
  } catch {
    return [];
  }
}

/** Pending admissions are retained before ordinary drafts, so reload cannot silently forget an uncertain request. */
export function boundAgentDrafts(drafts: AgentDraft[], now = Date.now()): AgentDraft[] {
  const unique = new Map<string, AgentDraft>();
  for (const draft of drafts) {
    if (
      (!hasPendingAgentDraft(draft) && draft.updatedAt < now - AGENT_DRAFT_AGE) ||
      draft.text.length > AGENT_DRAFT_LIMIT
    )
      continue;
    const previous = unique.get(draft.id);
    if (!previous || previous.updatedAt < draft.updatedAt) unique.set(draft.id, draft);
  }
  const ordered = [...unique.values()].sort(
    (a, b) =>
      Number(hasPendingAgentDraft(b)) - Number(hasPendingAgentDraft(a)) ||
      b.updatedAt - a.updatedAt,
  );
  const result: AgentDraft[] = [];
  let total = 0;
  for (const draft of ordered) {
    const size = JSON.stringify(draft).length;
    if (result.length >= AGENT_DRAFT_COUNT || total + size > AGENT_DRAFT_TOTAL) continue;
    result.push(draft);
    total += size;
  }
  return result;
}

export function sameAgentOrigin(a: AgentContext | undefined, b: AgentContext | undefined): boolean {
  return !!a && !!b && a.modelId === b.modelId && a.viewId === b.viewId;
}

export function agentOriginLabel(context: AgentContext): string {
  return context.viewName?.trim() || context.viewId;
}
