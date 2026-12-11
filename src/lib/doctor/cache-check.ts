import { readSelectedFile } from "./selected-file.ts";
import type { DoctorFinding, ProbeExecution } from "./types.ts";

const finding = (code: string, message: string): DoctorFinding => ({
  capability: "cache",
  code,
  severity: "warning",
  message,
  actions: ["inspect-cache"],
});
const blocked = (code: string, message: string): ProbeExecution => ({
  status: "blocked",
  coverage: "unknown",
  findings: [
    {
      ...finding(code, message),
      actions: ["retry-diagnosis"],
    },
  ],
});

export async function runCacheCheck(
  options: {
    readonly projectRoot: string;
    readonly cacheFile?: string;
    readonly allowedSymlinkRoots?: readonly string[];
  },
  signal?: AbortSignal,
): Promise<ProbeExecution> {
  if (!options.cacheFile)
    return blocked("CACHE_NOT_SELECTED", "The selected cache file is unavailable for inspection.");
  try {
    signal?.throwIfAborted();
    const read = await readSelectedFile(
      options.projectRoot,
      options.cacheFile,
      16,
      options.allowedSymlinkRoots,
      signal,
    );
    if (!read)
      return blocked("CACHE_UNSAFE", "The selected cache file could not be safely inspected.");
    const header = read.bytes;
    signal?.throwIfAborted();
    const sqlite = new TextDecoder().decode(header) === "SQLite format 3\0";
    const detail = sqlite
      ? "Cache format was observed; integrity and freshness were not checked."
      : "The selected cache has an unrecognized file header.";
    return {
      status: "findings",
      coverage: "limited",
      context: { files: 1 },
      findings: [finding(sqlite ? "CACHE_SEMANTICS_UNCHECKED" : "CACHE_HEADER_UNKNOWN", detail)],
    };
  } catch (error) {
    if (signal?.aborted)
      return blocked("CACHE_ABORTED", "The selected cache file could not be safely inspected.");
    if (error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT")
      return {
        status: "findings",
        coverage: "limited",
        findings: [
          finding("CACHE_MISSING", "The selected cache file is unavailable for inspection."),
        ],
      };
    return blocked("CACHE_UNAVAILABLE", "The selected cache file could not be safely inspected.");
  }
}
