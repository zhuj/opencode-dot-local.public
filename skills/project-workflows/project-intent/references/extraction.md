# Extract the material delta

Use the authorized conversation since the last **confirmed** checkpoint, not a transcript dump. Identify each distinct change once, even if multiple agents repeat it. Record speaker or observed source, concise claim, scope, rationale, obligation strength, conditions and exceptions, old/new values, known time and source locator, and explicit agreement or uncertainty. Never invent a source, timestamp or approval. Omit secrets and incidental personal details.

Separate user requirements, material options the user asks to consider, decisions, rejections, withdrawals, verified observations, hypotheses and agent suggestions. Silence, an agent verdict, implemented code or passing tests do not establish acceptance. Do not turn a one-time instruction into a standing requirement.

For a durable project outcome, keep the existing authoritative owner. To classify native intent, when available:
Load skill `dot-local:dot-local-structree`, then read `references/fields.md` from its returned base.
Answer the distinguishing question from existing evidence before asking the user. A code observation may refine the evidence on an existing record without changing its obligation. Without the guide, use the live schema for established mappings only; leave uncertain classifications pending.

| Other outcome | Route |
| --- | --- |
| Verified reusable observation | Return to the controller for the selected memory owner, subject to `/pm/off` and exclusions. Link to affected intent instead of copying it. |
| Open question, uncertain finding, temporary blocker | Existing discovery/progress owner, not a commitment. Keep file progress separate from native `work_item` discovery. |

For structured capture and evidence details:
Load skill `dot-local:dot-local`, then read `references/session-capture.md` from its returned base.

Use actual schemas. Preserve external canonical text in place. A single outcome may change several *different* commitments; link them deliberately without duplicating the assertion. A SAFe metric or entity observation is not a general inbox. If a selected memory adapter is disabled, report the unsaved finding rather than silently switching backends.

For existing work-item discovery only, `discovery_resume({ ownerId, includeHistory: true })` can return prior revisions when needed. A `discovery_capture` entry uses `id`, `revisionId`, `kind`, `epistemic`, `text`, nonempty `sources`, `contradicts` and `resolution`; optional `questionId` and `supersedes` reference the corresponding existing question or revision. `sources` entries use `{ kind, reference, checksum?, locator? }` with kinds `user`, `document`, `tool` or `agent`. Supply actual user or decision-record provenance for `accepted-decision`; the label is authored and does not accept any canonical target. Use the advertised schema for bounds and links rather than copying transcript text.

For direction, target selection and impact, when available:
Load skill `dot-local:dot-local-structree`, then read `references/relations.md` from its returned base.
Check the advertised schema and read each target in scope. A narrative `REQ-001` is not a typed target. Never infer a relation from a shared project or a body link.

[Compare each scoped candidate with current records and decide how to handle it](compare-and-publish.md). Do not advance the checkpoint past a failed or unresolved item without carrying that item forward separately.
