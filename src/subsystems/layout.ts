import {
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  realpath,
  statfs,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { defaultConfig } from "../lib/config.ts";
import { FrameworkError } from "../lib/errors.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import { AllowedPathPolicy } from "../lib/vault/allowed-path.ts";
import { ConfinedDirectory, errorCode } from "../lib/vault/confined-directory.ts";
import { storageSymlinkRoots } from "../storage-paths.ts";
import { domainSourceDirectories, relationAnnotationDirectory } from "./domain-objects/storage.ts";
import { readMemoryFilesConfig } from "./memory/files/config.ts";
import { memoryDefinitions } from "./memory/registry.ts";
import { readProgressFilesConfig } from "./progress/files/config.ts";
import { progressDefinitions, taskQueueDefinition } from "./progress/registry.ts";
import { safeDefinitions } from "./safe/registry.ts";

// Legacy v1: task_queue lived under .tasks; the progress definitions that
// predate the merge exclude it there. The v2 .tasks owner holds every
// progress definition (task-queues directory already exists under .tasks in
// both layouts, so no additive marker is needed).
const legacyProgressDefinitions = progressDefinitions.filter(
  (definition) => definition.name !== "task_queue",
);
const legacyOwners = [
  { name: ".memory", reserved: true, definitions: memoryDefinitions },
  { name: ".progress", reserved: true, definitions: legacyProgressDefinitions },
  { name: ".tasks", reserved: false, definitions: [taskQueueDefinition] },
  { name: ".safe", reserved: false, definitions: safeDefinitions },
] as const;
const owners = [
  { name: ".memory", reserved: true, definitions: memoryDefinitions },
  { name: ".tasks", reserved: false, definitions: progressDefinitions },
  { name: ".safe", reserved: false, definitions: safeDefinitions },
] as const;
type Owner = {
  readonly name: string;
  readonly reserved: boolean;
  readonly definitions: readonly { readonly directory: string; readonly additive?: boolean }[];
};
const legacyClaim = ".subsystem-layout-v1";
const claim = ".subsystem-layout-v2";
/**
 * Definition directories added after the v2 layout was first published,
 * derived from the `additive` marker on their definitions. On an existing
 * managed vault these are created additively (directory and vault symlink)
 * so an upgrade opens instead of failing verification; directories from the
 * original layout keep their strict verification.
 */
const additiveDirectories = new Set(
  ([...owners, ...legacyOwners] as readonly Owner[]).flatMap((owner) =>
    owner.definitions.filter((definition) => definition.additive).map((d) => d.directory),
  ),
);
const vaultName = ".structree";
const conflict = (message: string) =>
  new FrameworkError("CONFIG", `Native subsystem layout: ${message}`);

/** Aliases contain no records. Every target remains in its owning subsystem. */
export const domainObjectLinks = Object.freeze(
  [...domainSourceDirectories, [relationAnnotationDirectory, "annotation"] as const].map(
    ([source, kind]) => {
      const [owner, collection] = source.split("/");
      if (!owner || !collection) throw new Error("Invalid domain source directory");
      return Object.freeze({ source, alias: `.domains/${owner.slice(1)}/${collection}`, kind });
    },
  ),
);

async function inspect(filename: string) {
  try {
    return await lstat(filename);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * Ownership evidence for directories the initializer creates additively: a
 * marker stamped inside each such directory separates initializer-owned dirs
 * (from this or a crashed earlier run) from unrelated populated directories
 * that happen to sit at an additive route when the vault link is absent.
 */
const ownerMarker = ".structree-layout-owner";
const ownerMarkerText = (name: string): string => `dot-local subsystem layout owner: ${name}\n`;

async function stampOwnerMarker(target: ConfinedDirectory, name: string): Promise<void> {
  try {
    await writeFile(target.child(ownerMarker), ownerMarkerText(name), {
      encoding: "utf8",
      mode: 0o600,
      flag: "wx",
    });
    await target.sync();
  } catch (error) {
    // A concurrent initializer may have stamped the directory first.
    if (errorCode(error) !== "EEXIST") throw error;
  }
}

async function hasOwnerMarker(target: ConfinedDirectory, name: string): Promise<boolean> {
  const info = await inspect(target.child(ownerMarker));
  if (!info?.isFile()) return false;
  try {
    return (await readFile(target.child(ownerMarker), "utf8")) === ownerMarkerText(name);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return false;
    throw error;
  }
}

async function assertAdoptable(target: ConfinedDirectory, name: string): Promise<void> {
  await target.verify();
  const entries = await readdir(target.absolute);
  const owned = entries.includes(ownerMarker) && (await hasOwnerMarker(target, name));
  if (!owned && entries.some((entry) => entry !== ownerMarker))
    throw conflict(
      `incorrect owner for ${name}: the directory is populated but was not created by the subsystem layout initializer; move its contents aside or remove them, then retry`,
    );
  if (!owned) await stampOwnerMarker(target, name);
}

// The namespace is app-owned; only the outer .local route may be relocated. Never
// adopt a pre-existing peer record directory, even when it appears to be empty.
async function preflight(state: ConfinedDirectory): Promise<void> {
  // A detached v1 progress owner is ambiguous too; do not create a second work-item store.
  for (const owner of [...owners, legacyOwners[1]]) {
    const info = await inspect(state.child(owner.name));
    if (!info) continue;
    if (!info.isDirectory()) throw conflict(`expected a real ${owner.name} directory`);
    const directory = await state.open(owner.name);
    try {
      const names = owner.reserved
        ? [".objects"]
        : owner.definitions.map((definition) => definition.directory);
      for (const name of names) {
        if (await inspect(directory.child(name)))
          throw conflict(`existing ${owner.name}/${name}; no data was adopted`);
      }
    } finally {
      await directory.close();
    }
  }
}

async function exclusiveDirectory(parent: ConfinedDirectory, name: string) {
  await parent.verify();
  try {
    await mkdir(parent.child(name), { mode: 0o700 });
  } catch (error) {
    if (errorCode(error) === "EEXIST")
      throw conflict(`route ${name} already exists; reopen after the initializer finishes`);
    throw error;
  }
  await parent.sync();
  return parent.open(name);
}

async function routes(
  state: ConfinedDirectory,
  vault: ConfinedDirectory,
  create: boolean,
  selected: readonly Owner[],
) {
  for (const owner of selected) {
    const directory = await state.open(owner.name, create);
    try {
      const source = !owner.reserved
        ? directory
        : create
          ? await exclusiveDirectory(directory, ".objects")
          : await directory.open(".objects");
      try {
        for (const { directory: name } of owner.definitions) {
          const additive = !create && additiveDirectories.has(name);
          const targetInfo = create || additive ? await inspect(source.child(name)) : undefined;
          const target =
            create || (additive && !targetInfo)
              ? await exclusiveDirectory(source, name)
              : await source.open(name);
          try {
            const expected = path.relative(vault.absolute, target.absolute);
            const linkInfo = await inspect(vault.child(name));
            if (create || (additive && !targetInfo)) {
              // Stamp only additive routes: they are the ones a later vault-link
              // loss may need to re-adopt without guessing at ownership.
              if (additiveDirectories.has(name)) await stampOwnerMarker(target, name);
            } else if (!create && additive && !linkInfo) {
              // The vault link is absent but the target already exists. Adopt an
              // empty or initializer-marked directory; never adopt unrelated data.
              await assertAdoptable(target, name);
            }
            if (create || (additive && !linkInfo)) {
              await vault.verify();
              try {
                await symlink(expected, vault.child(name), "dir");
              } catch (error) {
                // A concurrent upgrade may have published the route first;
                // the readlink/realpath verification below still decides.
                if (errorCode(error) !== "EEXIST") throw error;
              }
              await vault.sync();
            }
            if (
              !(await inspect(vault.child(name)))?.isSymbolicLink() ||
              (await readlink(vault.child(name))) !== expected ||
              (await realpath(vault.child(name))) !== target.absolute
            )
              throw conflict(`incorrect owner for ${name}`);
            await target.verify();
          } finally {
            await target.close();
          }
        }
      } finally {
        if (source !== directory) await source.close();
      }
    } finally {
      await directory.close();
    }
  }
  if (create) await vault.sync();
}

async function initialize(state: ConfinedDirectory, config: FrameworkConfig, projectRoot: string) {
  // Check the claim *after* the vault: concurrent first opens cannot mistake a
  // partially created vault for a legacy one. Never clear a failed/crashed claim.
  const existing = await inspect(state.child(vaultName));
  const v1 = await inspect(state.child(legacyClaim));
  const v2 = await inspect(state.child(claim));
  if (v1 && v2) throw conflict("multiple layout versions; no source owner was changed");
  const version = v2 ?? v1;
  if (existing && !version) {
    if (!existing.isDirectory() && !existing.isSymbolicLink())
      throw conflict("invalid legacy vault");
    return;
  }
  // Mixed backends require the generic vault's per-source boundary so an
  // admitted top-level route cannot lead through a descendant into another owner.
  const fileAdaptersEnabled =
    readMemoryFilesConfig(config, projectRoot).enabled ||
    readProgressFilesConfig(config, projectRoot).enabled;
  // Preserve the existing flat default for file-enabled and portable hosts.
  // An already managed vault cannot switch ownership when the settings change.
  if (
    !version &&
    ((fileAdaptersEnabled && !config.sync.confineSourceDirectories) ||
      !state.descriptors ||
      !config.sync.allowedSymlinkRoots?.length)
  )
    return;
  if (fileAdaptersEnabled && !config.sync.confineSourceDirectories)
    throw conflict(
      "a file backend with managed native routes requires sync.confineSourceDirectories",
    );
  if (!state.descriptors || !config.sync.allowedSymlinkRoots?.length)
    throw conflict(
      "managed routes require Linux descriptor confinement and authorized storage links",
    );
  if (version) {
    const marker = await state.open(v1 ? legacyClaim : claim);
    try {
      if (!(await inspect(marker.child("ready")))?.isDirectory())
        throw conflict(
          "initialization is incomplete; retry after completion or inspect the retained claim",
        );
    } finally {
      await marker.close();
    }
    const vault = await state.open(vaultName);
    try {
      await routes(state, vault, false, v1 ? legacyOwners : owners);
    } finally {
      await vault.close();
    }
    return;
  }
  await preflight(state);
  const marker = await exclusiveDirectory(state, claim);
  try {
    await preflight(state);
    const vault = await exclusiveDirectory(state, vaultName);
    try {
      await routes(state, vault, true, owners);
    } finally {
      await vault.close();
    }
    await (await exclusiveDirectory(marker, "ready")).close();
  } finally {
    await marker.close();
  }
}

async function withProjectState(
  projectRoot: string,
  config: FrameworkConfig,
  use: (state: ConfinedDirectory) => Promise<void>,
): Promise<void> {
  if (path.resolve(projectRoot, config.root) !== path.resolve(projectRoot, defaultConfig.root))
    return;
  const policy = await AllowedPathPolicy.create(storageSymlinkRoots(projectRoot));
  const descriptors =
    process.platform === "linux" &&
    (await statfs("/proc/self/fd").catch(() => undefined))?.type === 0x9fa0;
  const project = await ConfinedDirectory.openAbsolute(
    await policy.resolve(projectRoot),
    descriptors,
    policy,
    projectRoot,
  );
  try {
    const local = await project.open(".local", true);
    try {
      const state = await ConfinedDirectory.openAbsolute(
        local.absolute,
        descriptors,
        policy,
        local.logicalPath,
        () => local.verify(),
        false,
      );
      try {
        await use(state);
        await state.verify();
      } finally {
        await state.close();
      }
    } finally {
      await local.close();
    }
  } finally {
    await project.close();
  }
}

async function domainLinks(state: ConfinedDirectory): Promise<void> {
  // An operator-selected legacy vault route is not silently extended elsewhere.
  const existing = await inspect(state.child(vaultName));
  if (existing?.isSymbolicLink()) return;
  const vault = await state.open(vaultName, true);
  try {
    // Validate all existing owner and alias routes before creating missing routes.
    const domainsInfo = await inspect(vault.child(".domains"));
    if (domainsInfo && !domainsInfo.isDirectory())
      throw conflict(".domains must be a real directory");
    const domains = domainsInfo ? await vault.open(".domains") : undefined;
    try {
      for (const link of domainObjectLinks) {
        const [ownerName, collection] = link.source.split("/") as [string, string];
        const ownerInfo = await inspect(state.child(ownerName));
        if (ownerInfo && !ownerInfo.isDirectory())
          throw conflict(`${ownerName} must be a real directory`);
        const owner = ownerInfo ? await state.open(ownerName) : undefined;
        try {
          const sourceInfo = owner && (await inspect(owner.child(collection)));
          if (sourceInfo && !sourceInfo.isDirectory())
            throw conflict(`${link.source} must be a real directory`);
          if (!domains) continue;
          const aliasOwnerName = ownerName.slice(1);
          const aliasOwnerInfo = await inspect(domains.child(aliasOwnerName));
          if (aliasOwnerInfo && !aliasOwnerInfo.isDirectory())
            throw conflict(`.domains/${aliasOwnerName} must be a real directory`);
          if (!aliasOwnerInfo) continue;
          const aliasOwner = await domains.open(aliasOwnerName);
          try {
            const aliasInfo = await inspect(aliasOwner.child(collection));
            if (!aliasInfo) continue;
            const sourceAbsolute = path.join(state.absolute, ownerName, collection);
            const expected = path.relative(aliasOwner.absolute, sourceAbsolute);
            if (
              !aliasInfo.isSymbolicLink() ||
              (await readlink(aliasOwner.child(collection))) !== expected ||
              !sourceInfo ||
              (await realpath(aliasOwner.child(collection))) !== sourceAbsolute
            )
              throw conflict(`incorrect canonical alias ${link.alias}`);
          } finally {
            await aliasOwner.close();
          }
        } finally {
          await owner?.close();
        }
      }
    } finally {
      await domains?.close();
    }
    const aliases = await vault.open(".domains", true);
    try {
      for (const link of domainObjectLinks) {
        const [ownerName, collection] = link.source.split("/") as [string, string];
        const owner = await state.open(ownerName, true);
        const aliasOwner = await aliases.open(ownerName.slice(1), true);
        try {
          const target = await owner.open(collection, true);
          try {
            const expected = path.relative(aliasOwner.absolute, target.absolute);
            await aliasOwner.verify();
            try {
              await symlink(expected, aliasOwner.child(collection), "dir");
              await aliasOwner.sync();
            } catch (error) {
              if (errorCode(error) !== "EEXIST") throw error;
            }
            if (
              (await readlink(aliasOwner.child(collection))) !== expected ||
              (await realpath(aliasOwner.child(collection))) !== target.absolute
            )
              throw conflict(`incorrect canonical alias ${link.alias}`);
            await target.verify();
            await aliasOwner.verify();
            await owner.verify();
          } finally {
            await target.close();
          }
        } finally {
          await aliasOwner.close();
          await owner.close();
        }
      }
    } finally {
      await aliases.close();
    }
  } finally {
    await vault.close();
  }
}

/** Add generic access to canonical YAML/JSON sources without adopting diagram or private file records. */
export async function ensureDomainObjectLinks(
  projectRoot: string,
  config: FrameworkConfig,
): Promise<void> {
  await withProjectState(projectRoot, config, async (state) => {
    await initialize(state, config, projectRoot);
    await domainLinks(state);
  });
}

/** Writable default hosts initialize owner routes; legacy and custom native records keep their existing owner. */
export async function ensureSubsystemLayout(
  projectRoot: string,
  config: FrameworkConfig,
): Promise<void> {
  await ensureDomainObjectLinks(projectRoot, config);
}
