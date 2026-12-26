import type { Entity, JsonValue, Relationship } from "../contracts.js";
import type { ObjectMergeConflict, ObjectMergeResolutions } from "./contracts.js";
import { compareIds, mergeJsonValues } from "./values.js";

export function mergeObjectFields<T extends Entity | Relationship>(
  members: readonly T[],
  survivorId: string,
  resolutions: ObjectMergeResolutions,
  conflicts: ObjectMergeConflict[],
): T {
  const survivor = members.find((member) => member.id === survivorId)!;
  const ordered = [
    survivor,
    ...members.filter((member) => member.id !== survivorId).sort((a, b) => compareIds(a.id, b.id)),
  ];
  const result = structuredClone(survivor);
  for (const field of ["label", "properties", "metadata", "tags"] as const) {
    const merged = mergeJsonValues(
      ordered.map((member) => ({
        memberId: member.id,
        label: member.label,
        present: member[field] !== undefined,
        ...(member[field] === undefined ? {} : { value: member[field] as JsonValue }),
      })),
      { kind: "field", objectId: survivorId, path: [field], resolutions },
    );
    conflicts.push(...merged.conflicts);
    if (merged.present) Reflect.set(result, field, merged.value);
    else Reflect.deleteProperty(result, field);
  }
  if ("sourceId" in survivor) {
    const merged = mergeJsonValues(
      ordered.map((member) => ({
        memberId: member.id,
        label: member.label,
        present: Reflect.get(member, "assertion") !== undefined,
        ...(Reflect.get(member, "assertion") === undefined
          ? {}
          : { value: Reflect.get(member, "assertion") as JsonValue }),
      })),
      { kind: "field", objectId: survivorId, path: ["assertion"], resolutions },
    );
    conflicts.push(...merged.conflicts);
    if (merged.present) Reflect.set(result, "assertion", merged.value);
    else Reflect.deleteProperty(result, "assertion");
  }
  if ("ports" in survivor || ordered.some((member) => "ports" in member && member.ports?.length)) {
    const ports = new Map<string, { member: T; value: JsonValue }[]>();
    for (const member of ordered)
      for (const port of "ports" in member ? (member.ports ?? []) : []) {
        const values = ports.get(port.id) ?? [];
        values.push({ member, value: port as unknown as JsonValue });
        ports.set(port.id, values);
      }
    Reflect.set(
      result,
      "ports",
      [...ports]
        .sort(([a], [b]) => compareIds(a, b))
        .flatMap(([id, values]) => {
          const merged = mergeJsonValues(
            values.map(({ member, value }) => ({
              memberId: member.id,
              label: member.label,
              present: true,
              value,
            })),
            {
              kind: "field",
              objectId: survivorId,
              path: ["ports", id],
              resolutions,
              setPaths: [`ports.${id}.edgeTypes`],
            },
          );
          conflicts.push(...merged.conflicts);
          return merged.present ? [merged.value] : [];
        }),
    );
  }
  const cards = new Map<string, { member: T; value: JsonValue }[]>();
  for (const member of ordered)
    for (const card of member.flex ?? []) {
      const values = cards.get(card.type) ?? [];
      values.push({ member, value: card as unknown as JsonValue });
      cards.set(card.type, values);
    }
  if (cards.size || ordered.some((member) => member.flex !== undefined))
    result.flex = [...cards]
      .sort(([a], [b]) => compareIds(a, b))
      .flatMap(([type, values]) => {
        const merged = mergeJsonValues(
          values.map(({ member, value }) => ({
            memberId: member.id,
            label: member.label,
            present: true,
            value,
          })),
          { kind: "field", objectId: survivorId, path: ["flex", type], resolutions },
        );
        conflicts.push(...merged.conflicts);
        return merged.present ? [merged.value as unknown as NonNullable<T["flex"]>[number]] : [];
      });
  return result;
}
