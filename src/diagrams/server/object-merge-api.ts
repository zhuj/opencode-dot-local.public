import type { IncomingMessage, ServerResponse } from "node:http";
import { DomainError } from "../contracts.js";
import { objectConversionRequestSchema } from "../object-conversion/index.js";
import {
  equivalenceListRequestSchema,
  objectMergeApplyRequestSchema,
  objectMergeMemberIdSchema,
  objectMergePlanIdSchema,
  objectMergeRequestIdSchema,
} from "../object-merge/requests.js";
import { objectMergeService } from "../object-merge/runtime.js";
import {
  equivalenceChangeRequestSchema,
  objectMergeRequestSchema,
} from "../object-merge/schemas.js";
import { identifierSchema, parseInput } from "../profiles.js";
import type { ModelService } from "../service.js";

/** Reviewed identity operations are independent of snapshot/scenario merge routes. */
export async function objectMergeApi(
  models: ModelService,
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<unknown>,
  json: (response: ServerResponse, status: number, value: unknown) => void,
): Promise<boolean> {
  const match =
    /^\/api\/models\/([^/]+)\/(equivalence|object-merge|object-conversion)\/(classes(?:\/[^/]+)?|preview|apply|plans\/[^/]+|receipts\/[^/]+)$/.exec(
      url.pathname,
    );
  if (!match) return false;
  const decode = (value: string) => {
    try {
      return decodeURIComponent(value);
    } catch {
      throw new DomainError("INVALID_ID", "The identity is not valid URL encoding.", [], 400);
    }
  };
  const modelId = parseInput(
    identifierSchema,
    decode(match[1]),
    "INVALID_ID",
    "Invalid model identity.",
  );
  const runtime = await objectMergeService(models),
    kind =
      match[2] === "equivalence"
        ? "equivalence"
        : match[2] === "object-conversion"
          ? "conversion"
          : "merge";
  const [action, rawId] = match[3].split("/"),
    method = request.method ?? "GET";
  let result: unknown;
  if (kind === "equivalence" && action === "classes" && method === "GET") {
    if (rawId)
      result = await runtime.getClass(
        modelId,
        parseInput(
          objectMergeMemberIdSchema,
          decode(rawId),
          "OBJECT_MERGE_INVALID",
          "Invalid member identity.",
        ),
      );
    else {
      const include = url.searchParams.get("includeSingletons");
      if (include !== null && include !== "true" && include !== "false")
        throw new DomainError(
          "OBJECT_MERGE_INVALID",
          "includeSingletons must be true or false.",
          [],
          400,
        );
      const input = {
        includeSingletons: include === null ? undefined : include === "true",
        offset: url.searchParams.has("offset") ? Number(url.searchParams.get("offset")) : undefined,
        limit: url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : undefined,
      };
      result = await runtime.listClasses(
        modelId,
        parseInput(
          equivalenceListRequestSchema,
          input,
          "OBJECT_MERGE_INVALID",
          "Invalid class-list options.",
        ),
      );
    }
  } else if (action === "preview" && method === "POST") {
    const input = await readJson(request);
    result =
      kind === "equivalence"
        ? await runtime.previewEquivalence(
            modelId,
            parseInput(
              equivalenceChangeRequestSchema,
              input,
              "OBJECT_MERGE_INVALID",
              "Invalid equivalence change.",
            ),
          )
        : kind === "conversion"
          ? await runtime.previewConversion(
              modelId,
              parseInput(
                objectConversionRequestSchema,
                input,
                "OBJECT_CONVERSION_INVALID",
                "Invalid node conversion.",
              ),
            )
          : await runtime.previewMerge(
              modelId,
              parseInput(
                objectMergeRequestSchema,
                input,
                "OBJECT_MERGE_INVALID",
                "Invalid merge request.",
              ),
            );
  } else if (action === "apply" && method === "POST")
    result = await runtime.apply(
      modelId,
      parseInput(
        objectMergeApplyRequestSchema,
        await readJson(request),
        "OBJECT_MERGE_INVALID",
        "Invalid reviewed apply request.",
      ),
      kind,
    );
  else if (action === "plans" && rawId && method === "GET") {
    const plan = await runtime.getPlan(
      modelId,
      parseInput(
        objectMergePlanIdSchema,
        decode(rawId),
        "OBJECT_MERGE_INVALID",
        "Invalid plan identity.",
      ),
    );
    if (plan.kind !== kind)
      throw new DomainError(
        "OBJECT_MERGE_PLAN_KIND",
        "This plan belongs to the other identity workflow.",
        [],
        409,
      );
    result = plan;
  } else if (action === "receipts" && rawId && method === "GET") {
    const receipt = await runtime.getReceipt(
      modelId,
      parseInput(
        objectMergeRequestIdSchema,
        decode(rawId),
        "OBJECT_MERGE_INVALID",
        "Invalid request identity.",
      ),
    );
    if (receipt && receipt.kind !== kind)
      throw new DomainError(
        "OBJECT_MERGE_PLAN_KIND",
        "This receipt belongs to the other identity workflow.",
        [],
        409,
      );
    result = { receipt };
  } else
    throw new DomainError(
      "METHOD_NOT_ALLOWED",
      "Use the documented equivalence, conversion or object-merge action and method.",
      [],
      405,
    );
  json(response, 200, result);
  return true;
}
