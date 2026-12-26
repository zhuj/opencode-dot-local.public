import type { IncomingMessage, ServerResponse } from "node:http";
import { Schema } from "effect";
import { PlanningRelationsUpdateRequestSchema } from "../../subsystems/progress/requests.ts";
import { DomainError } from "../contracts.js";
import type { StorageBackend } from "../dot-local/storage-contracts.js";
import { identifierSchema } from "../profiles.js";

const decodeRelations = Schema.decodeUnknownSync(PlanningRelationsUpdateRequestSchema, {
  onExcessProperty: "error",
});

/**
 * Native planning relations writes only (dependencies / readinessInputs).
 * Diagram membership stays a separate guarded graph edit, as with nodes.
 */
export async function planningRelationsApi(
  backend: Pick<StorageBackend, "updatePlanningRelations">,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<unknown>,
  json: (response: ServerResponse, status: number, value: unknown) => void,
  write: <T>(id: string, work: () => Promise<T>) => Promise<T> = (_id, work) => work(),
): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/storages\/([^/]+)\/planning\/relations$/);
  if (!match) return false;
  if ((request.method ?? "GET") !== "POST") {
    response.setHeader("Allow", "POST");
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use POST to update native planning relations.",
      [],
      405,
    );
  }
  if (url.searchParams.size)
    throw new DomainError(
      "INVALID_INPUT",
      "Planning relations updates do not accept query parameters.",
      [],
      400,
    );
  let storageId: string;
  try {
    if (!match[1]) throw new Error("Missing storage id.");
    storageId = decodeURIComponent(match[1]);
  } catch {
    throw new DomainError("INVALID_ID", "Storage id is not valid URL encoding.", [], 400);
  }
  identifierSchema.parse(storageId);
  if (!backend.updatePlanningRelations)
    throw new DomainError(
      "PLANNING_RELATIONS_UNAVAILABLE",
      "This storage has no native planning relations writer.",
      [],
      409,
    );
  const body = await readJson(request);
  let input: ReturnType<typeof decodeRelations>;
  try {
    input = decodeRelations(body);
  } catch (error) {
    const detail =
      error instanceof Error
        ? error.message.slice(0, 2000)
        : "The request does not match the planning relations contract.";
    throw new DomainError(
      "INVALID_INPUT",
      `Invalid planning relations request: ${detail}`,
      [],
      400,
    );
  }
  const updateRelations = backend.updatePlanningRelations.bind(backend);
  json(response, 201, await write(storageId, () => updateRelations(storageId, input)));
  return true;
}
