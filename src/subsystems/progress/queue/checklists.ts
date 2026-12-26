import { FrameworkError } from "../../../lib/errors.ts";
import { withAcceptanceItems } from "../../workflows/verification.ts";
import type { WorkItem } from "../schemas.ts";
import { stageRevision, type TaskContract, type TaskStage } from "./contracts.ts";
import type { TaskChecklistRequest } from "./requests.ts";

export type TaskWorkItem = WorkItem & { readonly task: TaskContract };

function invalid(message: string): never {
  throw new FrameworkError("VALIDATION_ERROR", message);
}

/** Validate action-specific arguments so an LLM's extra fields are never silently ignored. */
export function validateChecklistAction(request: TaskChecklistRequest): void {
  if (request.list === "dod" && request.action === "set-status")
    invalid(
      "DoD status is derived from criterion-scoped verification. Use progress_record_verification to record evidence and progress_verification to assess it; DoD criteria cannot be checked off manually.",
    );
  if (request.list === "dod" && request.required !== undefined)
    invalid("Every DoD criterion is required; required applies only to stages.");
  const allowed: Record<TaskChecklistRequest["action"], readonly string[]> = {
    add: ["entryId", "text", "required"],
    revise: ["entryId", "text", "required"],
    remove: ["entryId"],
    reorder: ["order"],
    "set-status": ["entryId", "status", "evidence"],
  };
  for (const key of ["entryId", "text", "required", "status", "evidence", "order"] as const)
    if (request[key] !== undefined && !allowed[request.action].includes(key))
      invalid(`${key} is not accepted for checklist action ${request.action}.`);
  if (request.action === "reorder") {
    if (request.order === undefined)
      invalid("Reorder requires the complete ordered list of entry IDs.");
    return;
  }
  if (request.entryId === undefined) invalid(`${request.action} requires entryId.`);
  if (request.action === "add" && request.text === undefined) invalid("Add requires text.");
  if (request.action === "revise" && request.text === undefined && request.required === undefined)
    invalid("Revise requires text or a stage required flag.");
  if (request.action === "set-status") {
    if (request.status === undefined) invalid("Set-status requires status.");
    if (request.status === "done" && request.evidence === undefined)
      invalid("A done stage requires explicit evidence for its current revision.");
    if (request.status !== "done" && request.evidence !== undefined)
      invalid("Stage evidence is recorded only with status done.");
  }
}

function editEntries<T extends { readonly id: string }>(
  entries: readonly T[],
  request: TaskChecklistRequest,
  create: () => T,
  revise: (entry: T) => T,
): readonly T[] {
  if (request.action === "reorder") {
    const order = request.order ?? [];
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    if (
      order.length !== entries.length ||
      new Set(order).size !== entries.length ||
      order.some((id) => !byId.has(id))
    )
      invalid(
        "Reorder must contain every current entry ID exactly once, without adding or omitting entries.",
      );
    return order.map((id) => byId.get(id) as T);
  }
  const index = entries.findIndex((entry) => entry.id === request.entryId);
  if (request.action === "add") {
    if (index !== -1)
      throw new FrameworkError("ENTRY_CONFLICT", "The checklist entry ID already exists.");
    return [...entries, create()];
  }
  if (index === -1)
    throw new FrameworkError("NOT_FOUND", "The checklist entry does not exist.", {
      entryId: request.entryId,
    });
  return request.action === "remove"
    ? entries.filter((_, position) => position !== index)
    : entries.map((entry, position) => (position === index ? revise(entry) : entry));
}

/** Stages and DoD share editing mechanics, while DoD keeps the existing verification ledger. */
export function withTaskChecklist(item: TaskWorkItem, request: TaskChecklistRequest): TaskWorkItem {
  validateChecklistAction(request);
  if (request.list === "dod") {
    if (item.acceptanceItems === undefined && item.acceptance.length > 0)
      invalid(
        "Legacy acceptance needs stable IDs first. Use progress_acceptance_set in convert mode to preserve its wording and history.",
      );
    const entries = editEntries(
      item.acceptanceItems ?? [],
      request,
      () => ({ id: request.entryId as string, text: request.text as string, revision: "" }),
      (entry) => ({ ...entry, text: request.text ?? entry.text }),
    );
    const updated = withAcceptanceItems(
      item,
      entries.map(({ id, text }) => ({ id, text })),
    );
    return { ...updated, task: item.task };
  }
  const stages = editEntries<TaskStage>(
    item.task.stages,
    request,
    () => {
      const text = request.text as string;
      const required = request.required ?? true;
      return {
        id: request.entryId as string,
        text,
        required,
        revision: stageRevision(text, required),
        status: "pending",
      };
    },
    (stage) => {
      if (request.action === "set-status") {
        const { note: _note, evidence: _evidence, ...contract } = stage;
        return {
          ...contract,
          status: request.status as TaskStage["status"],
          note: request.note,
          ...(request.status === "done" ? { evidence: request.evidence as string } : {}),
        };
      }
      const text = request.text ?? stage.text;
      const required = request.required ?? stage.required;
      if (text === stage.text && required === stage.required) return stage;
      return {
        id: stage.id,
        text,
        required,
        revision: stageRevision(text, required),
        status: "pending",
      };
    },
  );
  if (stages.length > 100) invalid("A task may have at most 100 stages.");
  return { ...item, task: { ...item.task, stages } };
}
