import { z } from "zod";
import { propertyValueError } from "../subsystems/base/property-constraints.ts";
import {
  DomainError,
  isDocumentationUrl,
  type Profile,
  type PropertySpec,
  type Scalar,
} from "./contracts.js";
import {
  DOT_LOCAL_SYSTEM_ID,
  dotLocalProfile,
  isCanonicalDotLocalSourceSystem,
  isDotLocalSourceSystem,
  legacyDotLocalProfile,
  nativeDotLocalProfiles,
  structreeProfile,
} from "./dot-local/catalog.js";
import { archimateProfile } from "./packs/archimate.js";
import { mindmapProfile } from "./packs/basic-notations.js";
import { bpmnProfile } from "./packs/bpmn.js";
import { dfdProfile } from "./packs/dfd.js";
import { estimationProfile } from "./packs/estimation.js";
import { integrationProfile } from "./packs/integration.js";
import { modelingProfiles } from "./packs/modeling.js";
import { planningProfile } from "./packs/planning.js";
import { safeAiProfile, safeCoreProfile } from "./packs/safe.js";
import { safeUnifiedProfile } from "./packs/safe-unified.js";
import { LEGACY_STRUCTREE_SYSTEM_ID, legacyStructreeProfile } from "./packs/structree.js";
import { UNIVERSAL_SYSTEM_ID, universalProfile } from "./packs/universal.js";
import { archimateViewTypes, GENERAL_VIEW_TYPE_ID, safeViewTypes } from "./packs/view-types.js";
import { wbsProfile } from "./packs/wbs.js";

export const identifierSchema = z
  .string()
  .min(1)
  .max(96)
  .regex(
    /^[A-Za-z][A-Za-z0-9_.:-]*$/,
    "Expected a letter followed by letters, digits, dots, colons, underscores, or hyphens",
  )
  .refine(
    (value) => value !== "prototype" && !Object.hasOwn(Object.prototype, value),
    "Reserved identifier",
  );

export const nameSchema = z
  .string()
  .max(256)
  .refine((value) => value.trim().length > 0, "Expected a name");
export const scalarSchema = z.union([
  z.string().max(4_096),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);
export const versionSchema = z
  .string()
  .max(96)
  .regex(
    /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][A-Za-z0-9-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][A-Za-z0-9-]*))*)?(?:\+[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)?$/,
    "Expected a semantic version",
  );

export function boundedRecord<T extends z.ZodType>(valueSchema: T, limit: number) {
  return z.preprocess(
    (input, context) => {
      if (typeof input !== "object" || input === null || Array.isArray(input)) {
        return input;
      }
      const prototype = Object.getPrototypeOf(input);
      const keys = Object.keys(input);
      if (prototype !== null && prototype !== Object.prototype) {
        context.addIssue({ code: "custom", message: "Expected a plain object", fatal: true });
        return z.NEVER;
      }
      if (keys.length > limit) {
        context.addIssue({
          code: "custom",
          message: `Expected at most ${limit} entries`,
          fatal: true,
        });
        return z.NEVER;
      }
      if (keys.some((key) => !identifierSchema.safeParse(key).success)) {
        context.addIssue({
          code: "custom",
          message: "Record contains an unsafe identifier",
          fatal: true,
        });
        return z.NEVER;
      }
      return input;
    },
    z.record(z.string(), valueSchema),
  );
}

export const propertiesSchema = boundedRecord(scalarSchema, 64);

export function propertyValueMatches(spec: PropertySpec, value: Scalar): boolean {
  return propertyValueError(spec, value) === undefined;
}

export function parseInput<T>(
  schema: z.ZodType<T>,
  input: unknown,
  code: string,
  message: string,
): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new DomainError(
    code,
    message,
    result.error.issues.slice(0, 50).map((issue) => ({
      code,
      message: `${issue.path.map((part) => String(part).slice(0, 80)).join(".") || "input"}: ${issue.message.slice(0, 256)}`,
      severity: "error",
      elementIds: [],
    })),
    400,
  );
}

function uniqueStrings(maximum: number) {
  return z
    .array(identifierSchema)
    .min(1)
    .max(maximum)
    .refine((values) => new Set(values).size === values.length, "Expected unique identifiers");
}

const colorSchema = z
  .string()
  .regex(/^#(?:[\da-fA-F]{3,4}|[\da-fA-F]{6}|[\da-fA-F]{8})$/, "Expected a hex color");
const descriptionSchema = z.string().max(2_048);
const documentationSchema = z
  .array(
    z
      .object({
        label: nameSchema,
        url: z
          .string()
          .max(2_048)
          .refine(
            isDocumentationUrl,
            "Expected an absolute HTTP or HTTPS documentation URL without credentials",
          ),
      })
      .strict(),
  )
  .max(8);
export const portsSchema = z
  .array(
    z
      .object({
        id: identifierSchema,
        label: nameSchema,
        direction: z.enum(["in", "out", "both"]),
        side: z.enum(["left", "right", "top", "bottom"]),
        offset: z.number().finite().min(0).max(1).optional(),
        property: identifierSchema.optional(),
        edgeTypes: z
          .array(identifierSchema)
          .max(128)
          .refine((values) => new Set(values).size === values.length, "Expected unique edge types")
          .optional(),
      })
      .strict(),
  )
  .max(64)
  .refine(
    (ports) => new Set(ports.map((port) => port.id)).size === ports.length,
    "Expected unique port IDs",
  );
const markerSchema = z.enum([
  "none",
  "open-arrow",
  "arrow",
  "triangle",
  "diamond",
  "diamond-filled",
  "circle",
  "circle-filled",
]);
const viewTypeIds = z
  .array(identifierSchema)
  .max(256)
  .refine((values) => new Set(values).size === values.length, "Expected unique type IDs");
export const propertySpecSchema = z
  .object({
    type: z.enum(["string", "number", "boolean", "enum"]),
    label: nameSchema,
    description: descriptionSchema.optional(),
    documentation: documentationSchema.optional(),
    required: z.boolean().optional(),
    options: z
      .array(z.string().min(1).max(256))
      .min(1)
      .max(64)
      .refine((values) => new Set(values).size === values.length, "Expected unique options")
      .optional(),
    default: scalarSchema.optional(),
    minimum: z.number().finite().optional(),
    maximum: z.number().finite().optional(),
    integer: z.boolean().optional(),
    minLength: z.number().int().min(0).max(4096).optional(),
    maxLength: z.number().int().min(0).max(4096).optional(),
    format: z.enum(["date", "date-time", "uri", "object-reference"]).optional(),
    unit: z.string().min(1).max(64).optional(),
  })
  .strict()
  .superRefine((spec, context) => {
    if ((spec.type === "enum") !== (spec.options !== undefined)) {
      context.addIssue({
        code: "custom",
        path: ["options"],
        message: "Options are required for enums and only allowed on enums",
      });
    }
    if (spec.default !== undefined && !propertyValueMatches(spec, spec.default)) {
      context.addIssue({
        code: "custom",
        path: ["default"],
        message: "Default is incompatible with the property constraints",
      });
    }
    if (
      spec.type !== "number" &&
      [spec.minimum, spec.maximum, spec.integer, spec.unit].some((value) => value !== undefined)
    )
      context.addIssue({
        code: "custom",
        message: "Numeric bounds, integer and unit apply only to number properties",
      });
    if (
      spec.type !== "string" &&
      [spec.minLength, spec.maxLength, spec.format].some((value) => value !== undefined)
    )
      context.addIssue({
        code: "custom",
        message: "String length and format constraints apply only to string properties",
      });
    if (spec.minimum !== undefined && spec.maximum !== undefined && spec.minimum > spec.maximum)
      context.addIssue({
        code: "custom",
        path: ["minimum"],
        message: "Minimum cannot exceed maximum",
      });
    if (
      spec.minLength !== undefined &&
      spec.maxLength !== undefined &&
      spec.minLength > spec.maxLength
    )
      context.addIssue({
        code: "custom",
        path: ["minLength"],
        message: "Minimum length cannot exceed maximum length",
      });
  });

const nativeNodeReferences = new Set([
  ...nativeDotLocalProfiles.flatMap((profile) =>
    profile.nodeTypes.map((type) => `${profile.id}:${type.id}`),
  ),
  ...legacyDotLocalProfile.nodeTypes.map((type) => `${legacyDotLocalProfile.id}:${type.id}`),
]);
export const viewBehaviorShape = {
  purpose: descriptionSchema.optional(),
  renderer: z
    .enum([
      "graph",
      "estimation",
      "planning",
      "use-case",
      "data-type",
      "class",
      "sequence",
      "er",
      "table",
      "matrix",
      "kanban",
      "swimlanes",
    ])
    .optional(),
  interaction: z
    .enum(["freeform", "hierarchy", "calendar", "compartments", "ordered", "rows", "lanes"])
    .optional(),
};
const nativeEdgeReferences = new Set(
  nativeDotLocalProfiles.flatMap((profile) =>
    profile.edgeTypes.map((type) => `${profile.id}:${type.id}`),
  ),
);

const profileSchema = z
  .object({
    id: identifierSchema,
    version: versionSchema,
    label: nameSchema,
    description: descriptionSchema,
    dependencies: z
      .array(z.object({ id: identifierSchema, version: versionSchema }).strict())
      .max(64)
      .refine(
        (values) => new Set(values.map((value) => value.id)).size === values.length,
        "Expected one version per dependency",
      )
      .optional(),
    nodeReferences: uniqueStrings(64).optional(),
    nodeTypes: z
      .array(
        z
          .object({
            id: identifierSchema,
            label: nameSchema,
            description: descriptionSchema.optional(),
            documentation: documentationSchema.optional(),
            shape: z.enum([
              "rounded",
              "rect",
              "diamond",
              "ellipse",
              "hexagon",
              "octagon",
              "parallelogram",
              "cylinder",
              "document",
              "component",
              "event",
              "junction",
              "group",
            ]),
            color: colorSchema,
            fill: colorSchema.optional(),
            group: nameSchema.optional(),
            icon: z.string().min(1).max(32).optional(),
            junction: z.enum(["and", "or"]).optional(),
            properties: boundedRecord(propertySpecSchema, 64).optional(),
            ports: portsSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(256),
    edgeTypes: z
      .array(
        z
          .object({
            id: identifierSchema,
            label: nameSchema,
            description: descriptionSchema.optional(),
            documentation: documentationSchema.optional(),
            sources: uniqueStrings(256),
            targets: uniqueStrings(256),
            connections: z
              .array(z.object({ source: identifierSchema, target: identifierSchema }).strict())
              .max(512)
              .optional(),
            allowSelf: z.boolean().optional(),
            allowParallel: z.boolean().optional(),
            maxIncoming: z.number().int().min(0).max(10_000).optional(),
            maxOutgoing: z.number().int().min(0).max(10_000).optional(),
            singleOwner: z.boolean().optional(),
            color: colorSchema.optional(),
            group: nameSchema.optional(),
            lineStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
            sourceMarker: markerSchema.optional(),
            targetMarker: markerSchema.optional(),
            properties: boundedRecord(propertySpecSchema, 64).optional(),
          })
          .strict(),
      )
      .max(128),
    constraints: z
      .array(
        z
          .object({
            kind: z.enum(["acyclic", "forest"]),
            edgeTypes: uniqueStrings(128),
          })
          .strict(),
      )
      .max(64),
    viewTypes: z
      .array(
        z
          .object({
            id: identifierSchema,
            label: nameSchema,
            description: descriptionSchema.optional(),
            ...viewBehaviorShape,
            group: nameSchema.optional(),
            documentation: documentationSchema.optional(),
            nodeTypes: viewTypeIds.optional(),
            edgeTypes: viewTypeIds.optional(),
          })
          .strict(),
      )
      .max(64)
      .optional(),
  })
  .strict()
  .superRefine((profile, context) => {
    const nativeProfile = isCanonicalDotLocalSourceSystem(profile.id, profile.version);
    const declaredReferences = new Set(profile.nodeReferences ?? []);
    if (profile.dependencies?.some((dependency) => dependency.id === profile.id))
      context.addIssue({
        code: "custom",
        path: ["dependencies"],
        message: "A vocabulary cannot depend on itself",
      });
    if (
      [...declaredReferences].some(
        (id) =>
          !nativeNodeReferences.has(id) &&
          !profile.dependencies?.some(
            (dependency) =>
              id.startsWith(`${dependency.id}:`) && id.length > dependency.id.length + 1,
          ),
      )
    )
      context.addIssue({
        code: "custom",
        path: ["nodeReferences"],
        message:
          "Reuse canonical native types or qualified types from an explicitly versioned dependency",
      });
    const nodeIds = new Set<string>();
    for (const [index, type] of profile.nodeTypes.entries()) {
      if (nodeIds.has(type.id)) {
        context.addIssue({
          code: "custom",
          path: ["nodeTypes", index, "id"],
          message: "Duplicate node type",
        });
      }
      nodeIds.add(type.id);
    }

    const edgeIds = new Set<string>();
    for (const [index, type] of profile.edgeTypes.entries()) {
      if (edgeIds.has(type.id)) {
        context.addIssue({
          code: "custom",
          path: ["edgeTypes", index, "id"],
          message: "Duplicate edge type",
        });
      }
      edgeIds.add(type.id);

      for (const end of ["sources", "targets"] as const) {
        if (
          type[end].some(
            (id) =>
              !nodeIds.has(id) &&
              !declaredReferences.has(id) &&
              !(nativeProfile && nativeNodeReferences.has(id)),
          )
        ) {
          context.addIssue({
            code: "custom",
            path: ["edgeTypes", index, end],
            message: "Unknown node type",
          });
        }
      }
      const pairs = new Set<string>();
      for (const [pairIndex, pair] of (type.connections ?? []).entries()) {
        const pairId = JSON.stringify([pair.source, pair.target]);
        if (
          pairs.has(pairId) ||
          !type.sources.includes(pair.source) ||
          !type.targets.includes(pair.target)
        ) {
          context.addIssue({
            code: "custom",
            path: ["edgeTypes", index, "connections", pairIndex],
            message: "Connection pair must be unique and included in the source and target types",
          });
        }
        pairs.add(pairId);
      }
    }

    for (const [index, constraint] of profile.constraints.entries()) {
      if (constraint.edgeTypes.some((id) => !edgeIds.has(id))) {
        context.addIssue({
          code: "custom",
          path: ["constraints", index, "edgeTypes"],
          message: "Unknown edge type",
        });
      }
    }
    for (const [index, type] of profile.nodeTypes.entries()) {
      for (const [portIndex, port] of (type.ports ?? []).entries()) {
        if (port.edgeTypes?.some((id) => !edgeIds.has(id))) {
          context.addIssue({
            code: "custom",
            path: ["nodeTypes", index, "ports", portIndex, "edgeTypes"],
            message: "Unknown edge type",
          });
        }
      }
    }
    const viewIds = new Set([GENERAL_VIEW_TYPE_ID]);
    for (const [index, type] of (profile.viewTypes ?? []).entries()) {
      if (viewIds.has(type.id)) {
        context.addIssue({
          code: "custom",
          path: ["viewTypes", index, "id"],
          message: "Duplicate or reserved view type",
        });
      }
      viewIds.add(type.id);
      for (const [key, ids, references] of [
        ["nodeTypes", nodeIds, nativeNodeReferences],
        ["edgeTypes", edgeIds, nativeEdgeReferences],
      ] as const) {
        if (
          type[key]?.some(
            (id) =>
              !ids.has(id) &&
              !(key === "nodeTypes" && declaredReferences.has(id)) &&
              !(nativeProfile && references.has(id)),
          )
        ) {
          context.addIssue({
            code: "custom",
            path: ["viewTypes", index, key],
            message: "Unknown object type",
          });
        }
      }
    }
  });

export function validateProfile(input: unknown): Profile {
  return parseInput(profileSchema, input, "invalid_profile", "Profile is invalid");
}

const defaultProfiles: Profile[] = [
  mindmapProfile,
  { ...archimateProfile, viewTypes: archimateViewTypes(archimateProfile) },
  { ...safeCoreProfile, viewTypes: safeViewTypes(safeCoreProfile) },
  { ...safeAiProfile, viewTypes: safeViewTypes(safeAiProfile, true) },
  safeUnifiedProfile,
  bpmnProfile,
  wbsProfile,
  dfdProfile,
  estimationProfile,
  planningProfile,
  integrationProfile,
  ...modelingProfiles,
];

export const builtInProfiles: Profile[] = structuredClone([
  ...defaultProfiles,
  ...nativeDotLocalProfiles,
  universalProfile,
]);

export function compareVersions(left: string, right: string): number {
  const [leftCore, leftPrerelease] = left.split("+")[0].split(/-(.*)/);
  const [rightCore, rightPrerelease] = right.split("+")[0].split(/-(.*)/);
  const leftParts = leftCore.split(".").map(Number);
  const rightParts = rightCore.split(".").map(Number);
  for (const [index, part] of leftParts.entries()) {
    if (part !== rightParts[index]) return part - rightParts[index];
  }
  if (leftPrerelease === rightPrerelease) return 0;
  if (leftPrerelease === undefined) return 1;
  if (rightPrerelease === undefined) return -1;
  const leftIds = leftPrerelease.split(".");
  const rightIds = rightPrerelease.split(".");
  for (const [index, identifier] of leftIds.entries()) {
    const other = rightIds[index];
    if (other === undefined) return 1;
    if (identifier === other) continue;
    const leftNumeric = /^\d+$/.test(identifier);
    const rightNumeric = /^\d+$/.test(other);
    if (leftNumeric && rightNumeric && identifier.length !== other.length)
      return identifier.length - other.length;
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return identifier < other ? -1 : 1;
  }
  return leftIds.length - rightIds.length;
}

export class ProfileRegistry {
  private readonly entries = new Map<string, Map<string, Profile>>();

  constructor(extraProfiles: Profile[] = []) {
    for (const profile of defaultProfiles) this.register(profile);
    for (const profile of nativeDotLocalProfiles)
      this.entries.set(profile.id, new Map([[profile.version, validateProfile(profile)]]));
    this.entries.set(
      UNIVERSAL_SYSTEM_ID,
      new Map([[universalProfile.version, structuredClone(universalProfile)]]),
    );
    for (const profile of extraProfiles) this.register(profile);
  }

  list(): Profile[] {
    return [...this.entries.values()].flatMap((versions) =>
      [...versions.values()].map((profile) => structuredClone(profile)),
    );
  }

  get(id: string, version?: string): Profile {
    if (id === LEGACY_STRUCTREE_SYSTEM_ID && version === legacyStructreeProfile.version)
      return structuredClone(legacyStructreeProfile);
    if (id === DOT_LOCAL_SYSTEM_ID) {
      if (version === legacyDotLocalProfile.version) return structuredClone(legacyDotLocalProfile);
      if (version === dotLocalProfile.version) return structuredClone(dotLocalProfile);
      if (version === undefined) return this.get(structreeProfile.id, structreeProfile.version);
    }
    const versions = this.entries.get(id);
    const profile =
      version === undefined
        ? [...(versions?.values() ?? [])].sort((left, right) =>
            compareVersions(right.version, left.version),
          )[0]
        : versions?.get(version);
    if (!profile)
      throw new DomainError("profile_not_found", "Profile version was not found", [], 404);
    return structuredClone(profile);
  }

  register(input: unknown): Profile {
    const profile = validateProfile(input);
    if (profile.id === UNIVERSAL_SYSTEM_ID) {
      throw new DomainError(
        "profile_reserved",
        "The universal system is provided by the platform.",
        [],
        409,
      );
    }
    if (isDotLocalSourceSystem(profile.id)) {
      throw new DomainError(
        "profile_reserved",
        "Native source systems are provided by the platform.",
        [],
        409,
      );
    }
    const versions = this.entries.get(profile.id) ?? new Map<string, Profile>();
    if (versions.has(profile.version)) {
      throw new DomainError(
        "profile_exists",
        "This profile version is already registered",
        [],
        409,
      );
    }
    versions.set(profile.version, profile);
    this.entries.set(profile.id, versions);
    return structuredClone(profile);
  }
}
