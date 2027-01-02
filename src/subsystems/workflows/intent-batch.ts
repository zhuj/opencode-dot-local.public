import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { type Comparison, compareIntent, type IntentBatch } from "./intent-comparison.ts";
import { applyTargetChange, reconcileReceipt, workflowDigest } from "./publication.ts";

async function preflight(check: Comparison) {
  const comparison = await compareIntent(check);
  const expected = check.item.dependencies ?? [];
  const pins = new Set(expected.map(({ type, id }) => JSON.stringify([type, id.toLowerCase()])));
  if (pins.size !== expected.length)
    return { ...comparison, status: "blocked", code: "DUPLICATE_DEPENDENCY" };
  for (const edge of comparison.impact) {
    const dependency = expected.find(({ type, id }) => edge.type === type && edge.id === id);
    if (!dependency) return { ...comparison, status: "blocked", code: "DEPENDENCY_BASE_REQUIRED" };
    if (edge.checksum !== dependency.checksum)
      return { ...comparison, status: "stale", code: "CHECKSUM_CONFLICT" };
  }
  if (
    expected.some(({ type, id }) => !comparison.impact.some((e) => e.type === type && e.id === id))
  )
    return { ...comparison, status: "blocked", code: "UNUSED_DEPENDENCY" };
  if (check.item.conflicts?.length)
    return { ...comparison, status: "blocked", code: "CALLER_CONFLICT" };
  return { ...comparison, status: comparison.unchanged ? "skipped" : "ready" };
}

async function publish(check: Comparison) {
  const { facade, scope, item, signal } = check;
  const mutation = await applyTargetChange(
    facade,
    item.target,
    item.requestId,
    { operation: "intent_apply", scope, item },
    signal,
    undefined,
    async () => {
      // Runs under the participating writer lock only for a new mutation, not a receipt replay.
      const result = await preflight(check);
      if (result.status !== "ready")
        throw new FrameworkError(
          "code" in result ? result.code : "UNCHANGED",
          "Reconcile against current sources.",
        );
    },
  );
  const { state, currentChecksum } = await reconcileReceipt(facade, mutation.receipt, signal);
  return {
    status: state === "published" ? "saved" : state === "unresolved" ? "partial" : "stale",
    state,
    receipt: mutation.receipt,
    currentChecksum,
  };
}

function failure(error: unknown) {
  const code = error instanceof FrameworkError ? error.code : "UNVERIFIED_EFFECT";
  if (code === "UNCHANGED") return { status: "skipped", code };
  if (["CHECKSUM_CONFLICT", "ALREADY_EXISTS"].includes(code)) return { status: "stale", code };
  if (["UNVERIFIED_EFFECT", "RECOVERY_CONFLICT", "IO", "INTERNAL"].includes(code))
    return { status: "partial", code };
  return { status: "blocked", code };
}

export async function intentBatch(
  facade: ObjectFacade,
  request: IntentBatch,
  options: { publish: boolean; signal: AbortSignal },
) {
  const { items, ...scope } = request;
  if (Buffer.byteLength(JSON.stringify(request)) > 65536)
    throw new FrameworkError("INVALID_INPUT", "Intent batches are limited to 65536 UTF-8 bytes.");
  if (
    new Set(items.map((item) => item.requestId)).size !== items.length ||
    new Set(items.map(({ target }) => JSON.stringify([target.type, target.id.toLowerCase()])))
      .size !== items.length
  )
    throw new FrameworkError("INVALID_INPUT", "Supply distinct request IDs and targets.");
  const results = [];
  const { signal } = options;
  for (const item of items) {
    signal.throwIfAborted();
    const identity = {
      requestId: item.requestId,
      type: item.target.type,
      id: item.target.id,
      conflicts: item.conflicts ?? [],
    };
    try {
      const check = { facade, scope, item, signal };
      const result = options.publish ? await publish(check) : await preflight(check);
      results.push({ ...identity, ...result });
    } catch (error) {
      signal.throwIfAborted();
      results.push({ ...identity, ...failure(error) });
    }
  }
  const saved = results.filter(({ status }) => status === "saved").length;
  return {
    schema: "intent-batch/v1",
    ...(options.publish ? {} : { previewId: workflowDigest(request), persisted: false }),
    partial:
      results.some(({ status }) => status === "partial") || (saved > 0 && saved < items.length),
    items: results,
    impactScope:
      "Direct outgoing commitments only; consult context_bundle for incoming links. No semantic inference.",
    recovery: options.publish
      ? "Retry unchanged items with the same request IDs. Re-read stale or unverified effects; new intent needs a new ID. No batch rollback."
      : "No proposal saved. Resolve conflicts and supply current project, target and dependency revisions before authorized apply.",
  };
}
