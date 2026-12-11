# Object equivalence, conversion and reviewed merge

The editor and MCP can now distinguish **equivalent identities** from **duplicate objects that should be combined**. An equivalence assertion preserves both objects. A merge retains a chosen survivor, combines reviewed values, redirects declared references and repairs every affected view.

Equivalence, conversion and merge use a preview and an explicit apply. Preview does not change model objects, canonical source records or view membership. It does save a bounded, durable review artifact, so preparing a preview requires write permission. Listing equivalence classes and reading existing plans or receipts create no artifact or lock state.

This feature concerns object identity in the live model. It is separate from the baseline/current/scenario merge workflow documented in [model evolution and view reconciliation](model-evolution-and-view-reconciliation.md).

## Equivalence classes

The universal **is-the-same** relationship is interpreted as an undirected assertion. A class contains every object connected by one or more such assertions, regardless of the direction in which individual edges were stored. Labels, positions, similar properties and neighboring objects never create an assertion implicitly.

A class may contain different types. For example, an explicitly recorded correspondence between a native project, an architecture element and a planning concept can be kept without erasing any of them. Discovery also returns the subsets with the same canonical type that are eligible to be considered together for a merge. Eligibility compares subsystem, vocabulary version, local type and source origin; a native record and a modeled concept with a similar name remain different types for this purpose.

| Membership action | Result |
| --- | --- |
| `join` | Connect the components containing the selected objects. Existing members of those components remain part of the joined class. |
| `detach` | Remove every assertion crossing from the selected block to the rest of its component. Assertions inside the block remain. Selecting one member detaches that member even when several transitive paths previously connected it. |
| `split` | Supply a complete partition of one current class. Every member must appear exactly once in a nonempty partition. The result respects those declared groups. |

The editor exposes linking and detaching. HTTP and MCP additionally expose explicit multi-part splits. These operations do not combine or delete the member objects. They can still affect occurrences of removed assertions, relationship objects and saved queries; those effects appear in the review.

Class IDs describe the current component and can change when its membership changes. Use a member ID to look up a class. A retired ID with a durable merge alias resolves to its current survivor for that lookup. List pages carry revision and checksum; restart paging if either changes.

## Generate concepts and specialize nodes

Select one or more node appearances, then use **Generate equivalent concept…** or
**Convert concepts / create specialized copies…** in the node actions or canvas
actions. The inspector exposes the same actions for a single node. Repeated
appearances of one canonical node count once. **Equivalence & merge…** also has
conversion entry points for the objects chosen in that dialog.

| Mode | Canonical result | Saved views |
| --- | --- | --- |
| Generate equivalent concepts | Create one universal concept per selected node and connect each source to its concept with `is-the-same`. Any existing node, including a native source projection or view reference, can supply the concept. | Keep every original appearance. Add copies and equivalence links only in compatible views in the requested placement scope; All model exposes the complete result. |
| Convert concepts in place | Specialize universal concepts to a chosen authored node type, retaining their IDs. Review the resulting incident relationships and supply mappings where required. | Preserve existing occurrence IDs, geometry, routes and repeated placements. A saved view that cannot contain the new type blocks application. |
| Create related specialized copies | Keep the concepts and their original links, create specialized nodes, and connect them to the concepts with `is-the-same`. Incident links can be copied to the resulting endpoints. | Preserve the originals and add compatible manual appearances. The review identifies copied nodes and links excluded by a typed view. |

Choose a destination from the model's available authored types and fill its
required properties. Source properties that the destination does not declare
are preserved in conversion metadata and disclosed in preview warnings. Existing
source objects remain unchanged in copy modes. Native source identity fields
never become the ownership fields of a new authored concept.

The relationship table addresses canonical relationship IDs, so a link appearing
in several views is converted once. Compatible authored link types can remain;
incompatible types need an explicit destination mapping. Mappings can also set
relationship properties and source/target ports. The preview checks the complete
result for endpoint compatibility, port restrictions, self-links, parallel-link
rules, containment, required properties and subsystem constraints. No incident
link is silently removed to make a conversion valid.

Every proposal validates the complete model and every saved view, including
views that are not open. In-place changes rewrite declared typed object-reference
fields and review affected query dependencies. Active type-sensitive saved
queries require review through the source workflow, or use of related copies;
conversion does not execute or rewrite arbitrary query text. Native source
references, selected references in work/view bindings, retained view records and
shared model projections are checked by the source-backed writer. Source-owned
types and references remain under their owning workflows; a blocker identifies
the affected record and offers a related-copy route that preserves its address.

Use **Preview conversion**, inspect the object/link changes and affected views,
then apply the current valid plan. Changing a field or observing a newer model
invalidates the preview. Apply checks revision, checksum, vocabulary and prepared
source inputs again and saves the reviewed result atomically. Ordinary authored
conversions participate in editor Undo/Redo.

After a successful conversion, **Continue to merge…** opens the existing merge
review with the resulting objects. This is a separate reviewed step: choose the
survivor and resolve field/link conflicts before merging. Specialized nodes can
merge with other nodes of the same canonical type; their equivalent concepts
remain distinct unless they are themselves selected for a same-type merge.

## Merge editor workflow

Open **Equivalence & merge…** from the view menu, or use **Merge selected objects…** for the canvas selection. The dialog can start from the selection, an existing equivalence class or a search over model objects.

1. Select the objects. Choose a candidate type when a class contains several types. Linking as equivalent can span types; an actual merge group must use one canonical type.
2. Choose the surviving identity. Its ID is retained. For an existing class, the editor requires the selected merge group to belong to that class. Explicitly chosen same-type duplicates can also be reviewed without first adding equivalence assertions.
3. Choose **Preview merge**, **Preview linking as equivalent**, or **Preview detaching from equivalence**.
4. Inspect current and proposed values, changed relationships and references, and the affected-view selector. Each saved view can be inspected with **Current** and **Proposed** canvases. The complete change list remains available through **Show more changes**.
5. Resolve conflicting values, then use **Preview chosen resolutions**. A choice changes the next preview; it does not silently patch an already reviewed plan.
6. Inspect native source changes, retained view records and other affected models when those sections are present. Apply only the resulting current, applicable plan.

The dialog invalidates its preview when the selection, survivor, resolution or observed model changes. An older asynchronous preview cannot overwrite the result of a newer request. Applying uses a stable request ID. If a transport failure leaves the outcome uncertain, **Check or retry apply** reuses that ID instead of creating a second merge.

For ordinary authored changes, the editor records the exact command before/after snapshots in its history. Native merges and replayed receipts trigger a current-model refresh instead of recording a generic semantic undo or a duplicate history entry. Native lifecycle changes remain under the source subsystem's rules.

![Reviewing merge conflicts and affected views](assets/object-merge-review.png)

## What a merge review contains

The public plan contains the complete observed `before` snapshot and exact `proposed` document, plus the model revision, model checksum, profile digest, plan digest, proposed checksum, creation time and expiry. `canApply` is false while a conflict or blocking diagnostic remains.

The review includes:

- Each survivor and the identities being consumed.
- Field conflicts with stable IDs, candidate values and the permitted resolution choices. Missing values and explicit values are distinguished. Custom values can be text or typed JSON.
- Relationship rewiring, duplicate relationships and newly created self-references. A lossy or ambiguous choice requires the corresponding declared resolution.
- Entity, relationship and per-view occurrence aliases, plus durable flattened identity lineage.
- Every saved view affected by the identity changes, including repeated occurrences, edge endpoints, presentation state and generation support. Distinct repeated occurrences are retained; explicit coalescing is reported.
- Saved source queries and generator templates that need an anchor update or an explicit decision.
- Declared backing references, such as a relationship object pointing to a relationship that is consumed.

Equal or compatible values can be combined deterministically. Different values are not decided by label similarity or an arbitrary “last object wins” rule. Only choices listed in a conflict's `allowedChoices` are valid. An unresolved preliminary plan can be stored and inspected but cannot be applied.

### Saved queries and free text

An attached, available prefill recipe can be recompiled with a surviving declared object anchor. Explicit ID filters can be remapped where their operator makes that mapping unambiguous. The merge does not execute a fresh query during apply.

Arbitrary jq expressions, detached recipes and unavailable recipe versions require an explicit source decision. The review offers the supported choices:

- Replace the entire expression with a reviewed expression.
- Retain the expression unchanged, acknowledging that its behavior is still the author's responsibility.
- Keep the current generated occurrences as manual members and remove that generator.

Replacement expressions are stored as reviewed text; merge is not a refresh operation and does not demonstrate the expression's future result. Use the existing view refresh/reconciliation workflow to inspect subsequent generation changes.

The implementation rewrites declared references. It does not search-and-replace arbitrary Markdown, descriptive text or untyped metadata strings that happen to contain an old ID. Review those as content when relevant.

## Native source and shared-model effects

Every merge in a source-backed repository goes through its native preparation adapter, including a merge whose selected objects are authored. An authored object can have incoming references from canonical native records.

Native preparation uses the registered codecs and relation definitions. It combines canonical fields, declared many-valued references and Markdown bodies under the native subsystem's workflow guards. The survivor retains its intrinsic identity and creation history; lifecycle timestamps are frozen for the reviewed transaction. A graph-owned source may have to be selected as survivor to preserve its canonical graph incarnation. Conflicting Markdown bodies offer their individual values and a combined-body candidate for explicit selection.

The public native review has three additional sections:

| Plan field | What the reviewer can inspect |
| --- | --- |
| `nativeChanges` | Source type, source ID, path, action, complete current/proposed canonical fields and complete current/proposed Markdown bodies. A soft deletion is distinguished from removing a source file. |
| `retainedViewChanges` | Exact stored view records before and after repair, including placements or source definitions not represented in the current visible projection. |
| `peerChanges` | Other affected model IDs, their complete before/proposed snapshots, stored view changes and semantic effects. |

Native records and the affected models' authored/view files are committed through one recoverable joint transaction. Incoming native references are remapped and deduplicated using their declared schema. Deleting a consumed native identity follows the native lifecycle; it is not an unguarded file unlink.

![Reviewing current and proposed native Markdown](assets/object-merge-native-markdown.png)

An applicable preview is conditional on complete observable source information, supported source ownership and successful native workflow validation. Partial or ambiguous sources, uninspectable relationships, incompatible ownership, an invalid peer model, conflicting shared-source edits or protected lifecycle rules produce concrete blockers. Apply rejects a changed source, profile, peer model, workspace or shared-model scope. It does not silently prepare a different result.

The canonical source transaction can be confirmed while a disposable projection/index is still pending. Such an apply returns its committed receipt and a separate `projection.status`. A pending projection is not a request to merge the objects again.

### Explicit recovery after an interrupted source transaction

If the repository reports `SOURCE_RECOVERY_REQUIRED`, finish the existing journal before reopening or rebuilding the model index:

```sh
bun dist/cli.js diagram-recover --storage /path/to/project/.local/.diagram
```

For a shared project model, `--storage` can identify the primary `.local/.diagram`, a child `.local/.diagram/.models/<model>/.local`, or the owning `.local` directory. Recovery validates the fixed project binding and also inspects a pending project-root merge journal. This supports a native vault such as `<project>/objects` beside the diagram's `<project>/.local` directory. It acquires the outer project lease before model recovery and the configured native process lock before completing native Markdown entries.

Normal project recovery loads the application's `.local/.config.yaml` configuration. A server embedded with an injected or otherwise custom framework configuration needs the same configuration during recovery, including its native root and SQLite coordination lock path:

```sh
bun dist/cli.js diagram-recover \
  --storage /path/to/project/.local/.diagram \
  --config /path/to/matching-framework-config.json
```

The explicit JSON configuration follows the application's normal local-override loading rules. Specifying only a different native directory would not reproduce a custom writer lock, so there is no root-only override. Recovery admits registered native source directories and the fixed diagram source paths; unrelated Markdown, runtime configuration and unknown journal scopes remain blocked and the journal is retained. Pure older diagram journals continue to recover without initializing a native vault. Recovery does not mount the model, execute queries, or start embeddings and watchers.

## HTTP interface

All paths below are relative to `/api/models/{modelId}`. POST requests use JSON and the editor's normal `X-Diagram-Client` header. IDs in paths must be URL-encoded.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/equivalence/classes` | Page current classes; accepts `includeSingletons`, `offset`, `limit` (up to 100). |
| GET | `/equivalence/classes/{memberId}` | Show the class containing an active identity or merged alias. |
| POST | `/equivalence/preview` | Prepare `join`, `detach` or `split`, with guards and optional resolutions. |
| POST | `/equivalence/apply` | Apply an exact equivalence plan. |
| POST | `/object-merge/preview` | Prepare one or more explicit same-type merge groups. |
| POST | `/object-merge/apply` | Apply an exact object-merge plan. |
| POST | `/object-conversion/preview` | Preview equivalent-concept generation, in-place specialization or related copies. |
| POST | `/object-conversion/apply` | Apply an exact conversion plan. |
| GET | `/{workflow}/plans/{planId}` | Read the complete public plan; workflow is `equivalence`, `object-merge` or `object-conversion`. |
| GET | `/{workflow}/receipts/{requestId}` | Read `{receipt}`, or `{receipt: null}` when there is no confirmed receipt. |

A conversion request adds `mode`, `entityIds`, optional `targetTypeId`, per-source
`nodeOverrides` (`label`, `properties`), and per-relationship `relationshipMappings`
(`typeId`, `properties`, `sourcePortId`, `targetPortId`) to the same revision and
checksum guard. `includeRelationships` defaults to true for related
specialization and false for equivalent-concept generation. In-place conversion
always validates incident links. `viewId` limits new placements; omitting it
considers all compatible saved source appearances. Every mode still validates
the whole model. Read the discovery schema for bounds and exact field rules.

A merge request uses the current model's revision and checksum. This template chooses `primary` as the survivor and consumes `duplicate`; the survivor is automatically part of the group:

```json
{
  "expectedRevision": 12,
  "expectedChecksum": "<checksum from the current model snapshot>",
  "groups": [
    {
      "survivorId": "primary",
      "memberIds": ["duplicate"],
      "requireEquivalence": true
    }
  ]
}
```

Use actual observed guards in place of the example values. Set `requireEquivalence` only when membership in one recorded class is a precondition. If it is false or omitted, the explicit same-type group can be reviewed directly.

When the first response contains conflicts, resubmit the guarded request with a `resolutions` map keyed by the returned conflict IDs. For example, `{ "choice": "member", "memberId": "primary" }` chooses that candidate where `member` is permitted. Do not invent conflict IDs or copy a choice from a different plan without inspecting the new preview.

A multi-part equivalence split has the same guards and this action payload:

```json
{
  "action": "split",
  "classMemberId": "a",
  "partitions": [["a", "b"], ["c"], ["d", "e"]]
}
```

After reviewing a valid plan, the apply body is deliberately small:

```json
{
  "planId": "<returned planId>",
  "requestId": "<one stable request ID for this apply>"
}
```

Apply accepts neither a client-generated proposed model nor a private native transaction payload. The request ID is bound to the selected plan. Reusing it for another plan is an error.

## MCP interface

| Tool | Use |
| --- | --- |
| `diagram_get_object_merge_schema` | Discover current membership, conversion, merge, resolution and apply schemas. |
| `diagram_get_object_conversion_schema` | Discover conversion modes, node overrides, link mappings and guarded application. |
| `diagram_list_equivalence_classes` | List class pages and canonical same-type groups. |
| `diagram_get_equivalence_class` | Inspect a class by member/alias, paging members, assertions or merge groups. |
| `diagram_preview_equivalence_change` | Save a membership review artifact. |
| `diagram_preview_object_merge` | Save a verifiable merge review artifact. |
| `diagram_preview_object_conversion` | Save a complete conversion review and model-wide validation result. |
| `diagram_apply_equivalence_change` | Apply the exact membership plan and stable request ID. |
| `diagram_apply_object_merge` | Apply the exact merge plan and stable request ID. |
| `diagram_apply_object_conversion` | Apply the exact conversion plan and stable request ID. |
| `diagram_get_object_merge_plan` | Read summary, conflicts, changes, native changes, retained view changes, peer changes, aliases or exact public-plan JSON pages. Conversion plans additionally expose `nodeChanges`, `relationshipChanges`, `affectedViews`, `resultingEntityIds` and `mergeGroups` pages. |
| `diagram_get_object_merge_receipt` | Read an outcome summary or exact receipt JSON pages. |

Discovery, listing and retrieval tools are read-only. Preview tools are annotated as writes because they persist review artifacts; they do not change model/source objects. Object-merge and conversion apply are marked destructive. Normal host workflow restrictions still apply.

The conversion browser regression is available as
`CHROMIUM_PATH=/path/to/chromium bun run smoke:node-conversion`.

MCP preview summaries explicitly report omitted sections and counts. A summary is not the complete review. Use the plan tool to inspect the omitted effects before applying. The `json` section includes the complete public plan, including native, retained-view and peer changes. Private prepared source capabilities are never returned.

For `section: "json"`, `offset`, `limit` and `nextOffset` count JavaScript string code units. Concatenate `text` chunks in order until `nextOffset` is null, then parse the JSON. Keep the published plan digest and guards with the review. Normal pages use whole rows, and oversized responses fail their output budget instead of silently dropping part of a row.

## Guards, retries and persistence

The default plan lifetime is 15 minutes, bounded further by an underlying prepared transaction's expiry. A stale, expired, evicted or unresolved plan requires a new preview. Apply never invokes the merge planner or reevaluates saved queries.

An apply receipt records the original command's before/after snapshots, plan digest, request ID, resulting revision/checksum and any native receipt/projection status. Replaying a successful request returns that original result even when the live model has since advanced. Read the live model separately when the current state is needed.

After an uncertain response, retrieve the receipt or retry the **same plan and request ID**. An absent receipt alone is not proof that nothing committed: a durable pending intent may need recovery. If a file-backed interrupted command cannot be matched to either reviewed state, the service reports an unknown outcome and retains the evidence rather than repeating a potentially completed merge.

Review/recovery records are bounded immutable files under the application's evolution artifact root. Defaults are 32 MiB per record, 256 MiB total storage, 32 plans, 32 pending intents and 128 receipts. Receipts are protected from capacity eviction for at least 24 hours; this is a minimum retention window, not an indefinite audit archive. Pending intents reserve bounded receipt capacity before canonical writes. Storage admission can reject a new preview/apply when those bounds are reached.

Recovery leases reuse the source storage's process admission and owner-nonce checks. A proven dead owner on the same host can be reaped after identity verification. Live, malformed or foreign owners are not removed based only on elapsed time. Artifact reads are bounded and reject symbolic-link records.

Captured snapshots and isolated scenarios retain their historical identities, semantics and geometry. Live identity aliases are persisted with the model so later class lookup and declared reference repair can follow retired IDs. Those aliases do not rewrite historical artifacts or authorize reusing a retired ID for a new object.

## Implementation references

- [Pure contracts and conflict choices](../src/diagrams/object-merge/contracts.ts)
- [Guarded service and exact receipt handling](../src/diagrams/object-merge/service.ts)
- [Bounded recovery journal](../src/diagrams/object-merge/journal.ts)
- [Native source preparation](../src/diagrams/object-merge/native-sources.ts)
- [Saved query repair](../src/diagrams/object-merge/sources.ts)
- [HTTP routes](../src/diagrams/server/object-merge-api.ts)
- [MCP registration](../src/diagrams/mcp-object-merge.ts)
- [Editor dialog](../src/diagrams/client/object-merge-ui.ts)

Focused tests exercise exact previews and receipts, cross-protocol apply, stale guards, aliases and every-view repair, native-source application, historical artifact preservation, interrupted receipt recovery, read-only discovery, capacity admission and lease-owner handling. Native shared-source, peer-model and joint-journal behavior has its own repository integration tests.
