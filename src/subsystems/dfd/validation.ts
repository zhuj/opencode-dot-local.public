import type { Properties } from "../base/notation.ts";
import { type DfdTypeIdentity, isDfdDataFlow } from "./vocabulary.ts";

interface ModelDocument {
  relationships: Record<string, { id: string; type: string; properties: Properties }>;
}

interface Profile {
  id: string;
  edgeTypes: readonly (DfdTypeIdentity & { id: string })[];
}

interface Diagnostic {
  code: string;
  message: string;
  severity: "error";
  elementIds: string[];
}

/** Endpoint combinations are catalog rules; the payload caption adds this value rule. */
export function validateDfd(document: ModelDocument, profile: Profile): Diagnostic[] {
  const flowTypes = new Set(
    profile.edgeTypes.filter((type) => isDfdDataFlow(type, profile.id)).map((type) => type.id),
  );
  if (!flowTypes.size) return [];
  const diagnostics: Diagnostic[] = [];
  for (const relationship of Object.values(document.relationships)) {
    if (!flowTypes.has(relationship.type)) continue;
    const data = relationship.properties.data;
    // Missing and non-string values use the common required/type diagnostics.
    if (
      typeof data === "string" &&
      (!data.trim() || data.length > 256 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(data))
    ) {
      diagnostics.push({
        code: "dfd_data_caption",
        severity: "error",
        elementIds: [relationship.id],
        message: "Data carried must be a nonblank single line of at most 256 characters.",
      });
    }
  }
  return diagnostics;
}
