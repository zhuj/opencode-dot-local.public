import { randomUUID } from "node:crypto";
import {
  type ChangeSet,
  DomainError,
  type ModelDocument,
  type ModelRepository,
  type ModelSnapshot,
  type PreparedChangePreview,
  type PreparedChangeResult,
  type PreviewResult,
  type Profile,
  type ViewSourceObservation,
} from "../contracts.js";
import { parseChangeSet, parseDocument } from "../domain.js";
import { parseInput } from "../profiles.js";
import type { ViewQueryRunner } from "../view-source-evaluation.js";
import { BoundedViewCache } from "./bounded-cache.js";
import type {
  ViewEvolutionStatus,
  ViewReconciliationActivity,
  ViewReconciliationApplied,
  ViewReconciliationApplyRequest,
  ViewReconciliationPlan,
  ViewReconciliationReceipt,
  ViewReconciliationRequest,
} from "./contracts.js";
import { describeViewDifferences } from "./differences.js";
import { viewReconciliationApplySchema, viewReconciliationRequestSchema } from "./index.js";
import { type StoredViewPlan, ViewEvolutionJournal, type ViewUpdateIntent } from "./journal.js";
import { planOneView } from "./planner.js";
import { hasOpaqueViewQuery } from "./query-dependencies.js";
import {
  evolutionDigest,
  generationFingerprint,
  membershipFingerprint,
  resolveViewGeneration,
  semanticFingerprint,
} from "./state.js";

interface Hooks {
  repository: ModelRepository;
  runner: ViewQueryRunner;
  observe(id: string): Promise<ViewSourceObservation>;
  profile(document: ModelDocument): Profile;
  apply(id: string, change: ChangeSet, reviewProfileDigest: string): Promise<ModelSnapshot>;
  preview(id: string, change: ChangeSet): Promise<PreviewResult>;
  prepare(
    id: string,
    change: ChangeSet,
    reviewProfileDigest: string,
  ): Promise<PreparedChangePreview>;
  applyPrepared(
    id: string,
    request: { changeSetId: string; requestId: string },
  ): Promise<PreparedChangeResult>;
}
interface Check {
  token: string;
  at: string;
  status: "current" | "updates" | "blocked";
  planId?: string;
  message?: string;
}
const planTtl = 15 * 60_000;
const key = (modelId: string, viewId: string) => JSON.stringify([modelId, viewId]);
const opaque = hasOpaqueViewQuery;
const enabledAutomaticViews = (snapshot: ModelSnapshot) =>
  Object.values(snapshot.document.views).filter(
    (view) => view.generation?.policy === "automatic" && !view.generation.paused,
  );
const remember = <T>(values: Map<string, T>, id: string, value: T, maximum = 2048) => {
  values.delete(id);
  values.set(id, value);
  while (values.size > maximum) values.delete(values.keys().next().value!);
};

/** One shared execution path for HTTP/MCP review, opt-in updates, idempotency, and exact reversal. */
export class ViewEvolutionRuntime {
  private readonly journal: ViewEvolutionJournal;
  private readonly plans = new BoundedViewCache<StoredViewPlan>(16, 64 * 1024 * 1024);
  private readonly receipts = new BoundedViewCache<ViewReconciliationReceipt>(32, 64 * 1024 * 1024);
  private readonly flights = new Map<string, Promise<ViewReconciliationApplied>>();
  private readonly checks = new Map<string, Check>();
  private readonly observed = new Map<string, string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly editors = new Map<string, Map<string, number>>();
  private readonly automatic = new Map<string, { controller: AbortController; enabled: boolean }>();
  private readonly automaticApplying = new Set<string>();
  private readonly background = new Set<Promise<void>>();
  private readonly retries = new Map<string, number>();
  private readonly lifetime = new AbortController();
  constructor(private readonly hooks: Hooks) {
    this.journal = new ViewEvolutionJournal(hooks.repository);
  }
  private token(snapshot: ModelSnapshot, profile: Profile, viewId: string): string {
    const view = snapshot.document.views[viewId]!;
    return evolutionDigest({
      semantic: semanticFingerprint(snapshot.document),
      profile: evolutionDigest(profile),
      generation: generationFingerprint(view),
      membership: membershipFingerprint(view),
      ...(opaque(view) ? { revision: snapshot.document.revision } : {}),
    });
  }
  async plan(
    modelId: string,
    input: ViewReconciliationRequest,
    options: { signal?: AbortSignal } = {},
  ): Promise<ViewReconciliationPlan> {
    const request = parseInput(
      viewReconciliationRequestSchema,
      input,
      "VIEW_UPDATE_INVALID",
      "The view update request is invalid.",
    ) as ViewReconciliationRequest;
    const signal = options.signal
      ? AbortSignal.any([options.signal, this.lifetime.signal])
      : this.lifetime.signal;
    signal.throwIfAborted();
    const observation = await this.hooks.observe(modelId),
      base = observation.snapshot;
    if (
      request.expectedRevision !== undefined &&
      (request.expectedRevision !== base.document.revision ||
        request.expectedChecksum !== base.checksum)
    )
      throw new DomainError(
        "CONFLICT",
        "The model changed before checking updates. Reload and check again.",
        [],
        409,
      );
    const profile = this.hooks.profile(base.document),
      context = { now: Math.floor(Date.now() / 1000) };
    for (const viewId of request.viewIds)
      if (!Object.hasOwn(base.document.views, viewId))
        throw new DomainError("view_not_found", `View ${viewId} was not found.`, [], 404);
    const views = [];
    for (const viewId of request.viewIds)
      views.push(
        await planOneView(
          observation,
          profile,
          viewId,
          request,
          this.hooks.runner,
          context,
          signal,
        ),
      );
    signal.throwIfAborted();
    const plan: ViewReconciliationPlan = {
      id: randomUUID(),
      modelId,
      expiresAt: new Date(Date.now() + planTtl).toISOString(),
      complete: views.every((view) => view.status === "ready"),
      guards: {
        revision: base.document.revision,
        checksum: base.checksum,
        profileDigest: evolutionDigest(profile),
        semanticDigest: semanticFingerprint(base.document),
        viewDigests: Object.fromEntries(
          request.viewIds.map((id) => [id, evolutionDigest(base.document.views[id])]),
        ),
      },
      views,
      operations: views.flatMap((view) => view.operations),
    };
    await this.rememberPlan({ version: 1, plan, base });
    for (const view of views)
      remember(this.checks, key(modelId, view.viewId), {
        token: this.token(base, profile, view.viewId),
        at: new Date().toISOString(),
        status:
          view.status === "blocked" ? "blocked" : view.operations.length ? "updates" : "current",
        planId: plan.id,
        ...(view.error ? { message: view.error.message } : {}),
      });
    return structuredClone(plan);
  }
  private async rememberPlan(stored: StoredViewPlan): Promise<void> {
    if (Buffer.byteLength(JSON.stringify(stored)) > 64 * 1024 * 1024)
      throw new DomainError(
        "VIEW_UPDATE_JOURNAL_LIMIT",
        "This preview is too large for one bounded recovery record. Review fewer views together.",
        [],
        413,
      );
    await this.journal.write("plan", stored.plan.modelId, stored.plan.id, stored);
    await this.journal.prunePlans(stored.plan.modelId);
    this.plans.set(stored.plan.id, structuredClone(stored));
  }
  async apply(
    modelId: string,
    input: ViewReconciliationApplyRequest,
    automatic = false,
  ): Promise<ViewReconciliationApplied> {
    const request = parseInput(
      viewReconciliationApplySchema,
      input,
      "VIEW_UPDATE_INVALID",
      "The view update apply request is invalid.",
    );
    const identity = key(modelId, request.requestId),
      payloadHash = evolutionDigest({
        planId: request.planId,
        viewIds: request.viewIds && [...request.viewIds].sort(),
      });
    const active = this.flights.get(identity);
    if (active)
      return active.then((result) => {
        if (result.receipt.payloadHash !== payloadHash)
          throw new DomainError(
            "VIEW_UPDATE_REQUEST_REUSED",
            "This request ID belongs to a different update.",
            [],
            409,
          );
        return { ...result, replayed: true };
      });
    const promise = this.applyOnce(modelId, request, payloadHash, automatic).finally(() =>
      this.flights.delete(identity),
    );
    this.flights.set(identity, promise);
    return promise;
  }
  private async applyOnce(
    modelId: string,
    request: ViewReconciliationApplyRequest,
    payloadHash: string,
    automatic: boolean,
  ): Promise<ViewReconciliationApplied> {
    const existing = await this.getReceipt(modelId, request.requestId);
    if (existing) {
      if (existing.payloadHash !== payloadHash)
        throw new DomainError(
          "VIEW_UPDATE_REQUEST_REUSED",
          "This request ID belongs to a different update.",
          [],
          409,
        );
      return {
        snapshot: (await this.hooks.observe(modelId)).snapshot,
        receipt: existing,
        replayed: true,
      };
    }
    const prior = await this.journal.read<ViewUpdateIntent>("intent", modelId, request.requestId);
    if (prior) {
      if (
        prior.modelId !== modelId ||
        prior.requestId !== request.requestId ||
        prior.payloadHash !== payloadHash
      )
        throw new DomainError(
          "VIEW_UPDATE_REQUEST_REUSED",
          "This request ID belongs to a different update.",
          [],
          409,
        );
      const recovered = await this.recover(prior);
      if (recovered) return recovered;
    }
    const stored =
      this.plans.get(request.planId) ??
      (await this.journal.read<StoredViewPlan>("plan", modelId, request.planId));
    if (
      stored?.version !== 1 ||
      stored.plan.id !== request.planId ||
      stored.plan.modelId !== modelId
    )
      throw new DomainError(
        "VIEW_UPDATE_PLAN_MISSING",
        "The update preview is unavailable. Check for updates again.",
        [],
        404,
      );
    if (Date.parse(stored.plan.expiresAt) < Date.now())
      throw new DomainError(
        "VIEW_UPDATE_PLAN_EXPIRED",
        "This update preview expired. Check for updates again.",
        [],
        409,
      );
    const requested =
      request.viewIds ??
      stored.plan.views.filter((view) => view.status === "ready").map((view) => view.viewId);
    if (!requested.length)
      throw new DomainError(
        "VIEW_UPDATE_BLOCKED",
        "There are no complete view updates to apply.",
        [],
        409,
      );
    const selected = requested.map((id) => stored.plan.views.find((view) => view.viewId === id));
    if (selected.some((view) => view?.status !== "ready"))
      throw new DomainError(
        "VIEW_UPDATE_BLOCKED",
        "A selected view is blocked or was not in this preview.",
        [],
        409,
      );
    const current = (await this.hooks.observe(modelId)).snapshot,
      profile = this.hooks.profile(current.document);
    this.assertGuards(stored.plan, current, profile);
    const operations = selected.flatMap((view) => view!.operations);
    // Stored plans are data, not an alternate semantic mutation interface.
    if (
      operations.some(
        (operation) =>
          operation.kind !== "restoreViewState" ||
          !requested.includes(operation.viewId) ||
          evolutionDigest(operation.view) !==
            evolutionDigest(selected.find((view) => view?.viewId === operation.viewId)?.after),
      )
    )
      throw new DomainError(
        "VIEW_UPDATE_PLAN_INVALID",
        "The saved update contains unexpected operations. Recheck the view.",
      );
    const change: ChangeSet = {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations,
    };
    let proposed = current,
      preparedId: string | undefined;
    if (operations.length) {
      parseChangeSet(change);
      const preview = await this.hooks.preview(modelId, change);
      if (!preview.valid || !preview.snapshot)
        throw new DomainError(
          "VIEW_UPDATE_INVALID",
          "The reviewed update is no longer valid.",
          preview.diagnostics,
          409,
        );
      proposed = preview.snapshot;
      if (this.hooks.repository.prepareChanges && this.hooks.repository.applyPreparedChanges) {
        const prepared = await this.hooks.prepare(
          modelId,
          change,
          stored.plan.guards.profileDigest,
        );
        if (!prepared.valid || !prepared.changeSet)
          throw new DomainError(
            "VIEW_UPDATE_INVALID",
            "The update could not be prepared.",
            prepared.diagnostics,
            409,
          );
        if (prepared.changeSet.proposedChecksum !== proposed.checksum)
          throw new DomainError(
            "CONFLICT",
            "The prepared result changed. Check updates again.",
            [],
            409,
          );
        preparedId = prepared.changeSet.id;
      }
    }
    const intent: ViewUpdateIntent = {
      version: 1,
      modelId,
      requestId: request.requestId,
      payloadHash,
      planId: request.planId,
      viewIds: [...requested].sort(),
      before: current,
      proposed,
      change,
      ...(preparedId ? { preparedId } : {}),
      durableRequestId: `view-update-${evolutionDigest([modelId, request.requestId])}`,
      recordedAt: new Date().toISOString(),
      profileDigest: evolutionDigest(profile),
      reservedReceiptBytes: 0,
      ...(stored.revertedReceiptId ? { revertedReceiptId: stored.revertedReceiptId } : {}),
      ...(automatic ? { automatic: true } : {}),
    };
    intent.reservedReceiptBytes =
      Buffer.byteLength(JSON.stringify(this.createReceipt(intent, proposed))) + 1024;
    if (intent.reservedReceiptBytes > 64 * 1024 * 1024)
      throw new DomainError(
        "VIEW_UPDATE_JOURNAL_LIMIT",
        "This update is too large for one bounded recovery receipt. Review fewer views together.",
        [],
        413,
      );
    await this.journal.write("intent", modelId, request.requestId, intent);
    return this.commitIntent(intent);
  }
  private async commitIntent(intent: ViewUpdateIntent): Promise<ViewReconciliationApplied> {
    let after = intent.before;
    if (intent.change.operations.length) {
      if (intent.preparedId) {
        const result = await this.hooks.applyPrepared(intent.modelId, {
          changeSetId: intent.preparedId,
          requestId: intent.durableRequestId,
        });
        // A durable commit is success even if refreshing its disposable projection fails afterwards.
        const observed = await this.hooks
          .observe(intent.modelId)
          .then((value) => value.snapshot)
          .catch(() => undefined);
        after =
          observed?.checksum === result.receipt.checksum
            ? observed
            : {
                ...intent.proposed,
                checksum: result.receipt.checksum,
                document: { ...intent.proposed.document, revision: result.receipt.revision },
                persistence: {
                  source: "committed",
                  index: result.projection.status === "fresh" ? "fresh" : "pending",
                },
              };
      } else after = await this.hooks.apply(intent.modelId, intent.change, intent.profileDigest);
    } else {
      const current = (await this.hooks.observe(intent.modelId)).snapshot;
      if (
        current.checksum !== intent.before.checksum ||
        current.document.revision !== intent.before.document.revision
      )
        throw new DomainError(
          "CONFLICT",
          "The model changed after review. Check updates again.",
          [],
          409,
        );
      if (intent.profileDigest !== evolutionDigest(this.hooks.profile(current.document)))
        throw new DomainError(
          "CONFLICT",
          "The model rules changed after this review. Check updates again.",
          [],
          409,
        );
      after = current;
    }
    return this.complete(intent, after, false);
  }
  private createReceipt(intent: ViewUpdateIntent, after: ModelSnapshot): ViewReconciliationReceipt {
    return {
      id: intent.requestId,
      requestId: intent.requestId,
      planId: intent.planId,
      modelId: intent.modelId,
      viewIds: intent.viewIds,
      payloadHash: intent.payloadHash,
      changed: intent.change.operations.length > 0,
      recordedAt: intent.recordedAt,
      before: intent.before,
      after,
      inverse: intent.viewIds.map((viewId) => ({
        kind: "restoreViewState",
        viewId,
        view: structuredClone(intent.before.document.views[viewId] ?? null),
      })),
      ...(intent.revertedReceiptId ? { revertedReceiptId: intent.revertedReceiptId } : {}),
      ...(intent.automatic ? { automatic: true } : {}),
    };
  }
  private async complete(
    intent: ViewUpdateIntent,
    after: ModelSnapshot,
    replayed: boolean,
  ): Promise<ViewReconciliationApplied> {
    const receipt = this.createReceipt(intent, after);
    try {
      receipt.persistence = (await this.journal.write("receipt", intent.modelId, intent.requestId, {
        ...receipt,
        persistence: "durable",
      }))
        ? "durable"
        : "memory";
    } catch {
      receipt.persistence = "pending";
    } // The model is already committed. Never report a retryable failed mutation here.
    this.receipts.set(key(intent.modelId, intent.requestId), receipt);
    try {
      const profile = this.hooks.profile(after.document);
      for (const viewId of intent.viewIds)
        if (after.document.views[viewId])
          remember(this.checks, key(intent.modelId, viewId), {
            token: this.token(after, profile, viewId),
            at: new Date().toISOString(),
            status: "current",
          });
    } catch {
      /* A changed installed profile must not turn an already committed result into a failed mutation. */
    }
    return { snapshot: structuredClone(after), receipt: structuredClone(receipt), replayed };
  }
  private async recover(
    intent: ViewUpdateIntent,
    commit = true,
  ): Promise<ViewReconciliationApplied | undefined> {
    if (
      intent.version !== 1 ||
      intent.before.document.id !== intent.modelId ||
      intent.proposed.document.id !== intent.modelId
    )
      throw new DomainError(
        "VIEW_UPDATE_JOURNAL_INVALID",
        "The view update journal cannot be validated.",
      );
    parseDocument(intent.before.document);
    parseDocument(intent.proposed.document);
    if (intent.change.operations.length) parseChangeSet(intent.change);
    if (
      !intent.viewIds.length ||
      intent.viewIds.length > 64 ||
      intent.change.operations.some(
        (operation) =>
          operation.kind !== "restoreViewState" ||
          !intent.viewIds.includes(operation.viewId) ||
          evolutionDigest(operation.view) !==
            evolutionDigest(intent.proposed.document.views[operation.viewId] ?? null),
      )
    )
      throw new DomainError(
        "VIEW_UPDATE_JOURNAL_INVALID",
        "The pending view update contains unexpected operations.",
      );
    if (intent.preparedId && this.hooks.repository.getChangeReceipt) {
      const receipt = await this.hooks.repository.getChangeReceipt(
        intent.modelId,
        intent.durableRequestId,
      );
      if (receipt)
        return this.complete(
          intent,
          {
            ...intent.proposed,
            checksum: receipt.checksum,
            document: { ...intent.proposed.document, revision: receipt.revision },
          },
          true,
        );
    }
    const current = (await this.hooks.observe(intent.modelId)).snapshot;
    if (
      current.checksum === intent.proposed.checksum &&
      evolutionDigest(current.document) === evolutionDigest(intent.proposed.document)
    )
      return this.complete(intent, current, true);
    if (
      current.checksum === intent.before.checksum &&
      current.document.revision === intent.before.document.revision
    ) {
      if (!commit) return;
      if (intent.profileDigest !== evolutionDigest(this.hooks.profile(current.document)))
        throw new DomainError(
          "CONFLICT",
          "Installed model rules changed since the interrupted update. Check the view again.",
          [],
          409,
        );
      return this.commitIntent(intent);
    }
    if (!commit) return;
    throw new DomainError(
      "VIEW_UPDATE_OUTCOME_UNKNOWN",
      "A prior apply has an unresolved outcome and the model has changed. Inspect its saved receipt and current view before a new review; the old mutation was not replayed.",
      [],
      409,
    );
  }
  private assertGuards(
    plan: ViewReconciliationPlan,
    current: ModelSnapshot,
    profile: Profile,
  ): void {
    if (
      current.document.id !== plan.modelId ||
      current.document.revision !== plan.guards.revision ||
      current.checksum !== plan.guards.checksum ||
      evolutionDigest(profile) !== plan.guards.profileDigest ||
      Object.entries(plan.guards.viewDigests).some(
        ([id, digest]) => evolutionDigest(current.document.views[id] ?? null) !== digest,
      )
    )
      throw new DomainError(
        "CONFLICT",
        "This preview is outdated. Model, rules, or placement changed; check updates again.",
        [],
        409,
      );
  }
  async getReceipt(modelId: string, requestId: string): Promise<ViewReconciliationReceipt | null> {
    let value =
      this.receipts.get(key(modelId, requestId)) ??
      (await this.journal.read<ViewReconciliationReceipt>("receipt", modelId, requestId));
    if (!value) {
      const intent = await this.journal.read<ViewUpdateIntent>("intent", modelId, requestId);
      if (intent) {
        if (intent.modelId !== modelId || intent.requestId !== requestId)
          throw new DomainError(
            "VIEW_UPDATE_JOURNAL_INVALID",
            "The pending view update has inconsistent identities.",
          );
        value = (await this.recover(intent, false))?.receipt;
      }
    }
    if (!value) return null;
    if (
      value.modelId !== modelId ||
      value.requestId !== requestId ||
      value.before?.document?.id !== modelId ||
      value.after?.document?.id !== modelId
    )
      throw new DomainError(
        "VIEW_UPDATE_JOURNAL_INVALID",
        "The saved view update receipt has inconsistent identities.",
      );
    return structuredClone(value);
  }
  async history(modelId: string, limit = 20): Promise<ViewReconciliationActivity[]> {
    const activity = (value: ViewReconciliationReceipt): ViewReconciliationActivity => ({
      id: value.id,
      requestId: value.requestId,
      planId: value.planId,
      viewIds: value.viewIds,
      recordedAt: value.recordedAt,
      baseRevision: value.before.document.revision,
      revision: value.after.document.revision,
      changed: value.changed,
      automatic: !!value.automatic,
      outcome: "committed",
    });
    const values = new Map(
      (await this.journal.receipts(modelId, limit)).map((value) => [
        value.requestId,
        activity(value),
      ]),
    );
    for (const value of this.receipts.values())
      if (value.modelId === modelId) values.set(value.requestId, activity(value));
    for await (const intent of this.journal.pending(modelId)) {
      if (values.has(intent.requestId)) continue;
      // Listing can confirm a committed outcome, but it never executes an uncommitted intent.
      const recovered = await this.recover(intent, false).catch(() => undefined);
      values.set(
        intent.requestId,
        recovered
          ? activity(recovered.receipt)
          : {
              id: intent.requestId,
              requestId: intent.requestId,
              planId: intent.planId,
              viewIds: intent.viewIds,
              recordedAt: intent.recordedAt,
              baseRevision: intent.before.document.revision,
              revision: intent.proposed.document.revision,
              changed: !!intent.change.operations.length,
              automatic: !!intent.automatic,
              outcome: "pending",
            },
      );
    }
    return [...values.values()]
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      .slice(0, Math.min(50, Math.max(1, limit)));
  }
  async revert(
    modelId: string,
    input: { receiptId: string; requestId: string },
  ): Promise<ViewReconciliationApplied> {
    const previous = await this.getReceipt(modelId, input.requestId);
    if (previous) {
      if (previous.revertedReceiptId !== input.receiptId)
        throw new DomainError(
          "VIEW_UPDATE_REQUEST_REUSED",
          "This request ID belongs to a different update.",
          [],
          409,
        );
      return {
        snapshot: (await this.hooks.observe(modelId)).snapshot,
        receipt: previous,
        replayed: true,
      };
    }
    const pending = await this.journal.read<ViewUpdateIntent>("intent", modelId, input.requestId);
    if (pending) {
      if (pending.revertedReceiptId !== input.receiptId)
        throw new DomainError(
          "VIEW_UPDATE_REQUEST_REUSED",
          "This request ID belongs to a different update.",
          [],
          409,
        );
      return this.apply(modelId, { planId: pending.planId, requestId: input.requestId });
    }
    const receipt = await this.getReceipt(modelId, input.receiptId);
    if (!receipt)
      throw new DomainError(
        "VIEW_UPDATE_RECEIPT_MISSING",
        "The saved update receipt was not found.",
        [],
        404,
      );
    const observation = await this.hooks.observe(modelId),
      base = observation.snapshot,
      profile = this.hooks.profile(base.document);
    for (const id of receipt.viewIds)
      if (
        evolutionDigest(base.document.views[id] ?? null) !==
        evolutionDigest(receipt.after.document.views[id] ?? null)
      )
        throw new DomainError(
          "CONFLICT",
          "This view changed after that update. Review the differences before reverting; unrelated model edits are preserved.",
          [],
          409,
        );
    const views = receipt.viewIds.map((viewId) => {
      const before = base.document.views[viewId]!,
        after = receipt.before.document.views[viewId]!;
      return {
        viewId,
        status: "ready" as const,
        before,
        after,
        ...describeViewDifferences(base.document, profile, before, after),
        warnings: [],
        operations: [{ kind: "restoreViewState" as const, viewId, view: after }],
      };
    });
    const plan: ViewReconciliationPlan = {
      id: randomUUID(),
      modelId,
      expiresAt: new Date(Date.now() + planTtl).toISOString(),
      complete: true,
      guards: {
        revision: base.document.revision,
        checksum: base.checksum,
        profileDigest: evolutionDigest(profile),
        semanticDigest: semanticFingerprint(base.document),
        viewDigests: Object.fromEntries(
          receipt.viewIds.map((id) => [id, evolutionDigest(base.document.views[id])]),
        ),
      },
      views,
      operations: views.flatMap((view) => view.operations),
    };
    await this.rememberPlan({ version: 1, base, plan, revertedReceiptId: input.receiptId });
    const result = await this.apply(modelId, { planId: plan.id, requestId: input.requestId });
    // Exact reversal should remain visible until another relevant input changes, rather than immediately undoing itself.
    if (this.observed.get(modelId) === this.automaticSignature(result.snapshot)) {
      const timer = this.timers.get(modelId);
      if (timer) clearTimeout(timer);
      this.timers.delete(modelId);
    }
    return result;
  }
  async status(modelId: string, viewIds?: readonly string[]): Promise<ViewEvolutionStatus[]> {
    const { snapshot } = await this.hooks.observe(modelId),
      profile = this.hooks.profile(snapshot.document);
    return (viewIds ?? Object.keys(snapshot.document.views)).map((viewId) => {
      const view = snapshot.document.views[viewId];
      if (!view) throw new DomainError("view_not_found", `View ${viewId} was not found.`, [], 404);
      const state = resolveViewGeneration(view),
        checked = this.checks.get(key(modelId, viewId));
      const custom = opaque(view);
      const fresh =
        checked?.token === this.token(snapshot, profile, viewId) &&
        (!custom || checked.status !== "current");
      const savedCurrent =
        !opaque(view) &&
        state.fingerprints?.semantic === semanticFingerprint(snapshot.document) &&
        state.fingerprints.profile === evolutionDigest(profile) &&
        state.fingerprints.generation === generationFingerprint(view) &&
        state.fingerprints.membership === membershipFingerprint(view);
      return {
        viewId,
        policy: state.policy,
        paused: !!state.paused,
        status: state.paused
          ? "paused"
          : state.policy === "manual"
            ? "manual"
            : fresh
              ? checked.status
              : savedCurrent
                ? "current"
                : "unchecked",
        ...(fresh
          ? {
              checkedAt: checked.at,
              planId: checked.planId,
              ...(checked.message ? { message: checked.message } : {}),
            }
          : {}),
        ...(!fresh && custom
          ? {
              message:
                "Custom jq can depend on the clock or revision. Its saved result is unchanged; check updates to evaluate it at a new fixed time.",
            }
          : {}),
        sourceCount: view.sources?.length ?? 0,
        manualCount: Object.values(state.support.nodes).filter((value) => value.manual).length,
        generatedCount: Object.values(state.support.nodes).filter((value) => !value.manual).length,
        excludedCount:
          state.overrides.excludedEntityIds.length + state.overrides.excludedRelationshipIds.length,
      };
    });
  }
  private automaticSignature(
    snapshot: ModelSnapshot,
    views = enabledAutomaticViews(snapshot),
  ): string | undefined {
    if (!views.length) return;
    return evolutionDigest({
      semantic: semanticFingerprint(snapshot.document),
      views: views.map((view) => ({ id: view.id, generation: generationFingerprint(view) })),
      ...(views.some(opaque) ? { revision: snapshot.document.revision } : {}),
    });
  }
  observe(snapshot: ModelSnapshot): void {
    if (this.lifetime.signal.aborted) return;
    const modelId = snapshot.document.id;
    const signature = this.automaticSignature(snapshot);
    const running = this.automatic.get(modelId);
    if (signature === undefined) {
      // Re-enabling must schedule even if the prior active signature comes back unchanged.
      this.observed.delete(modelId);
      clearTimeout(this.timers.get(modelId));
      this.timers.delete(modelId);
      this.retries.delete(modelId);
      if (running) {
        running.enabled = false;
        if (!this.automaticApplying.has(modelId)) running.controller.abort();
      }
      return;
    }
    const previous = this.observed.get(modelId);
    remember(this.observed, modelId, signature, 128);
    if (signature === previous) return;
    if (running) {
      running.enabled = true;
      if (!this.automaticApplying.has(modelId)) running.controller.abort();
      return;
    }
    this.retries.delete(modelId);
    this.schedule(modelId);
  }
  noteEditorActivity(modelId: string, clientId: string, active: boolean): void {
    if (!clientId || clientId.length > 200) return;
    const editors = this.editors.get(modelId) ?? new Map<string, number>();
    this.editors.set(modelId, editors);
    for (const [id, expiry] of editors) if (expiry <= Date.now()) editors.delete(id);
    if (active && !editors.has(clientId) && editors.size >= 128) return;
    if (active) editors.set(clientId, Date.now() + 2000);
    else editors.delete(clientId);
    if (active && !this.automaticApplying.has(modelId))
      this.automatic.get(modelId)?.controller.abort();
    if (!editors.size) this.editors.delete(modelId);
  }
  private schedule(modelId: string): void {
    if (this.timers.has(modelId) || this.lifetime.signal.aborted) return;
    const timer = setTimeout(() => {
      this.timers.delete(modelId);
      const task = this.refreshAutomatic(modelId).finally(() => this.background.delete(task));
      this.background.add(task);
      void task.catch(() => undefined);
    }, 750);
    timer.unref?.();
    this.timers.set(modelId, timer);
  }
  private async refreshAutomatic(modelId: string): Promise<void> {
    if (this.lifetime.signal.aborted) return;
    const editors = this.editors.get(modelId);
    for (const [id, expiry] of editors ?? []) if (expiry <= Date.now()) editors?.delete(id);
    if (editors?.size) {
      this.schedule(modelId);
      return;
    }
    const controller = new AbortController();
    const running = { controller, enabled: true };
    this.automatic.set(modelId, running);
    const signal = AbortSignal.any([controller.signal, this.lifetime.signal]);
    let expectedSignature: string | undefined,
      successful = false;
    try {
      const observation = await this.hooks.observe(modelId),
        snapshot = observation.snapshot;
      signal.throwIfAborted();
      const views = enabledAutomaticViews(snapshot);
      if (!views.length) return;
      expectedSignature = this.automaticSignature(snapshot, views);
      const viewIds = views.map((view) => view.id);
      for (let offset = 0; offset < viewIds.length; offset += 64) {
        this.lifetime.signal.throwIfAborted();
        const plan = await this.plan(
          modelId,
          { viewIds: viewIds.slice(offset, offset + 64), placement: "place-new" },
          { signal },
        );
        for (const view of plan.views)
          if (observation.retainedViews?.[view.viewId]?.occurrenceIds.length) {
            const checked = this.checks.get(key(modelId, view.viewId));
            if (checked)
              remember(this.checks, key(modelId, view.viewId), {
                ...checked,
                status: "blocked",
                message:
                  "Unavailable source placements are preserved. Inspect the source and review this view explicitly before automatic changes resume.",
              });
          }
        const eligible = plan.views
          .filter(
            (view) =>
              view.status === "ready" &&
              view.operations.length &&
              !observation.retainedViews?.[view.viewId]?.occurrenceIds.length,
          )
          .map((view) => view.viewId);
        signal.throwIfAborted();
        if (eligible.length) {
          this.automaticApplying.add(modelId);
          try {
            const applied = await this.apply(
              modelId,
              { planId: plan.id, requestId: `automatic-${randomUUID()}`, viewIds: eligible },
              true,
            );
            expectedSignature = this.automaticSignature(applied.snapshot);
          } finally {
            this.automaticApplying.delete(modelId);
          }
        }
      }
      this.retries.delete(modelId);
      successful = true;
    } catch (error) {
      if (signal.aborted || !running.enabled) return;
      const attempts = this.retries.get(modelId) ?? 0;
      if (error instanceof DomainError && error.code === "CONFLICT" && attempts < 2) {
        this.retries.set(modelId, attempts + 1);
        this.schedule(modelId);
        return;
      }
      const current = await this.hooks.observe(modelId).catch(() => undefined);
      if (current && !signal.aborted && running.enabled) {
        const profile = this.hooks.profile(current.snapshot.document);
        for (const view of Object.values(current.snapshot.document.views))
          if (view.generation?.policy === "automatic")
            remember(this.checks, key(modelId, view.id), {
              token: this.token(current.snapshot, profile, view.id),
              at: new Date().toISOString(),
              status: "blocked",
              message: error instanceof Error ? error.message : String(error),
            });
      }
    } finally {
      this.automatic.delete(modelId);
      // An observation arriving during the commit must not disappear behind the running flag.
      if (
        running.enabled &&
        (controller.signal.aborted ||
          (successful && expectedSignature !== this.observed.get(modelId)))
      )
        this.schedule(modelId);
    }
  }
  async close(): Promise<void> {
    this.lifetime.abort();
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    await Promise.allSettled([...this.flights.values(), ...this.background]);
  }
}
