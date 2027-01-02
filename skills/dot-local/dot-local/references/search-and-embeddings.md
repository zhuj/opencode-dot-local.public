# Search and embeddings

`objects_search`, `memory_search`, `memory_files_search`, and
`progress_files_search` search their own stores. The diagram editor endpoint
`/storage/:id/search` ranks native and authored sources within that storage. Ranking
does not merge the stores, change source authority, or replace verified reads by
path or ID. `memory_recall` remains an unranked source scan.

The SQLite stores share lexical and vector primitives, weighted reciprocal-rank
fusion, and document chunk/embedding preparation. They keep their own filters,
single-mode scores, and tie rules. Source-only native search and authored editor
search do not require a writable SQLite index. Query results are candidates, not
proof of a complete source scan.

The two file stores share bounded source scans and duplicate-ID detection. They
keep their own record parsing and lifecycle rules; an incomplete observation does
not establish that a file is absent.

## Rerank an eligible result pool

Set `searchReranker.modelPath` in the dot-local application config to the
absolute path of a trusted local Transformers.js bundle. The bundle needs
`config.json`, `tokenizer.json`, `tokenizer_config.json`, and a self-contained
FP32 `onnx/model.onnx` sequence classifier with one relevance logit per passage.
The scorer runs on CPU and never downloads a model. Strict read-only hosts and
portable builds made without ONNX cannot run this scorer.

Request `rerank: true` to opt in. Scoring runs only when there are more eligible
candidates than requested results. It scores at most 32 candidates, using bounded
evidence from the original retrieval. The candidate window is normally up to
three times the requested result count, subject to the host and scorer limits;
reranking does not reduce the requested count. The scorer loads its model per
scoring call. `reranking.applied` reports whether scoring ran, and
`reranking.candidates` reports the eligible pool size. `rerankScore` is a separate
relevance logit, not a confidence measure. Base scores and evidence remain intact.

After scoring, changed or unverified winners are omitted without refill.
Native reranking observes a type once per verification pass when the backend
supports batch reads; post-score checks use a fresh observation.
Reranking cannot recover an absent candidate. Omit `rerank` to use base ranking
when the scorer is unavailable. The old `memoryReranker.modelPath` key remains a
fallback for `memory_search` only; use the shared key for all ranked searches.

## Bound embedding backfill

Set `sync.maxEmbeddingDocumentsPerRefresh` to a positive safe integer to bound
document attempts per native maintenance pass or per file-store embedding refresh.
It caps neither source scanning nor lexical indexing. Omit the setting for
unbounded backfill. `memoryFiles.maxEmbeddingDocumentsPerRefresh`, if set, overrides
the shared setting for file memory only.

Repeat the relevant maintenance reconciliation or file `*_refresh` with
`embeddings: true` while validated `pendingEmbeddings` is nonzero. That count
describes missing or stale cached coverage, not queued jobs or scan completeness.
Projection-only native hosts do not backfill embeddings. Status calls do not
load a model to verify that inference would succeed.
