# Attributes of native relationships

A native relationship is defined by its owning object's schema and named slot.
Its source object and target object determine the existing stable relationship
identity. Adding metadata, tags, or cards to that relationship does not create
another edge or another copy of its endpoints.

## Canonical owner

Additional relationship attributes live in
`.local/objects/graph/shared/edge-attributes/<relationship-id>.yaml` (or JSON).
The project and its models read this path directly.

The same canonical attribute record is visible to every model sharing the
project source scope. Model views continue to own occurrences, geometry,
visibility, and routing. Hiding a relationship or deleting a view does not
remove the relationship's attribute record.

The attribute record has a closed schema:

```yaml
id: relation-0123456789abcdef0123456789abcdef01234567
kind: edge
metadata:
  rationale: Required before the release gate.
tags:
  review: pending
```

Only `id`, `kind`, `metadata`, `tags`, and `flex` are accepted. `kind` is always
`edge`. There are no endpoint, semantic type, layout, or occurrence fields.
The example ID is illustrative: use the existing source-derived relationship
ID returned by the tools. Neither the label nor a view occurrence ID identifies
the native relationship.

The relationship's owner still controls its endpoints and named slot. The
attribute record cannot retarget the relationship or recreate a missing
relationship. Attributes referring to an unavailable native relationship remain
on disk for restoration and receive an orphan diagnostic.

## Upgrading old projects

The [offline migration](../../documentation/storage-and-maintenance.md#upgrade-a-v2-project-to-storage-layout-v3)
places old model-local sidecars in the shared directory. Resolve duplicate
identities before applying the migration. The runtime never promotes or merges
older files during a read or edit.

If another historical model still has a different attribute record for the same
relationship, opening that model reports the conflict. Resolve the authored
values explicitly; copying one side over another without inspecting it can
lose information. The upgrade does not treat an unavailable model as evidence
that it has no historical data.

## Cards and validation

`flex` retains its existing strict card-envelope schema and size limits. The
payload is preserved when another editor changes unrelated fields. If a model
cannot validate a retained native card against its own definitions, it reports
an `unvalidated_native_flex_card` warning and permits unrelated source and view
edits. Creating or changing a card requires a compatible definition for its node
or edge type, version, and payload. Explicit changes to a named card definition
must still validate every affected card. Removing or changing a definition while
a retained orphan record uses it remains blocked by orphan-card validation.

## Implementation and verification

- Ownership and path classification:
  [storage.ts](../../src/subsystems/domain-objects/storage.ts).
- Strict payload and compatibility reconciliation:
  [source-annotations.ts](../../src/diagrams/dot-local/source-annotations.ts).
- Read-only source inventory and fingerprints:
  [source-inventory.ts](../../src/diagrams/dot-local/source-inventory.ts).
- Source-only diagnosis:
  [doctor-plan.ts](../../src/diagrams/dot-local/doctor-plan.ts).
- Regression coverage:
  [shared-relation-attributes.test.ts](../../src/diagrams/__tests__/shared-relation-attributes.test.ts)
  and [shared-relation-attributes-integration.test.ts](../../src/__tests__/shared-relation-attributes-integration.test.ts).
