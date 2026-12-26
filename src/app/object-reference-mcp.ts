import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { DomainError } from "#diagram/contracts.js";
import { FrameworkError } from "../lib/errors.ts";
import { createMcpToolContext, type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import type { FileBackend } from "../subsystems/file-tools.ts";
import {
  maximumReferenceCharacters,
  parseObjectReference,
  resolveObjectReference,
} from "../subsystems/object-references.ts";
import type { StructreeObjectService } from "./structree-object-service.ts";

/** A reference follows one selected authority. It never imports isolated records into Structree. */
export function registerObjectReferenceTool(
  server: McpServer,
  facade: ObjectFacade,
  readers: { objects?: StructreeObjectService; memory?: FileBackend; progress?: FileBackend },
  options: McpToolOptions = {},
): void {
  const { input, toolResult, encodeStored } = createMcpToolContext(facade, options);
  server.registerTool(
    "objects_resolve_reference",
    {
      description:
        "Resolve one canonical dot-local://object/<type>/<id>, dot-local://memory/<id> or dot-local://progress/<id> reference. Uses the existing source reader with its scope and ambiguity checks, without creating a cache, graph copy, backlink or lifecycle change. storageId selects an object scope; isolated memory/progress records use this server's project scope.",
      inputSchema: input.schema(
        Schema.Struct({
          reference: Schema.NonEmptyString.check(Schema.isMaxLength(maximumReferenceCharacters)),
          storageId: Schema.optionalKey(Schema.NonEmptyString.check(Schema.isMaxLength(96))),
        }),
      ),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args, context) =>
      toolResult(args, async () => {
        context.mcpReq.signal?.throwIfAborted();
        const target = parseObjectReference(args.reference);
        if (args.storageId !== undefined && target && target.kind !== "object")
          throw new FrameworkError(
            "REFERENCE_SCOPE_MISMATCH",
            "Memory and progress references use the server's isolated project scope; omit storageId.",
          );
        try {
          return await resolveObjectReference(args.reference, {
            object: async (address) => {
              if (args.storageId !== undefined || /^(?:node|edge):/.test(address.type)) {
                if (!readers.objects)
                  throw new FrameworkError(
                    "REFERENCE_BACKEND_UNAVAILABLE",
                    "The canonical subsystem source reader is not available in this host profile.",
                  );
                return readers.objects.get(
                  address,
                  args.storageId === undefined ? {} : { storageId: args.storageId },
                );
              }
              return encodeStored(
                await facade.get(address.type, address.id, context.mcpReq.signal),
                true,
              );
            },
            ...(readers.memory?.read ? { memory: readers.memory.read } : {}),
            ...(readers.progress?.read ? { progress: readers.progress.read } : {}),
          });
        } catch (error) {
          if (error instanceof DomainError)
            throw new FrameworkError(error.code, error.message, { retryAutomatically: false });
          throw error;
        }
      }),
  );
}
