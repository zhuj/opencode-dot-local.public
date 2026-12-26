import {
  classifyObjectSourcePath,
  isRelationAnnotationSourcePath,
} from "../../subsystems/domain-objects/storage.ts";
import { STORAGE_CONFIG_FILE } from "./config.js";

/** The diagram journal cannot claim native Markdown, caches, or runtime settings outside its manifest. */
export const ownsDiagramSource = (filename: string): boolean =>
  filename === STORAGE_CONFIG_FILE ||
  classifyObjectSourcePath(filename) !== undefined ||
  isRelationAnnotationSourcePath(filename) ||
  /^views\/.+\.(?:yaml|yml|json)$/i.test(filename);

/** A project journal may publish child presentation without claiming child native records. */
export function ownsProjectModelSource(filename: string): boolean {
  if (ownsDiagramSource(filename)) return true;
  const match = /^models\/([A-Za-z][A-Za-z0-9._:-]{0,95})\/(.+)$/.exec(filename);
  const id = match?.[1];
  const relative = match?.[2];
  if (!id || !relative || ["constructor", "prototype", "__proto__"].includes(id)) return false;
  if (
    relative.split("/").some((part) => !part || part === "." || part === "..") ||
    relative.includes("\\")
  )
    return false;
  return relative === STORAGE_CONFIG_FILE || /^views\/.+\.(?:yaml|yml|json)$/i.test(relative);
}
