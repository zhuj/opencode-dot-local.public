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
  /^(?:diagram\/annotations|views)\/.+\.(?:yaml|yml|json)$/i.test(filename);

/** A project journal may publish child presentation without claiming child native records. */
export function ownsProjectModelSource(filename: string): boolean {
  if (ownsDiagramSource(filename)) return true;
  const local = filename.startsWith(".diagram/") ? filename.slice(".diagram/".length) : filename;
  const match = /^\.models\/([A-Za-z][A-Za-z0-9._:-]{0,95})\/\.local\/(.+)$/.exec(local);
  if (!match && local === filename) return false;
  if (match && ["constructor", "prototype", "__proto__"].includes(match[1])) return false;
  const relative = match?.[2] ?? local;
  if (
    relative.split("/").some((part) => !part || part === "." || part === "..") ||
    relative.includes("\\")
  )
    return false;
  return (
    relative === STORAGE_CONFIG_FILE ||
    /^(?:diagram\/(?:entities|relationships|annotations)|views)\/.+\.(?:yaml|yml|json)$/i.test(
      relative,
    )
  );
}
