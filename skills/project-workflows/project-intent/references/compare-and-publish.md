# Compare, preview and publish

Use the [current baseline](retrieval.md). Compare meanings, not titles: actor, operation, scope, units, thresholds, qualifiers, exceptions, time, decision authority and status. Check external canonical sources as well as structured links. A narrower exception can coexist with a rule; overlapping incompatible obligations need resolution. A later timestamp does not win.

## One disposition per candidate

| Disposition | Action |
| --- | --- |
| No change | Cite the matching owner if useful. No write. |
| Create | After a sufficient duplicate check, use the real project and supported type. No speculative scaffolding. |
| Update | Refine the same concept without losing history or changing an accepted obligation by stealth. |
| Supersede | Require explicit replacement scope and authority. Preserve the old basis, use the type’s supported references and verify the authorized statuses. For PRRs, `relations.supersedes` records the historical link; it does not change either status. |
| Conflict | Show both sources, exact difference, likely impact and the smallest question that resolves it. Hold affected writes and dependent execution only. |
| Pending | Identify missing proof, coverage, source access or permission. No speculative write. |

For requirements, including changes to accepted scope, when available:
Load skill `dot-local:dot-local-structree`, then read `references/project-requirements.md` from its returned base.

Use `requirements.status` for PRRs and optional `decision.status` for ADRs, not tags, prose or `retiredAt`. Both status fields allow `proposed`, `accepted`, `rejected`, `superseded` and `withdrawn`. An accepted PRR requires actual `requirements.acceptedAt` and `requirements.source: { root: "project", path, locator? }`. ADR `decision.decidedAt` and `decision.source` are optional schema fields, not proof or a server acceptance gate; substantiate recorded agreement with actual authority and evidence. Missing ADR decision metadata is unknown, not implicitly accepted. Verify that cited sources support the exact scope; schema validation does not dereference or authenticate them. Preserve original acceptance provenance through authorized replacements or withdrawals. Do not backdate or fabricate evidence. Leave a pending proposal when evidence is missing.

## Preview and authority

For `/st/diff` or import, return a **read-only preview**: scoped batch label, selected inputs, per-item key, disposition, canonical type/ID or path, current revision or expected absence, exact old/new meaning and links, source, authority, impact and uncertainties. Distinguish a conversational preview from any server-issued proposal ID. No proposal writes in preview mode.

Routine in-scope, non-conflicting changes can proceed automatically under standing authorization. Escalate acceptance, reversals and substantive accepted-baseline edits to the parent for evidence and scope checks; reuse clear existing authority. For `/st/apply`, require a specific reviewed preview and selected items. If missing, ambiguous or stale, show a refreshed preview instead of writing. Approval of a batch is not stakeholder acceptance of its contents. Exclude unresolved items and their dependants.

## Guard each publication

Recheck current source bodies, checksums, restrictions and authority immediately before writing. Only the selected owner writes. Keep the applicable workflow if it exists; do not create a work item just to call a tool, or route around a conflict, missing evidence, deny rule or failed guard.

### Routine native intent without a work-item owner

Use `intent_preview` and, for authorized selected items, `intent_apply` when advertised and usable. These are not generic project edits: only `project_goal`, `feature`, `scenario` and proposed `prr` qualify. Old and new revisions must be active and directly bound by `relations.project` to the exact selected active project. Proposed PRRs in this route cannot carry acceptance fields or supersede predecessors. Inherited scope in the comparison bundle does not grant write scope. Verified source identity and visibility are required.

Both calls take `{ workspaceId, projectId, projectChecksum, items }`. Each item is `{ requestId, attribution, target, dependencies?, conflicts? }`. Use distinct stable request IDs and distinct targets, at most 8 items and 65,536 serialized UTF-8 bytes total. The target snapshot is `{ type, id, mode, object, body, expectedChecksum? }`: `create` expects absence and omits the checksum; `revise` pins the latest checksum. Send the complete target object and explicit body. Pin exactly the resulting direct non-project relation targets with `{ type, id, checksum }` entries (up to 16, no duplicates or extras); the dependencies must be active and directly owned by the same project. The project is guarded separately by `projectChecksum`. Caller-supplied `conflicts` block apply, not a substitute for comparing meanings or checking incoming links.

Preview reports per-item `ready`, `skipped`, `stale`, `blocked` or `partial` and direct outgoing impact where available. Its `previewId` is a digest (`persisted: false`), not an apply token, proposal or authorization. Apply sends the exact selected item payloads, not the preview ID. No approval or batch transaction is implied. Inspect `items`, `partial`, receipts and current source checksums. A receipt can be returned alongside `stale` (`changed-after-publication`) or `partial` (`unresolved`); neither means an item is current or never wrote. For an uncertain already-authorized operation, replay only the unchanged item and original project scope with the same `requestId` to reconcile its receipt. A revised payload or scope needs a new request ID and fresh comparison; no blind retries or rollback. Refresh the exact source on `CHECKSUM_CONFLICT`, check missing or unused dependency pins against live relations, and treat `INCOMPLETE_VISIBILITY` or unverified identity as a publication blocker, not a reason to try lower-level CRUD.

### Existing structured work-item owner

- `discovery_capture` appends provisional material to the existing owner. Pass `ownerId`, `requestId`, latest `expectedChecksum`, any required `claimToken`, and exactly one of `entry` or `entries`. Use stable entry/revision IDs and actual provenance; see [extraction](extraction.md). The batch is validated before one owner write, not a baseline change.
- `promotion_preview({ ownerId, id, discoveryRevisionIds, rationale, target })` reads the exact target and selected revisions. Only `memory`, `scenario_acceptance_criteria`, `adr` and `prr` are eligible. New memory is draft; an ADR can be proposed but approval metadata on an existing ADR cannot change; only proposed PRRs can be refined and their agreement evidence cannot change. Preserve existing retirement and historical evidence. Never use promotion for substantive accepted-baseline changes. `promotion_propose` records a proposal on the work item using the preview arguments plus the guarded owner mutation fields; it does not publish the target. `promotion_apply` takes the proposal’s `ownerId` and `id` with the applicable owner mutation fields, not a new target snapshot. Reconcile target receipt and owner backlink on partial success.
- For an authorized scoped baseline change with a real supporting owner, use `change_preview({ ownerId, id, rationale, changes })` with distinct full target snapshots (shape above), and review the bounded impact. `change_propose` takes the preview arguments plus the guarded owner mutation fields and writes only the proposal. `change_apply` takes `{ ownerId, id, requestId, expectedChecksum?, claimToken?, targetClaims? }`; `targetClaims` is for applicable target work claims. `change_inspect({ ownerId, id })` reads receipts, current state and pending targets before recovery. Do not replace the proposal’s own work-item manifest as a target. Lifecycle/agreement changes must be explicit, supported and separately authorized; the tool does not make the decision. No global rollback.
- For owner mutations supply a stable `requestId`, current owner checksum as `expectedChecksum` (distinct from each target’s base), and the current authorized `claimToken` if required. Re-read the owner after proposing before a first apply. On uncertainty, inspect the actual owner and targets, then recover the same proposal under the original request ID and captured payload (including the original owner checksum); composite apply can accept replacement claim credentials where required. Follow the operation’s recovery instructions if the recorded contract or sources changed. Do not mint a second proposal or rewrite verified effects.

### Other supported native object writes

For an already authorized routine native create or refinement outside the batch’s scope, select the object’s own advertised route and confirm its effective guards. A missing workflow permission or failed batch check is not permission to switch routes. No generic fallback for accepted-baseline changes; where the required owner or evidence is missing, leave the affected item pending.

- `objects_write` is a durable native create or full replacement when the supported writer is available: `{ requestId, operation, type, id, object, body }`, using `operation: "create"` for expected absence or `operation: "replace"` with `expectedChecksum`. Inspect `receipt` and `result`. Use identical requests only for recovery.
- `structree_patch({ type, id, patch, expectedChecksum })` uses the current checksum; add `storageId` for the selected mount when needed and `body` only for an intended body replacement. Only supplied fields are patched; nonempty maps merge and explicit empty maps/lists clear. Use it only where the owner supports patching and the native writer is ready. It does not expose a replay request ID; re-read after uncertainty.
- Per-type CRUD is not the durable receipt path. A native `prr_create`/`adr_create` takes `{ object, body? }`; `prr_update`/`adr_update` takes `{ id, object, body, expectedChecksum }` and replaces the entire header and body. The advertised input checksum does not prove enforcement: verify effective `writes.checksumGuard` before using a per-type update. Use only when the required protections and effects are supported. Preserve identity, creation time, unrelated fields, body content and historical evidence.

[Check the resulting sources and links](validation.md). On an unresolved conflict or effect, identify what actually changed, leave dependent work pending, and report the safe next step. No deletion, migration, initialization, resync or source repair.

Return item keys, dispositions, saved IDs/revisions and checks, plus unresolved effects and next action. Separate recorded, accepted, implemented and verified.
