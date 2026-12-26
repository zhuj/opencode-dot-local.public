# From implementation evidence to an ArchiMate view

Use for a current-state view of a subsystem, not a proposed target or a request
to rearrange existing occurrences. State the question, boundary, revision and
relevant uncommitted changes. Select the language edition and mounted profile
before naming types. Distinguish behavior visible in code from observed execution.

## Trace a representative operation

1. Follow the public entry point through its handler, domain logic and actual
   read or write. Inspect schemas, error paths and focused tests. Tool names
   and comments alone do not prove a state transition.
2. Record the precondition, durable change, returned result and failure boundary.
   If a write can succeed before a subsequent action fails, do not label the
   whole action successful. A read does not imply activation or mutation.
3. For each element and relationship keep a short evidence row: semantic ID,
   claim, project-relative path and symbol, public tool/operation if relevant,
   revision and observed/inferred/unknown status. Store it in permitted description
   or property fields only when the mounted schema and scope allow. Otherwise
   supply a keyed evidence table beside the view. Do not invent schema fields,
   record secrets or overwrite existing provenance.

## Map evidence, not implementation names

| Observed evidence | Candidate concept or relationship | Check before drawing |
| --- | --- | --- |
| Externally offered behavior | Service | A transport endpoint can expose behavior without being a separate service. |
| Internal performance or ordered behavior | Function or Process | Choose by responsibility versus a supported sequence, not one element per helper. |
| Meaningful state change | Event | Name the achieved fact in the past tense. No implied event bus, published message, subscriber or delivery guarantee. |
| Logical information read or persisted | Data Object | Distinguish a record from its file, screen representation or cache. |
| Responsible software unit | Application Component or supported equivalent | Verify a real boundary and responsibility; a folder alone is insufficient. |
| Read, write or both | Access | Accessor to object. Verify allowed endpoints and required mode. |
| Exclusive whole and part | Composition | Whole to part, only with evidence for ownership and lifecycle. A nested field or reference alone is insufficient. |

Resolve actual composed IDs by origin, not by concatenating a prefix. Check
`diagram_get_relationship_options` for each distinct endpoint pair. Use the
type form for planned nodes and instance/port checks when available. In the
observed `archimate4@4.0.0` profile, check `properties.accessMode` for
`read`, `write` or `readWrite`. Verify the host rather than carrying that
encoding to another profile. Use Triggering for a supported causal/temporal
claim, not simply because an operation and an event appear in the same row.

## Example and stopping rule

If updating a work item appends a checkpoint and resuming only reads recent
checkpoints, show the achieved event “Checkpoint recorded”, the update and
resume services, and the accessed information. Verify whether the update also
reads the record. Do not claim that resuming starts work, that a separate
checkpoint database exists, or that recording verification runs tests.

Use existing semantic IDs even when not visible. Place the supported subset in
one focused view. Compare it back to the evidence rows, including missing or
unsupported relationships. Report uncertainties rather than adding invented
links for symmetry. Use the [adapter](../SKILL.md#design-and-arrange-a-view)
for placement and the generic diagram workflow for guarded saves and checks.
