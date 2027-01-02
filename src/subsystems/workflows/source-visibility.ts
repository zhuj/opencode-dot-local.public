import { createHash } from "node:crypto";
import type { ObjectFacade } from "../../lib/types.ts";
import { errorCode } from "../../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import { getWorkflowHostContext } from "./workflow-profiles.ts";

const entryLimit = 512;
const locationLimit = 12;

/** Probe only the redundant prefix. A negative result never certifies overall source coverage. */
export async function sourceVisibility(facade: ObjectFacade) {
  const config = getWorkflowHostContext(facade)?.config;
  const directories = new Set(facade.definitions.map(({ directory }) => directory));
  if (!config || directories.has("objects"))
    return { state: "not-applicable", probeComplete: false, revision: null };
  const files = new ConfinedFilesystem(config.root, {
    readOnly: true,
    createRoot: false,
    followSymlinks: false,
    ...(config.sync.allowedSymlinkRoots
      ? { allowedSymlinkRoots: config.sync.allowedSymlinkRoots }
      : {}),
  });
  const digest = createHash("sha256");
  const locations: { directory: string; count: number }[] = [];
  let count = 0;
  let probeComplete = true;
  let remaining = entryLimit;
  try {
    await files.ensureDirectory("", false);
    const nested = await files.readDirectory("objects").catch((error: unknown) => {
      if (errorCode(error) === "ENOENT") return [];
      throw error;
    });
    for (const collection of nested) {
      if (--remaining < 0) break;
      digest.update(collection.name).update("\0");
      if (!collection.isDirectory() || !directories.has(collection.name)) {
        probeComplete = false;
        continue;
      }
      const directory = `objects/${collection.name}`;
      let found = 0;
      for (const entry of await files.readDirectory(directory)) {
        if (--remaining < 0) break;
        digest.update(entry.name).update("\0");
        if (!entry.isFile()) probeComplete = false;
        else if (/\.md$/i.test(entry.name)) found++;
      }
      count += found;
      if (found && locations.length < locationLimit) locations.push({ directory, count: found });
    }
  } catch {
    probeComplete = false;
  } finally {
    await files.close();
  }
  probeComplete &&= remaining >= 0;
  const warning = count > 0 || !probeComplete;
  return {
    state: warning ? "incomplete" : "no-nesting-detected",
    scope: "objects/<registered-directory>/*.md relative to source root; names only",
    probeComplete,
    count,
    entryLimit,
    locations,
    locationsOmitted: count > locations.reduce((n, item) => n + item.count, 0),
    revision: digest.update(JSON.stringify([count, probeComplete, locations])).digest("hex"),
    nextAction: warning
      ? "Do not infer absence. Validate sources and run doctor preview-placement offline before writing."
      : "Use full validation for overall coverage.",
  };
}
