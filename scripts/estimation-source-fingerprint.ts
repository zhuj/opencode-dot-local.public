import { createHash } from "node:crypto";
import type { Stats } from "node:fs";
import { lstat, readFile, readlink } from "node:fs/promises";
import path from "node:path";

/** Identify runtime sources without a circular dependency on the report's commit. */
export async function estimationSourceFingerprint(target: string) {
  const listed = (await Bun.$`git -C ${target} ls-files -co --exclude-standard -z -- src`.text())
    .split("\0")
    .filter(Boolean);
  const paths = [...new Set(listed)].sort();
  const hash = createHash("sha256");
  let fileCount = 0,
    byteCount = 0;
  for (let offset = 0; offset < paths.length; offset += 32) {
    const entries = await Promise.all(
      paths.slice(offset, offset + 32).map(async (relativePath) => {
        const filename = path.join(target, relativePath);
        let info: Stats;
        try {
          info = await lstat(filename);
        } catch (error) {
          // A tracked file deleted in the working tree will also be absent after commit.
          if (error && typeof error === "object" && "code" in error && error.code === "ENOENT")
            return undefined;
          throw error;
        }
        if (!info.isFile() && !info.isSymbolicLink()) return undefined;
        const kind = info.isSymbolicLink() ? "symlink" : "file";
        const bytes =
          kind === "symlink" ? Buffer.from(await readlink(filename)) : await readFile(filename);
        return { relativePath, kind, bytes };
      }),
    );
    for (const entry of entries) {
      if (!entry) continue;
      hash.update(`${entry.relativePath}\0${entry.kind}\0${entry.bytes.length}\0`);
      hash.update(entry.bytes);
      fileCount++;
      byteCount += entry.bytes.length;
    }
  }
  return {
    algorithm: "sha256",
    digest: hash.digest("hex"),
    fileCount,
    byteCount,
    scope: "Existing Git-listed tracked and untracked nonignored files under src",
    encoding:
      "Sorted relative path, NUL, file|symlink, NUL, byte length, NUL, exact bytes; symlinks use link text",
  };
}

if (import.meta.main) {
  const target = path.resolve(process.argv[2] ?? path.join(import.meta.dir, ".."));
  console.log(JSON.stringify(await estimationSourceFingerprint(target), null, 2));
}
