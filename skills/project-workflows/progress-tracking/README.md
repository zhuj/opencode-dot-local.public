# Progress Tracking Skill

[SKILL.md](SKILL.md) describes when to start tracking complex work and how to resume it. Keep the plan, checklist, decisions, evidence and agent handoffs in one record. The default root is `.local/.progress/`; records may live in nested topics.

- [Operations](references/operations.md): list fresh source records, read, create, transition, and diagnose an uncertain write.
- [Record maintenance](references/record-maintenance.md): write the body with existing edit/patch tools under one writer, and reconcile agent handoffs.
- [Record template](references/template.md): fill the sections the work needs. The create tool generates the actual frontmatter.
- [Checklist and gates](references/checklist.md): use current checklist conventions. The optional read-only `scripts/checklist-check.mjs` checks notation and recorded citations without running gates.

Use `progress_files_context({ id })` for a quick record excerpt, source-mode `progress_files_list` for discovery, and `progress_files_read({ id })` or `progress_files_read({ path })` for full source. These calls do not need a cache. For an in-flight overview without an ID, see [when to use context](references/operations.md#discover-and-resume).

Pass `routing: "source"` to `progress_files_create` and `progress_files_transition` on hosts that advertise it. This works without a Markdown index.

For the configured root, path confinement and symlinks:
Load skill `dot-local:dot-local`, then read `references/storage-layout.md` from its returned base.
