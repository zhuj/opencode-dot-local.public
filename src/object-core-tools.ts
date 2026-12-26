import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { DomainError } from "#diagram/contracts.js";
import type { StructreeObjectService } from "./app/structree-object-service.ts";
import { FrameworkError } from "./lib/errors.ts";
import { boundMcpResult, MCP_BUDGET_MAX, mcpResultBytes } from "./lib/mcp-budget.ts";
import { createMcpToolContext, type McpToolOptions } from "./lib/mcp-tool-context.ts";
import { isObjectHidden } from "./lib/object-visibility.ts";
import type { ObjectFacade, ReadObject } from "./lib/types.ts";
import {
  completeVisibleNativeRead,
  createObjectReadView,
  objectReadOptions,
  readFailure,
  readInput,
  usesReadOptions,
} from "./object-read-options.ts";

const batchLimit = 25;
const batchOverflow = {
  message: "The batch response is too large. Request fewer items or fields, or omit includeBody.",
  nextAction: "Use fewer items, field projection, or includeBody: false.",
};

interface ReadAddress {
  readonly type: string;
  readonly id: string;
  readonly storageId?: string;
}

function usesSubsystemSource({ type, storageId }: Omit<ReadAddress, "id">): boolean {
  return storageId !== undefined || /^(?:node|edge):/.test(type);
}

type ReadView = ReturnType<typeof createObjectReadView>;

/** Typed generic reads let a fixed application catalog address every registered object type. */
export function registerCoreObjectReads(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions,
  objects?: StructreeObjectService,
): void {
  const { input, toolResult, encodeStored, registry } = createMcpToolContext(facade, options);
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const type = Schema.NonEmptyString;
  const readSchema = <S extends Schema.ConstraintDecoder<unknown>>(schema: S) =>
    readInput(input.schema(schema));
  const readCanonical = async <T>(read: () => Promise<T>): Promise<T> => {
    try {
      return await read();
    } catch (error) {
      if (error instanceof DomainError)
        throw new FrameworkError(error.code, error.message, { retryAutomatically: false });
      throw error;
    }
  };
  const requireSubsystemSource = () => {
    if (!objects)
      throw new FrameworkError(
        "OBJECT_STORAGE_UNAVAILABLE",
        "The selected subsystem source reader is unavailable in this host profile.",
      );
    return objects;
  };
  const native = (stored: ReadObject, view: ReadView, includeBody: boolean) => {
    if (!view.normalized) {
      const result = encodeStored(stored, includeBody);
      return view.legacy({ ...result, object: result.object });
    }
    const { type, path, checksum, object, body, assurance } = stored;
    return view.entry(stored.partial ? stored.object : registry.encode(type, object), {
      type,
      id: object.id,
      path,
      checksum,
      partial: stored.partial === true,
      ...(includeBody ? { body } : {}),
      ...(stored.partial ? { identity: stored.identity } : {}),
      ...(assurance
        ? { assurance: { complete: assurance.complete, identity: assurance.identity } }
        : {}),
    });
  };
  const readOne = async (
    address: ReadAddress,
    view: ReadView,
    {
      signal,
      ordinary,
      nativeReadBatch,
    }: {
      signal: AbortSignal | undefined;
      ordinary: boolean;
      nativeReadBatch?: { readonly items: readonly ReadAddress[] };
    },
  ) => {
    signal?.throwIfAborted();
    if (usesSubsystemSource(address)) {
      const reader = requireSubsystemSource();
      const { type, id, storageId } = address;
      const selection = storageId === undefined ? {} : { storageId };
      const { source, ...scope } = await readCanonical(() =>
        reader.get(
          { type, id },
          ordinary
            ? {
                ...selection,
                ...completeVisibleNativeRead,
                ...(signal === undefined ? {} : { signal }),
                ...(nativeReadBatch === undefined ? {} : { nativeReadBatch }),
              }
            : selection,
        ),
      );
      signal?.throwIfAborted();
      return view.canonical(source, scope, true);
    }
    const source = await facade.get(address.type, address.id, signal);
    signal?.throwIfAborted();
    if (ordinary && isObjectHidden(source.object))
      throw new FrameworkError(
        "NOT_FOUND",
        "The selected source does not exist or is not visible.",
      );
    return native(source, view, view.wantsBody(true));
  };
  const readResult = async <T>(args: object, read: () => Promise<T>, offsetPagination = false) => {
    try {
      return await read();
    } catch (error) {
      if (usesReadOptions(args)) readFailure(error, { offsetPagination });
      throw error;
    }
  };
  server.registerTool(
    "objects_get",
    {
      description:
        "Read one canonical source. Native schemas come from objects_definitions. Qualified node:/edge: schemas and x-structree slots come from structree_schema when mounted. Legacy values are under object; use format: normalized for data. fields selects a slice, not a full replacement.",
      inputSchema: readSchema(
        Schema.Struct({
          type,
          id: Schema.NonEmptyString,
          storageId: Schema.optionalKey(Schema.NonEmptyString),
          ...objectReadOptions,
        }),
      ),
      annotations,
    },
    (args, ctx) =>
      toolResult(args, () =>
        readResult(args, () =>
          readOne(args, createObjectReadView(args), {
            signal: ctx.mcpReq.signal,
            ordinary: usesReadOptions(args),
          }),
        ),
      ),
  );
  server.registerTool(
    "objects_get_many",
    {
      description:
        "Read 1–25 canonical sources in request order, including mounted qualified types. Bodies default off. Fields select a slice, not a full replacement. A failed item fails the batch; the response limit is 1 MiB.",
      inputSchema: readInput(
        input.schema(
          Schema.Struct({
            items: Schema.Array(
              Schema.Struct({
                type: type.check(Schema.isMaxLength(200)),
                id: Schema.NonEmptyString.check(Schema.isMaxLength(200)),
                storageId: Schema.optionalKey(Schema.NonEmptyString.check(Schema.isMaxLength(96))),
              }),
            ).check(Schema.isMinLength(1), Schema.isMaxLength(batchLimit)),
            ...objectReadOptions,
          }),
        ),
        () => true,
      ),
      annotations,
    },
    async (args, ctx) => {
      const result = await toolResult(args, async () => {
        const view = createObjectReadView({ ...args, includeBody: args.includeBody ?? false });
        const nativeReadBatch = { items: args.items };
        const rows = [];
        let bytes = 0;
        for (const [index, item] of args.items.entries()) {
          const row = await readOne(item, view, {
            signal: ctx.mcpReq.signal,
            ordinary: true,
            nativeReadBatch,
          }).catch((error: unknown) => readFailure(error, { index }));
          // Each row appears in both structured and text content. Stop retaining rows as
          // soon as even that lower bound cannot fit the response; measure the final wire result below.
          bytes += 2 * Buffer.byteLength(JSON.stringify(row), "utf8");
          if (bytes > MCP_BUDGET_MAX)
            throw new FrameworkError("RESPONSE_BUDGET_TOO_SMALL", batchOverflow.message, {
              maxBytes: MCP_BUDGET_MAX,
              nextAction: batchOverflow.nextAction,
              retryAutomatically: false,
            });
          rows.push(row);
        }
        return view.collection(rows, { count: rows.length });
      });
      return mcpResultBytes(result) > MCP_BUDGET_MAX
        ? boundMcpResult(result, { maxBytes: MCP_BUDGET_MAX, arrays: [], overflow: batchOverflow })
        : result;
    },
  );
  server.registerTool(
    "objects_list",
    {
      description:
        "Page canonical sources. Follow the native continuation.cursor when present; qualified sources use offset/limit. Use format: normalized for data and page metadata; fields selects a slice. Bodies default off for a fresh observation.",
      inputSchema: readSchema(
        Schema.Struct({
          type,
          limit: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 })),
          ),
          offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
          cursor: Schema.optionalKey(Schema.NonEmptyString),
          storageId: Schema.optionalKey(Schema.NonEmptyString),
          ...objectReadOptions,
        }),
      ),
      annotations,
    },
    (args, ctx) =>
      toolResult(args, () =>
        readResult(
          args,
          async () => {
            const view = createObjectReadView(args);
            if (usesSubsystemSource(args)) {
              const reader = requireSubsystemSource();
              if (args.cursor)
                throw new FrameworkError(
                  "UNSUPPORTED_CAPABILITY",
                  "Domain source pages use offset and limit; refresh after a concurrent edit.",
                );
              const { format: _format, fields: _fields, ...selection } = args;
              const listed = await readCanonical(() =>
                reader.list(
                  usesReadOptions(args)
                    ? {
                        ...selection,
                        ...completeVisibleNativeRead,
                        ...(ctx.mcpReq.signal === undefined ? {} : { signal: ctx.mcpReq.signal }),
                      }
                    : selection,
                ),
              );
              return view.canonicalList(listed, false);
            }
            if (args.cursor && !facade.listPagination)
              throw new FrameworkError(
                "UNSUPPORTED_CAPABILITY",
                "This host does not support list continuation snapshots.",
              );
            const {
              type,
              storageId: _storageId,
              format: _format,
              fields: _fields,
              ...request
            } = args;
            const includeBody =
              request.includeBody ?? (view.normalized || !request.cursor ? false : undefined);
            const { objects: stored, ...meta } = await facade.list(
              type,
              { ...request, ...(includeBody === undefined ? {} : { includeBody }) },
              ctx.mcpReq.signal,
            );
            const body = includeBody ?? meta.observation?.includeBody ?? false;
            const rows = stored.map((source) => native(source, view, body));
            if (!view.normalized) return view.collection(rows, meta);
            // Keep completeness and pagination, but never copy free-text source diagnostics.
            const { issues: _issues, ...pageMeta } = meta;
            return view.collection(rows, pageMeta, meta.continuation ? [meta.continuation] : []);
          },
          Boolean(args.cursor) && usesSubsystemSource(args),
        ),
      ),
  );
}
