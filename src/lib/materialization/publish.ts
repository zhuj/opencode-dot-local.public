import * as fs from "node:fs/promises";
import path from "node:path";
import { resolveAllowedPath } from "../vault/allowed-path.ts";
import { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import { fileBindings } from "./bindings.ts";
import { digest } from "./data.ts";
import type { ExpectedOutput } from "./emit.ts";
import { type OutputPlan, outputPlan } from "./output.ts";
import { scanSources } from "./scan.ts";
import type { MaterializationOptions } from "./types.ts";
import type { ValidationSnapshot } from "./validate.ts";

export async function publish(
  snapshot: ValidationSnapshot,
  expected: ExpectedOutput,
  plan: OutputPlan,
  options: MaterializationOptions,
): Promise<void> {
  options.signal?.throwIfAborted();
  if (!snapshot.registry) throw new Error("A validated registry is required for publication.");
  const currentRoot = options.allowedSymlinkRoots
    ? await resolveAllowedPath(options.vaultRoot, options.allowedSymlinkRoots)
    : await fs.realpath(options.vaultRoot);
  if (currentRoot !== snapshot.vaultRoot)
    throw new Error("SOURCE_CHANGED: Vault routing changed before publication.");
  const current = await scanSources(
    options.vaultRoot,
    snapshot.registry,
    options.signal,
    options.allowedSymlinkRoots,
  );
  const signatures = (documents: ValidationSnapshot["documents"]) =>
    JSON.stringify(documents.map((document) => [document.path, document.checksum]).sort());
  const routes = (paths: readonly string[]) => JSON.stringify([...paths].sort());
  if (
    current.diagnostics.length ||
    signatures(current.documents) !== signatures(snapshot.documents) ||
    routes(current.directories) !== routes(snapshot.sourceDirectories) ||
    routes(current.physicalFiles) !== routes(snapshot.sourceFiles)
  )
    throw new Error("SOURCE_CHANGED: Vault sources changed before publication.");
  for (const object of snapshot.result.objects) {
    try {
      await fileBindings(
        object.header,
        snapshot.projectRoot,
        options.signal,
        options.allowedSymlinkRoots,
      );
    } catch (cause) {
      options.signal?.throwIfAborted();
      throw new Error("BINDING_CHANGED: Project file bindings changed before publication.", {
        cause,
      });
    }
  }
  const fresh = await outputPlan(snapshot, expected, options);
  if (
    fresh.diagnostics.length ||
    fresh.root !== plan.root ||
    JSON.stringify([...fresh.observed]) !== JSON.stringify([...plan.observed])
  )
    throw new Error("OUTPUT_CHANGED: Output changed before publication.");
  options.signal?.throwIfAborted();
  // Pin the logical output route while keeping generated entries strict.
  // Stages are siblings of their destinations, including on a relocated filesystem.
  let maxFileBytes = 5_000_000;
  for (const bytes of [...expected.files.values(), ...plan.observed.values()])
    if (bytes !== null) maxFileBytes = Math.max(maxFileBytes, Buffer.byteLength(bytes, "utf8"));
  const output = new ConfinedFilesystem(
    path.resolve(options.projectRoot, options.outputDirectory),
    {
      allowedSymlinkRoots: options.allowedSymlinkRoots ?? [snapshot.projectRoot],
      followSymlinks: false,
      maxFileBytes,
    },
  );
  try {
    await output.initialize();
    if (output.root !== plan.root)
      throw new Error("OUTPUT_CHANGED: Output identity changed before publication.");
    // Source and output ownership are validated before committing. Each file still
    // checks its observed revision; publication is per-file, with the manifest last.
    const files = [...expected.files.keys()].filter((file) => file !== "manifest.json");
    files.push("manifest.json");
    const changedPaths = new Set(plan.drift.map((entry) => entry.path));
    // Cancellation is honored until the commit phase, never between file commits.
    // Keep one owned stage at a time: a large collection must not hold one open
    // file and directory descriptor for every generated object.
    options.signal?.throwIfAborted();
    for (const file of files) {
      if (!changedPaths.has(file)) continue;
      const bytes = expected.files.get(file);
      if (bytes === undefined) throw new Error("Missing materialization output.");
      const stage = await output.stage(file, bytes);
      try {
        const observed = plan.observed.get(file) ?? null;
        await output.publish(stage, {
          expectedChecksum: observed === null ? null : digest(observed),
        });
      } finally {
        await stage.cleanup();
      }
    }
  } finally {
    await output.close();
  }
}
