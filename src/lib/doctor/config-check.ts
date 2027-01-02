import { parseDocument } from "yaml";
import { readSelectedFile } from "./selected-file.ts";
import type { DoctorFinding, ProbeExecution } from "./types.ts";

const message = "The selected configuration file could not be safely inspected.";
const finding = (code: string, text: string, action: "inspect-config"): DoctorFinding => ({
  capability: "config",
  code,
  severity: "warning",
  message: text,
  actions: [action],
});
const blocked = (code: string, text: string): ProbeExecution => ({
  status: "blocked",
  coverage: "unknown",
  findings: [{ ...finding(code, text, "inspect-config"), actions: ["retry-diagnosis"] }],
});

export async function runConfigCheck(
  options: {
    readonly projectRoot: string;
    readonly configFile?: string;
    readonly allowedSymlinkRoots?: readonly string[];
  },
  signal?: AbortSignal,
): Promise<ProbeExecution> {
  if (!options.configFile)
    return blocked("CONFIG_NOT_SELECTED", "The selected configuration file is unavailable.");
  try {
    signal?.throwIfAborted();
    const read = await readSelectedFile(
      options.projectRoot,
      options.configFile,
      1_048_576,
      options.allowedSymlinkRoots,
      signal,
    );
    if (!read || read.size > 1_048_576n) return blocked("CONFIG_UNSAFE", message);
    const file = read.physical;
    const bytes = read.bytes;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    signal?.throwIfAborted();
    if (file.endsWith(".json")) {
      const parsed: unknown = JSON.parse(text);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    } else {
      const document = parseDocument(text, {
        version: "1.2",
        uniqueKeys: true,
        merge: false,
        prettyErrors: false,
        logLevel: "silent",
      });
      if (document.errors.length || document.warnings.length) throw new Error();
      const parsed = document.toJS({ maxAliasCount: 50 });
      if (parsed !== null && (typeof parsed !== "object" || Array.isArray(parsed)))
        throw new Error();
    }
    return {
      status: "ok",
      coverage: "limited",
      context: { files: 1 },
      findings: [
        finding(
          "CONFIG_SEMANTICS_UNCHECKED",
          "Configuration syntax is valid; runtime semantics were not checked.",
          "inspect-config",
        ),
      ],
    };
  } catch (error) {
    if (signal?.aborted) return blocked("CONFIG_ABORTED", message);
    if (error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT")
      return blocked("CONFIG_MISSING", "The selected configuration file is unavailable.");
    return {
      status: "findings",
      coverage: "limited",
      context: { files: 1 },
      findings: [
        finding("CONFIG_INVALID", "The selected configuration file is invalid.", "inspect-config"),
      ],
    };
  }
}
