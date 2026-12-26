import { join } from "node:path";
import type { FrameworkConfig } from "./types.ts";
import { checksum } from "./vault/checksums.ts";
import { errorCode } from "./vault/confined-directory.ts";
import type { ConfinedFilesystem } from "./vault/confined-filesystem.ts";

interface JournalEntry {
  readonly path: string;
  readonly time: number;
  readonly checksum: string;
}

interface JournalSource {
  readonly directory: string;
  readonly filename: RegExp;
  readonly recordedAt: (path: string, raw: string) => string | undefined;
  readonly latest?: string;
}

/** One instance per journal. Call only under its writer lock, after settling publication. */
export class JournalRetention {
  // Re-enumerate for other writers, but do not reparse every immutable source snapshot on each write.
  private known = new Map<string, JournalEntry>();

  async prune(
    files: ConfinedFilesystem,
    policy: FrameworkConfig["journalRetention"],
    source: JournalSource,
  ): Promise<void> {
    if (!policy?.enabled) return;
    if (
      !Number.isSafeInteger(policy.maxCount) ||
      policy.maxCount < 1 ||
      !Number.isSafeInteger(policy.maxAgeDays) ||
      policy.maxAgeDays < 1
    )
      throw new RangeError("Journal retention limits must be positive whole numbers.");
    const { directory } = source;
    const root = await files.ensureDirectory("", false);
    try {
      // A configured source alias must not redirect maintenance to a different vault.
      if ((await files.ensureDirectory(directory, false)) !== join(root, directory)) return;
    } catch (error) {
      if (errorCode(error) === "ENOENT") return;
      throw error;
    }
    const entries = new Map<string, JournalEntry>();
    for (const file of await files.readDirectory(directory)) {
      if (!file.isFile() || !source.filename.test(file.name)) continue;
      const path = `${directory}/${file.name}`;
      const entry = this.known.get(path) ?? (await readEntry(files, source, path));
      if (entry) entries.set(path, entry);
    }
    this.known = entries;
    const cutoff = Date.now() - policy.maxAgeDays * 86_400_000;
    const newestFirst = [...entries.values()].sort(
      (a, b) =>
        b.time - a.time ||
        Number(b.path === source.latest) - Number(a.path === source.latest) ||
        a.path.localeCompare(b.path),
    );
    for (const [index, entry] of newestFirst.entries()) {
      if (index < policy.maxCount && entry.time > cutoff) continue;
      // Replacements must be validated afresh, even if the guarded deletion fails.
      entries.delete(entry.path);
      await files.delete(entry.path, entry.checksum);
    }
  }
}

async function readEntry(
  files: ConfinedFilesystem,
  source: JournalSource,
  path: string,
): Promise<JournalEntry | undefined> {
  try {
    const raw = await files.readText(path);
    const stamp = source.recordedAt(path, raw);
    if (!stamp) return;
    const time = Date.parse(stamp);
    if (Number.isFinite(time) && new Date(time).toISOString() === stamp)
      return { path, time, checksum: checksum(raw) };
  } catch {
    // Unreadable, malformed and unrecognized records are not disposable.
    return undefined;
  }
}
