# Test layout conventions

Tests live next to the code they cover in `__tests__/` directories: the
tests for `a/b/c.ts` belong in `a/b/__tests__/` (or `c/__tests__/` for
packages). Colocated `<module>.test.ts` files beside the module (used by
parts of `src/diagrams/{agent,client,server,model-evolution}`) are also
discovered by `bun test`; prefer `__tests__/` for new suites unless the
suite is a direct module-level companion. This directory keeps shared
support code and the cross-cutting suites that do not belong to one
module (for example `test/guarded-observation-reuse.test.ts`):

- `test/helpers/` — shared in-process fixtures (framework/client
  construction, sample objects, spawned worker helpers).
- `test/fixtures/` — static data files (for example SQL cache fixtures)
  loaded by tests.

Application-level integration tests live in `src/__tests__/` (and
`scripts/__tests__/` for build-tooling tests). See the `__tests__`
directories throughout `src/` for the per-package suites.
