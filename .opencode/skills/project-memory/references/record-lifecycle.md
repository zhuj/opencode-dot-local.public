# Memory record lifecycle

## Write discipline

- Before writing, search for the same question and scope, including drafts.
  Use `memory_files_search` when available and check source coverage. An
  unavailable index is not proof of absence. Prefer revising the same owner.
- `memory_files_create` initializes a record from metadata and `summary`; it
  has no arbitrary `body` argument. Add richer evidence/body sections through
  the coordinated same-source write procedure.
- Choose one category — `lessons`, `approaches`, `rules`, `architecture`,
  `decisions`, `interfaces`, `domain`, `environment`, `operations`,
  `testing`, `security`, `investigations`. Paths take exactly one category
  segment: `<topics...>/<category>/<topics...>/<stub>.md`.
- Entries need a non-empty `summary` and list `scope` + `tags` as block YAML
  sequences; date-only `review_after` when freshness expires.
- `confidence` is `low`/`medium`/`high`/`verified`. File creation defaults to
  `draft` and `medium`; verified means independently confirmed against the artifact.
- `memory_files_refresh` rewrites only marked generated blocks; authored
  prose outside `<!-- project-memory:entries:start/end -->` and
  `<!-- project-memory:recent:start/end -->` is never rewritten.

Author relations using the eight stored fields (`builds_on`, `supersedes`,
`contradicts`, `related_to`, `implements`, `constrains`, `motivated_by`,
`validated_by`) in the `relations` argument of `memory_files_create`. CamelCase aliases are also
accepted and merged; unknown relation keys are rejected. Source files store
snake_case names and reads normalize names to camelCase. Discover target IDs before linking; the file adapter has no relation
traversal or dedicated mutation tool. Authorized later relation edits use the
same-source manual-write protocol, followed by refresh and diagnostics.

`memory_files_set_status({ id, to, expectedChecksum })` requires a unique PM ID
from complete discovery and the latest checksum; it changes `status` and `updated`
while preserving the body. The schema accepts optional `note`, but the file
implementation does not persist it. If a reason must be retained, use a separate
authorized, coordinated body edit and reread the checksum before transitioning.
Allowed changes are `draft` to `active`, `superseded` or `obsolete`; `active` to
`superseded` or `obsolete`; and `superseded` to `obsolete`. Same-state retries and
transitions from `obsolete` are rejected.

After saving a draft, review the full record against current evidence. If the
record is valid, its scope and limits are clear, the conclusion is independently
confirmed, no material conflict remains and activation is already authorized,
activate it without another prompt. Otherwise keep it draft and identify what
is missing. Neither saving nor task completion activates a record.

Create returns `id`, `path` and `routing`. Use `memory_files_set_status` with the
latest checksum; the result has `state`, `id`, `updated` and `routing`, not the
new checksum. Reread by ID or path to verify either receipt, including the intended
status and new checksum. Neither operation refreshes the derived search cache.

## Schema & identifiers

- `id` is `PM-<CATEGORY>-<UUID>` (uppercased category, hyphenated UUIDv4);
  generated once by `memory_files_create` and never reassigned.
- `created`/`updated` are full ISO-8601 (`2026-10-19T12:29:04.416308+00:00`).
- YAML lists must be block sequences with one item per line; empty lists may
  stay compact (`tags: []`).

## Limitations

- Drafts are not guidance; treat them as open questions.
- Neither `status` nor `confidence` proves verification; retain actual evidence.
- Use review dates to prompt an evidence check; do not assume the file refresh warns about or expires records.
- Indexes are derived navigation, not a discovery requirement. Never hand-edit the content between maintenance markers.

## Troubleshooting

- Reader tools do not mutate source records; normal indexed readers can open
  or create cache state. `memory_files_refresh` updates marked blocks in existing
  source indexes, then attempts a separate cache refresh. Check both outcomes.
- Record and routing writes are atomic per file and use the cooperative lock.
  Coordinate initialization separately; do not take over another writer’s lock.
- Multi-file writes are not transactions. After an error, inspect the intended
  path/ID before retrying; a record may already be saved even if its index update
  failed. Preserve that identity and refresh the index from the saved record.
- A missing folder index is a routing diagnostic, not an invisible entry.
  Files-first; indexes are derived.
- If doctor or the routing receipt reports missing indexes, invalid markers or other issues, inspect the named paths under the authorized write protocol. Repair only what is missing, release the lock, then refresh and diagnose again. Doctor does not validate marker pairs; the refresh receipt reports invalid markers.
