import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { IDSchema } from "../../lib/base-schema.ts";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { ContentChecksumSchema, WorkflowEntryIDSchema } from "./contracts.ts";
import { mutateObjectLifecycleWithReceipt } from "./mutations.ts";
import { supportsObjectLifecycle } from "./object-lifecycle.ts";

const descriptions = {
  archive: "Hide an object indefinitely without deleting it.",
  unarchive: "Make an archived object visible again. Undelete it first if it was deleted.",
  undelete: "Restore a deleted object before collection. Its prior archive state is preserved.",
};

export function registerObjectLifecycleTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions & { readonly strictReadOnly?: boolean },
): void {
  const names = facade.definitions.filter(supportsObjectLifecycle).map(({ name }) => name);
  if (!names.length || !facade.listPagination) return;
  const type = Schema.Literals(names);
  const { input, toolResult, encodeStored } = createMcpToolContext(facade, options);
  server.registerTool(
    "objects_list_hidden",
    {
      description:
        "List archived or soft-deleted objects of the requested type, including the checksum needed to restore them. Hidden objects are omitted from ordinary reads.",
      inputSchema: input.schema(
        Schema.Struct({
          type,
          limit: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
          ),
          offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
          cursor: Schema.optionalKey(Schema.NonEmptyString.check(Schema.isMaxLength(160))),
        }),
      ),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    (args, ctx) =>
      toolResult(args, async () => {
        const { type, ...page } = args;
        const { objects, ...pagination } = await facade.list(
          type,
          { ...page, visibility: "hidden", includeBody: false },
          ctx.mcpReq.signal,
        );
        return { ...pagination, objects: objects.map((stored) => encodeStored(stored, false)) };
      }),
  );
  if (!facade.mutate || options.strictReadOnly) return;
  const schema = input.schema(
    Schema.Struct({
      type,
      id: IDSchema,
      expectedChecksum: ContentChecksumSchema,
      requestId: Schema.optionalKey(WorkflowEntryIDSchema),
    }),
  );
  for (const action of ["archive", "unarchive", "undelete"] as const) {
    server.registerTool(
      `objects_${action}`,
      {
        description: `${descriptions[action]} Requires the current source checksum for a new write. Supply a unique requestId to receive { receipt, result }; after a timeout, retry the exact call with the same ID and original checksum.`,
        inputSchema: schema,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      (args, ctx) =>
        toolResult(args, async () => {
          const { receipt, result } = await mutateObjectLifecycleWithReceipt(
            facade,
            { ...args, action },
            ctx.mcpReq.signal,
          );
          const encoded = encodeStored(result);
          return args.requestId === undefined ? encoded : { receipt, result: encoded };
        }),
    );
  }
}
