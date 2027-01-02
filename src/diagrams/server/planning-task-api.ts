import type { IncomingMessage, ServerResponse } from "node:http";
import { Schema } from "effect";
import { TaskCreateRequestSchema } from "../../subsystems/progress/queue/requests.ts";
import { DomainError } from "../contracts.js";
import type { StorageBackend } from "../dot-local/storage-contracts.js";
import { identifierSchema } from "../profiles.js";

const decodeTask = Schema.decodeUnknownSync(TaskCreateRequestSchema, { onExcessProperty: "error" });

/** Native creation only. The caller groups the returned source through ordinary graph changes. */
export async function planningTaskApi(
  backend: Pick<StorageBackend, "createPlanningTask">,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<unknown>,
  json: (response: ServerResponse, status: number, value: unknown) => void,
  write: <T>(id: string, work: () => Promise<T>) => Promise<T> = (_id, work) => work(),
): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/storages\/([^/]+)\/planning\/tasks$/);
  if (!match) return false;
  if ((request.method ?? "GET") !== "POST") {
    response.setHeader("Allow", "POST");
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use POST to create a native queued task.",
      [],
      405,
    );
  }
  if (url.searchParams.size)
    throw new DomainError(
      "INVALID_INPUT",
      "Task creation does not accept query parameters.",
      [],
      400,
    );
  let storageId: string;
  try {
    storageId = decodeURIComponent(match[1]);
  } catch {
    throw new DomainError("INVALID_ID", "Storage id is not valid URL encoding.", [], 400);
  }
  identifierSchema.parse(storageId);
  if (!backend.createPlanningTask)
    throw new DomainError(
      "PLANNING_TASKS_UNAVAILABLE",
      "This storage has no native task writer.",
      [],
      409,
    );
  const body = await readJson(request);
  let input: ReturnType<typeof decodeTask>;
  try {
    input = decodeTask(body);
  } catch (error) {
    const detail =
      error instanceof Error
        ? error.message.slice(0, 2000)
        : "The request does not match the task creation contract.";
    throw new DomainError("INVALID_INPUT", `Invalid task creation request: ${detail}`, [], 400);
  }
  const createTask = backend.createPlanningTask.bind(backend);
  json(response, 201, await write(storageId, () => createTask(storageId, input)));
  return true;
}
