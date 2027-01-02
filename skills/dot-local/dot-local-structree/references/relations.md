# Find the owner and the relation

## Start from one known fact

1. Establish the project, storage and canonical owner. For a known project use
   `context_bundle({ projectId, includeIntent: true })` when available. Check
   ancestor/descendant applicability, omissions and unlinked or uncertain records.
   Not all registered types participate in project lookup: check experiments
   and runs directly. Do not add a `project` field to force something into scope.
2. For known identities read `objects_get({ type, id, includeBody: true })`
   or the corresponding advertised source read. Keep storage, type, ID, path
   and checksum together. Read the whole body, not a search hit or field slice.
3. For an unknown ID search a distinctive user term, actor, API symbol or
   failure condition, e.g. `objects_search({ query: "resume", types: ["scenario", "feature"], mode: "fulltext" })`
   if indexed reads are allowed. Try earlier terminology; check bindings and
   cited sources against the actual code, callers and tests. For inventory page
   `objects_list({ type, limit, includeBody: false })` with the advertised
   continuation. Check actual ownership, status, scope and supersession. An
   empty search, truncated page or inaccessible source cannot prove absence.
4. Compare the exact actor, trigger, observable result, release, exclusions and
   rationale. Follow both directions from a known neighbor to find differently
   named records. If two plausible targets remain, ask which behavior or scope
   is meant. Do not choose by title, recency or an ID match in another type.

## Select the read that answers the question

| Question | Advertised read | How to interpret it |
| --- | --- | --- |
| What can this holder point to? | `structree_schema({ type, storageId })` or `objects_definitions({ type })` for the native schema | Inspect `x-structree` slots where present: exact path, requiredness, target type, cardinality, candidate IDs and truncation. Candidate IDs are not evidence of a relation. Omit optional `storageId` only when unambiguous. |
| What already points here? | `structree_relations({ type, id, direction: "both", limit, offset })` | Page incoming and outgoing named slots and graph edges. Identify the **holder** whose source contains the field. A reverse display is not another stored relation. |
| What native links surround it? | `objects_relations({ type, id, mode: "neighbors", direction: "both", depth: 1 })` | Inspect the holder, field and target. Outgoing follows the stored reference, incoming finds holders. Increase depth only for a specific path. |
| What needs review if it changes? | `objects_relations({ type, id, mode: "impact" })` | Omit `direction`. Impact follows the edge kind, not just outgoing references. Defaults cover `depends`, `uses`, `justifies`; consider `contains`/`owns` explicitly for organizational effects. `relates` alone conveys no impact. Review affected sources, not a presumed cascade. |
| Why does it exist, or which tests are linked? | `objects_trace({ type, id, mode: "both" })` | [Purpose and test paths](traceability.md) are curated, not arbitrary neighbors or evidence of execution. |

For native neighbors read `from.type/id` (holder), `field` and `to.type/id`
(target). Even on an incoming walk the recorded arrow stays holder → target.
In the unified view `sourcePortId` may identify the named slot; opaque graph
`sourceId`, `targetId` and `relationId` values are **not** native record IDs.
Page against `total` and resolve the source identity before writing a field.

For impact, a change to a `depends` or `justifies` target reaches its holders;
`contains` and `owns` follow that same direction if included via `edgeKinds`.
A `uses` change travels from provider (holder) to consumer (target). A step in
an impact walk is not an instruction to write or reverse a stored link.

Check `complete`, `truncated`, `findingsTruncated`, findings, issues and bounds
where returned. A cycle, dangling link, wrong type, ambiguous or partial source
requires investigation, not a guessed repair. If a tool is absent, inspect the
corresponding authorized source fields and report missing reverse coverage.

## Choose the stored direction

Write a sentence: **“This [holder] [verb] that [target] because [evidence].”**
Check the [holder's fields](fields.md) before writing. Paths below are relative
to `relations`; never substitute a similarly named field.

- **Belongs to or refines?** `project` identifies the owning project where
  declared. `partOf` is decomposition within one type; `dependsOn` is a real
  prerequisite, not “mentioned together”. Neither substitutes for commitment.
- **Delivers what?** From a feature, `commitment.goals` identifies outcomes.
  A scenario holds `commitment.features`, not the inverse. A criterion holds
  `scenario` and optionally `requirements` directly; it has no `commitment`.
- **Why this design?** An ADR points to the scenarios or requirements that
  justify it. An interface points to a contract via `usedBy`; an entity points
  to the interface via `usedIn`. Look incoming from the contract to find users
  of that field, not for a fabricated `contract.interfaces` array.
- **Verifies or merely supports?** `acceptance_test.commitsTo` targets criteria;
  `scenario_test.commitsTo` targets interfaces. To find supporting scenario tests
  start at the acceptance test and follow incoming `relatesTo`. Do not link a
  scenario test directly to a scenario by name.

Resolve each endpoint to a current source in scope. Do not infer one from a
diagram, shared project, file proximity, a Markdown link or a local `REQ-001`.
If no declared slot fits, preserve supported context in prose or ask what is
meant. `structree_link` creates a separate generic relation, not a native
commitment. Never create a reverse copy to make traversal easier.

## Save and check

Use the [capture workflow](../SKILL.md#capture-as-work-happens) for the holder.
Read its current checksum and complete field value. Preserve existing entries,
unrelated body text, creation time and evidence. A supplied list replaces the
list. Resolve new targets first, verify their receipts and refresh any dependent
pins before referring to them. Do not rely on generic validation to establish
target existence. On conflict re-read and compare; do not blindly retry.

Re-read the holder and targets. Confirm the intended field and IDs, check
incoming visibility where available and compare affected paths with the expected
change. Report incomplete visibility separately from a successful source write.
