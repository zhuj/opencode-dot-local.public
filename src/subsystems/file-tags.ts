import { FrameworkError } from "../lib/errors.ts";
import type { SqlDatabase } from "../lib/sqlite/driver.ts";

// Match whole labels using locale-independent case and source-style outer trimming.
// Interior whitespace is significant. A blank requested tag matches no authored tag.
// Escape the comparison keys so SQLite can compare even labels containing NUL exactly.
export function fileTagKeys(tags: readonly string[]): readonly string[] {
  return [...new Set(tags.map((tag) => JSON.stringify(tag.trim().toLowerCase())))];
}

export function hasFileTags(tags: readonly string[], required: readonly string[]): boolean {
  if (required.length === 0) return true;
  const keys = new Set(fileTagKeys(tags));
  return required.every((key) => keys.has(key));
}

export function encodeFileTags(labels: readonly string[], checksum: string): string {
  return JSON.stringify({ labels, keys: fileTagKeys(labels), checksum });
}

export function decodeFileTags(encoded: string | null): readonly string[] {
  if (encoded === null) return [];
  let data: unknown;
  try {
    data = JSON.parse(encoded);
  } catch {
    throw new FrameworkError(
      "CACHE_CORRUPT",
      "Derived cache tag projection is corrupt; run refresh to rebuild the derived cache from source.",
    );
  }
  if (
    typeof data === "object" &&
    data !== null &&
    "labels" in data &&
    Array.isArray(data.labels) &&
    data.labels.every((label): label is string => typeof label === "string")
  )
    return data.labels;
  throw new FrameworkError(
    "CACHE_CORRUPT",
    "Derived cache tag projection is corrupt; run refresh to rebuild the derived cache from source.",
  );
}

export function fileTagFilter(tags: readonly string[] | undefined) {
  if (!tags?.length) return undefined;
  return {
    clause: `json_valid(exact_tags) AND NOT EXISTS (
      SELECT 1 FROM json_each(?) AS requested
      WHERE NOT EXISTS (
        SELECT 1 FROM json_each(exact_tags, '$.keys') AS stored WHERE stored.value = requested.value
      )
    )`,
    value: JSON.stringify(fileTagKeys(tags)),
  };
}

type FileTagTable = "memory_files" | "progress_files";

/** Run inside the schema transaction. V1 cached raw observations retain all tag boundaries. */
export function backfillFileTags(
  db: SqlDatabase,
  table: FileTagTable,
  parse: (bytes: Buffer) => { readonly tags: readonly string[] },
): void {
  const read = db.prepare(
    `SELECT document_key, raw, checksum FROM ${table}
     WHERE document_key > ? ORDER BY document_key LIMIT 32`,
  );
  const update = db.prepare(`UPDATE ${table} SET exact_tags = ? WHERE document_key = ?`);
  let after = "";
  while (true) {
    const batch = read.all(after) as { document_key: string; raw: string; checksum: string }[];
    if (batch.length === 0) return;
    for (const row of batch) {
      update.run(encodeFileTags(parse(Buffer.from(row.raw)).tags, row.checksum), row.document_key);
      after = row.document_key;
    }
  }
}

/** An already-open v1 process must not publish new bytes with old or missing tag keys. */
export function protectFileTags(db: SqlDatabase, table: FileTagTable): void {
  const requireCurrentTags = `WHEN json_extract(NEW.exact_tags, '$.checksum') IS NOT NEW.checksum
    BEGIN SELECT RAISE(ABORT, 'Missing or stale exact tag projection; reopen with the new cache version.'); END;`;
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS ${table}_tag_insert
    BEFORE INSERT ON ${table} ${requireCurrentTags}
    CREATE TRIGGER IF NOT EXISTS ${table}_tag_update
    BEFORE UPDATE OF checksum, exact_tags ON ${table} ${requireCurrentTags}
  `);
}
