# Review and correct memory assertions

Use the existing knowledge owner. Structured `memory_recall`, `memory_remember`,
`memory_revise` and `memory_review` remain the task interfaces. PM/PG stores do
not acquire structured fields through this procedure. Read [structured memory](project-memory.md)
and [typed references](canonical-references.md) for their separate contracts.

1. Retrieve the full existing owner, its current checksum, evidence and relevant
   claims before relying on or changing them. Check scope and applicability;
   an active record or accepted annotation is an authored judgment, not proof.
2. Resolve canonical subject and reference-object identities. Select a qualified
   predicate from the advertised catalog. Preserve literal datatype/unit/language,
   explicit unknown/none and the distinction between absent and zero.
3. If the live memory schema exposes `assertions`, retain each stable assertion
   ID, its subject/predicate/object and supported annotation fields. Otherwise
   record the proposed correction in the existing narrative schema; do not send
   undeclared arguments. Do not invent a separate assertion capture tool.
4. Inspect the new evidence against the old basis. Preserve contradictions and
   their contexts until evidence or owner authority resolves them. A newer
   timestamp does not make a claim true. Inferred claims retain their derivation
   and rule when known; do not manufacture confidence or evidence.
5. When supported and authorized, use explicit review states such as proposed,
   accepted, disputed, superseded or retracted with the appropriate reason and
   provenance. Retraction keeps the assertion and evidence; it does not erase the
   history or silently obsolete the whole memory record. Record lifecycle and
   assertion review state are separate.
6. Revise through `memory_revise` with the latest checksum and
   `changes.assertions` when advertised. The supplied array must retain all
   existing IDs and their subject/predicate/object content. To correct a triple,
   add a new ID and explicitly supersede the old claim with a reason; changing
   its triple in place fails `ASSERTION_IDENTITY_IMMUTABLE`, and dropping it fails
   `ASSERTION_RETRACTION_REQUIRED`. Retain unrelated entries and evidence
   deliberately. Follow the normal owner conflict/receipt
   procedure and inspect the saved result. Do not infer success from an agent
   summary or retry a partial outcome blindly.

Current structured memory supports up to 32 assertions and 65536 UTF-8 bytes
per supplied assertion array. Recall retains each returned assertion whole and
reports `assertionsOmitted` when a response budget removes claims. Fetch the full
owner before editing or interpreting an omitted qualification as absent.
`memory_review` reports proposed/disputed assertions and ended validity within
its scan bounds; it does not resolve truth or change review state.

For authored graph relationships, use an advertised `updateRelationship` assertion
field and the prepared diagram workflow rather than replacing the relation's
identity. Schema-owned native relation annotations retain their source/sidecar
contract. Never assume a new metadata field is writable through every projection.

Report which statement changed, its owner/checksum, supporting and contradicting
evidence, prior/new review states and remaining applicability limits. If no
supported reusable delta exists, make no memory write. Query/explain/validate
and JSON-LD/SHACL export do not themselves accept, infer or retract a claim.
