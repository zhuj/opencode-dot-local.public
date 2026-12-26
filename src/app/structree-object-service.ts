import { DomainError } from "#diagram/contracts.js";
import { isAuthoredSourceType } from "#diagram/dot-local/domain-sources.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type {
  SourceListOptions,
  SourceObject,
  SourceReadOptions,
  SourceTypeSummary,
} from "#diagram/dot-local/storage-contracts.js";
import { relationObjectId } from "#diagram/relation-object-identity.js";
import type { ModelService } from "#diagram/service.js";
import { canonicalObjectType } from "../subsystems/domain-objects/storage.ts";
import { type ObjectAddress, objectReference } from "../subsystems/object-references.ts";
import { structreeObjectSchema } from "../subsystems/structree/object-schema.ts";

export { type ObjectAddress, objectReference } from "../subsystems/object-references.ts";
export type RelationEndpoint = ObjectAddress | { readonly relationId: string };

export interface StructreeSelection {
  readonly storageId?: string;
  readonly subsystem?: string;
}

function fail(code: string, message: string): never {
  throw new DomainError(code, message, [], 400);
}

/** Public owner selection is independent of persisted native notation groups. */
function subsystemOf(type: SourceTypeSummary): string {
  return type.name === "work_item" || type.name === "task_queue" ? "tasks" : type.group;
}

/**
 * One application adapter for native objects and strict subsystem node/edge files.
 * Reads and mutations retain the existing source writer, receipts and workflow guards.
 * No object content is stored here and no view membership is created implicitly.
 */
export class StructreeObjectService {
  constructor(private readonly open: () => Promise<ModelService>) {}

  private async backing(selection: StructreeSelection = {}, ordinaryNative = false) {
    const service = await this.open();
    if (!(service.repository instanceof DotLocalRepository))
      fail("OBJECT_STORAGE_UNAVAILABLE", "Canonical object storage is unavailable on this host.");
    const repository = service.repository;
    const storageIds = ordinaryNative
      ? await repository.sourceStorageIds()
      : (await repository.listStorages()).map(({ id }) => id);
    const storageId = selection.storageId ?? (storageIds.length === 1 ? storageIds[0] : undefined);
    if (!storageId)
      fail(
        "OBJECT_STORAGE_REQUIRED",
        "Select storageId when the host contains multiple object scopes.",
      );
    if (!storageIds.includes(storageId))
      fail("UNKNOWN_STORAGE", "The selected object scope is not mounted.");
    return { service, repository, storageId };
  }

  private async requireType(
    repository: DotLocalRepository,
    storageId: string,
    type: string,
    subsystem?: string,
    ordinaryNative = false,
  ) {
    const definition = (await repository.sourceTypes(storageId, ordinaryNative)).find(
      (item) => item.name === type,
    );
    if (!definition) fail("UNKNOWN_SOURCE_TYPE", "Select a canonical type from structree_types.");
    if (subsystem && subsystemOf(definition) !== subsystem)
      fail("OBJECT_SUBSYSTEM_MISMATCH", "The selected type belongs to another subsystem.");
    return definition;
  }

  async types(selection: StructreeSelection = {}) {
    const { repository, storageId } = await this.backing(selection);
    const types = (await repository.sourceTypes(storageId))
      .filter((type) => !selection.subsystem || subsystemOf(type) === selection.subsystem)
      .map((type) => ({
        ...type,
        subsystem: subsystemOf(type),
        kind: type.name.startsWith("edge:") ? "edge" : type.name === "view" ? "view" : "node",
      }));
    return { storageId, types };
  }

  async schema(type: string, selection: StructreeSelection = {}) {
    const { repository, storageId } = await this.backing(selection);
    const definition = await this.requireType(repository, storageId, type, selection.subsystem);
    return {
      storageId,
      definition,
      schema: structreeObjectSchema(type, await repository.sourceSchema(storageId, type)),
    };
  }

  async get(address: ObjectAddress, selection: StructreeSelection & SourceReadOptions = {}) {
    const ordinaryNative =
      selection.nativeRead === "complete-visible" && !isAuthoredSourceType(address.type);
    const { repository, storageId } = await this.backing(selection, ordinaryNative);
    await this.requireType(
      repository,
      storageId,
      address.type,
      selection.subsystem,
      ordinaryNative,
    );
    return {
      storageId,
      reference: objectReference(address),
      source: await repository.getSource(storageId, address.type, address.id, selection),
    };
  }

  async list(options: StructreeSelection & Omit<SourceListOptions, "sourceTypes"> = {}) {
    const ordinaryNative =
      options.nativeRead === "complete-visible" &&
      (!options.type || !isAuthoredSourceType(options.type));
    const { repository, storageId } = await this.backing(options, ordinaryNative);
    if (options.type)
      await this.requireType(
        repository,
        storageId,
        options.type,
        options.subsystem,
        ordinaryNative,
      );
    if (!options.subsystem || options.type) {
      const page = await repository.listSources(storageId, options);
      return { storageId, ...page };
    }
    const types = (await repository.sourceTypes(storageId, ordinaryNative)).filter(
      (type) => subsystemOf(type) === options.subsystem,
    );
    const allowed = new Set(types.map((type) => type.name));
    if (options.nativeRead === "complete-visible") {
      const page = await repository.listSources(storageId, {
        ...options,
        sourceTypes: [...allowed],
      });
      const { objects, total, limit, offset } = page;
      return { storageId, objects, total, limit, offset };
    }
    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 200 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset > 100_000
    )
      fail("INVALID_PAGE", "Use limit 1–200 and offset 0–100000.");
    // Preserve the repository's offset-pagination order while selecting the owner's types.
    const matches: SourceObject[] = [];
    for (let cursor = 0; ; cursor += 200) {
      const page = await repository.listSources(storageId, {
        ...(options.text === undefined ? {} : { text: options.text }),
        offset: cursor,
        limit: 200,
      });
      matches.push(...page.objects.filter((source) => allowed.has(source.type)));
      if (cursor + page.objects.length >= page.total) break;
      if (cursor >= 100_000)
        fail("OBJECT_INVENTORY_LIMIT", "Narrow the inventory to a canonical type.");
    }
    return {
      storageId,
      objects: matches.slice(offset, offset + limit),
      total: matches.length,
      limit,
      offset,
    };
  }

  async create(
    type: string,
    object: Record<string, unknown>,
    body: string | undefined,
    selection: StructreeSelection = {},
  ) {
    const { repository, service, storageId } = await this.backing(selection);
    await this.requireType(repository, storageId, type, selection.subsystem);
    return service.withMandatoryWrite(storageId, () =>
      repository.createSource(storageId, { type, object, ...(body === undefined ? {} : { body }) }),
    );
  }

  async patch(
    address: ObjectAddress,
    request: { patch: Record<string, unknown>; expectedChecksum: string; body?: string },
    selection: StructreeSelection = {},
  ) {
    const { repository, service, storageId } = await this.backing(selection);
    await this.requireType(repository, storageId, address.type, selection.subsystem);
    if (address.type === "view")
      fail("PRESENTATION_TOOL_REQUIRED", "Edit view presentation through the view tools.");
    return service.withMandatoryWrite(storageId, () =>
      repository.patchSource(storageId, address.type, address.id, request),
    );
  }

  async delete(
    address: ObjectAddress,
    expectedChecksum: string,
    selection: StructreeSelection = {},
  ) {
    const { repository, service, storageId } = await this.backing(selection);
    await this.requireType(repository, storageId, address.type, selection.subsystem);
    return service.withMandatoryWrite(storageId, () =>
      repository.deleteSource(storageId, address.type, address.id, expectedChecksum),
    );
  }

  /** A generic edge is the existing canonical relation source, never a diagram-local link. */
  async link(
    request: {
      id: string;
      source: RelationEndpoint;
      target: RelationEndpoint;
      relation?: "relates" | "depends-on" | "annotates" | "custom" | "is-the-same";
      verb?: string;
      label?: string;
    },
    selection: StructreeSelection = {},
  ) {
    const { repository, service, storageId } = await this.backing(selection);
    const definitions = await repository.sourceTypes(storageId);
    const snapshot =
      "relationId" in request.source || "relationId" in request.target
        ? await service.getModel(storageId)
        : undefined;
    const endpointSource = async (endpoint: RelationEndpoint) => {
      if ("relationId" in endpoint) {
        const edge = snapshot?.document.relationships[endpoint.relationId];
        if (!snapshot || !edge)
          fail("NOT_FOUND", "The selected canonical or source-derived relation is unavailable.");
        const profile = service.getModelProfile(snapshot.document);
        return {
          type: `edge:${canonicalObjectType("relationship", edge, profile)}`,
          entityId: relationObjectId(edge.id),
          partial: false,
        };
      }
      await this.requireType(repository, storageId, endpoint.type);
      return repository.getSource(storageId, endpoint.type, endpoint.id);
    };
    const [source, target] = await Promise.all([
      endpointSource(request.source),
      endpointSource(request.target),
    ]);
    if (source.partial || target.partial)
      fail("PARTIAL_SOURCE", "Repair incomplete endpoint sources before linking them.");
    if (
      selection.subsystem &&
      !definitions.some(
        (item) => item.name === source.type && subsystemOf(item) === selection.subsystem,
      )
    )
      fail("OBJECT_SUBSYSTEM_MISMATCH", "The source endpoint belongs to another subsystem.");
    const relation = request.relation ?? "relates";
    if (relation === "custom" ? !request.verb?.trim() : request.verb !== undefined)
      fail(
        "INVALID_RELATION_VERB",
        "Only a custom relation accepts and requires an explicit verb.",
      );
    const object = {
      id: request.id,
      type: `universal:${relation}`,
      sourceId: source.entityId,
      targetId: target.entityId,
      properties: relation === "custom" ? { verb: request.verb } : {},
      ...(request.label === undefined ? {} : { label: request.label }),
    };
    return service.withMandatoryWrite(storageId, () =>
      repository.createSource(storageId, { type: `edge:universal:${relation}`, object }),
    );
  }

  async relations(
    address: ObjectAddress,
    selection: StructreeSelection & {
      direction?: "incoming" | "outgoing" | "both";
      limit?: number;
      offset?: number;
    } = {},
  ) {
    const { repository, service, storageId } = await this.backing(selection);
    await this.requireType(repository, storageId, address.type, selection.subsystem);
    const source = await repository.getSource(storageId, address.type, address.id);
    const snapshot = await service.getModel(storageId);
    const profile = service.getModelProfile(snapshot.document);
    const direction = selection.direction ?? "both";
    const relations = Object.values(snapshot.document.relationships).filter(
      (edge) =>
        (direction !== "incoming" && edge.sourceId === source.entityId) ||
        (direction !== "outgoing" && edge.targetId === source.entityId),
    );
    const limit = selection.limit ?? 50;
    const offset = selection.offset ?? 0;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 200 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset > 100_000
    )
      fail("INVALID_PAGE", "Use limit 1–200 and offset 0–100000.");
    const ordered = relations.sort((left, right) => left.id.localeCompare(right.id));
    return {
      storageId,
      address,
      direction,
      total: ordered.length,
      limit,
      offset,
      relations: ordered.slice(offset, offset + limit).map((edge) => ({
        ...edge,
        type: canonicalObjectType("relationship", edge, profile),
        address: { relationId: edge.id },
        representation: "canonical-relation-or-source-slot",
      })),
    };
  }
}

export type StructreeObjectTypes = readonly SourceTypeSummary[];
