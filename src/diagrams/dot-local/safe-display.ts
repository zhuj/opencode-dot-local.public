import { Schema } from "effect";
import type { NativeSourceDefinition, NativeSourceRelation } from "../../app/source-catalog.ts";
import {
  PLANNING_NATIVE_TYPES,
  planningDisplayProperties,
  taskPlanningDisplayProperties,
} from "../../subsystems/progress/planning-display.ts";
import { safeDefinitions } from "../../subsystems/safe/registry.ts";
import { SafeObjectiveSchema, SafeValueStreamSchema } from "../../subsystems/safe/schemas.ts";
import {
  safeModeledDisplayType,
  safeSourceRelationDisplays,
} from "../../subsystems/safe/vocabulary/native-display.ts";
import type { Properties } from "../contracts.js";
import { structreeDisplayProperties } from "./structree-display.js";

const isStream = Schema.is(SafeValueStreamSchema);
const isObjective = Schema.is(SafeObjectiveSchema);

/** Presentation hints describe fully decoded records without changing their identity or lifecycle. */
export function nativeDisplayProperties(
  definition: NativeSourceDefinition,
  decoded: unknown,
): Properties {
  if (definition.group === "structree") return structreeDisplayProperties(definition.name, decoded);
  if (definition.group === "progress" && definition.name === "work_item")
    return taskPlanningDisplayProperties(decoded);
  if (
    definition.group === "progress" &&
    (PLANNING_NATIVE_TYPES as readonly string[]).includes(definition.name)
  )
    return planningDisplayProperties(definition.name, decoded);
  if (definition.group !== "safe") return {};
  const type = definition.name;
  let modeled: string | undefined;
  switch (type) {
    case "safe_value_stream":
      if (isStream(decoded)) modeled = safeModeledDisplayType({ type, kind: decoded.kind });
      break;
    case "safe_objective":
      if (isObjective(decoded))
        modeled = safeModeledDisplayType({
          type,
          kind: decoded.kind,
          relations: decoded.relations,
        });
      break;
    case "safe_art":
    case "safe_portfolio":
    case "safe_pi":
    case "safe_iteration":
    case "safe_team":
    case "safe_capability":
    case "safe_risk":
      modeled = safeModeledDisplayType({ type });
      break;
  }
  return modeled ? { safeModeledType: modeled } : {};
}

const displays = new Map(
  Object.entries(safeSourceRelationDisplays).flatMap(([type, paths]) =>
    Object.entries(paths).flatMap(([path, display]) => {
      const descriptor = safeDefinitions
        .find((definition) => definition.name === type)
        ?.relations?.find((relation) => relation.path === path);
      return descriptor && display.direction === "reverse"
        ? [[`${type}:${path}`, { descriptor, display }] as const]
        : [];
    }),
  ),
);

/** `safeModeledDirection` describes the display convention, never a reversal of the stored edge. */
export function nativeRelationDisplay(
  source: NativeSourceDefinition,
  relation: NativeSourceRelation,
  target: NativeSourceDefinition | undefined,
): Properties {
  if (source.group !== "safe" || target?.group !== "safe") return {};
  const hint = displays.get(`${source.name}:${relation.path}`);
  if (
    !hint ||
    hint.descriptor.targetType !== target.name ||
    hint.descriptor.kind !== relation.kind ||
    hint.descriptor.cardinality !== relation.cardinality
  )
    return {};
  return {
    safeModeledEdge: hint.display.modeledEdge,
    safeModeledDirection: hint.display.direction,
  };
}
