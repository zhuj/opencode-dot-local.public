import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { DomainError } from "#diagram/contracts.js";
import { FrameworkError } from "../lib/errors.ts";
import { createMcpToolContext, type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { referenceSourceTypePattern } from "../subsystems/object-references.ts";
import type { StructreeObjectService } from "./structree-object-service.ts";

const type = Schema.String.check(Schema.isPattern(referenceSourceTypePattern));
const id = Schema.NonEmptyString.check(Schema.isMaxLength(200));
const storageId = Schema.optionalKey(Schema.NonEmptyString.check(Schema.isMaxLength(96)));
const checksum = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
const body = Schema.optionalKey(Schema.String.check(Schema.isMaxLength(5_000_000)));
const scope = { storageId };
const address = Schema.Struct({ type, id });
const endpoint = Schema.Union([address, Schema.Struct({ relationId: id })]);
const selected = { ...scope, type, id };
const page = {
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 }))),
  offset: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))),
};
const filter = {
  ...scope,
  ...page,
  type: Schema.optionalKey(type),
  text: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
};

/** Shared canonical-object tools; subsystem adapters restrict scope, never fork storage or schemas. */
export function registerStructreeObjectTools(
  server: McpServer,
  facade: ObjectFacade,
  objects: StructreeObjectService,
  options: McpToolOptions = {},
): void {
  const { input, toolResult } = createMcpToolContext(facade, options);
  const register = <S extends Schema.ConstraintDecoder<object>>(
    name: string,
    schema: S,
    description: string,
    readOnly: boolean,
    run: (args: S["Type"]) => Promise<unknown>,
  ) =>
    server.registerTool(
      name,
      {
        description,
        inputSchema: input.schema(schema),
        annotations: {
          readOnlyHint: readOnly,
          destructiveHint: !readOnly,
          idempotentHint: readOnly,
          openWorldHint: false,
        },
      },
      (args, context) =>
        toolResult(args, async () => {
          context.mcpReq.signal?.throwIfAborted();
          try {
            return (await run(args)) as Record<string, unknown>;
          } catch (error) {
            if (error instanceof DomainError)
              throw new FrameworkError(error.code, error.message, { retryAutomatically: false });
            throw error;
          }
        }),
    );

  register(
    "structree_types",
    Schema.Struct({ ...scope, subsystem: Schema.optionalKey(Schema.NonEmptyString) }),
    "List canonical native and subsystem node/edge types, their owner directories and source kind. No diagram membership is needed. Select storageId when more than one source scope is mounted.",
    true,
    (args) => objects.types(args),
  );
  register(
    "structree_schema",
    Schema.Struct({ ...scope, type }),
    "Read an object's strict owner schema and x-structree named slots. Slots are schema paths, including edge sourceId/targetId and native named relations. The schema is shared by subsystem and generic tools.",
    true,
    ({ type, ...selection }) => objects.schema(type, selection),
  );
  register(
    "structree_get",
    Schema.Struct(selected),
    "Read one canonical source by type and ID, with checksum, source path and stable reference. Native objects, subsystem nodes and dedicated relation objects share this interface; no data is copied into a view.",
    true,
    ({ type, id, ...selection }) => objects.get({ type, id }, selection),
  );
  register(
    "structree_list",
    Schema.Struct({ ...filter, subsystem: Schema.optionalKey(Schema.NonEmptyString) }),
    "List canonical sources independently of diagram membership, optionally by subsystem/type/text. Views are presentation sources; project-memory and progress files keep their separate backends.",
    true,
    (args) => objects.list(args),
  );
  register(
    "structree_create",
    Schema.Struct({ ...scope, type, object: Schema.JsonObject, body }),
    "Create one source with its strict subsystem schema. Stores one canonical file in the owning subsystem, accessible through Structree aliases. Domain bodies are empty. Native task/SAFe workflow restrictions still apply.",
    false,
    ({ type, object, body, ...selection }) => objects.create(type, object, body, selection),
  );
  register(
    "structree_patch",
    Schema.Struct({ ...selected, patch: Schema.JsonObject, expectedChecksum: checksum, body }),
    "Patch only explicitly supplied canonical fields with the latest source checksum. Omitted fields and body survive; nonempty maps merge recursively, explicit empty maps/lists clear their namespace. Domain ports patch by ID. Full owner schema and native workflow guards still apply; unknown fields fail without writing.",
    false,
    ({ type, id, patch, expectedChecksum, body, ...selection }) =>
      objects.patch(
        { type, id },
        { patch, expectedChecksum, ...(body === undefined ? {} : { body }) },
        selection,
      ),
  );
  register(
    "structree_delete",
    Schema.Struct({ ...selected, expectedChecksum: checksum }),
    "Delete or tombstone one canonical source with its checksum and reference/workflow guards. This changes the owning subsystem globally. Use view removal to hide a presentation only.",
    false,
    ({ type, id, expectedChecksum, ...selection }) =>
      objects.delete({ type, id }, expectedChecksum, selection),
  );
  register(
    "structree_link",
    Schema.Struct({
      ...scope,
      id,
      source: endpoint,
      target: endpoint,
      relation: Schema.optionalKey(
        Schema.Literals(["relates", "depends-on", "annotates", "custom", "is-the-same"]),
      ),
      verb: Schema.optionalKey(Schema.NonEmptyString.check(Schema.isMaxLength(4096))),
      label: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(256))),
    }),
    "Create one canonical generic relation across subsystems. Each endpoint is {type,id} or {relationId} from structree_relations, so named source relations can also be annotated without a second edge definition. The new relation lives in .relations/edges. A custom relation requires verb. It does not change task status, estimation rollups or typed domain semantics, and does not add view occurrences.",
    false,
    ({ storageId, ...request }) =>
      objects.link(request, storageId === undefined ? {} : { storageId }),
  );
  register(
    "structree_relations",
    Schema.Struct({
      ...selected,
      ...page,
      direction: Schema.optionalKey(Schema.Literals(["incoming", "outgoing", "both"])),
    }),
    "Inspect incoming/outgoing canonical generic edges, subsystem edges and schema-owned native relation slots. Uses semantic IDs independently of the current view or display mode; never invents an inverse source copy.",
    true,
    ({ type, id, ...selection }) => objects.relations({ type, id }, selection),
  );

  // ArchiMate uses the same schema/mutation path, with the architecture owner's scope enforced.
  const archimate = <T extends { storageId?: string }>(selection: T) => ({
    ...selection,
    subsystem: "archimate",
  });
  register(
    "archimate_types",
    Schema.Struct(scope),
    "List ArchiMate element and relationship schemas available in this source scope.",
    true,
    (args) => objects.types(archimate(args)),
  );
  register(
    "archimate_schema",
    Schema.Struct({ ...scope, type }),
    "Read the strict ArchiMate source schema and its Structree named slots.",
    true,
    ({ type, ...selection }) => objects.schema(type, archimate(selection)),
  );
  register(
    "archimate_get",
    Schema.Struct(selected),
    "Read the canonical ArchiMate element or relationship also exposed by Structree.",
    true,
    ({ type, id, ...selection }) => objects.get({ type, id }, archimate(selection)),
  );
  register(
    "archimate_list",
    Schema.Struct(filter),
    "List canonical ArchiMate sources, including relationships not shown in the current view.",
    true,
    (args) => objects.list(archimate(args)),
  );
  register(
    "archimate_create",
    Schema.Struct({ ...scope, type, object: Schema.JsonObject }),
    "Create an ArchiMate element or relationship with its exact domain schema and endpoint compatibility. Uses the same canonical source and Structree alias.",
    false,
    ({ type, object, ...selection }) =>
      objects.create(type, object, undefined, archimate(selection)),
  );
  register(
    "archimate_patch",
    Schema.Struct({ ...selected, patch: Schema.JsonObject, expectedChecksum: checksum }),
    "Patch explicitly supplied ArchiMate fields with the current checksum while preserving generic Structree attributes, ports and unrelated properties. Schema and endpoint compatibility remain enforced.",
    false,
    ({ type, id, patch, expectedChecksum, ...selection }) =>
      objects.patch({ type, id }, { patch, expectedChecksum }, archimate(selection)),
  );
  register(
    "archimate_relations",
    Schema.Struct({
      ...selected,
      ...page,
      direction: Schema.optionalKey(Schema.Literals(["incoming", "outgoing", "both"])),
    }),
    "Read typed ArchiMate and generic cross-subsystem relations for one architecture object, including source-owned relation slots.",
    true,
    ({ type, id, ...selection }) => objects.relations({ type, id }, archimate(selection)),
  );
  for (const subsystem of ["safe", "tasks"] as const) {
    register(
      `${subsystem}_schema`,
      Schema.Struct({ ...scope, type }),
      `Read the strict ${subsystem} object schema and its common Structree named slots. Existing subsystem lifecycle rules still apply.`,
      true,
      ({ type, ...selection }) => objects.schema(type, { ...selection, subsystem }),
    );
    register(
      `${subsystem}_relations`,
      Schema.Struct({
        ...selected,
        ...page,
        direction: Schema.optionalKey(Schema.Literals(["incoming", "outgoing", "both"])),
      }),
      `Read incoming/outgoing typed and generic relations for one ${subsystem} object. Generic links are informational and do not change lifecycle, queue membership or scheduling.`,
      true,
      ({ type, id, ...selection }) => objects.relations({ type, id }, { ...selection, subsystem }),
    );
  }
}
