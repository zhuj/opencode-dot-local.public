# Prepared model changes and outcome recovery

Use the connected schema. A draft/review request authorizes preparing and
explaining a change; persist when the user's task authorizes that effect. Do not
ask for an extra confirmation solely because this procedure mentions review.

1. Read the current model snapshot and exact composed profile. Keep revision and
   checksum from the same observation. Resolve canonical identities and owning
   source scope before constructing operations.
2. Discover only needed `diagram_get_operation_schema` kinds/sections. Use
   `diagram_get_relationship_options` and, when needed,
   `diagram_explain_allowed_relationships` for endpoint constraints. A reverse
   option swaps both endpoints and their ports; inverse display alone does not.
3. Build the smallest ordered batch and call `diagram_preview_changes` with
   `modelId`, `expectedRevision`, `expectedChecksum`, `operations`, `prepare:true`.
   Inspect `preview.valid`, diagnostics and `preview.changeSet` summary. If details
   were omitted, use bounded `diagram_get_prepared_change` operation pages before
   claiming to have reviewed them all. A valid preview is neither a commit nor a
   reservation of its original base.
4. Keep `preview.changeSet.id`. Apply exactly that batch through
   `diagram_apply_changes({modelId,changeSetId,requestId})`, choosing a stable
   request ID for this logical mutation. Do not add operations during apply or
   reuse the ID for a different intent.
5. Inspect the durable `receipt`, `replayed`, projection status and affected view
   references. A source commit and its materialized/rendered projection have
   separate outcomes. Read the affected sources/views to verify the intended
   result when their current state matters.

## Example: change caption appearance only

1. Discover `diagram_get_operation_schema({kinds:["updateEdgeOccurrence"],sections:["operations"]})`.
   Check that the connected schema exposes the required caption fields. If it
   does not, report the gap; do not guess fields from this checkout.
2. Read the edge occurrence in `diagram_get_view` for the saved view. Keep its
   exact occurrence ID and that read's model revision and checksum. In this
   example, retain the existing white box while switching to tangent alignment.
   `labelAppearance` replaces the whole object; resend the background explicitly.
3. Substitute the observed IDs and original guards in this illustrative
   `diagram_preview_changes` input. The all-zero digest is a placeholder.

   ```json
   {
     "modelId": "architecture",
     "expectedRevision": 7,
     "expectedChecksum": "0000000000000000000000000000000000000000000000000000000000000000",
     "prepare": true,
     "operations": [
       {
         "kind": "updateEdgeOccurrence",
         "viewId": "review",
         "occurrenceId": "serving-appearance",
         "labelAppearance": {"alignment": "tangent", "background": "box"}
       }
     ]
   }
   ```

4. Review the prepared diff and diagnostics. If authorized, apply only the
   returned `preview.changeSet.id` with the same model ID and a stable request
   ID. Inspect the exact receipt and projection outcome; if the outcome is
   uncertain, retrieve the receipt with that model ID and request ID. Reread the
   occurrence to check alignment, box, and unchanged placement and routing.

## Unknown outcomes, stale bases and recovery

If the apply response is lost, retain its request ID and call
`diagram_get_change_receipt({modelId,requestId})`. A committed receipt is the
original outcome even after later edits or preview expiry. Replaying the same
prepared request may return that receipt; it is not a new source read. Never
generate a new request ID simply to retry the same intent.

A null receipt means no completed receipt was found; it does not prove rollback.
Inspect reported recovery requirements and current sources. An interrupted
journal can require explicit operator recovery. For `SOURCE_RECOVERY_REQUIRED`,
stop model writes and report the exact recovery requirement; do not rebuild or
recover merely to inspect the model. A committed result with
`projection.status:"blocked"` must not be re-applied as a fresh mutation.

For an uncommitted stale base or expired preparation, reread and reconcile the
intended delta, prepare a new exact batch and review it. Preserve unrelated edits.
Do not treat a receipt replay as evidence that the present model still equals
the previously committed revision.

## Hosts without preparation and specialized mutations

If the advertised preview/apply schema only supports legacy guarded operations,
preview the batch and apply the same operations with the **original** revision
and checksum. File-backed hosts can also report `PREPARED_CHANGES_UNAVAILABLE`
even when the shared tool schema includes `prepare`; use the same guarded
preview/apply flow there. On an uncertain legacy result, reread the source and reconcile
before considering a retry; there is no prepared receipt for that call.

Specialized estimation/planning mutators currently accept revision/checksum and
apply directly. Do not invent `prepare`, `changeSetId` or `requestId` arguments
for them. Inspect their returned revision/snapshot and reread after uncertainty.
Use a prepared generic batch when the exact semantic operations are supported
and a separate review/apply boundary is needed.

`diagram_plan_layout` returns a guarded `changeSet` proposal, not a prepared ID.
Preview its operations against its original guard (optionally with `prepare:true`)
before applying. Layout or inverse display does not change relation meaning.

Geometry-only batches preserve unavailable source placements, including archived
nodes, their routes, hints, and membership in saved views and `@all`. This covers
node movement, route edits, and auto layout. Do not remove those retained entries
to get a geometry save through. A `VIEW_HAS_HIDDEN_SOURCES` rejection on another
kind of edit still requires source restoration or the documented storage repair;
it does not authorize replacing the unseen view content.

Report canonical source/model/view IDs, the reviewed base, the intended effect,
validation/coverage, receipt and source/projection outcome. Do not call a prepared
change saved, a linked test executed, or a rendered view source verification.
