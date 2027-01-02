import path from "node:path";
import { isValidId } from "../lib/base-schema.ts";
import { atPath, isRecord } from "../lib/materialization/data.ts";
import { validateGraph } from "../lib/materialization/graph.ts";
import { isObjectHidden } from "../lib/object-visibility.ts";
import { nodeKey } from "../lib/relation-graph.ts";
import type { ObjectDefinition, SourceDocument } from "../lib/types.ts";
import { MarkdownCodec } from "../lib/vault/codec.ts";
import { createCoreRegistry } from "../registry.ts";
import {
  type PlacementFile,
  type PlacementInventory,
  placementLimits,
} from "./placement-inventory.ts";
import type { PlacementCandidate, PlacementDiagnostic } from "./placement-preview.ts";

type Registry = ReturnType<typeof createCoreRegistry>;
type Candidate = Omit<PlacementCandidate, "status" | "outgoingReferences">;

class Findings {
  readonly diagnostics: PlacementDiagnostic[] = [];
  readonly blocked = new Set<string>();
  total = 0;

  add(diagnostic: PlacementDiagnostic) {
    this.total++;
    if (diagnostic.path) this.blocked.add(diagnostic.path);
    if (this.diagnostics.length < placementLimits.diagnostics)
      this.diagnostics.push({ ...diagnostic, message: diagnostic.message.slice(0, 512) });
  }

  block(path: string, code: string, message: string) {
    this.add({ path, code, message });
  }
}

const normalized = (value: string) => value.toLowerCase().normalize("NFC");
const isPortableName = (id: string) => isValidId(id) && id === id.trim() && !/[<>:"|?*]/u.test(id);

function parseRecord(
  file: PlacementFile,
  {
    registry,
    findings,
    type,
  }: {
    readonly registry: Registry;
    readonly findings: Findings;
    readonly type: string;
  },
) {
  let authored: Record<string, unknown> | undefined;
  const flag = (code: string, message: string) => findings.block(file.path, code, message);
  const codec = new MarkdownCodec(
    {
      decode(value) {
        if (isRecord(value)) authored = value;
        return registry.decode(type, value);
      },
      encode(value) {
        return registry.encode(type, value);
      },
    },
    { frontmatterCache: false },
  );

  let parsed: ReturnType<typeof codec.parse>;
  try {
    const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(file.bytes);
    parsed = codec.parse(raw);
  } catch {
    flag("SOURCE_ENCODING", "Could not parse the original bytes as UTF-8 Markdown.");
    return { id: null, document: undefined };
  }

  if (parsed.partial) for (const issue of parsed.issues) flag(issue.code, issue.message);
  const header = authored ?? parsed.json;
  const id = typeof header.id === "string" && isValidId(header.id.toLowerCase()) ? header.id : null;
  if (id === null || !isPortableName(id) || path.posix.basename(file.path) !== `${id}.md`)
    flag(
      "AUTHORED_ID",
      "A portable authored ID must match the original Markdown basename exactly.",
    );
  if (Object.hasOwn(header, "type") && header.type !== type)
    flag("AUTHORED_TYPE", "The authored type conflicts with the registered collection route.");
  if (parsed.checksum !== file.checksum)
    flag(
      "SOURCE_ENCODING",
      "The decoded document checksum differs from the original byte checksum.",
    );

  const document: SourceDocument | undefined = parsed.partial
    ? undefined
    : {
        type,
        object: parsed.header,
        body: parsed.body,
        path: file.path,
        checksum: file.checksum,
        raw: parsed.raw,
        json: parsed.json,
        key: nodeKey(type, parsed.header.id),
      };
  return { id, document };
}

function collectIdentity(
  identities: Map<string, Set<string>>,
  type: string,
  file: PlacementFile,
  id: string | null,
) {
  // A filename claim is evidence of a possible collision, not a sufficient authored identity.
  const aliases = [path.posix.basename(file.path).slice(0, -3), id];
  for (const alias of aliases) {
    if (alias === null || !isValidId(alias.toLowerCase())) continue;
    const key = nodeKey(type, normalized(alias));
    const owners = identities.get(key) ?? new Set<string>();
    owners.add(file.path);
    identities.set(key, owners);
  }
}

function classifyRoute(relative: string, definitions: readonly ObjectDefinition[]) {
  const nested = relative.startsWith("objects/");
  const destination = nested ? relative.slice("objects/".length) : relative;
  const definition = definitions.find(({ directory }) => destination.startsWith(`${directory}/`));
  if (!definition) return undefined;
  const suffix = destination.slice(definition.directory.length + 1);
  const canonicalDirectory = !suffix.includes("/");
  return { nested, definition, destination, canonicalDirectory };
}

function graphReview(
  documents: readonly SourceDocument[],
  definitions: readonly ObjectDefinition[],
  findings: Findings,
) {
  let targetCount = 0;
  for (const document of documents) {
    const fields = definitions.find(({ name }) => name === document.type)?.relations ?? [];
    for (const descriptor of fields) {
      const value = atPath(document.object, `relations.${descriptor.path}`);
      targetCount += Array.isArray(value) ? value.length : value == null ? 0 : 1;
    }
    if (targetCount > placementLimits.relationTargets) {
      findings.add({ code: "PREVIEW_LIMIT", message: "Projected relation target limit exceeded." });
      return undefined;
    }
  }
  const graph = validateGraph(documents, definitions);
  for (const { code, message, path: source, field } of graph.diagnostics)
    findings.add({
      code,
      message,
      ...(source ? { path: source } : {}),
      ...(field ? { field } : {}),
    });
  return graph.references;
}

export function reviewPlacementInventory(inventory: PlacementInventory) {
  const registry = createCoreRegistry();
  registry.assertRelationTargets();
  const findings = new Findings();
  const documents: SourceDocument[] = [];
  const candidates: Candidate[] = [];
  const identities = new Map<string, Set<string>>();
  const occupied = new Map<string, string>();
  for (const relative of inventory.entries.keys()) {
    const key = normalized(relative);
    const previous = occupied.get(key);
    if (previous !== undefined) {
      const message = "Another entry has the same normalized path.";
      findings.block(previous, "NORMALIZED_PATH_COLLISION", message);
      findings.block(relative, "NORMALIZED_PATH_COLLISION", message);
    }
    occupied.set(key, relative);
  }

  for (const file of inventory.markdown) {
    const route = classifyRoute(file.path, registry.definitions);
    if (!route) {
      findings.block(file.path, "UNKNOWN_SOURCE_TYPE", "Unregistered Markdown route.");
      continue;
    }
    const { definition, destination, canonicalDirectory, nested } = route;
    const type = definition.name;
    const { id, document } = parseRecord(file, { registry, findings, type });
    collectIdentity(identities, type, file, id);
    if (document) documents.push(document);
    if (!canonicalDirectory)
      findings.block(file.path, "NONCANONICAL_PATH", "Expected a direct collection file.");
    if (!nested) continue;

    if (occupied.has(normalized(destination)))
      findings.block(file.path, "DESTINATION_COLLISION", "Destination or alias exists.");
    if (
      !inventory.entries.get(definition.directory)?.directory &&
      occupied.has(normalized(definition.directory))
    )
      findings.block(file.path, "DESTINATION_COLLISION", "Destination collection is obstructed.");
    const canonical =
      canonicalDirectory &&
      id !== null &&
      isPortableName(id) &&
      path.posix.basename(file.path) === `${id}.md`;
    candidates.push({
      source: file.path,
      destination: canonical ? destination : null,
      type,
      id,
      checksum: file.checksum,
      bytes: file.bytes.byteLength,
      visibility: document ? (isObjectHidden(document.object) ? "hidden" : "visible") : null,
      hasAuthoredDecisionStatus:
        type === "adr" && document !== undefined
          ? typeof atPath(document.object, "decision.status") === "string"
          : null,
    });
  }

  for (const owners of identities.values()) {
    if (owners.size < 2) continue;
    for (const source of owners)
      findings.block(source, "IDENTITY_COLLISION", "Normalized identity is claimed twice.");
  }
  if (candidates.length > placementLimits.candidates)
    findings.add({
      code: "PREVIEW_LIMIT",
      message: "Candidate mappings are truncated to the preview limit.",
    });
  const references =
    findings.total === 0 ? graphReview(documents, registry.definitions, findings) : undefined;
  return {
    diagnostics: findings.diagnostics,
    diagnosticCount: findings.total,
    candidateCount: candidates.length,
    candidates: candidates.slice(0, placementLimits.candidates).map(
      (candidate): PlacementCandidate => ({
        ...candidate,
        outgoingReferences:
          references && candidate.id
            ? (references.get(nodeKey(candidate.type, candidate.id))?.length ?? 0)
            : null,
        status: findings.blocked.has(candidate.source)
          ? "blocked"
          : findings.total === 0
            ? "placement-only"
            : "unverified",
      }),
    ),
  };
}
