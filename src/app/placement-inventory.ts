import { createHash } from "node:crypto";
import { constants, type Stats } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { type ConfinedDirectory, errorCode } from "../lib/vault/confined-directory.ts";

export const placementLimits = {
  entries: 4_096,
  markdownFiles: 512,
  candidates: 128,
  diagnostics: 128,
  fileBytes: 512 * 1024,
  totalMarkdownBytes: 16 * 1024 * 1024,
  metadataBytes: 128 * 1024,
  depth: 12,
  pathBytes: 512,
  relationTargets: 4_096,
} as const;

export class PlacementError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly path?: string,
  ) {
    super(message);
  }
}

export interface PlacementFile {
  readonly path: string;
  readonly bytes: Buffer;
  readonly checksum: string;
}

export interface PlacementInventory {
  readonly markdown: readonly PlacementFile[];
  readonly entries: ReadonlyMap<
    string,
    { readonly directory: boolean; readonly fingerprint: string }
  >;
}

const ignoredRoots = new Set([
  ".cache",
  ".locks",
  ".transactions",
  ".doctor-backups",
  ".object-mcp-operations",
  ".object-mcp-recovery",
]);

export function digest(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function fingerprint(stat: Stats): string {
  return `${stat.dev}:${stat.ino}:${stat.mode}:${stat.nlink}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
}

export async function optionalEntry(directory: ConfinedDirectory, name: string) {
  return fs.lstat(directory.child(name)).catch((error: unknown) => {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  });
}

export async function withDirectory<T>(
  parent: ConfinedDirectory,
  name: string,
  inspect: (directory: ConfinedDirectory) => Promise<T>,
): Promise<T> {
  const directory = await parent.open(name);
  try {
    return await inspect(directory);
  } finally {
    await directory.close();
  }
}

async function openOptional<T>(
  parent: ConfinedDirectory,
  name: string,
  inspect: (directory: ConfinedDirectory) => Promise<T>,
): Promise<T | undefined> {
  if (!(await optionalEntry(parent, name))) return undefined;
  return withDirectory(parent, name, inspect);
}

export async function checkWriterMarkers(directory: ConfinedDirectory, location: string) {
  const transactions = await openOptional(directory, ".transactions", async (journal) => {
    for (const name of ["prepared.json", "write.lock", "reap.lock"])
      if (await optionalEntry(journal, name)) return `.transactions/${name}`;
    return undefined;
  });
  const pending = await openOptional(directory, ".object-mcp-operations", (journal) =>
    openOptional(journal, "pending", async (folder) => {
      const entries = await fs.opendir(folder.anchor, { bufferSize: 1 });
      try {
        return (await entries.read()) !== null;
      } finally {
        await entries.close();
      }
    }),
  );
  if (transactions || pending)
    throw new PlacementError(
      "WRITER_OR_PENDING",
      "A transaction or pending writer marker is present. Stop writers and inspect recovery state.",
      `${location}/${transactions ?? ".object-mcp-operations/pending"}`,
    );
}

export async function readPlacementFile(
  directory: ConfinedDirectory,
  entry: { readonly name: string; readonly path: string; readonly before: Stats },
  maxBytes: number,
): Promise<PlacementFile> {
  const { name, path: relative, before } = entry;
  if (!before.isFile() || before.nlink !== 1)
    throw new PlacementError("UNSAFE_PATH", "Expected an unlinked regular file.", relative);
  if (before.size > maxBytes)
    throw new PlacementError(
      "PREVIEW_LIMIT",
      "File or total preview byte limit exceeded.",
      relative,
    );
  const filename = directory.child(name);
  const handle = await fs.open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const opened = await handle.stat();
    const unchanged = fingerprint(before);
    const changed = () =>
      new PlacementError("SOURCE_DRIFT", "File changed during preview.", relative);
    if (fingerprint(opened) !== unchanged) throw changed();
    const bytes = Buffer.alloc(opened.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw changed();
      offset += bytesRead;
    }
    if (
      fingerprint(await handle.stat()) !== unchanged ||
      fingerprint(await fs.lstat(filename)) !== unchanged
    )
      throw changed();
    return { path: relative, bytes, checksum: digest(bytes) };
  } finally {
    await handle.close();
  }
}

export async function inventoryPlacementSources(
  root: ConfinedDirectory,
  maxFileBytes: number,
): Promise<PlacementInventory> {
  const entries = new Map<string, { directory: boolean; fingerprint: string }>();
  const markdown: PlacementFile[] = [];
  let remaining = placementLimits.totalMarkdownBytes;

  async function scan(directory: ConfinedDirectory, prefix: string, depth: number): Promise<void> {
    if (depth > placementLimits.depth)
      throw new PlacementError("PREVIEW_LIMIT", "Preview directory depth exceeded.", prefix);
    await directory.verify();
    const stream = await fs.opendir(directory.anchor, { bufferSize: 16 });
    try {
      for (let entry = await stream.read(); entry !== null; entry = await stream.read()) {
        const name = entry.name;
        const relative = prefix ? `${prefix}/${name}` : name;
        if (
          entries.size >= placementLimits.entries ||
          Buffer.byteLength(relative) > placementLimits.pathBytes
        )
          throw new PlacementError(
            "PREVIEW_LIMIT",
            "Preview entry or path limit exceeded.",
            prefix,
          );
        if (/[\\\p{Cc}\uFFFD]/u.test(name))
          throw new PlacementError("UNSAFE_PATH", "Unsupported source path encoding.", prefix);
        const before = await fs.lstat(directory.child(name));
        if (before.isSymbolicLink() || (!before.isDirectory() && !before.isFile()))
          throw new PlacementError(
            "UNSAFE_PATH",
            "Links and special entries are not supported.",
            relative,
          );
        if (name.startsWith(".vault-stage-"))
          throw new PlacementError("WRITER_OR_PENDING", "A staged source is present.", relative);
        entries.set(relative, {
          directory: before.isDirectory(),
          fingerprint: fingerprint(before),
        });
        if (!prefix && ignoredRoots.has(name)) {
          if (!before.isDirectory())
            throw new PlacementError(
              "UNSAFE_PATH",
              "Expected a real auxiliary directory.",
              relative,
            );
          continue;
        }
        if (before.isDirectory()) {
          await withDirectory(directory, name, (child) => scan(child, relative, depth + 1));
        } else if (
          path.posix.extname(name).toLowerCase() === ".md" ||
          name.toLowerCase() === ".md"
        ) {
          if (markdown.length >= placementLimits.markdownFiles)
            throw new PlacementError(
              "PREVIEW_LIMIT",
              "Preview Markdown file limit exceeded.",
              prefix,
            );
          const file = await readPlacementFile(
            directory,
            { name, path: relative, before },
            Math.min(maxFileBytes, remaining),
          );
          remaining -= file.bytes.byteLength;
          markdown.push(file);
        }
      }
    } finally {
      await stream.close();
    }
    await directory.verify();
  }

  await scan(root, "", 0);
  return { entries, markdown: markdown.sort((a, b) => comparePath(a.path, b.path)) };
}

export function comparePath(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
