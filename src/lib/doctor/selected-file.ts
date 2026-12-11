import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { openRecoveryRoot } from "../recovery/index.ts";
import { resolveAllowedPath } from "../vault/allowed-path.ts";

/** Bounded, source-only inspection through the selected project's logical namespace. */
export async function readSelectedFile(
  projectRoot: string,
  selected: string,
  limit: number,
  allowedSymlinkRoots?: readonly string[],
  signal?: AbortSignal,
): Promise<{
  readonly bytes: Uint8Array;
  readonly size: bigint;
  readonly physical: string;
} | null> {
  const relative = path.relative(path.resolve(projectRoot), path.resolve(selected));
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  )
    return null;
  const roots = allowedSymlinkRoots ?? [projectRoot];
  let physical: string;
  try {
    physical = await resolveAllowedPath(selected, roots);
  } catch (error) {
    if (error instanceof FrameworkError && error.code === "PATH") return null;
    throw error;
  }
  const opened = await openRecoveryRoot(projectRoot, { allowedSymlinkRoots: roots });
  if (opened.status !== "opened") return null;
  try {
    const page = await opened.root.readRange({
      path: relative,
      limit,
      ...(signal ? { signal } : {}),
    });
    if (page.status !== "ok") return null;
    if ((await resolveAllowedPath(selected, roots)) !== physical) return null;
    return {
      bytes: Buffer.from(page.bytesBase64, "base64"),
      size: BigInt(page.provenance.before.size),
      physical,
    };
  } finally {
    await opened.root.close();
  }
}
