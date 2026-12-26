# Testing

> How project behavior is proven and where testing limitations exist.

**Put here:** test layers, canonical commands, fixtures, deterministic setup, acceptance evidence, flakes, and gaps.

**Do not put here:** complete test source, transient output, generic testing advice, or unresolved logs.

This index owns immediate entries and child-folder routes, not all descendants.
Missing indexes never hide files. Only valid active entries are current guidance;
invalid entries remain inspectable. Generated blocks are repairable routing maps.

## Relationship Map

<!-- project-memory:graph:start -->
_No relationships recorded._
<!-- project-memory:graph:end -->

## Entries and Child Folders

<!-- project-memory:entries:start -->
## Entries

### Active (1)

| Entry | Summary | Category | Topics | Scope | Tags | Updated |
|---|---|---|---|---|---|---|
| [Distinguish TMPDIR-sensitive fixtures from standalone packaging failures](20261117-full-suite-environmental-failures.md) | Use a test-only HOME and canonical temporary paths when testing project/home confinement. A failure that reproduces on main is not necessarily environmental: independently test the bundled repair planner with no checkout dependencies and the coverage fixture with its own config. | `testing` | — | `bun test`<br>`TMPDIR`<br>`.tmp symlink`<br>`symlink confinement tests`<br>`bundled CLI resolution`<br>`src/__tests__/source-repair-cli.test.ts` | `testing` `environment` `bun` `symlink` `baseline` | 2026-11-22 |
<!-- project-memory:entries:end -->

## Grooming Notes

- Review after about 3 months and when commands, fixtures, or test topology change.
- Preserve superseded and obsolete entries in the generated list.
- Add manual notes only when they improve routing or explain a migration.
