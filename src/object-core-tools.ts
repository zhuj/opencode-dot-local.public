import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { DomainError } from "#diagram/contracts.js";
import type { StructreeObjectService } from "./app/structree-object-service.ts";
import { FrameworkError } from "./lib/errors.ts";
import { createMcpToolContext, type McpToolOptions } from "./lib/mcp-tool-context.ts";
import type { ObjectFacade } from "./lib/types.ts";

/** Typed generic reads let a fixed application catalog address every registered object type. */
export function registerCoreObjectReads(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions,
  objects?: StructreeObjectService,
): void {
  const { input, toolResult, encodeStored } = createMcpToolContext(facade, options);
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const type = Schema.NonEmptyString;
  const readCanonical = async <T>(read: () => Promise<T>): Promise<T> => {
    try {
      return await read();
    } catch (error) {
      if (error instanceof DomainError)
        throw new FrameworkError(error.code, error.message, { retryAutomatically: false });
      throw error;
    }
  };
  server.registerTool(
    "objects_get",
    {
      description:
        "Read one native or subsystem source by type and ID, including checksum and partial-read assurance. Use objects_definitions for native schemas or structree_schema for the unified schema/slot catalog. Qualified node:/edge: types and storageId use the shared subsystem source service.",
      inputSchema: input.schema(
        Schema.Struct({
          type,
          id: Schema.NonEmptyString,
          includeBody: Schema.optionalKey(Schema.Boolean),
          storageId: Schema.optionalKey(Schema.NonEmptyString),
        }),
      ),
      annotations,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        if (args.storageId !== undefined || /^(?:node|edge):/.test(args.type)) {
          if (!objects)
            throw new FrameworkError(
              "OBJECT_STORAGE_UNAVAILABLE",
              "The selected subsystem source reader is unavailable in this host profile.",
            );
          const result = await readCanonical(() => objects.get(args, args));
          return args.includeBody === false
            ? { ...result.source, body: undefined }
            : { ...result.source };
        }
        return encodeStored(
          await facade.get(args.type, args.id, ctx.mcpReq.signal),
          args.includeBody ?? true,
        );
      }),
  );
  server.registerTool(
    "objects_list",
    {
      description:
        "Page a native or qualified node:/edge: type's canonical source inventory. Follow continuation.cursor when advertised by native sources; domain sources use offset/limit. Source completeness and pagination are distinct. Native bodies default off for a fresh observation.",
      inputSchema: input.schema(
        Schema.Struct({
          type,
          limit: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 })),
          ),
          offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
          cursor: Schema.optionalKey(Schema.NonEmptyString),
          includeBody: Schema.optionalKey(Schema.Boolean),
          storageId: Schema.optionalKey(Schema.NonEmptyString),
        }),
      ),
      annotations,
    },
    (args, ctx) =>
      toolResult(args, async () => {
        if (args.storageId !== undefined || /^(?:node|edge):/.test(args.type)) {
          if (!objects)
            throw new FrameworkError(
              "OBJECT_STORAGE_UNAVAILABLE",
              "The selected subsystem source reader is unavailable in this host profile.",
            );
          if (args.cursor)
            throw new FrameworkError(
              "UNSUPPORTED_CAPABILITY",
              "Domain source pages use offset and limit; refresh after a concurrent edit.",
            );
          const listed = await readCanonical(() => objects.list(args));
          return {
            ...listed,
            objects: listed.objects.map((source) =>
              args.includeBody ? source : { ...source, body: undefined },
            ),
          };
        }
        if (args.cursor && !facade.listPagination)
          throw new FrameworkError(
            "UNSUPPORTED_CAPABILITY",
            "This host does not support list continuation snapshots.",
          );
        const { type, storageId: _storageId, ...request } = args;
        const includeBody = request.includeBody ?? (request.cursor ? undefined : false);
        const listed = await facade.list(
          type,
          { ...request, ...(includeBody === undefined ? {} : { includeBody }) },
          ctx.mcpReq.signal,
        );
        return {
          ...listed,
          objects: listed.objects.map((stored) =>
            encodeStored(stored, includeBody ?? listed.observation?.includeBody ?? false),
          ),
        };
      }),
  );
}
