import { FrameworkError } from "./errors.ts";
import { objectKey, type ScanResult } from "./filesystem.ts";
import { isObjectHidden, projectObjectVisibility } from "./object-visibility.ts";
import { hasSourceOmission } from "./source-access/list.ts";
import { publicObject, safeIssues, withAssurance } from "./source-access/result.ts";
import type {
  ObjectFacade,
  ReadObject,
  SearchHit,
  SearchSourceLookup,
  SearchSourceObservation,
  StoredObject,
} from "./types.ts";

export type SearchSourceIdentity = Pick<SearchHit, "type" | "id" | "path" | "checksum" | "partial">;
export type SearchSourceReader = (type: string, id: string) => Promise<SearchSourceLookup>;

/** Key one authoritative type scan without treating an incomplete observation as absence. */
export function searchSourceObservation(type: string, input: ScanResult): SearchSourceObservation {
  const { scan, excludedKeys } = projectObjectVisibility(input);
  const documents = new Map(scan.documents.map((document) => [document.key, document]));
  const conflicts = new Set(scan.conflictedKeys);
  const incomplete = !scan.complete || hasSourceOmission(scan);
  const issues = incomplete ? safeIssues(scan.issues) : [];
  return {
    lookup(id) {
      const key = objectKey(type, id.toLowerCase());
      if (conflicts.has(key)) return { kind: "ambiguous" };
      const document = documents.get(key);
      if (document)
        return {
          kind: "found",
          source: incomplete ? withAssurance(document, issues) : publicObject(document),
        };
      return { kind: incomplete && !excludedKeys.has(key) ? "incomplete" : "missing" };
    },
  };
}

/** Create one reader per rank phase; confirmation must create an independent reader. */
export function createSearchSourceReader(
  facade: Pick<ObjectFacade, "get" | "observeSearchSources">,
  signal?: AbortSignal,
): SearchSourceReader {
  const types = new Map<string, Promise<SearchSourceObservation>>();
  const observe = facade.observeSearchSources?.bind(facade);
  return async (type, id) => {
    signal?.throwIfAborted();
    try {
      if (observe) {
        let observation = types.get(type);
        if (!observation) {
          observation = Promise.resolve().then(() => {
            signal?.throwIfAborted();
            return observe(type, signal);
          });
          types.set(type, observation);
        }
        const current = await observation;
        signal?.throwIfAborted();
        const result = current.lookup(id);
        signal?.throwIfAborted();
        return result;
      }
      const source = await facade.get(type, id, signal);
      signal?.throwIfAborted();
      return { kind: "found", source };
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof FrameworkError) {
        if (error.code === "SCAN") return { kind: "incomplete" };
        if (!observe && error.code === "NOT_FOUND") return { kind: "missing" };
        if (!observe && error.code === "DUPLICATE_ID") return { kind: "ambiguous" };
      }
      throw error;
    }
  };
}

export function matchesSearchSourceIdentity(
  source: ReadObject,
  hit: SearchSourceIdentity,
): boolean {
  return (
    source.type === hit.type &&
    source.object.id === hit.id &&
    source.path === hit.path &&
    source.checksum === hit.checksum
  );
}

export async function verifiedSearchSource(
  read: SearchSourceReader,
  hit: SearchSourceIdentity,
): Promise<StoredObject | undefined> {
  if (hit.partial) return undefined;
  const current = await read(hit.type, hit.id);
  if (current.kind !== "found") return undefined;
  const { source } = current;
  return !source.partial &&
    !source.assurance &&
    !isObjectHidden(source.object) &&
    matchesSearchSourceIdentity(source, hit)
    ? source
    : undefined;
}
