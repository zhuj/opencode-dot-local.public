# Decisions, contracts, interfaces and entities

Use the [shared fields and input rules](fields.md) for every type. Confirm the advertised schema before writing.

## adr

**Ask:** Which architectural choice was proposed or made, and why over alternatives? Choose the decision and its rationale, not its requirements (PRR) or boundary obligations (contract). Give context, alternatives, tradeoffs and consequences.

Optional **`decision`**: required `status` (`proposed`, `accepted`, `rejected`, `superseded`, `withdrawn`), optional `decidedAt` and optional `source`. Use actual decision provenance when known. Unlike PRR, ADR validation does not require these two provenance fields for accepted status. An absent decision is not approval. `decision: null` removes the field via `objects_fields_update`; it is not a persisted value.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `adr` | 0..1 | Broader decision this one refines. |
| `dependsOn` | `adr` | 0..* | Decisions this choice relies on. |
| `commitment.scenarios` | `scenario` | 0..* | Behaviors supported. The `commitment` block is required. |
| `commitment.requirements` | `prr` | optional 0..* | Requirements shaping or supported by the decision. |

### Check an ADR draft before writing

1. Identify the native `adr` owner and storage scope. For direct `adr_create`, read the current `objects_definitions` for `adr` and inspect the active tool input. For mounted sources, find the scope with `structree_types` and read `structree_schema` for `adr` in that scope, including its `x-structree` relation slots. Rediscover if the selected schema or scope changes, or the result is incomplete.
2. Compare the draft to the schema’s required keys and nested relation shapes. If there is no parent ADR, include `relations.partOf: null`; keep required lists such as `relations.dependsOn` and `relations.commitment.scenarios` present even when empty. Omit optional fields when not supplied. Check nonempty links against existing objects of the declared target types in the intended scope. Do not invent links, status or provenance.
3. For direct `adr_create`, flag a missing `object.createdAt` or `object.updatedAt` before submitting: the caller supplies valid date-time strings. For mounted native `structree_create`, the host assigns both timestamps and defaults omitted `retiredAt` to `null`; do not copy the direct create timestamp inputs into that draft.
4. Report any gaps by field path and keep the result a draft check, not approval or a prediction that create will succeed. `objects_validate` checks saved sources, not this unsaved draft. Do not call a writer to test the draft.

## contract

**Ask:** What must both sides of a boundary promise or rely on? Choose obligations and invariants, not the interaction surface (interface) or why it was chosen (ADR). Specify responsibilities, guarantees, pre/postconditions, compatibility and relevant failure behavior.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `contract` | 0..1 | Broader contract this one refines. |
| `dependsOn` | `contract` | 0..* | Other contracts required here. |
| `commitsTo` | `adr` | 0..* | Decisions this agreement implements or honors. |

## interface

**Ask:** Through which operations or messages do parties interact? Choose the interaction surface, not the promised behavior (contract) or data concept (entity). Describe direction, operations, inputs/outputs and version or protocol boundary.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `interface` | 0..1 | Larger interface this one is part of. |
| `dependsOn` | `interface` | 0..* | Other interfaces it requires. |
| `usedBy` | `contract` | 0..* | Contracts using this interface, not ones it consumes. |
| `commitsTo` | `adr` | 0..* | Decisions this interface follows. |

## entity

**Ask:** What separately meaningful domain or data concept has its own identity or invariants? Choose what the interaction carries or references, not the interaction (interface) or promise (contract). Describe identity, lifecycle, significant attributes and invariants as relevant.

| Owned path | Target | Count | Meaning |
| --- | --- | --- | --- |
| `partOf` | `entity` | 0..1 | Parent concept this entity is part of. |
| `dependsOn` | `entity` | 0..* | Other concepts it requires. |
| `usedBy` | `contract` | 0..* | Contracts using this entity. |
| `usedIn` | `interface` | 0..* | Interfaces where this entity is used. |
| `commitsTo` | `adr` | 0..* | Decisions shaping the concept. |
