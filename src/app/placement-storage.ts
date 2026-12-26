import { constants } from "node:fs";
import { realpath, statfs } from "node:fs/promises";
import type { FrameworkConfig } from "../lib/types.ts";
import { ConfinedDirectory, errorCode } from "../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import {
  checkWriterMarkers,
  comparePath,
  digest,
  fingerprint,
  inventoryPlacementSources,
  optionalEntry,
  PlacementError,
  type PlacementInventory,
  placementLimits,
  readPlacementFile,
  withDirectory,
} from "./placement-inventory.ts";
import { readStorageMigration } from "./storage-migration-state.ts";

const markerPaths = [".config.yaml", ".migration.yaml"] as const;
const unsupportedPaths = [
  ".subsystem-layout-v1",
  ".subsystem-layout-v2",
  ".local.yaml",
  "model.yaml",
  ".structree",
  ".diagram",
  ".objects",
  ".relations",
  ".annotations",
  ".tasks",
  ".safe",
] as const;

async function readMarker(state: ConfinedDirectory, name: (typeof markerPaths)[number]) {
  const before = await optionalEntry(state, name);
  if (!before)
    throw new PlacementError(
      "STORAGE_VERSION",
      "Both v3 metadata files must be present.",
      `.local/${name}`,
    );
  const file = await readPlacementFile(
    state,
    { name, path: `.local/${name}`, before },
    placementLimits.metadataBytes,
  );
  return { fingerprint: fingerprint(before), checksum: file.checksum };
}

async function verifyMarkers(state: ConfinedDirectory) {
  const markers = [];
  for (const name of markerPaths) markers.push(await readMarker(state, name));
  const observed = new Set(markers.map((marker) => marker.fingerprint));
  const files = new ConfinedFilesystem(state.anchor, {
    readOnly: true,
    confinement: "descriptor",
    maxFileBytes: placementLimits.metadataBytes,
    // The shared metadata reader reopens the state route. Admit bytes only from
    // a file already observed through the pinned project-state descriptor.
    async readBuffer(handle, buffer, offset, length, position) {
      if (!observed.has(fingerprint(await handle.stat())))
        throw new PlacementError("SOURCE_DRIFT", "Migration marker changed during preview.");
      return handle.read(buffer, offset, length, position);
    },
  });
  try {
    const metadata = await readStorageMigration(files).catch((error: unknown) => {
      if (error instanceof PlacementError) throw error;
      throw new PlacementError("STORAGE_VERSION", "V3 migration metadata are invalid or disagree.");
    });
    if (
      files.root !== state.absolute ||
      metadata.legacyRoot ||
      metadata.config?.currentVersion !== 3 ||
      metadata.manifest?.currentVersion !== 3
    )
      throw new PlacementError(
        "STORAGE_VERSION",
        "Expected two agreeing version 3 markers for the modern layout.",
      );
    for (const [index, name] of markerPaths.entries()) {
      if (JSON.stringify(await readMarker(state, name)) !== JSON.stringify(markers[index]))
        throw new PlacementError(
          "SOURCE_DRIFT",
          "Migration marker changed during preview.",
          `.local/${name}`,
        );
    }
    return { markers, history: metadata.config.history };
  } finally {
    await files.close();
  }
}

export async function readPlacementStorage(projectRoot: string, config: FrameworkConfig) {
  if (
    process.platform !== "linux" ||
    !constants.O_DIRECTORY ||
    !constants.O_NOFOLLOW ||
    (await statfs("/proc/self/fd").catch(() => undefined))?.type !== 0x9fa0
  )
    throw new PlacementError(
      "UNSUPPORTED_PLATFORM",
      "Preview requires Linux descriptor confinement with procfs.",
    );

  const verifyBinding = async () => {
    if ((await realpath(projectRoot)) !== projectRoot)
      throw new PlacementError(
        "PROJECT_BINDING",
        "The project route must be canonical and unlinked.",
      );
  };
  await verifyBinding();
  const project = await ConfinedDirectory.openAbsolute(
    projectRoot,
    true,
    undefined,
    projectRoot,
    verifyBinding,
  );
  try {
    if (await optionalEntry(project, ".local.v3"))
      throw new PlacementError(
        "INTERRUPTED_PUBLICATION",
        "Staged .local.v3 exists. Inspect publication before preview.",
        ".local.v3",
      );
    const backup = await optionalEntry(project, ".local.old");
    const local = await optionalEntry(project, ".local");
    if (backup && (!backup.isDirectory() || !local))
      throw new PlacementError(
        "INTERRUPTED_PUBLICATION",
        "Unexpected .local.old. Inspect publication before preview.",
        ".local.old",
      );
    if (!local?.isDirectory())
      throw new PlacementError(
        "PROJECT_BINDING",
        "Expected an existing, unlinked .local directory.",
        ".local",
      );

    return await withDirectory(project, ".local", async (state) => {
      const source = await optionalEntry(state, "objects");
      if (!source?.isDirectory())
        throw new PlacementError(
          "PROJECT_BINDING",
          "Expected an existing, unlinked object vault.",
          ".local/objects",
        );
      for (const name of unsupportedPaths)
        if (await optionalEntry(state, name))
          throw new PlacementError(
            "UNSUPPORTED_LAYOUT",
            "A retired storage route is present.",
            `.local/${name}`,
          );
      const metadata = await verifyMarkers(state);
      if (
        backup &&
        !metadata.history.some(
          ({ id, from, to }) => id === "261217-v2-to-v3" && from === 2 && to === 3,
        )
      )
        throw new PlacementError(
          "INTERRUPTED_PUBLICATION",
          "Existing .local.old lacks matching publication history.",
          ".local.old",
        );

      await checkWriterMarkers(state, ".local");
      return await withDirectory(state, "objects", async (root) => {
        await checkWriterMarkers(root, ".local/objects");
        const inventory = await inventoryPlacementSources(
          root,
          Math.min(config.sync.maxFileBytes, placementLimits.fileBytes),
        );
        const revision = digest(
          JSON.stringify([
            projectRoot,
            fingerprint(await project.handle.stat()),
            fingerprint(await state.handle.stat()),
            fingerprint(await root.handle.stat()),
            metadata.markers,
            backup ? fingerprint(backup) : null,
            storageEntries(inventory),
            inventory.markdown.map(({ path, checksum }) => [path, checksum]),
          ]),
        );
        await project.verify();
        await state.verify();
        await root.verify();
        return { inventory, revision };
      });
    });
  } finally {
    await project.close();
  }
}

function storageEntries(inventory: PlacementInventory) {
  return [...inventory.entries].sort(([left], [right]) => comparePath(left, right));
}

export function storageDiagnostic(error: unknown, rechecking: boolean): PlacementError {
  if (error instanceof PlacementError) return error;
  if (rechecking || errorCode(error) === "PATH" || errorCode(error) === "ENOENT")
    return new PlacementError(
      "SOURCE_DRIFT",
      "A bound route became unavailable or changed during preview.",
    );
  return new PlacementError("SOURCE_READ", "Unable to read the bound placement inventory.");
}
