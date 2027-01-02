import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { MUTATION_JOURNAL_DIRECTORY } from "../../src/lib/mutations.ts";

export async function withTmpDir<T>(
  prefix: string,
  use: (directory: string) => Promise<T>,
): Promise<T> {
  const parent = join(process.cwd(), ".tmp");
  await mkdir(parent, { recursive: true });
  const directory = await mkdtemp(join(parent, prefix));
  let failed = false;
  try {
    return await use(directory);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch((error: unknown) => {
      if (!failed) throw error;
      console.error("Could not clean the isolated receipt test directory.", error);
    });
  }
}

/** Provision trusted fixture directories without changing the process umask. */
export async function createPrivateReceiptScope(root: string): Promise<void> {
  await mkdir(join(root, MUTATION_JOURNAL_DIRECTORY, "requests"), {
    recursive: true,
    mode: 0o700,
  });
}
