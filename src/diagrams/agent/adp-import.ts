import { createHash } from "node:crypto";
import path from "node:path";
import { type Schema, Validator } from "@cfworker/json-schema";
import { parseDocument } from "yaml";
import adp from "./adp-schemas/adp.schema.json" with { type: "json" };
import artifacts from "./adp-schemas/artifacts.schema.json" with { type: "json" };
import evaluation from "./adp-schemas/evaluation.schema.json" with { type: "json" };
import flow from "./adp-schemas/flow.schema.json" with { type: "json" };
import memory from "./adp-schemas/memory.schema.json" with { type: "json" };
import observability from "./adp-schemas/observability.schema.json" with { type: "json" };
import runtime from "./adp-schemas/runtime.schema.json" with { type: "json" };
import sandbox from "./adp-schemas/sandbox.schema.json" with { type: "json" };
import workspace from "./adp-schemas/workspace.schema.json" with { type: "json" };
import { readBoundedUtf8File } from "./bounded-file.ts";
import { AgentError, type AgentProfile } from "./contracts.ts";

export const ADP_SCHEMA_COMMIT = "ccb8e5d034e985cbdbc750ce7b8d804cab238a8a";
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const validator = new Validator(adp as unknown as Schema, "2020-12", false);
for (const schema of [
  runtime,
  flow,
  evaluation,
  memory,
  observability,
  workspace,
  sandbox,
  artifacts,
])
  validator.addSchema(schema as unknown as Schema);

export interface AdpCompatibilityItem {
  field: string;
  treatment: "metadata" | "bound" | "preserved" | "unsupported";
  explanation: string;
}
export interface AdpImportReport {
  sourceDigest: string;
  source: string;
  schema: {
    valid: boolean;
    commit: string;
    errors: Array<{ path: string; keyword: string; message: string }>;
  };
  definition?: { id: string; name?: string; version: string };
  runtimes: Array<{ id: string; backend: string }>;
  compatibility: AdpCompatibilityItem[];
  launcherOnly: boolean;
  ready: boolean;
  binding?: {
    profileId: string;
    runtimeId: string;
    commandMatches: boolean;
    argumentsMatch: boolean;
  };
  diagnostics: string[];
}

function boundedDocument(value: unknown): void {
  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let nodes = 0;
  while (pending.length) {
    const item = pending.pop()!;
    if (++nodes > 20_000 || item.depth > 64)
      throw new AgentError("ADP_DOCUMENT_BUDGET", "ADP definition exceeds the structural budget.");
    if (item.value && typeof item.value === "object") {
      for (const child of Object.values(item.value))
        pending.push({ value: child, depth: item.depth + 1 });
    } else if (typeof item.value === "number" && !Number.isFinite(item.value))
      throw new AgentError(
        "ADP_PARSE_INVALID",
        "ADP definitions must contain JSON-compatible values.",
      );
    else if (!["undefined", "object", "string", "number", "boolean"].includes(typeof item.value))
      throw new AgentError(
        "ADP_PARSE_INVALID",
        "ADP definitions must contain JSON-compatible values.",
      );
  }
}

/** Offline schema validation and explicit binding; importing never launches or writes configuration. */
export function importAdpDefinition(
  input: unknown,
  profiles: readonly AgentProfile[],
): AdpImportReport {
  if (
    !object(input) ||
    typeof input.source !== "string" ||
    !input.source.trim() ||
    Buffer.byteLength(input.source) > 256 * 1024
  )
    throw new AgentError(
      "ADP_INPUT_INVALID",
      "Provide an ADP YAML or JSON definition under 256 KiB.",
    );
  if (
    Object.keys(input).some(
      (key) => !["source", "profileId", "runtimeId", "launcherOnly"].includes(key),
    )
  )
    throw new AgentError("ADP_INPUT_INVALID", "Unknown ADP import field.");
  for (const key of ["profileId", "runtimeId"])
    if (
      input[key] !== undefined &&
      (typeof input[key] !== "string" || (input[key] as string).length > 128)
    )
      throw new AgentError("ADP_INPUT_INVALID", "Invalid ADP launcher binding.");
  if (input.launcherOnly !== undefined && typeof input.launcherOnly !== "boolean")
    throw new AgentError("ADP_INPUT_INVALID", "launcherOnly must be a boolean.");
  let manifest: unknown;
  try {
    const document = parseDocument(input.source, {
      uniqueKeys: true,
      merge: false,
      strict: true,
      logLevel: "silent",
    });
    if (document.errors.length || document.warnings.length) throw new Error("Unsupported YAML.");
    // Aliases are intentionally unsupported: no expansion or cross-document resolution.
    manifest = document.toJS({ maxAliasCount: 0 });
  } catch {
    throw new AgentError(
      "ADP_PARSE_INVALID",
      "ADP source is invalid, contains duplicate keys, aliases, or unsupported YAML constructs.",
    );
  }
  boundedDocument(manifest);
  const checked = validator.validate(manifest);
  const report: AdpImportReport = {
    source: input.source,
    sourceDigest: createHash("sha256").update(input.source).digest("hex"),
    schema: {
      valid: checked.valid,
      commit: ADP_SCHEMA_COMMIT,
      errors: checked.errors.slice(0, 24).map((error) => ({
        path: error.instanceLocation,
        keyword: error.keywordLocation,
        message: error.error,
      })),
    },
    runtimes: [],
    compatibility: [],
    launcherOnly: input.launcherOnly === true,
    ready: false,
    diagnostics: [],
  };
  if (!checked.valid || !object(manifest)) {
    report.diagnostics.push(
      "The original definition does not validate against the pinned official ADP schemas.",
    );
    return report;
  }
  report.definition = {
    id: manifest.id as string,
    version: manifest.adp_version as string,
    ...(typeof manifest.name === "string" ? { name: manifest.name } : {}),
  };
  const executions = (manifest.runtime as { execution: Record<string, unknown>[] }).execution;
  report.runtimes = executions.map((entry) => ({
    id: entry.id as string,
    backend: entry.backend as string,
  }));
  if (
    (manifest.id as string).length > 512 ||
    executions.length > 64 ||
    executions.some((entry) => (entry.id as string).length > 128) ||
    new Set(executions.map((entry) => entry.id)).size !== executions.length
  ) {
    report.diagnostics.push(
      "Definition identities exceed the launcher budget or runtime execution IDs are ambiguous.",
    );
    return report;
  }
  const selected =
    typeof input.runtimeId === "string"
      ? executions.find((entry) => entry.id === input.runtimeId)
      : executions.length === 1
        ? executions[0]
        : undefined;
  const profile =
    typeof input.profileId === "string"
      ? profiles.find((item) => item.id === input.profileId)
      : undefined;
  for (const field of Object.keys(manifest)) {
    if (
      ["adp_version", "id", "name", "description", "author", "version", "tags", "license"].includes(
        field,
      )
    )
      report.compatibility.push({
        field,
        treatment: "metadata",
        explanation: "Preserved as definition provenance; it does not select an executable.",
      });
    else if (field === "runtime")
      report.compatibility.push({
        field,
        treatment: "bound",
        explanation:
          "A selected binary entry may bind to an existing trusted launcher. Models, environment, resources, repositories, and runtime policies are not copied or executed.",
      });
    else if (["extends", "import", "overrides"].includes(field))
      report.compatibility.push({
        field,
        treatment: "unsupported",
        explanation:
          "Composition is not resolved by this importer; no remote or local references are fetched.",
      });
    else
      report.compatibility.push({
        field,
        treatment: "preserved",
        explanation:
          field === "skills"
            ? "ADP capability metadata is preserved; it is not an OpenCode SKILL.md discovery result."
            : "Preserved in the original source snapshot. This launcher does not implement these ADP execution or policy semantics.",
      });
  }
  report.diagnostics.push(
    "Schema validation does not establish an ADP conformance class. Flow, evaluation, sandbox, memory, tools, and policy semantics are not executed by this launcher adapter.",
  );
  if (!report.launcherOnly)
    report.diagnostics.push(
      "Explicit launcherOnly consent is required because the adapter does not execute the full ADP definition.",
    );
  if (Object.keys(manifest).some((field) => ["extends", "import", "overrides"].includes(field))) {
    report.diagnostics.push(
      "Resolve composition externally and import a complete definition before binding a launcher.",
    );
    return report;
  }
  if (!selected) {
    report.diagnostics.push("Select exactly one declared runtime execution entry.");
    return report;
  }
  if (selected.backend !== "binary") {
    report.diagnostics.push("Only the binary runtime backend can bind to an OpenCode launcher.");
    return report;
  }
  if (!profile) {
    report.diagnostics.push(
      "Choose an existing trusted editor runtime profile; imported commands are never executable browser input.",
    );
    return report;
  }
  const args = Array.isArray(selected.args) ? selected.args : [];
  report.binding = {
    profileId: profile.id,
    runtimeId: selected.id as string,
    commandMatches: selected.path === profile.command,
    argumentsMatch: JSON.stringify(args) === JSON.stringify(profile.args),
  };
  if (!report.binding.commandMatches || !report.binding.argumentsMatch)
    report.diagnostics.push(
      "The declared launcher differs from the bound profile. Only the trusted profile command and arguments will be used.",
    );
  report.diagnostics.push(
    "Executable availability, ACP capabilities, provider authentication, and runtime permissions require a separate profile probe.",
  );
  report.ready =
    report.launcherOnly && report.binding.commandMatches && report.binding.argumentsMatch;
  return report;
}

/** A trusted host configuration binding governs launch; the browser inspector cannot create it. */
export async function loadProfileDefinition(
  profile: AgentProfile,
  projectRoot: string,
): Promise<AdpImportReport | undefined> {
  if (!profile.adp) return undefined;
  const file = path.resolve(projectRoot, profile.adp.manifest);
  let source: string;
  try {
    source = await readBoundedUtf8File(file, 256 * 1024);
  } catch {
    throw new AgentError(
      "ADP_MANIFEST_UNAVAILABLE",
      "The configured ADP definition is unavailable or exceeds its size budget.",
      503,
    );
  }
  const report = importAdpDefinition(
    {
      source,
      profileId: profile.id,
      runtimeId: profile.adp.runtimeId,
      launcherOnly: profile.adp.launcherOnly,
    },
    [profile],
  );
  if (
    !report.schema.valid ||
    !report.ready ||
    !report.binding?.commandMatches ||
    !report.binding.argumentsMatch
  )
    throw new AgentError(
      "ADP_BINDING_INVALID",
      "The configured ADP definition must validate, select a binary runtime, and exactly match the trusted profile command and arguments with launcherOnly consent.",
      503,
    );
  return report;
}
