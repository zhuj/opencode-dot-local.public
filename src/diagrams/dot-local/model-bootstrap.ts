import { prepareDomainObject } from "../../subsystems/domain-objects/schema.ts";
import {
  domainSourceDirectory,
  objectSourceDirectories,
  relationAnnotationSourceDirectories,
  type SourceTypeProfile,
} from "../../subsystems/domain-objects/storage.ts";
import { composeModelProfile } from "../composition.js";
import { DomainError, type ModelDocument } from "../contracts.js";
import { builtInProfiles } from "../profiles.js";
import { STORAGE_CONFIG_FILE, type StorageConfig, sourceText } from "./config.js";
import type { ParsedFile } from "./transaction-preparation.js";
import { allLayoutKey, allLayoutSource, filenameFor } from "./transaction-preparation.js";

export const modelSourceDirectories = [
  ...objectSourceDirectories,
  ...relationAnnotationSourceDirectories,
  ["views", "view"],
] as const;

interface InitialSource {
  readonly kind: Exclude<ParsedFile["kind"], "config">;
  readonly path: string;
  readonly contents: string;
  readonly expectedChecksum: null;
}

/** Share exact startup bytes between prospective projection and source commit. */
export function bootstrapModelSources(
  config: StorageConfig,
  document?: ModelDocument,
  sourceProfile?: SourceTypeProfile,
) {
  const { format } = config.modeler;
  const layoutPath = filenameFor("views", allLayoutKey, format);
  const layout: InitialSource = {
    kind: "view",
    path: layoutPath,
    contents: sourceText(allLayoutSource(document?.allLayout), layoutPath),
    expectedChecksum: null,
  };
  const sources: InitialSource[] = [];
  if (document) {
    const profile = sourceProfile ?? composeModelProfile(document, builtInProfiles);
    for (const kind of ["entity", "relationship", "view"] as const) {
      const items =
        kind === "entity"
          ? document.entities
          : kind === "relationship"
            ? document.relationships
            : document.views;
      for (const value of Object.values(items)) {
        const directory =
          kind === "view"
            ? "views"
            : domainSourceDirectory(kind, value as { type: string }, profile);
        const path = filenameFor(directory, value.id, format);
        let authored: unknown = value;
        if (kind !== "view") {
          try {
            authored = prepareDomainObject(kind, value as { type: string }, profile, {
              defaultModelId: document.id,
            });
          } catch (error) {
            throw new DomainError(
              "INVALID_DOMAIN_OBJECT",
              error instanceof Error
                ? error.message
                : "The semantic object does not match its domain schema.",
              [],
              422,
            );
          }
        }
        sources.push({ kind, path, contents: sourceText(authored, path), expectedChecksum: null });
      }
    }
  }
  return {
    config,
    manifest: {
      path: STORAGE_CONFIG_FILE,
      contents: sourceText(config, STORAGE_CONFIG_FILE),
      expectedChecksum: null,
    },
    layout,
    alternateLayoutPath: filenameFor("views", allLayoutKey, format === "yaml" ? "json" : "yaml"),
    sources,
  } as const;
}
