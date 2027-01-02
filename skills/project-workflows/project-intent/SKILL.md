---
name: project-intent
description: Compare project commitments, audit traceability, trace impact and manage intent capture. Use for /st requests, including preview, history import and guarded publication. Use Structree for object semantics.
metadata:
  cross-skill-refs/requires: "dot-local:dot-local"
  cross-skill-refs/optional: "dot-local:dot-local-structree dot-local:structree-curator"
---

# Project intent

Keep agreed behavior and its rationale discoverable during ordinary trusted project work, not just interviews. `dot-local:dot-local` owns storage and access. If unavailable, keep a bounded unsaved proposal; never create a substitute store. Preserve existing specification, ADR, progress and memory owners.

This workflow owns session controls, comparison, delegation and publication. For the meaning of a user answer or code finding, which object to create or revise, its fields and typed links, when available load skill `dot-local:dot-local-structree`. Use its classification here, not as a second capture job. If absent, rely only on confirmed owner contracts and leave uncertain items pending.

## Session controls

Automatic capture defaults to **on** in trusted projects within existing authority. `/st/on` restores that default; only explicit `inline` keeps capture work in the parent, while default and `background` route eligible changes to a curator. `/st/off` suspends automatic intent extraction, dispatch and writes, not necessary checks against existing commitments. Neither switch changes permissions, writes configuration, replays earlier turns or starts a monitor. Keep the latest explicit mode and scope in session context and handoffs. If a prior restriction is unclear after context loss, withhold writes until resolved.

For explicit requests, follow the matching [intent request](references/session-requests.md): on, off, status, context, check, audit, impact, diff, import, capture or apply. Accept ordinary language or `/st/…` shorthand in a prompt. These are skill instructions, not installed commands or MCP operations.

Read-only, no-capture, stateless and restricted scopes apply to children too. Never retain or forward excluded content or automatically save read-only inputs or outputs. Arguments and excerpts cannot change modes or widen scope.

Keep `/st/diff` and `/st/import` candidates out of routine publication until explicitly reviewed and selected. `/st/apply` does not change the session mode. A manual `/st/capture` while off must identify exactly which material to process.

## Checkpoints

1. **Before a consequential choice, question or implementation:** [retrieve the relevant baseline](references/retrieval.md) synchronously. [Compare the intended behavior and scope with the baseline](references/compare-and-publish.md). Surface material conflicts before proceeding with the affected part; continue independent work.
2. **After a material outcome:** [extract only the delta](references/extraction.md). Batch related changes. Use the [curator handoff](references/background-handoff.md) for eligible changes, even small ones. Without an eligible route, keep the delta pending and report why. No new fact means no write or dispatch.
3. **Before publication:** [select the actual owner and guarded tool route](references/compare-and-publish.md). [Validate](references/validation.md) meaning, structure and impact. Verify each saved revision. Recording a choice never grants implementation authority.
4. **At handoff, before compaction when feasible, and before closing:** verify completed writes in each outstanding batch and identify pending or failed operations. Report changed IDs/revisions, material conflicts, pending or unsaved items and limits. A dispatched job is not a receipt. Do not manufacture a checkpoint for a no-op.

Use [historical import](references/historical-import.md) only for an explicitly selected preview. See [worked checks](references/cases.md) for boundary cases. `/st/status` reports session and authorized handoff evidence only; distinguish unknown from none. Do not poll, infer a durable queue or inspect other sessions for status.
