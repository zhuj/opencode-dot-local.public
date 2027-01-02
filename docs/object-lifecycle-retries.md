# Object lifecycle retries

`objects_archive` hides an object without deleting its source. `objects_unarchive` makes it
visible again; if deleted, restore it first. `objects_undelete` restores a deleted object before
collection and preserves its prior archive state. Ordinary reads still omit hidden objects.

## Request and response

Supply `type`, `id`, and `expectedChecksum` (the 64-character lowercase hex source checksum).
Use the current revision for a new write. `objects_list_hidden` supplies the current
checksum for a hidden object.

Opt in to a durable receipt with `requestId`. Choose a new ID per logical write, such as a UUID.
The ID is case-sensitive, 1–200 ASCII characters, and matches `[A-Za-z0-9][A-Za-z0-9._-]*`.
It shares the source vault’s mutation-journal namespace with `objects_write` and other durable
writes. It is not scoped per tool, object, client, or session, and it is not an authorization
credential. Do not include secrets in it.

- **Without `requestId`:** the original `{ type, object, body, path, checksum }` response.
- **With `requestId`:** `{ receipt, result }` in `structuredContent`. `result` is the same stored
  object shape as above. `receipt` is `{ requestId, payloadHash, type, id, checksum, recordedAt }`.
  `id` is the normalized object ID; `payloadHash` is the writer’s fingerprint of the intent;
  `checksum` equals `result.checksum`; `recordedAt` is the original receipt timestamp (ISO 8601).

## Recover after an uncertain outcome

- **Timeout, disconnect, or lost response:** resend the same tool call with the original
  `requestId`, `type`, `id`, and `expectedChecksum`. A matching journal entry lets the writer
  finish a prepared write or return its original receipt and result without applying the
  transition again. The result is historical; use a fresh read to determine current state.
- **`IDEMPOTENCY_CONFLICT`:** the ID already belongs to different mutation content. Do not retry
  with edited inputs under that ID. Use the original call to recover it, or a new ID for a
  genuinely new write.
- **`CHECKSUM_CONFLICT` or `LIFECYCLE_CONFLICT`:** a fresh write has a stale revision or an
  inapplicable transition. Read current state and decide whether to submit a new write with a
  new ID. Do not retry blindly.
- **`RECOVERY_REQUIRED` or `RECOVERY_CONFLICT`:** the writer could not safely settle or return
  the prior operation. Preserve the journal and reconcile the source before attempting another
  write.

Recovery uses the existing vault journal, not MCP session state. It is available after reopening
when the journal and result schema are still available. If enabled, journal retention can prune
committed receipts by age or count; replay is not guaranteed after pruning. Do not assume a
missing receipt proves that the write did not happen. Without a caller-supplied ID there is no
receipt recovery by retry. Host access rules still apply to every call. A fresh transition
also passes the existing lifecycle, checksum, claim, and workflow checks under the writer lock.
