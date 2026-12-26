import type { IncomingMessage, ServerResponse } from "node:http";
import { Schema } from "effect";
import { PlanningNodeCreateRequestSchema } from "../../subsystems/progress/requests.ts";
import { DomainError } from "../contracts.js";
import type { StorageBackend } from "../dot-local/storage-contracts.js";
import { identifierSchema } from "../profiles.js";

const decodeNode = Schema.decodeUnknownSync(PlanningNodeCreateRequestSchema, {
  onExcessProperty: "error",
});

/** Native planning creation only. The caller groups the returned source through ordinary graph changes. */
export async function planningNodeApi(
  backend: Pick<StorageBackend, "createPlanningNode">,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<unknown>,
  json: (response: ServerResponse, status: number, value: unknown) => void,
  write: <T>(id: string, work: () => Promise<T>) => Promise<T> = (_id, work) => work(),
): Promise<boolean> {
  const match = url.pathname.match(/^\/api\/storages\/([^/]+)\/planning\/nodes$/);
  if (!match) return false;
  if ((request.method ?? "GET") !== "POST") {
    response.setHeader("Allow", "POST");
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use POST to create a native planning node.",
      [],
      405,
    );
  }
  if (url.searchParams.size)
    throw new DomainError(
      "INVALID_INPUT",
      "Planning node creation does not accept query parameters.",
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
  if (!backend.createPlanningNode)
    throw new DomainError(
      "PLANNING_NODES_UNAVAILABLE",
      "This storage has no native planning writer.",
      [],
      409,
    );
  const body = await readJson(request);
  let input: ReturnType<typeof decodeNode>;
  try {
    input = decodeNode(body);
  } catch (error) {
    const detail =
      error instanceof Error
        ? error.message.slice(0, 2000)
        : "The request does not match the planning node creation contract.";
    throw new DomainError("INVALID_INPUT", `Invalid planning node request: ${detail}`, [], 400);
  }
  const createNode = backend.createPlanningNode.bind(backend);
  json(response, 201, await write(storageId, () => createNode(storageId, input)));
  return true;
}
