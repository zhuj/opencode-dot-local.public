# Extract the material delta

Use the authorized conversation since the last **confirmed** checkpoint, not a transcript dump. Identify each distinct change once, even if multiple agents repeat it. Record speaker or observed source, concise claim, scope, rationale, obligation strength, conditions and exceptions, old/new values, known time and source locator, and explicit agreement or uncertainty. Never invent a source, timestamp or approval. Omit secrets and incidental personal details.

Separate user requirements, material options the user asks to consider, decisions, rejections, withdrawals, verified observations, hypotheses and agent suggestions. Silence, an agent verdict, implemented code or passing tests do not establish acceptance. Do not turn a one-time instruction into a standing requirement.

| Outcome | Choose the existing owner or, for new structured intent, the matching type |
| --- | --- |
| Real project boundary or desired result | `project` or `project_goal`; never bootstrap a placeholder to satisfy a link |
| Problem, audience, scope, requirement or constraint | Project requirements record (`prr`); distinguish obligation strength from priority |
| Capability, actor behavior, observable condition | `feature`, `scenario`, `scenario_acceptance_criteria` respectively |
| Significant architectural choice, trade-offs or reversal | `adr`; routine implementation choices do not need an ADR |
| Boundary guarantee, API or domain concept | `contract`, `interface`, `entity` |
| Experiment design or observed execution | `experiment` or `experiment_run` where supported |
| Test definition | `unit_test`, `scenario_test` or `acceptance_test`; execution evidence is separate |
| Verified reusable observation | Return to the controller for the selected memory owner, subject to `/pm/off` and exclusions. Link to affected intent instead of copying it. |
| Open question, uncertain finding, temporary blocker | Existing discovery/progress owner, not a commitment. Keep file progress separate from native `work_item` discovery. |

For structured capture and evidence details:
Load skill `dot-local`, then read `references/session-capture.md` from its returned base.

Use actual schemas. Preserve external canonical text in place. A single outcome may change several *different* commitments; link them deliberately without duplicating the assertion. A SAFe metric or entity observation is not a general inbox. If a selected memory adapter is disabled, report the unsaved finding rather than silently switching backends.

For existing work-item discovery only, `discovery_resume({ ownerId, includeHistory: true })` can return prior revisions when needed. A `discovery_capture` entry uses `id`, `revisionId`, `kind`, `epistemic`, `text`, nonempty `sources`, `contradicts` and `resolution`; optional `questionId` and `supersedes` reference the corresponding existing question or revision. `sources` entries use `{ kind, reference, checksum?, locator? }` with kinds `user`, `document`, `tool` or `agent`. Supply actual user or decision-record provenance for `accepted-decision`; the label is authored and does not accept any canonical target. Use the advertised schema for bounds and links rather than copying transcript text.

When linking records, check the advertised schema and read each target in scope. Under `relations`, PRRs and features can reference `commitment.goals`; scenarios use `commitment.features`; ADRs use `commitment.scenarios`. Features, scenarios and ADRs can use `commitment.requirements` for PRRs. Criteria use `scenario` and `requirements` directly. A narrative `REQ-001` is not a typed target. Never infer a relation from a shared project or a body link.

[Compare each scoped candidate with current records and decide how to handle it](compare-and-publish.md). Do not advance the checkpoint past a failed or unresolved item without carrying that item forward separately.
