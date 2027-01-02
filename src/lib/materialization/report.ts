import { createHash } from "node:crypto";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { FrameworkError } from "../errors.ts";
import type { MaterializedObject } from "../model/index.ts";
import type {
  Diagnostic,
  MaterializationResult,
  PartialObject,
  ValidationResult,
} from "./types.ts";

export const REPORT_BYTES_DEFAULT = 32_768;
export const REPORT_BYTES_MIN = 4_096;
export const REPORT_BYTES_MAX = 262_144;

export interface ValidationReportRequest {
  readonly invalidAsData?: boolean;
  readonly inventory?: boolean;
  readonly includeBody?: boolean;
  readonly offset?: number;
  readonly limit?: number;
  readonly diagnosticOffset?: number;
  readonly diagnosticLimit?: number;
  readonly driftOffset?: number;
  readonly driftLimit?: number;
  readonly maxBytes?: number;
  readonly expectedRevision?: string;
}

interface ReportPage {
  offset: number;
  limit: number;
  total: number;
  returned: number;
  hasMore: boolean;
  nextOffset: number | null;
  omittedItems: number;
  omittedDetails: number;
  complete: boolean;
}

interface Section {
  readonly page: ReportPage;
  readonly items: Record<string, unknown>[];
  readonly get: (index: number) => Record<string, unknown>;
  readonly compact: (index: number) => Record<string, unknown>;
  readonly minimal: (index: number) => Record<string, unknown>;
}

const sourceOmissionCodes = new Set([
  "SOURCE_READ",
  "SOURCE_PATH",
  "UNKNOWN_SOURCE_TYPE",
  "VALIDATION_SETUP",
  "ABORTED",
]);

function integer(value: number | undefined, fallback: number, min: number, max: number): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < min || result > max)
    throw new FrameworkError("INVALID_INPUT", `Expected an integer from ${min} to ${max}.`);
  return result;
}

/** Validate before invoking a materializer so malformed paging cannot publish anything. */
export function assertReportRequest(request: ValidationReportRequest, publishing = false): void {
  integer(request.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  integer(request.diagnosticOffset, 0, 0, Number.MAX_SAFE_INTEGER);
  integer(request.driftOffset, 0, 0, Number.MAX_SAFE_INTEGER);
  integer(request.limit, 20, 1, 100);
  integer(request.diagnosticLimit, 20, 0, 100);
  integer(request.driftLimit, 20, 0, 100);
  integer(request.maxBytes, REPORT_BYTES_DEFAULT, REPORT_BYTES_MIN, REPORT_BYTES_MAX);
  if ((request.includeBody || (request.offset ?? 0) > 0) && !request.inventory)
    throw new FrameworkError(
      "INVALID_INPUT",
      "includeBody and inventory offset require inventory:true.",
    );
  if (request.expectedRevision !== undefined && !/^[a-f0-9]{64}$/.test(request.expectedRevision))
    throw new FrameworkError(
      "INVALID_INPUT",
      "expectedRevision must be a SHA-256 report revision.",
    );
  const continuing =
    (request.offset ?? 0) > 0 ||
    (request.diagnosticOffset ?? 0) > 0 ||
    (request.driftOffset ?? 0) > 0;
  if (continuing && request.expectedRevision === undefined)
    throw new FrameworkError("INVALID_INPUT", "Nonzero page offsets require expectedRevision.");
  if (publishing && (continuing || request.expectedRevision !== undefined))
    throw new FrameworkError(
      "INVALID_INPUT",
      "Use check:true for materialization report pagination.",
    );
}

/** Hash observations, including partial-source checksums and findings, without serializing bodies again. */
export function validationReportRevision(result: ValidationResult | MaterializationResult): string {
  const hash = createHash("sha256");
  const add = (value: unknown) => hash.update(`${JSON.stringify(value)}\n`);
  add({ valid: result.valid, counts: result.counts, diagnostics: result.diagnostics });
  for (const object of result.objects)
    add({
      type: object.type,
      id: object.id,
      source: object.source,
      references: object.references,
      fileBindings: object.fileBindings,
    });
  for (const object of result.partialObjects)
    add({ type: object.type, id: object.id, source: object.source, partial: true });
  if ("clean" in result)
    add({
      clean: result.clean,
      published: result.published,
      manifest: result.manifest,
      drift: result.drift,
    });
  return hash.digest("hex");
}

function page(offset: number, limit: number, total: number): ReportPage {
  return {
    offset,
    limit,
    total,
    returned: 0,
    hasMore: offset < total,
    nextOffset: offset < total ? offset : null,
    omittedItems: total,
    omittedDetails: 0,
    complete: total === 0 && offset === 0,
  };
}

function updatePage(section: Section, continuationAllowed: boolean): void {
  const { page, items } = section;
  page.returned = items.length;
  page.hasMore = page.offset + page.returned < page.total;
  page.nextOffset = continuationAllowed && page.hasMore ? page.offset + page.returned : null;
  page.omittedItems = page.total - page.returned;
  page.omittedDetails = items.filter((item) => item.detailsOmitted === true).length;
  page.complete = page.offset === 0 && !page.hasMore && page.omittedDetails === 0;
}

/** Bounds the complete serialized tool result, including both copies of its JSON report. */
export function validationReport(
  result: ValidationResult | MaterializationResult,
  request: ValidationReportRequest = {},
  observation: {
    readonly observedAt: string;
    readonly registeredTypes: number;
    readonly materializationMode?: "check" | "publish";
  },
): CallToolResult {
  if ("clean" in result && observation.materializationMode === undefined)
    throw new FrameworkError("INVALID_INPUT", "Materialization reports require an explicit mode.");
  const publishing = observation.materializationMode === "publish";
  assertReportRequest(request, publishing);
  const revision = validationReportRevision(result);
  if (request.expectedRevision !== undefined && request.expectedRevision !== revision)
    throw new FrameworkError(
      "SOURCE_CHANGED",
      "Validation observations changed; restart from offset 0.",
      {
        currentRevision: revision,
      },
    );
  const diagnostics: Record<string, unknown>[] = [];
  const inventoryItems: Record<string, unknown>[] = [];
  const drift: Record<string, unknown>[] = [];
  const diagnosticPage = page(
    request.diagnosticOffset ?? 0,
    request.diagnosticLimit ?? 20,
    result.diagnostics.length,
  );
  const inventoryPage = page(
    request.offset ?? 0,
    request.limit ?? 20,
    result.objects.length + result.partialObjects.length,
  );
  const maxBytes = request.maxBytes ?? REPORT_BYTES_DEFAULT;
  const output = {
    maxBytes,
    returnedBytes: 0,
    boundary: "serialized-call-tool-result-excluding-jsonrpc-envelope",
    truncated: false,
    byteLimited: false,
  };
  const report: Record<string, unknown> = {
    schema: "object-validation-report/v1",
    valid: result.valid,
    counts: result.counts,
    scope: { source: "host-configured-vault", registeredTypes: observation.registeredTypes },
    observation: {
      revision,
      observedAt: observation.observedAt,
      consistency: "non-transactional",
      sourceComplete: !result.diagnostics.some((item) => sourceOmissionCodes.has(item.code)),
    },
    pagination: {
      continuationAllowed: !publishing,
      ...(publishing
        ? {
            restart: { check: true, offset: 0, diagnosticOffset: 0, driftOffset: 0 },
            instruction: "Start a new check observation, then use its revision to continue.",
          }
        : {}),
    },
    diagnostics,
    diagnosticsPage: diagnosticPage,
    inventory: {
      included: request.inventory === true,
      includeBody: request.includeBody === true,
      ...inventoryPage,
      items: inventoryItems,
    },
    output,
  };
  const inventory = report.inventory as ReportPage & Record<string, unknown>;
  if (publishing) inventory.nextOffset = null;
  const sections: Section[] = [
    {
      page: diagnosticPage,
      items: diagnostics,
      get: (index) => ({ ...result.diagnostics[index] }),
      compact: (index) => {
        const item = result.diagnostics[index] as Diagnostic;
        return {
          index,
          code: item.code,
          severity: item.severity,
          object: item.object,
          path: item.path,
          message: "Diagnostic details exceed this response's byte budget.",
          detailsOmitted: true,
          reason: "item-exceeds-byte-budget",
        };
      },
      minimal: (index) => ({
        index,
        code: result.diagnostics[index]?.code,
        severity: result.diagnostics[index]?.severity,
        detailsOmitted: true,
        reason: "item-exceeds-byte-budget",
      }),
    },
  ];
  if (request.inventory) {
    const itemAt = (index: number): MaterializedObject | PartialObject =>
      (index < result.objects.length
        ? result.objects[index]
        : result.partialObjects[index - result.objects.length]) as
        | MaterializedObject
        | PartialObject;
    const omittedFields = (item: MaterializedObject | PartialObject) => [
      "header",
      ...("partial" in item ? [] : ["references", "fileBindings"]),
      ...(request.includeBody ? ["body"] : []),
    ];
    sections.push({
      page: inventory,
      items: inventoryItems,
      get: (index) => {
        const { body, ...item } = itemAt(index);
        return {
          ...item,
          partial: "partial" in item && item.partial === true,
          ...(request.includeBody ? { body } : {}),
        };
      },
      compact: (index) => {
        const item = itemAt(index);
        return {
          index,
          type: item.type,
          id: item.id,
          source: item.source,
          partial: "partial" in item && item.partial === true,
          ...("identitySource" in item ? { identitySource: item.identitySource } : {}),
          detailsOmitted: true,
          omittedFields: omittedFields(item),
          reason: "item-exceeds-byte-budget",
        };
      },
      minimal: (index) => ({
        index,
        detailsOmitted: true,
        omittedFields: ["identity", "source", ...omittedFields(itemAt(index))],
        reason: "item-exceeds-byte-budget",
      }),
    });
  }
  if ("clean" in result) {
    report.clean = result.clean;
    report.published = result.published;
    report.manifest =
      result.manifest === null
        ? null
        : {
            version: result.manifest.version,
            generatorVersion: result.manifest.generatorVersion,
            schemaFingerprint: result.manifest.schemaFingerprint,
            sources: result.manifest.sources.length,
            outputs: result.manifest.outputs.length,
            ownedOutputs: result.manifest.ownedOutputs.length,
            detail: "summary",
          };
    report.drift = drift;
    const driftPage = page(request.driftOffset ?? 0, request.driftLimit ?? 20, result.drift.length);
    report.driftPage = driftPage;
    sections.push({
      page: driftPage,
      items: drift,
      get: (index) => ({ ...result.drift[index] }),
      compact: (index) => ({
        index,
        status: result.drift[index]?.status,
        detailsOmitted: true,
        omittedFields: ["path"],
        reason: "item-exceeds-byte-budget",
      }),
      minimal: (index) => ({ index, detailsOmitted: true, reason: "item-exceeds-byte-budget" }),
    });
  }
  for (const section of sections)
    if (section.page.offset > section.page.total)
      throw new FrameworkError("INVALID_INPUT", "Page offset exceeds the observed result count.");
  const failed =
    "clean" in result
      ? !result.valid || !result.clean
      : !result.valid &&
        (!request.invalidAsData ||
          result.diagnostics.some(({ code }) =>
            ["VALIDATION_SETUP", "ABORTED", "SOURCE_READ", "SOURCE_PATH"].includes(code),
          ));
  const toolResult = (): CallToolResult => ({
    content: [{ type: "text", text: JSON.stringify(report) }],
    structuredContent: report,
    isError: failed,
  });
  const size = (): number => {
    for (const section of sections) updatePage(section, !publishing);
    output.truncated = sections.some((section) => !section.page.complete);
    // returnedBytes accounts for its own decimal representation in both copies.
    for (let iteration = 0; iteration < 4; iteration++) {
      const measured = Buffer.byteLength(JSON.stringify(toolResult()), "utf8");
      if (measured === output.returnedBytes) return measured;
      output.returnedBytes = measured;
    }
    return output.returnedBytes;
  };
  if (size() > maxBytes)
    throw new FrameworkError("OUTPUT_BUDGET", "Report metadata exceeds the output budget.");
  const active = sections.filter((section) => section.page.limit > 0 && section.page.hasMore);
  for (let sectionIndex = 0; sectionIndex < active.length; sectionIndex++) {
    const section = active[sectionIndex] as Section;
    const startBytes = size();
    const share = Math.floor((maxBytes - startBytes) / (active.length - sectionIndex));
    const sectionLimit = startBytes + share;
    const end = Math.min(section.page.total, section.page.offset + section.page.limit);
    for (let index = section.page.offset; index < end; index++) {
      section.items.push(section.get(index));
      if (size() <= sectionLimit) continue;
      section.items.pop();
      output.byteLimited = true;
      if (section.items.length > 0) break;
      section.items.push(section.compact(index));
      if (size() > sectionLimit) {
        section.items[0] = section.minimal(index);
        if (size() > sectionLimit) {
          section.items.pop();
          break;
        }
      }
    }
  }
  if (size() > maxBytes)
    throw new FrameworkError("OUTPUT_BUDGET", "Report exceeds the output budget.");
  return toolResult();
}
