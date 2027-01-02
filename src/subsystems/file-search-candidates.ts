import { createHash } from "node:crypto";
import { FrameworkError } from "../lib/errors.ts";
import { fuseSearchCandidates } from "../lib/search-candidates.ts";
import type { FTSExcerptRow } from "../lib/sqlite/fts-index.ts";
import type { VectorSearchRow } from "../lib/sqlite/vector-index.ts";

interface IndexedFile {
  readonly document_key: string;
  readonly checksum: string;
  readonly path: string;
}

export interface FileSearchCandidate {
  readonly documentKey: string;
  readonly checksum: string;
  readonly path: string;
}

/** Keep lexical evidence and identity first on a shared match, even when both legs contribute. */
export function rankFileSearchCandidates<Row extends IndexedFile>(
  lexical: readonly FTSExcerptRow<Row>[],
  semantic: readonly VectorSearchRow<Row>[],
  weights: {
    readonly fulltextWeight: number;
    readonly semanticWeight: number;
    readonly rrfK: number;
  },
  limit: number,
) {
  const ranked = fuseSearchCandidates(
    lexical,
    semantic,
    ({ row }) => row.document_key,
    ({ row }) => row.document_key,
    weights,
  );
  ranked.sort((left, right) => right.score - left.score);
  return ranked.slice(0, limit).map(({ key, lexical, semantic, score }) => {
    const row = lexical?.match.row ?? semantic?.match.row;
    if (row === undefined)
      throw new FrameworkError("INTERNAL", "A fused candidate has no evidence.");
    return {
      documentKey: key,
      checksum: row.checksum,
      path: row.path,
      score,
      excerpt: lexical?.match.excerpt,
      chunkText: semantic?.match.chunk_text,
    };
  });
}

/** Check only the supplied candidates. A caller confirming a winner provides just that winner. */
export async function revalidateFileSearchCandidates<Row extends IndexedFile, Hit>(
  candidates: readonly FileSearchCandidate[],
  limit: number,
  options: {
    readonly readSource: (path: string) => Promise<Buffer>;
    readonly readRow: (key: string) => Row | undefined;
    readonly project: (row: Row, source: Buffer) => Hit;
    readonly signal?: AbortSignal;
    readonly eligible?: (row: Row) => boolean;
  },
): Promise<{ readonly rows: readonly Hit[]; readonly staleDropped: number }> {
  const { readSource, readRow, project, signal, eligible } = options;
  signal?.throwIfAborted();
  const rows: Hit[] = [];
  let staleDropped = 0;
  for (const candidate of candidates) {
    if (rows.length >= limit) break;
    signal?.throwIfAborted();
    let source: Buffer | undefined;
    try {
      const bytes = await readSource(candidate.path);
      if (createHash("sha256").update(bytes).digest("hex") === candidate.checksum) source = bytes;
    } catch {
      source = undefined;
    }
    signal?.throwIfAborted();
    if (source !== undefined) {
      const row = readRow(candidate.documentKey);
      if (
        row !== undefined &&
        row.checksum === candidate.checksum &&
        (eligible === undefined || (row.path === candidate.path && eligible(row)))
      ) {
        rows.push(project(row, source));
        continue;
      }
    }
    staleDropped += 1;
  }
  return { rows, staleDropped };
}
