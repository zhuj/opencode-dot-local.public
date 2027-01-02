import { randomUUID } from "node:crypto";
import type {
  ModelSnapshot,
  PreparedChange,
  PreparedChangeDetails,
  PreparedChangeReadOptions,
  PreparedChangeReceipt,
  PreparedChangeResult,
} from "../contracts.js";
import {
  assertPreparedId,
  assertRequestId,
  parsePreparedReceipt,
  preparedDigest,
  preparedRequestHash,
} from "../prepared-changes.js";
import {
  type AgentContext,
  AgentError,
  type AgentProposal,
  type AgentProposalController,
  type AgentProposalStore,
  type AgentToolInput,
} from "./contracts.js";
import { type AgentOverlaySource, capturePreparedOverlay } from "./proposal-overlay.js";
import type { AgentProposalOverlay } from "./proposal-overlay-contracts.js";
import { boundedString, recordInput, requestId, validateAgentContext } from "./service.js";

/** The source service owns preparation, validation, write guards, recovery and receipts. */
export interface AgentProposalSource extends AgentOverlaySource {
  getPreparedChange(
    modelId: string,
    changeSetId: string,
    options?: PreparedChangeReadOptions,
  ): Promise<PreparedChangeDetails>;
  applyPreparedChanges(
    modelId: string,
    input: { changeSetId: string; requestId: string },
  ): Promise<PreparedChangeResult>;
  getChangeReceipt(modelId: string, requestId: string): Promise<PreparedChangeReceipt | null>;
  getModel(modelId: string): Promise<ModelSnapshot>;
}

/** Only the host's authoritative dot-local connection may supply these observations. */
export interface AgentProposalObservation {
  input: AgentToolInput;
  result: unknown;
  sessionId?: string;
  runId?: string;
  invocationId?: string;
  context?: AgentContext;
}
export interface AgentProposalFailureObservation extends Omit<AgentProposalObservation, "result"> {
  error: unknown;
}

export interface AgentProposalDetail {
  proposal: AgentProposal;
  details?: PreparedChangeDetails;
  previewError?: { code: string; message: string };
}

const MAX_PROPOSALS = 4096;
const mutablePreviewStates = new Set<AgentProposal["state"]>([
  "pending",
  "outdated",
  "expired",
  "unavailable",
]);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const clone = <T>(value: T): T => structuredClone(value);
const now = () => new Date().toISOString();
const withoutOverlay = ({ overlay: _overlay, ...proposal }: AgentProposal): AgentProposal =>
  proposal;
const errorInfo = (error: unknown): { code: string; message: string } => ({
  code:
    object(error) && typeof error.code === "string"
      ? error.code.slice(0, 100)
      : "PROPOSAL_SOURCE_UNAVAILABLE",
  message:
    error instanceof Error
      ? error.message.slice(0, 1000)
      : "The source outcome could not be verified.",
});

/** Summary rows may be budgeted differently. Bind review to the immutable intent. */
export function proposalReviewDigest(prepared: PreparedChange): string {
  return preparedDigest({
    contract: "editor-prepared-review-1",
    id: prepared.id,
    workspaceId: prepared.workspaceId,
    modelId: prepared.modelId,
    expectedRevision: prepared.expectedRevision,
    expectedChecksum: prepared.expectedChecksum,
    proposedRevision: prepared.proposedRevision,
    proposedChecksum: prepared.proposedChecksum,
    operationsDigest: prepared.operationsDigest,
    validationDigest: prepared.validationDigest,
    createdAt: prepared.createdAt,
    expiresAt: prepared.expiresAt,
  });
}

/** Different conversations reviewing the same native intent share one source identity. */
function sourceRequestId(proposal: AgentProposal): string {
  return `editor-agent-apply:${preparedRequestHash(proposal.prepared.workspaceId, proposal.modelId, proposal.changeSetId)}`;
}

function version(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1)
    throw new AgentError("INVALID_INPUT", "expectedVersion must be a positive integer.");
  return value as number;
}

function precommitState(code: string): AgentProposal["state"] | undefined {
  switch (code) {
    case "CONFLICT":
    case "PREPARED_CHANGE_INVALIDATED":
      return "outdated";
    case "PREPARED_CHANGE_EXPIRED":
      return "expired";
    case "PREPARED_CHANGE_NOT_FOUND":
    case "PREPARED_CHANGE_MISMATCH":
    case "PROPOSAL_REFERENCE_CHANGED":
      return "unavailable";
    default:
      return undefined;
  }
}

function observedProjection(
  value: unknown,
  receipt: PreparedChangeReceipt,
): PreparedChangeResult["projection"] | undefined {
  if (!object(value) || !["fresh", "pending", "unknown"].includes(String(value.status)))
    return undefined;
  if (
    value.revision !== undefined &&
    (!Number.isSafeInteger(value.revision) || value.revision !== receipt.revision)
  )
    return undefined;
  if (value.checksum !== undefined && value.checksum !== receipt.checksum) return undefined;
  if (
    value.status === "fresh" &&
    (value.revision !== receipt.revision || value.checksum !== receipt.checksum)
  )
    return undefined;
  return {
    status: value.status as PreparedChangeResult["projection"]["status"],
    ...(typeof value.revision === "number" ? { revision: value.revision } : {}),
    ...(typeof value.checksum === "string" ? { checksum: value.checksum } : {}),
    ...(typeof value.code === "string" ? { code: value.code.slice(0, 100) } : {}),
  };
}

/**
 * Review is an explicit editor action over existing native prepared intents. This
 * coordinator does not intercept arbitrary runtime writes or change runtime policy.
 * A missing receipt after uncertain dispatch never authorizes a second dispatch.
 */
export class AgentProposalCoordinator implements AgentProposalController {
  private readonly source: AgentProposalSource;
  private readonly store: AgentProposalStore;
  private readonly work = new Set<Promise<unknown>>();
  private readonly applying = new Set<string>();
  private closing = false;

  constructor(options: { source: AgentProposalSource; store: AgentProposalStore }) {
    this.source = options.source;
    this.store = options.store;
    this.store.atomic(() => {
      for (const proposal of this.store.list({ states: ["applying"], limit: MAX_PROPOSALS + 1 })) {
        this.update(proposal, {
          state: "outcome_unknown",
          error: {
            code: "PROPOSAL_INTERRUPTED",
            message:
              "The editor stopped while applying this proposal. Reconcile its durable receipt before any further action.",
          },
        });
      }
    });
  }

  private assertOpen(): void {
    if (this.closing)
      throw new AgentError("AGENT_CLOSING", "The proposal coordinator is stopping.", 503);
  }
  private async track<T>(action: () => Promise<T>): Promise<T> {
    this.assertOpen();
    const task = action();
    this.work.add(task);
    void task.then(
      () => this.work.delete(task),
      () => this.work.delete(task),
    );
    return task;
  }
  private required(id: string): AgentProposal {
    boundedString(id, "proposal ID", 128);
    const proposal = this.store.get(id);
    if (!proposal) throw new AgentError("PROPOSAL_NOT_FOUND", "The proposal was not found.", 404);
    return proposal;
  }
  private update(proposal: AgentProposal, patch: Partial<AgentProposal>): AgentProposal {
    const next = { ...proposal, ...patch, version: proposal.version + 1, updatedAt: now() };
    this.store.put(next);
    this.store.append(
      "proposal.changed",
      {
        id: next.id,
        version: next.version,
        state: next.state,
        modelId: next.modelId,
        changeSetId: next.changeSetId,
        ...(next.receipt ? { source: "committed" } : {}),
      },
      next.sessionId,
      next.runId,
    );
    return next;
  }
  private assertReference(proposal: AgentProposal, prepared: PreparedChange): void {
    if (
      prepared.modelId !== proposal.modelId ||
      prepared.id !== proposal.changeSetId ||
      proposalReviewDigest(prepared) !== proposal.reviewDigest
    )
      throw new AgentError(
        "PROPOSAL_REFERENCE_CHANGED",
        "The retained prepared intent no longer matches the reviewed reference. Prepare and review a new proposal.",
        409,
      );
  }
  private receiptFor(
    proposal: AgentProposal,
    value: PreparedChangeReceipt,
    expectedRequestId: string,
  ): PreparedChangeReceipt {
    const receipt = parsePreparedReceipt(value);
    const prepared = proposal.prepared;
    if (
      receipt.requestId !== expectedRequestId ||
      receipt.workspaceId !== prepared.workspaceId ||
      receipt.modelId !== proposal.modelId ||
      receipt.changeSetId !== proposal.changeSetId ||
      receipt.operationsDigest !== prepared.operationsDigest ||
      receipt.validationDigest !== prepared.validationDigest ||
      receipt.baseRevision !== prepared.expectedRevision ||
      receipt.baseChecksum !== prepared.expectedChecksum ||
      receipt.revision !== prepared.proposedRevision ||
      receipt.checksum !== prepared.proposedChecksum
    )
      throw new AgentError(
        "PROPOSAL_RECEIPT_MISMATCH",
        "The durable receipt does not identify this exact prepared intent. The source outcome requires investigation.",
        409,
      );
    return receipt;
  }
  private commitReceipt(
    id: string,
    value: PreparedChangeReceipt,
    request: string,
    projection?: PreparedChangeResult["projection"],
  ): AgentProposal {
    return this.store.atomic(() => {
      const proposal = this.required(id);
      const receipt = this.receiptFor(proposal, value, request);
      for (const current of this.store
        .list({ limit: MAX_PROPOSALS })
        .filter(
          (item) =>
            item.modelId === proposal.modelId &&
            item.changeSetId === proposal.changeSetId &&
            item.prepared.workspaceId === receipt.workspaceId,
        )) {
        this.receiptFor(current, receipt, request);
        const nextProjection =
          projection && projection.status !== "unknown"
            ? projection
            : (current.projection ?? projection ?? { status: "unknown" as const });
        if (
          current.state === "applied" &&
          preparedDigest(current.receipt ?? null) === preparedDigest(receipt) &&
          preparedDigest(current.projection ?? null) === preparedDigest(nextProjection)
        )
          continue;
        // A verified commit remains a fact even if a local review card was rejected.
        this.update(current, {
          state: "applied",
          applyRequestId: receipt.requestId,
          receipt: clone(receipt),
          projection: clone(nextProjection),
          error: undefined,
        });
      }
      return this.required(id);
    });
  }
  private failure(id: string, error: unknown, state: AgentProposal["state"]): AgentProposal {
    return this.store.atomic(() => {
      const proposal = this.required(id);
      if (proposal.receipt || proposal.state === "applied") return proposal;
      const nextState = proposal.state === "outcome_unknown" ? "outcome_unknown" : state;
      const nextError =
        proposal.state === "outcome_unknown" && state !== "outcome_unknown"
          ? (proposal.error ?? errorInfo(error))
          : errorInfo(error);
      if (
        proposal.state === nextState &&
        preparedDigest(proposal.error ?? null) === preparedDigest(nextError)
      )
        return proposal;
      return this.update(proposal, { state: nextState, error: nextError });
    });
  }

  list(options: { sessionId?: string } = {}): AgentProposal[] {
    this.assertOpen();
    recordInput(options, ["sessionId"]);
    if (options.sessionId !== undefined) boundedString(options.sessionId, "session ID", 128);
    return this.store.list({ ...options, limit: MAX_PROPOSALS, newest: true }).map(withoutOverlay);
  }

  private async readPreview(
    id: string,
    options: PreparedChangeReadOptions,
  ): Promise<AgentProposalDetail> {
    let proposal = this.required(id);
    let details: PreparedChangeDetails;
    try {
      details = await this.source.getPreparedChange(
        proposal.modelId,
        proposal.changeSetId,
        options,
      );
      this.assertReference(proposal, details.changeSet);
      if (mutablePreviewStates.has(proposal.state)) {
        let state: AgentProposal["state"] = "pending";
        let error: AgentProposal["error"];
        if (Date.parse(details.changeSet.expiresAt) <= Date.now()) {
          state = "expired";
          error = {
            code: "PREPARED_CHANGE_EXPIRED",
            message: "This prepared change expired. Prepare and review a new proposal.",
          };
        } else {
          const snapshot = await this.source.getModel(proposal.modelId);
          if (
            snapshot.document.revision !== proposal.prepared.expectedRevision ||
            snapshot.checksum !== proposal.prepared.expectedChecksum
          ) {
            state = "outdated";
            error = {
              code: "CONFLICT",
              message:
                "The target model changed after preparation. Prepare and review a new proposal.",
            };
          } else if (proposal.error?.code === "PREPARED_CHANGE_INVALIDATED") {
            state = "outdated";
            error = proposal.error;
          }
        }
        proposal = this.store.atomic(() => {
          const current = this.required(id);
          if (!mutablePreviewStates.has(current.state)) return current;
          if (
            current.state === state &&
            preparedDigest(current.error ?? null) === preparedDigest(error ?? null)
          )
            return current;
          return this.update(current, { state, error });
        });
      }
      return { proposal: this.required(id), details };
    } catch (error) {
      if (errorInfo(error).code === "INVALID_PAGE") throw error;
      proposal = this.store.atomic(() => {
        const current = this.required(id);
        if (!mutablePreviewStates.has(current.state)) return current;
        const nextError = errorInfo(error);
        const state = precommitState(nextError.code) ?? "unavailable";
        if (
          current.state === state &&
          preparedDigest(current.error ?? null) === preparedDigest(nextError)
        )
          return current;
        return this.update(current, { state, error: nextError });
      });
      return { proposal, previewError: errorInfo(error) };
    }
  }

  detail(
    id: string,
    options: { offset?: number; limit?: number; maxBytes?: number } = {},
  ): Promise<AgentProposalDetail> {
    return this.track(async () => {
      recordInput(options, ["offset", "limit", "maxBytes"]);
      for (const [key, value] of Object.entries(options))
        if (
          value !== undefined &&
          (!Number.isSafeInteger(value) || value < (key === "offset" ? 0 : 1))
        )
          throw new AgentError(
            "INVALID_INPUT",
            `${key} must be a ${key === "offset" ? "nonnegative" : "positive"} integer.`,
          );
      const proposal = this.required(id);
      // Receipt lookup precedes expiry/current-base reads. Preview retention is independent.
      if (!proposal.receipt && proposal.applyRequestId) await this.reconcileInternal(id);
      const review = await this.readPreview(id, { ...options, includeOperations: true });
      return { ...review, proposal: withoutOverlay(review.proposal) };
    });
  }

  overlay(id: string): Promise<AgentProposalOverlay> {
    return this.track(async () => {
      let proposal = this.required(id);
      if (!proposal.overlay) {
        const capture = await capturePreparedOverlay(
          this.source,
          proposal.prepared,
          proposal.context?.modelId === proposal.modelId ? proposal.context.viewId : undefined,
        );
        proposal = this.store.atomic(() => {
          const current = this.required(id);
          return current.overlay ? current : this.update(current, { overlay: capture });
        });
      }
      // Status and receipts can advance. The retained source geometry never does.
      if (!proposal.receipt && proposal.applyRequestId) await this.reconcileInternal(id);
      await this.readPreview(id, {});
      proposal = this.required(id);
      let currentSource: AgentProposalOverlay["currentSource"];
      try {
        const current = await this.source.getModel(proposal.modelId);
        currentSource = {
          revision: current.document.revision,
          checksum: current.checksum,
          observedAt: now(),
        };
      } catch {
        /* The capture remains historical evidence when current source is unavailable. */
      }
      return {
        proposalId: proposal.id,
        modelId: proposal.modelId,
        changeSetId: proposal.changeSetId,
        state: proposal.state,
        reviewDigest: proposal.reviewDigest,
        capture: clone(proposal.overlay!),
        ...(currentSource ? { currentSource } : {}),
        ...(proposal.receipt ? { receipt: clone(proposal.receipt) } : {}),
        ...(proposal.projection ? { projection: clone(proposal.projection) } : {}),
      };
    });
  }

  apply(
    id: string,
    input: { requestId: string; expectedVersion: number; reviewDigest: string },
  ): Promise<AgentProposal> {
    return this.track(async () => {
      recordInput(input, ["requestId", "expectedVersion", "reviewDigest"]);
      const key = requestId(input.requestId);
      const expectedVersion = version(input.expectedVersion);
      if (typeof input.reviewDigest !== "string" || !/^[a-f0-9]{64}$/.test(input.reviewDigest))
        throw new AgentError(
          "INVALID_INPUT",
          "reviewDigest must identify the exact reviewed proposal.",
        );
      const digest = preparedDigest({ id, expectedVersion, reviewDigest: input.reviewDigest });
      const claim = this.store.atomic(() => {
        const replay = this.store.admission("proposal.apply", key, digest);
        if (replay) return { proposal: this.required(replay), dispatch: false };
        const proposal = this.required(id);
        if (proposal.version !== expectedVersion || proposal.state !== "pending")
          throw new AgentError(
            "PROPOSAL_CHANGED",
            "The proposal changed or cannot be applied. Refresh its review.",
            409,
          );
        if (proposal.reviewDigest !== input.reviewDigest)
          throw new AgentError(
            "PROPOSAL_REVIEW_CHANGED",
            "The prepared intent does not match this review.",
            409,
          );
        const claimed = this.update(proposal, {
          state: "applying",
          applyRequestId: sourceRequestId(proposal),
          error: undefined,
        });
        this.store.remember("proposal.apply", key, digest, proposal.id);
        return { proposal: claimed, dispatch: true };
      });
      if (!claim.dispatch) return claim.proposal;
      const proposal = claim.proposal;
      const applyRequestId = proposal.applyRequestId!;
      this.applying.add(id);
      let dispatched = false;
      try {
        const receipt = await this.source.getChangeReceipt(proposal.modelId, applyRequestId);
        if (receipt) return this.commitReceipt(id, receipt, applyRequestId);
        const prepared = await this.source.getPreparedChange(
          proposal.modelId,
          proposal.changeSetId,
        );
        this.assertReference(proposal, prepared.changeSet);
        if (this.required(id).receipt) return this.required(id);
        dispatched = true;
        const result = await this.source.applyPreparedChanges(proposal.modelId, {
          changeSetId: proposal.changeSetId,
          requestId: applyRequestId,
        });
        return this.commitReceipt(id, result.receipt, applyRequestId, result.projection);
      } catch (error) {
        if (this.required(id).receipt) return this.required(id);
        try {
          const receipt = await this.source.getChangeReceipt(proposal.modelId, applyRequestId);
          if (receipt) return this.commitReceipt(id, receipt, applyRequestId);
        } catch (reconciliationError) {
          return this.failure(
            id,
            reconciliationError,
            dispatched ? "outcome_unknown" : "unavailable",
          );
        }
        return this.failure(
          id,
          error,
          precommitState(errorInfo(error).code) ?? (dispatched ? "outcome_unknown" : "unavailable"),
        );
      } finally {
        this.applying.delete(id);
      }
    });
  }

  reject(id: string, input: { requestId: string; expectedVersion: number }): AgentProposal {
    this.assertOpen();
    recordInput(input, ["requestId", "expectedVersion"]);
    const key = requestId(input.requestId);
    const expectedVersion = version(input.expectedVersion);
    const digest = preparedDigest({ id, expectedVersion });
    return this.store.atomic(() => {
      const replay = this.store.admission("proposal.reject", key, digest);
      if (replay) return this.required(replay);
      const proposal = this.required(id);
      if (proposal.version !== expectedVersion || !mutablePreviewStates.has(proposal.state))
        throw new AgentError(
          "PROPOSAL_CHANGED",
          "An applying, unresolved or committed proposal cannot be rejected. Refresh its status.",
          409,
        );
      const rejected = this.update(proposal, { state: "rejected", error: undefined });
      this.store.remember("proposal.reject", key, digest, id);
      return rejected;
    });
  }

  private async reconcileInternal(id: string): Promise<AgentProposal> {
    const proposal = this.required(id);
    if (proposal.receipt) return proposal;
    const request = proposal.applyRequestId ?? sourceRequestId(proposal);
    try {
      const receipt = await this.source.getChangeReceipt(proposal.modelId, request);
      if (receipt) return this.commitReceipt(id, receipt, request);
      const current = this.required(id);
      if (current.state === "outcome_unknown" || current.state === "applying") {
        if (this.applying.has(id)) return current;
        return this.failure(
          id,
          new AgentError(
            "RECEIPT_NOT_FOUND",
            "No completed receipt was found. This does not prove that source work was undone; explicit source recovery may be required.",
            409,
          ),
          "outcome_unknown",
        );
      }
      return (await this.readPreview(id, {})).proposal;
    } catch (error) {
      const current = this.required(id);
      if (current.receipt || current.state === "rejected") return current;
      return this.failure(
        id,
        error,
        current.state === "applying" || current.state === "outcome_unknown"
          ? "outcome_unknown"
          : "unavailable",
      );
    }
  }
  reconcile(id: string): Promise<AgentProposal> {
    return this.track(() => this.reconcileInternal(id));
  }

  private async register(
    modelId: string,
    changeSetId: string,
    observation: AgentProposalObservation,
  ): Promise<AgentProposal> {
    const details = await this.source.getPreparedChange(modelId, changeSetId);
    if (details.changeSet.modelId !== modelId || details.changeSet.id !== changeSetId)
      throw new AgentError(
        "PROPOSAL_REFERENCE_CHANGED",
        "The source returned a different prepared reference.",
        409,
      );
    const known = this.store
      .list({ limit: MAX_PROPOSALS })
      .find(
        (item) =>
          item.modelId === modelId &&
          item.changeSetId === changeSetId &&
          item.sessionId === observation.sessionId &&
          item.runId === observation.runId &&
          (observation.runId ? true : item.toolInvocationId === observation.invocationId),
      );
    if (known) {
      this.assertReference(known, details.changeSet);
      return known;
    }
    const overlay =
      this.source.preview && this.source.getModelProfile
        ? await capturePreparedOverlay(
            this.source,
            details.changeSet,
            observation.context?.modelId === modelId ? observation.context.viewId : undefined,
          )
        : undefined;
    return this.store.atomic(() => {
      const all = this.store.list({ limit: MAX_PROPOSALS + 1 });
      const existing = all.find(
        (item) =>
          item.modelId === modelId &&
          item.changeSetId === changeSetId &&
          item.sessionId === observation.sessionId &&
          item.runId === observation.runId &&
          (observation.runId ? true : item.toolInvocationId === observation.invocationId),
      );
      if (existing) {
        this.assertReference(existing, details.changeSet);
        return existing;
      }
      if (all.length >= MAX_PROPOSALS)
        throw new AgentError(
          "PROPOSAL_LIMIT",
          "This workspace reached its retained proposal limit.",
          429,
        );
      const at = now();
      const proposal: AgentProposal = {
        id: randomUUID(),
        kind: "prepared",
        modelId,
        changeSetId,
        prepared: clone(details.changeSet),
        reviewDigest: proposalReviewDigest(details.changeSet),
        state: "pending",
        version: 1,
        createdAt: at,
        updatedAt: at,
        ...(observation.sessionId ? { sessionId: observation.sessionId } : {}),
        ...(observation.runId ? { runId: observation.runId } : {}),
        ...(observation.invocationId ? { toolInvocationId: observation.invocationId } : {}),
        ...(observation.context ? { context: clone(observation.context) } : {}),
        ...(overlay ? { overlay } : {}),
      };
      this.store.put(proposal);
      this.store.append(
        "proposal.changed",
        { id: proposal.id, version: 1, state: proposal.state, modelId, changeSetId },
        proposal.sessionId,
        proposal.runId,
      );
      return proposal;
    });
  }

  private observedFailure(
    modelId: string,
    changeSetId: string,
    request: string,
    error: { code: string; message: string },
    state: AgentProposal["state"],
  ): AgentProposal[] {
    return this.store.atomic(() =>
      this.store
        .list({ limit: MAX_PROPOSALS })
        .filter(
          (item) =>
            item.modelId === modelId &&
            item.changeSetId === changeSetId &&
            !item.receipt &&
            (mutablePreviewStates.has(item.state) ||
              (item.state === "applying" && state === "outcome_unknown") ||
              (item.state === "outcome_unknown" && item.applyRequestId === request)),
        )
        .map((item) => {
          const nextState = item.state === "outcome_unknown" ? "outcome_unknown" : state;
          if (
            item.state === nextState &&
            item.applyRequestId === request &&
            preparedDigest(item.error ?? null) === preparedDigest(error)
          )
            return item;
          return this.update(item, { state: nextState, applyRequestId: request, error });
        }),
    );
  }

  observeTool(observation: AgentProposalObservation): Promise<AgentProposal[]> {
    return this.track(async () => {
      const { input, result } = observation;
      if (
        input.serverId !== "dot-local" ||
        !object(result) ||
        !object(result.structuredContent) ||
        (!observation.sessionId && !observation.invocationId)
      )
        return [];
      for (const key of ["sessionId", "runId", "invocationId"] as const)
        if (observation[key] !== undefined) boundedString(observation[key], key, 128);
      if (observation.runId && !observation.sessionId)
        throw new AgentError(
          "INVALID_PROPOSAL_ORIGIN",
          "A proposal run must identify its owning session.",
        );
      if (observation.context) validateAgentContext(observation.context);
      const args = input.arguments;
      const content = result.structuredContent;
      if (!object(args) || typeof args.modelId !== "string") return [];
      const modelId = boundedString(args.modelId, "model ID");
      let changeSetId: string | undefined;
      if (
        input.toolName === "diagram_preview_changes" &&
        args.prepare === true &&
        result.isError !== true
      ) {
        const preview = object(content.preview) ? content.preview : undefined;
        const reference =
          preview?.valid === true && object(preview.changeSet) ? preview.changeSet : undefined;
        if (reference?.modelId === modelId && typeof reference.id === "string")
          changeSetId = reference.id;
      } else if (input.toolName === "diagram_get_prepared_change" && result.isError !== true) {
        if (
          object(content.changeSet) &&
          content.changeSet.modelId === modelId &&
          content.changeSet.id === args.changeSetId &&
          typeof args.changeSetId === "string"
        )
          changeSetId = args.changeSetId;
      } else if (
        input.toolName === "diagram_apply_changes" ||
        input.toolName === "diagram_get_change_receipt"
      ) {
        if (
          typeof args.requestId !== "string" ||
          (input.toolName === "diagram_apply_changes" && typeof args.changeSetId !== "string")
        )
          return [];
        assertRequestId(args.requestId);
        // Never use a receipt supplied in tool text/structured content as write evidence.
        let receipt: PreparedChangeReceipt | null;
        try {
          receipt = await this.source.getChangeReceipt(modelId, args.requestId);
        } catch (error) {
          if (input.toolName !== "diagram_apply_changes") throw error;
          return this.observedFailure(
            modelId,
            args.changeSetId as string,
            args.requestId,
            errorInfo(error),
            "outcome_unknown",
          );
        }
        if (receipt) {
          const canonical = parsePreparedReceipt(receipt);
          if (
            canonical.modelId !== modelId ||
            canonical.requestId !== args.requestId ||
            (input.toolName === "diagram_apply_changes" &&
              canonical.changeSetId !== args.changeSetId)
          )
            throw new AgentError(
              "PROPOSAL_RECEIPT_MISMATCH",
              "The source receipt identifies a different tool request.",
              409,
            );
          try {
            await this.register(modelId, canonical.changeSetId, observation);
          } catch (error) {
            if (errorInfo(error).code !== "PREPARED_CHANGE_NOT_FOUND") throw error;
          }
          return this.store
            .list({ limit: MAX_PROPOSALS })
            .filter(
              (item) => item.modelId === modelId && item.changeSetId === canonical.changeSetId,
            )
            .map((item) =>
              this.commitReceipt(
                item.id,
                canonical,
                args.requestId as string,
                input.toolName === "diagram_apply_changes"
                  ? observedProjection(content.projection, canonical)
                  : undefined,
              ),
            );
        }
        if (
          input.toolName === "diagram_apply_changes" &&
          typeof args.changeSetId === "string" &&
          object(content.error)
        ) {
          const error = content.error;
          const code = typeof error.code === "string" ? error.code : "";
          const state =
            precommitState(code) ??
            (["COMMIT_OUTCOME_UNKNOWN", "SOURCE_RECOVERY_REQUIRED"].includes(code)
              ? "outcome_unknown"
              : undefined);
          if (state)
            return this.observedFailure(
              modelId,
              args.changeSetId,
              args.requestId,
              {
                code,
                message:
                  typeof error.message === "string"
                    ? error.message.slice(0, 1000)
                    : "The native prepared apply did not return a completed receipt.",
              },
              state,
            );
        }
        if (
          input.toolName === "diagram_apply_changes" &&
          typeof args.changeSetId === "string" &&
          object(content.receipt)
        )
          return this.observedFailure(
            modelId,
            args.changeSetId,
            args.requestId,
            {
              code: "RECEIPT_NOT_FOUND",
              message:
                "The tool reported a receipt that could not be reread from source. Reconcile the original request before further action.",
            },
            "outcome_unknown",
          );
        return [];
      }
      if (!changeSetId) return [];
      assertPreparedId(changeSetId);
      return [await this.register(modelId, changeSetId, observation)];
    });
  }

  /** A lost transport result is not a source error result and never implies rollback. */
  observeFailure(observation: AgentProposalFailureObservation): Promise<AgentProposal[]> {
    return this.track(async () => {
      const { input } = observation;
      const args = input.arguments;
      if (
        input.serverId !== "dot-local" ||
        input.toolName !== "diagram_apply_changes" ||
        errorInfo(observation.error).code !== "MCP_OUTCOME_UNKNOWN" ||
        (!observation.sessionId && !observation.invocationId) ||
        !object(args) ||
        typeof args.modelId !== "string" ||
        typeof args.changeSetId !== "string" ||
        typeof args.requestId !== "string"
      )
        return [];
      for (const key of ["sessionId", "runId", "invocationId"] as const)
        if (observation[key] !== undefined) boundedString(observation[key], key, 128);
      if (observation.runId && !observation.sessionId)
        throw new AgentError(
          "INVALID_PROPOSAL_ORIGIN",
          "A proposal run must identify its owning session.",
        );
      if (observation.context) validateAgentContext(observation.context);
      const modelId = boundedString(args.modelId, "model ID");
      const changeSetId = args.changeSetId;
      const request = args.requestId;
      assertPreparedId(changeSetId);
      assertRequestId(request);
      const matching = () =>
        this.store
          .list({ limit: MAX_PROPOSALS })
          .filter((item) => item.modelId === modelId && item.changeSetId === changeSetId);
      const known = matching();
      if (!known.length) return [];
      let issue = {
        code: "MCP_OUTCOME_UNKNOWN",
        message:
          "The prepared apply lost its transport result. No completed source receipt has been verified; reconcile the original request before further action.",
      };
      try {
        const receipt = await this.source.getChangeReceipt(modelId, request);
        if (receipt) {
          this.commitReceipt(known[0]!.id, receipt, request);
          return matching();
        }
      } catch (error) {
        issue = errorInfo(error);
      }
      return this.observedFailure(modelId, changeSetId, request, issue, "outcome_unknown");
    });
  }

  /** Await before closing the agent journal; source commits have no cancellation/undo promise. */
  async close(): Promise<void> {
    this.closing = true;
    await Promise.allSettled([...this.work]);
  }
}
